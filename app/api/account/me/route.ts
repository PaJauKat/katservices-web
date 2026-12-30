import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getAccountSummary } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { account } = await getAccountSummary(sessionUser);
    return NextResponse.json(
      { ok: true, account },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error(
      "Failed to load account summary",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: "Could not load account." },
      { status: 500 }
    );
  }
}
