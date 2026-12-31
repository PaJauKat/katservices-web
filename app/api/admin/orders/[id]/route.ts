import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { deleteOrder, isValidOrderId, readOrder } from "@/lib/reviews";
import { deleteFile } from "@/lib/storage";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid order id." },
      { status: 400 }
    );
  }

  const order = await readOrder(id);
  if (!order) {
    return NextResponse.json(
      { ok: false, error: "Order not found." },
      { status: 404 }
    );
  }

  const deleted = await deleteOrder(id);
  if (!deleted) {
    return NextResponse.json(
      { ok: false, error: "Order not found." },
      { status: 404 }
    );
  }

  // Best-effort cleanup of the private photos stored in Vercel Blob.
  await Promise.all(order.images.map((image) => deleteFile(image.pathname)));

  return NextResponse.json({ ok: true });
}
