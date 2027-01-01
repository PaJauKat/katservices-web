import { getSessionUser } from "@/lib/auth/session";
import { syncAccountUser, type UserRow } from "@/lib/users";
import {
  attachOrderToUser,
  deleteCancellableOrder,
  isValidOrderId,
  readOrder,
  setOrderPayment,
} from "@/lib/reviews";
import { deleteFile } from "@/lib/storage";
import {
  buildPaymentInstructions,
  defaultPaymentEmail,
  getPaymentMethodOption,
  normalizeCurrency,
} from "@/lib/payments";
import { isPaymentMethodId } from "@/lib/payment-types";
import type { OrderRecord } from "@/lib/review-types";

export interface ActionResult {
  status: number;
  body: Record<string, unknown>;
}

interface OrderAccess {
  order: OrderRecord;
  sessionUser: Awaited<ReturnType<typeof getSessionUser>>;
  userRow: UserRow | null;
}

function isAccessError(value: OrderAccess | ActionResult): value is ActionResult {
  return "status" in value && "body" in value;
}

async function resolveOrderAccess(
  orderId: string,
  requireOwner: boolean
): Promise<OrderAccess | ActionResult> {
  if (!isValidOrderId(orderId)) {
    return { status: 400, body: { ok: false, error: "Invalid order id." } };
  }

  const order = await readOrder(orderId);
  if (!order) {
    return { status: 404, body: { ok: false, error: "Order not found." } };
  }

  const sessionUser = await getSessionUser();
  let userRow: UserRow | null = null;
  if (sessionUser) {
    try {
      userRow = await syncAccountUser(sessionUser);
    } catch (err) {
      console.error("Could not sync account user for order action", err);
      userRow = null;
    }
  }

  if (order.userId) {
    if (!userRow || order.userId !== userRow.id) {
      return {
        status: sessionUser ? 403 : 401,
        body: {
          ok: false,
          error: sessionUser
            ? "This order belongs to another account."
            : "Sign in to manage this order.",
        },
      };
    }
  } else if (requireOwner) {
    // Account endpoints only manage orders linked to the signed-in account.
    return { status: 404, body: { ok: false, error: "Order not found." } };
  }

  return { order, sessionUser, userRow };
}

export async function startOrderPayment(
  orderId: string,
  paymentMethod: unknown,
  origin: string,
  options: { requireOwner?: boolean } = {}
): Promise<ActionResult> {
  if (!isPaymentMethodId(paymentMethod)) {
    return {
      status: 400,
      body: { ok: false, error: "Invalid payment method." },
    };
  }

  const methodOption = getPaymentMethodOption(paymentMethod);
  if (!methodOption) {
    return {
      status: 400,
      body: { ok: false, error: "That payment method is not available." },
    };
  }

  const access = await resolveOrderAccess(
    orderId,
    Boolean(options.requireOwner)
  );
  if (isAccessError(access)) return access;
  const { order, sessionUser, userRow } = access;

  if (order.status === "completed") {
    return {
      status: 409,
      body: { ok: false, error: "This order is already completed." },
    };
  }
  if (order.paymentStatus === "paid") {
    return {
      status: 409,
      body: { ok: false, error: "This order is already paid." },
    };
  }
  if (methodOption.requiresAccount && !sessionUser) {
    return {
      status: 401,
      body: { ok: false, error: "Sign in to use this payment method." },
    };
  }

  try {
    const email =
      userRow?.email ||
      (order.discord.includes("@") ? order.discord : "") ||
      defaultPaymentEmail();
    const payment = await buildPaymentInstructions(paymentMethod, {
      orderId: order.id,
      totalGP: order.totalGP,
      currency: normalizeCurrency(order.currency),
      origin,
      email,
    });

    await setOrderPayment(order.id, {
      paymentMethod,
      paymentUrl: payment.payUrl,
      paymentCurrency: payment.conversion?.currency ?? null,
      paymentAmount: payment.conversion?.amount ?? null,
      paymentRate: payment.conversion?.ratePerMillion ?? null,
    });
    if (!order.userId && userRow) {
      await attachOrderToUser(order.id, userRow.id);
    }

    return {
      status: 200,
      body: { ok: true, orderId: order.id, payment },
    };
  } catch (err) {
    console.error("Failed to start order payment", err);
    const message =
      err instanceof Error && /Could not create .* payment/.test(err.message)
        ? "Could not start the payment. Please try again."
        : "Could not update the payment method. Please try again.";
    return { status: 500, body: { ok: false, error: message } };
  }
}

export async function cancelOrderForCustomer(
  orderId: string,
  options: { requireOwner?: boolean } = {}
): Promise<ActionResult> {
  const access = await resolveOrderAccess(
    orderId,
    Boolean(options.requireOwner)
  );
  if (isAccessError(access)) return access;
  const { order } = access;

  if (order.status === "completed") {
    return {
      status: 409,
      body: { ok: false, error: "Completed orders can't be cancelled." },
    };
  }
  if (order.paymentStatus === "paid") {
    return {
      status: 409,
      body: { ok: false, error: "Paid orders can't be cancelled." },
    };
  }

  try {
    const result = await deleteCancellableOrder(order.id);
    if (result.status === "not_found") {
      return { status: 404, body: { ok: false, error: "Order not found." } };
    }
    if (result.status === "completed") {
      return {
        status: 409,
        body: { ok: false, error: "Completed orders can't be cancelled." },
      };
    }
    if (result.status === "paid") {
      return {
        status: 409,
        body: { ok: false, error: "Paid orders can't be cancelled." },
      };
    }

    // Best-effort cleanup of private photos stored in Vercel Blob / local disk.
    await Promise.all(result.imagePathnames.map((pathname) => deleteFile(pathname)));

    return { status: 200, body: { ok: true, orderId: order.id, deleted: true } };
  } catch (err) {
    console.error("Failed to cancel order", err);
    return {
      status: 500,
      body: { ok: false, error: "Could not cancel the order. Please try again." },
    };
  }
}
