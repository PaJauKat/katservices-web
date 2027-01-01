import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { updateUserRankingProfile } from "@/lib/ranking";
import { checkRateLimit } from "@/lib/rate-limit";
import { syncAccountUser } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rl = checkRateLimit(`account-profile:${sessionUser.id}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many attempts. Please try again in ${rl.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  let body: { username?: unknown; rankingAnonymous?: unknown };
  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return NextResponse.json(
        { ok: false, error: "Invalid request." },
        { status: 400 }
      );
    }
    body = parsed as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request." },
      { status: 400 }
    );
  }

  try {
    const userRow = await syncAccountUser(sessionUser);
    const result = await updateUserRankingProfile(userRow.id, {
      username: body.username,
      rankingAnonymous: body.rankingAnonymous,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        username: result.username,
        rankingAnonymous: result.rankingAnonymous,
        rankingAlias: result.rankingAlias,
        rankingName: result.rankingName,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error(
      "Failed to update ranking profile",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: "Could not save your ranking profile." },
      { status: 500 }
    );
  }
}