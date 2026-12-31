import { NextResponse } from "next/server";
import { startOrderPayment } from "@/lib/order-actions";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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
  const result = await startOrderPayment(id, paymentMethod, origin, {
    requireOwner: true,
  });
  return NextResponse.json(result.body, { status: result.status });
}
