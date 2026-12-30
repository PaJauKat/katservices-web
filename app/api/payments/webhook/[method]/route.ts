import { NextResponse } from "next/server";
import { isValidOrderId, setOrderPaymentStatus } from "@/lib/reviews";
import {
  getFlowPaymentStatus,
  getMercadoPagoPayment,
} from "@/lib/payment-gateways";

async function markPaid(orderId: string | null | undefined): Promise<boolean> {
  if (!orderId || !isValidOrderId(orderId)) return false;
  await setOrderPaymentStatus(orderId, "paid");
  return true;
}

export async function GET() {
  return NextResponse.json({ ok: true });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ method: string }> }
) {
  const { method } = await params;

  if (method === "mercadopago") {
    const url = new URL(req.url);
    let body: Record<string, unknown> | null = null;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      /* some notifications arrive only as query params */
    }
    const data = (body?.data ?? {}) as Record<string, unknown>;
    const type = String(
      body?.type ??
        body?.topic ??
        url.searchParams.get("type") ??
        url.searchParams.get("topic") ??
        ""
    );
    const rawId =
      data.id ??
      body?.resource ??
      url.searchParams.get("data.id") ??
      url.searchParams.get("id");
    const paymentId =
      typeof rawId === "string" || typeof rawId === "number"
        ? String(rawId)
        : "";
    if ((!type || type === "payment") && paymentId) {
      const payment = await getMercadoPagoPayment(paymentId);
      if (payment && payment.status === "approved") {
        await markPaid(payment.externalReference);
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (method === "flow") {
    let token = "";
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await req.json().catch(() => ({}))) as {
        token?: unknown;
      };
      if (typeof body.token === "string") token = body.token;
    } else {
      const form = await req.formData().catch(() => null);
      const value = form?.get("token");
      if (typeof value === "string") token = value;
    }
    if (!token) {
      token = new URL(req.url).searchParams.get("token") ?? "";
    }
    if (token) {
      const status = await getFlowPaymentStatus(token);
      if (status && status.status === 2) {
        await markPaid(status.commerceOrder);
      }
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false }, { status: 404 });
}
