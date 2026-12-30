import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { addOrderImage, isValidOrderId, readOrder } from "@/lib/reviews";
import { putFile } from "@/lib/storage";
import type { OrderImage } from "@/lib/review-types";

const MAX_IMAGES = 6;
const MAX_BYTES = 4 * 1024 * 1024;

const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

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

  const order = await readOrder(id);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }
  if (order.status !== "completed") {
    return NextResponse.json(
      { ok: false, error: "Mark the order as completed before uploading photos." },
      { status: 409 }
    );
  }
  if (order.images.length >= MAX_IMAGES) {
    return NextResponse.json(
      { ok: false, error: `Maximum ${MAX_IMAGES} photos per order.` },
      { status: 400 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid form data." }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ ok: false, error: "Missing image file." }, { status: 400 });
  }
  if (!ALLOWED[file.type]) {
    return NextResponse.json(
      { ok: false, error: "Only JPG, PNG, WEBP or GIF images are allowed." },
      { status: 400 }
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Image is too large (max 4 MB)." },
      { status: 413 }
    );
  }

  const imageId = randomUUID();
  const ext = ALLOWED[file.type];
  const pathname = `orders/${id}/media/${imageId}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    await putFile(pathname, bytes, file.type);
  } catch (err) {
    console.error("Image upload failed", id, err);
    return NextResponse.json(
      { ok: false, error: "Could not save the photo. Please try again." },
      { status: 500 }
    );
  }

  const alt =
    file.name
      .replace(/[^\w .-]/g, "")
      .trim()
      .slice(0, 80) || "Completed order photo";

  const image: OrderImage = {
    id: imageId,
    pathname,
    contentType: file.type,
    size: file.size,
    alt,
    uploadedAt: new Date().toISOString(),
  };

  const updated = await addOrderImage(id, image);
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "Could not attach the photo to the order." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, image });
}
