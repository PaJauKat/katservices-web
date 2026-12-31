import { NextResponse } from "next/server";
import { cancelOrderForCustomer } from "@/lib/order-actions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const limit = checkRateLimit(
    `order-cancel:${getClientIp(req)}`,
    30,
    10 * 60 * 1000
  );
  if (!limit.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many attempts. Please wait a moment and try again.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const { id } = await params;
  const result = await cancelOrderForCustomer(id);
  return NextResponse.json(result.body, { status: result.status });
}
