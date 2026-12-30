import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { loyaltyTiers } from "@/lib/db/schema";

function cleanText(input: string, max: number): string {
  return input
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const { key } = await params;
  if (!key || key.length > 40) {
    return NextResponse.json({ ok: false, error: "Invalid tier key." }, { status: 400 });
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

  const set: Partial<typeof loyaltyTiers.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (body.name !== undefined) {
    if (typeof body.name !== "string") {
      return NextResponse.json({ ok: false, error: "Invalid tier name." }, { status: 400 });
    }
    const name = cleanText(body.name, 40);
    if (name.length < 2) {
      return NextResponse.json(
        { ok: false, error: "Tier name must be at least 2 characters." },
        { status: 400 }
      );
    }
    set.name = name;
  }

  if (body.minLifetimeGP !== undefined) {
    const min = Number(body.minLifetimeGP);
    if (!Number.isFinite(min) || !Number.isInteger(min) || min < 0 || min > 1e15) {
      return NextResponse.json(
        { ok: false, error: "Minimum lifetime GP must be a non-negative integer." },
        { status: 400 }
      );
    }
    set.minLifetimeGp = min;
  }

  if (body.discountBps !== undefined) {
    const bps = Number(body.discountBps);
    if (!Number.isFinite(bps) || !Number.isInteger(bps) || bps < 0 || bps > 9000) {
      return NextResponse.json(
        { ok: false, error: "Discount must be between 0% and 90%." },
        { status: 400 }
      );
    }
    set.discountBps = bps;
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      return NextResponse.json({ ok: false, error: "Invalid description." }, { status: 400 });
    }
    const description =
      body.description === null ? null : cleanText(body.description, 200) || null;
    set.description = description;
  }

  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") {
      return NextResponse.json({ ok: false, error: "Invalid active flag." }, { status: 400 });
    }
    set.active = body.active;
  }

  if (Object.keys(set).length <= 1) {
    return NextResponse.json({ ok: false, error: "Nothing to update." }, { status: 400 });
  }

  const db = getDb();
  const updated = await db
    .update(loyaltyTiers)
    .set(set)
    .where(eq(loyaltyTiers.key, key))
    .returning();
  if (updated.length === 0) {
    return NextResponse.json({ ok: false, error: "Tier not found." }, { status: 404 });
  }

  const row = updated[0];
  return NextResponse.json({
    ok: true,
    tier: {
      key: row.key,
      name: row.name,
      minLifetimeGp: Number(row.minLifetimeGp),
      discountBps: row.discountBps,
      color: row.color,
      description: row.description,
      sortOrder: row.sortOrder,
      active: row.active,
    },
  });
}
