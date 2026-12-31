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
  // 303 forces the browser to follow up with a GET. Flow returns via a POST
  // from the browser, so a 307 here would re-POST to the order page (405).
  return NextResponse.redirect(target, 303);
}

async function readFlowToken(req: Request): Promise<string> {
  const url = new URL(req.url);
  const fromQuery = (url.searchParams.get("token") ?? "").trim();
  if (fromQuery) return fromQuery;
  if (req.method !== "POST") return "";

  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => null)) as {
      token?: unknown;
    } | null;
    return typeof body?.token === "string" ? body.token.trim() : "";
  }
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const value = form?.get("token");
    return typeof value === "string" ? value.trim() : "";
  }
  // Flow's browser return is application/x-www-form-urlencoded with `token=...`.
  const raw = await req.text().catch(() => "");
  return (new URLSearchParams(raw).get("token") ?? "").trim();
}

async function handleFlowReturn(req: Request, origin: string) {
  const token = await readFlowToken(req);
  if (!token) return NextResponse.redirect(new URL("/", origin), 303);
  const status = await getFlowPaymentStatus(token);
  const orderId = status?.commerceOrder ?? "";
  if (!isValidOrderId(orderId)) {
    return NextResponse.redirect(new URL("/", origin), 303);
  }
  const paid = status?.status === 2;
  if (paid) await setOrderPaymentStatus(orderId, "paid");
  return redirectToOrder(origin, orderId, paid);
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
    return handleFlowReturn(req, origin);
  }

  return NextResponse.redirect(new URL("/", origin), 303);
}

// Flow redirects the payer back to urlReturn with a browser POST
// (application/x-www-form-urlencoded, body `token=...`), not a GET.
export async function POST(req: Request) {
  const url = new URL(req.url);
  return handleFlowReturn(req, url.origin);
}
