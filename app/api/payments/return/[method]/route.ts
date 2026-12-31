import { NextResponse } from "next/server";
import { isValidOrderId, readOrder, setOrderPaymentStatus } from "@/lib/reviews";
import {
  capturePaypalOrder,
  getFlowPaymentStatus,
  getMercadoPagoPayment,
} from "@/lib/payment-gateways";

function redirectToOrder(origin: string, orderId: string, paid: boolean) {
  const target = new URL(
    `/order/${encodeURIComponent(orderId)}?${paid ? "paid=1" : "pending=1"}`,
    origin
  );
  return NextResponse.redirect(target);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ method: string }> }
) {
  const { method } = await params;
  const url = new URL(req.url);
  const origin = url.origin;

  if (method === "paypal") {
    const orderId = (url.searchParams.get("orderId") ?? "").trim();
    const token = (url.searchParams.get("token") ?? "").trim();
    if (!isValidOrderId(orderId)) {
      return NextResponse.redirect(new URL("/", origin));
    }
    const existing = await readOrder(orderId);
    if (!existing || existing.status === "cancelled") {
      return redirectToOrder(
        origin,
        orderId,
        existing?.paymentStatus === "paid"
      );
    }
    if (token) {
      const ok = await capturePaypalOrder(token, orderId);
      if (ok) await setOrderPaymentStatus(orderId, "paid");
      return redirectToOrder(origin, orderId, ok);
    }
    return redirectToOrder(origin, orderId, existing.paymentStatus === "paid");
  }

  if (method === "mercadopago") {
    const orderId = (
      url.searchParams.get("orderId") ??
      url.searchParams.get("external_reference") ??
      ""
    ).trim();
    if (!isValidOrderId(orderId)) {
      return NextResponse.redirect(new URL("/", origin));
    }
    const paymentId = (
      url.searchParams.get("payment_id") ??
      url.searchParams.get("collection_id") ??
      ""
    ).trim();
    let paid = false;
    if (paymentId) {
      const payment = await getMercadoPagoPayment(paymentId);
      paid = Boolean(
        payment &&
          payment.status === "approved" &&
          payment.externalReference === orderId
      );
      if (paid) await setOrderPaymentStatus(orderId, "paid");
    } else {
      const existing = await readOrder(orderId);
      paid = existing?.paymentStatus === "paid";
    }
    return redirectToOrder(origin, orderId, paid);
  }

  if (method === "flow") {
    const token = (url.searchParams.get("token") ?? "").trim();
    if (!token) return NextResponse.redirect(new URL("/", origin));
    const status = await getFlowPaymentStatus(token);
    const orderId = status?.commerceOrder ?? "";
    if (!isValidOrderId(orderId)) {
      return NextResponse.redirect(new URL("/", origin));
    }
    const paid = status?.status === 2;
    if (paid) await setOrderPaymentStatus(orderId, "paid");
    return redirectToOrder(origin, orderId, paid);
  }

  return NextResponse.redirect(new URL("/", origin));
}
