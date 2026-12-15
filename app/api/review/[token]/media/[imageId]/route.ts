import { NextResponse } from "next/server";
import { getOrderByReviewToken } from "@/lib/reviews";
import { getFile } from "@/lib/storage";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string; imageId: string }> }
) {
  const { token, imageId } = await params;
  const lookup = await getOrderByReviewToken(token);
  if (!lookup) {
    return new NextResponse("Not found", { status: 404 });
  }
  const image = (lookup.order.images || []).find((img) => img.id === imageId);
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
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
