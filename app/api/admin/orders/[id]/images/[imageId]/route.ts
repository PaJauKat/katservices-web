import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { deleteOrderImage, isValidOrderId, readOrder } from "@/lib/reviews";
import { deleteFile } from "@/lib/storage";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; imageId: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id, imageId } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json({ ok: false, error: "Invalid order id." }, { status: 400 });
  }

  const order = await readOrder(id);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }

  const image = order.images.find((img) => img.id === imageId);
  if (!image) {
    return NextResponse.json({ ok: false, error: "Image not found." }, { status: 404 });
  }

  const deleted = await deleteOrderImage(id, imageId);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Image not found." }, { status: 404 });
  }
  await deleteFile(image.pathname);

  return NextResponse.json({ ok: true });
}
