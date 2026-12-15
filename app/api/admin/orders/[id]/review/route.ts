import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { isValidOrderId, setReviewStatus } from "@/lib/reviews";
import type { ReviewStatus } from "@/lib/review-types";

const ALLOWED: ReviewStatus[] = ["pending", "approved", "hidden"];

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

  let status: ReviewStatus = "pending";
  try {
    const body = (await req.json()) as { status?: unknown };
    if (typeof body.status === "string" && ALLOWED.includes(body.status as ReviewStatus)) {
      status = body.status as ReviewStatus;
    } else {
      return NextResponse.json({ ok: false, error: "Invalid status." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body." }, { status: 400 });
  }

  const order = await setReviewStatus(id, status);
  if (!order) {
    return NextResponse.json(
      { ok: false, error: "Order or review not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, order });
}
