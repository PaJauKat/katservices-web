import { NextResponse } from "next/server";
import { getPaymentMethods } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ok: true, methods: getPaymentMethods() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
