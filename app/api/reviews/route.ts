import { NextResponse } from "next/server";
import { computeReviewStats, listPublicReviews } from "@/lib/reviews";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limitRaw = url.searchParams.get("limit");
  const reviews = await listPublicReviews();
  const stats = computeReviewStats(reviews);

  let limit: number | null = null;
  if (limitRaw) {
    const parsed = Number.parseInt(limitRaw, 10);
    if (Number.isFinite(parsed)) limit = Math.min(50, Math.max(1, parsed));
  }

  return NextResponse.json(
    {
      ok: true,
      stats,
      reviews: limit ? reviews.slice(0, limit) : reviews,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
