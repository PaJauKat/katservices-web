import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { isValidOrderId, readOrder, setOrderPaymentStatus } from "@/lib/reviews";
import { isPaymentStatus } from "@/lib/payment-types";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json({ ok: false, error: "Invalid order id." }, { status: 400 });
  }

  let status: unknown;
  try {
    const body = (await req.json()) as { status?: unknown };
    status = body?.status;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body." }, { status: 400 });
  }

  if (!isPaymentStatus(status)) {
    return NextResponse.json({ ok: false, error: "Invalid payment status." }, { status: 400 });
  }

  const existing = await readOrder(id);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }
  if (existing.status === "cancelled") {
    return NextResponse.json(
      { ok: false, error: "Cancelled orders can't change payment status." },
      { status: 409 }
    );
  }

  const order = await setOrderPaymentStatus(id, status);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, order });
}
