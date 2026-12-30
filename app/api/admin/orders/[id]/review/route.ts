import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  deleteReview,
  isValidOrderId,
  readOrder,
  updateReview,
  type ReviewUpdateInput,
} from "@/lib/reviews";
import type { ReviewStatus } from "@/lib/review-types";

const ALLOWED: ReviewStatus[] = ["pending", "approved", "hidden"];

function cleanText(input: string, max: number): string {
  return input
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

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

  let body: Record<string, unknown>;
  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid body." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body." }, { status: 400 });
  }

  const order = await readOrder(id);
  if (!order || !order.review) {
    return NextResponse.json(
      { ok: false, error: "Order or review not found." },
      { status: 404 }
    );
  }

  const wantsEdit =
    body.rating !== undefined ||
    body.feedback !== undefined ||
    body.displayName !== undefined ||
    body.anonymous !== undefined;
  const patch: ReviewUpdateInput = {};

  if (body.status !== undefined) {
    if (
      typeof body.status !== "string" ||
      !ALLOWED.includes(body.status as ReviewStatus)
    ) {
      return NextResponse.json({ ok: false, error: "Invalid status." }, { status: 400 });
    }
    patch.status = body.status as ReviewStatus;
  }

  if (wantsEdit) {
    const current = order.review;
    let rating = current.rating;
    if (body.rating !== undefined) {
      const parsed = Number(body.rating);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        return NextResponse.json(
          { ok: false, error: "Rating must be an integer from 1 to 5." },
          { status: 400 }
        );
      }
      rating = parsed;
    }

    let feedback = current.feedback;
    if (body.feedback !== undefined) {
      if (typeof body.feedback !== "string") {
        return NextResponse.json({ ok: false, error: "Invalid feedback." }, { status: 400 });
      }
      feedback = cleanText(body.feedback, 1000);
      if (feedback.length < 5) {
        return NextResponse.json(
          { ok: false, error: "Feedback must be at least 5 characters." },
          { status: 400 }
        );
      }
    }

    const anonymous =
      body.anonymous !== undefined ? Boolean(body.anonymous) : current.anonymous;
    let displayName = current.displayName;
    if (body.displayName !== undefined) {
      if (typeof body.displayName !== "string") {
        return NextResponse.json({ ok: false, error: "Invalid display name." }, { status: 400 });
      }
      displayName = cleanText(body.displayName, 24).replace(/\s+/g, " ") || null;
    }
    if (!anonymous && (!displayName || displayName.length < 2)) {
      return NextResponse.json(
        { ok: false, error: "Display name must be at least 2 characters." },
        { status: 400 }
      );
    }

    patch.rating = rating;
    patch.feedback = feedback;
    patch.anonymous = anonymous;
    patch.displayName = anonymous ? null : displayName;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: "Nothing to update." }, { status: 400 });
  }

  const updated = await updateReview(id, patch);
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "Order or review not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, order: updated });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { id } = await params;
  if (!isValidOrderId(id)) {
    return NextResponse.json({ ok: false, error: "Invalid order id." }, { status: 400 });
  }

  const deleted = await deleteReview(id);
  if (!deleted) {
    return NextResponse.json(
      { ok: false, error: "Review not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
