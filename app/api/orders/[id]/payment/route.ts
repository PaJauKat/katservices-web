import { NextResponse } from "next/server";
import { startOrderPayment } from "@/lib/order-actions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const limit = checkRateLimit(
    `order-payment:${getClientIp(req)}`,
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
  let paymentMethod: unknown;
  try {
    const body = (await req.json()) as { paymentMethod?: unknown };
    paymentMethod = body?.paymentMethod;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid body." },
      { status: 400 }
    );
  }

  const origin =
    (process.env.APP_URL ?? "").trim().replace(/\/+$/, "") ||
    new URL(req.url).origin;
  const result = await startOrderPayment(id, paymentMethod, origin);
  return NextResponse.json(result.body, { status: result.status });
}
