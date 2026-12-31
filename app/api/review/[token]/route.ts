import { NextResponse } from "next/server";
import { addReview, getOrderByReviewToken } from "@/lib/reviews";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`review-submit:${ip}`, 5, 10 * 60 * 1000);
  if (!rl.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many attempts. Please try again in ${rl.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return NextResponse.json(
      { ok: false, error: "Request is too large." },
      { status: 413 }
    );
  }

  const { token } = await params;
  const lookup = await getOrderByReviewToken(token);
  if (!lookup) {
    return NextResponse.json(
      { ok: false, error: "This review link is invalid." },
      { status: 404 }
    );
  }

  const { order, tokenRecord } = lookup;

  if (order.review) {
    return NextResponse.json(
      { ok: false, error: "Feedback has already been submitted for this order." },
      { status: 409 }
    );
  }
  if (order.status !== "completed") {
    return NextResponse.json(
      { ok: false, error: "This order is not ready for feedback yet." },
      { status: 409 }
    );
  }
  if (new Date(tokenRecord.expiresAt).getTime() <= Date.now()) {
    return NextResponse.json(
      { ok: false, error: "This review link has expired." },
      { status: 410 }
    );
  }

  let body: {
    rating?: unknown;
    feedback?: unknown;
    displayName?: unknown;
    anonymous?: unknown;
    website?: unknown;
  };
  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
    }
    body = parsed as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  // Honeypot anti-spam: si viene relleno, ignoramos el envio.
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true });
  }

  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json(
      { ok: false, error: "Please choose a rating from 1 to 5 stars." },
      { status: 400 }
    );
  }

  const feedback = cleanText(body.feedback, 1000);
  if (feedback.length < 5) {
    return NextResponse.json(
      { ok: false, error: "Please write at least 5 characters of feedback." },
      { status: 400 }
    );
  }

  const anonymous = Boolean(body.anonymous);
  const displayName = cleanText(body.displayName, 24).replace(/\s+/g, " ");
  if (!anonymous && displayName.length < 2) {
    return NextResponse.json(
      { ok: false, error: "Enter a display name (2+ characters) or choose Anonymous." },
      { status: 400 }
    );
  }

  try {
    await addReview(order.id, {
      rating,
      feedback,
      displayName: anonymous ? null : displayName,
      anonymous,
    });
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } } | null)?.code ??
      (err as { cause?: { code?: string } } | null)?.cause?.code;
    if (code === "23505") {
      return NextResponse.json(
        {
          ok: false,
          error: "Feedback has already been submitted for this order.",
        },
        { status: 409 }
      );
    }
    console.error("Failed to save review", order.id, err);
    return NextResponse.json(
      { ok: false, error: "Could not save your feedback. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
