import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { isValidOrderId, readOrder } from "@/lib/reviews";
import { getFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ orderId: string; imageId: string }> }
) {
  const { orderId, imageId } = await params;
  if (!isValidOrderId(orderId)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const order = await readOrder(orderId);
  if (!order) {
    return new NextResponse("Not found", { status: 404 });
  }

  const isPublic = order.review?.status === "approved";
  if (!isPublic) {
    const admin = await isAdmin();
    if (!admin) return new NextResponse("Not found", { status: 404 });
  }

  const image = (order.images || []).find((img) => img.id === imageId);
  if (!image) {
    return new NextResponse("Not found", { status: 404 });
  }
  const file = await getFile(image.pathname);
  if (!file) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(file.body as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Cache-Control": isPublic
        ? "public, max-age=3600"
        : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
