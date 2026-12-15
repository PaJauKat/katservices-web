import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { completeOrder, isValidOrderId } from "@/lib/reviews";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json({ ok: false, error: "Invalid order id." }, { status: 400 });
  }

  let regenerate = false;
  try {
    const body = (await req.json()) as { regenerate?: unknown };
    regenerate = Boolean(body?.regenerate);
  } catch {
    /* sin body */
  }

  const order = await completeOrder(id, regenerate);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, order });
}
