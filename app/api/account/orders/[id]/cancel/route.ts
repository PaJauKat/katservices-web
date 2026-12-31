import { NextResponse } from "next/server";
import { cancelOrderForCustomer } from "@/lib/order-actions";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await cancelOrderForCustomer(id, { requireOwner: true });
  return NextResponse.json(result.body, { status: result.status });
}
