import type { Metadata } from "next";
import Link from "next/link";
import { STORE } from "@/lib/config";
import { isValidOrderId, readOrder } from "@/lib/reviews";
import { getSessionUser } from "@/lib/auth/session";
import { syncAccountUser } from "@/lib/users";
import PaymentMethodIcon from "@/components/PaymentMethodIcon";
import PendingOrderActions from "@/components/PendingOrderActions";
import GpConversion from "@/components/GpConversion";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-types";
import { formatGP, getOrderState } from "@/lib/review-types";
import { isFiatCurrency, parseCurrency } from "@/lib/exchange";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Order status | ${STORE.name}`,
  robots: { index: false, follow: false },
};

export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; pending?: string; cancelled?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const order = isValidOrderId(id) ? await readOrder(id) : null;

  if (!order) {
    return (
      <>
        <Link href="/" className="back-link">
          <span>←</span> Back to store
        </Link>
        <div className="cart-page-empty">
          <div className="cart-empty-icon">🔎</div>
          <h1 className="section-title">Order not found</h1>
          <p className="cart-page-done-text">
            Check the order ID or contact us if you need help.
          </p>
          <Link href="/" className="btn btn-primary">
            <span>Back to store</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </>
    );
  }

  const state = getOrderState(order);
  const paid = state === "paid" || state === "completed";
  const cancelled = state === "cancelled";
  const pendingPayment = state === "pending_payment";
  const confirming = pendingPayment && sp.paid === "1";
  const methodLabel = order.paymentMethod
    ? PAYMENT_METHOD_LABELS[order.paymentMethod]
    : null;
  const orderCurrency = parseCurrency(order.currency);
  const displayFiat = isFiatCurrency(orderCurrency) ? orderCurrency : null;
  const paymentFiat = isFiatCurrency(order.paymentCurrency)
    ? order.paymentCurrency
    : null;

  const sessionUser = await getSessionUser();
  const signedIn = Boolean(sessionUser);
  let canManage = !order.userId;
  if (order.userId && sessionUser) {
    try {
      const userRow = await syncAccountUser(sessionUser);
      canManage = userRow.id === order.userId;
    } catch {
      canManage = false;
    }
  }

  const tokenValid = Boolean(
    order.reviewToken &&
      order.reviewTokenExpiresAt &&
      new Date(order.reviewTokenExpiresAt).getTime() > Date.now()
  );

  const heading = cancelled
    ? "Order cancelled"
    : state === "completed"
      ? "Order completed"
      : state === "paid"
        ? "Payment received!"
        : confirming
          ? "Confirming payment..."
          : "Pending payment";

  const signInHref = `/auth/sign-in?redirectTo=${encodeURIComponent(
    `/order/${order.id}`
  )}`;

  return (
    <>
      <Link href="/" className="back-link">
        <span>←</span> Back to store
      </Link>
      <div className="cart-page-done checkout-success">
        {(paid || cancelled) && (
          <div
            className={`checkout-success-icon${paid ? "" : " pending"}`}
            aria-hidden="true"
          >
            {paid ? "✓" : "×"}
          </div>
        )}
        <h1 className="section-title">{heading}</h1>
        <p className="cart-page-done-text">
          Order <b>#{order.id}</b> · {formatGP(order.totalGP)} GP
        </p>
        {displayFiat && (
          <GpConversion
            totalGP={order.totalGP}
            currency={displayFiat}
            className="order-total-conversion"
          />
        )}

        <div className="payment-panel">
          <div className="payment-panel-head">
            <span className="payment-panel-title">
              {order.paymentMethod && methodLabel ? (
                <>
                  <PaymentMethodIcon method={order.paymentMethod} size="sm" />
                  <span>{methodLabel}</span>
                </>
              ) : (
                <span>Payment method</span>
              )}
            </span>
            <span className={`payment-panel-tag${paid ? " paid" : ""}`}>
              {cancelled
                ? "Cancelled"
                : state === "completed"
                  ? "Completed"
                  : state === "paid"
                    ? "Paid"
                    : "Pending"}
            </span>
          </div>
          {paymentFiat && order.paymentAmount != null && (
            <GpConversion
              totalGP={order.totalGP}
              currency={paymentFiat}
              amount={order.paymentAmount}
              ratePerMillion={order.paymentRate ?? undefined}
            />
          )}
          <ul className="payment-lines">
            {order.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                {item.name}
                {item.qty > 1 ? ` ×${item.qty}` : ""} —{" "}
                {formatGP(item.lineGP)} GP
              </li>
            ))}
          </ul>
          {pendingPayment && canManage && (
            <p className="payment-note">
              {confirming
                ? "Your payment is being confirmed. Refresh this page in a few seconds."
                : sp.cancelled === "1"
                  ? "Payment was cancelled. You can try again whenever you're ready."
                  : "Choose a payment method below to pay for this order. You can cancel it while it's pending payment."}
            </p>
          )}
          {pendingPayment && !canManage && (
            <p className="payment-note">
              Sign in with the account that placed this order to pay or cancel
              it.
            </p>
          )}
          {state === "paid" && (
            <p className="payment-note">
              Payment received. We&apos;ll start on your order soon. Paid orders
              can&apos;t be cancelled.
            </p>
          )}
          {state === "completed" && (
            <p className="payment-note">
              This order is completed. Thank you for choosing {STORE.name}!
            </p>
          )}
          {cancelled && (
            <p className="payment-note">
              This order was cancelled. No payment is required.
            </p>
          )}
        </div>

        {pendingPayment && canManage && (
          <div className="order-payment-actions">
            <PendingOrderActions
              orderId={order.id}
              initialMethod={order.paymentMethod}
              initialPaymentUrl={order.paymentUrl}
              initialPaymentCurrency={order.paymentCurrency}
              initialPaymentAmount={order.paymentAmount}
              initialPaymentRate={order.paymentRate}
              totalGP={order.totalGP}
              orderCurrency={orderCurrency}
              signedIn={signedIn}
              canCancel
              defaultOpen
              signInRedirect={`/order/${order.id}`}
            />
          </div>
        )}

        {pendingPayment && !canManage && (
          <Link href={signInHref} className="btn btn-primary">
            <span>Sign in to manage this order</span>
            <span aria-hidden="true">→</span>
          </Link>
        )}

        {state === "completed" && tokenValid && order.reviewToken && (
          <Link
            href={`/review/${encodeURIComponent(order.reviewToken)}`}
            className="btn btn-primary"
          >
            <span>Leave a review</span>
            <span aria-hidden="true">→</span>
          </Link>
        )}

        {confirming && (
          <Link href={`/order/${order.id}`} className="btn btn-secondary">
            Refresh status
          </Link>
        )}

        <Link href="/" className="btn btn-secondary">
          Back to store
        </Link>
      </div>
    </>
  );
}
