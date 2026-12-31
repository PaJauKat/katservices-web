import { asc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { loyaltyTiers } from "@/lib/db/schema";
import type { LoyaltyTier, TierSummary } from "@/lib/review-types";

/**
 * Defaults used if the `loyalty_tiers` table is empty (e.g. fresh local DB
 * before migrations). The migration seeds the same values.
 */
export const DEFAULT_TIERS: LoyaltyTier[] = [
  {
    key: "adventurer",
    name: "Adventurer",
    minLifetimeGp: 0,
    discountBps: 0,
    color: "#94a3b8",
    description: "Every KatServices customer starts here.",
    sortOrder: 0,
    active: true,
  },
  {
    key: "veteran",
    name: "Veteran",
    minLifetimeGp: 250_000_000,
    discountBps: 500,
    color: "#c084fc",
    description: "5% off every order after 250M GP completed.",
    sortOrder: 1,
    active: true,
  },
  {
    key: "elite",
    name: "Elite",
    minLifetimeGp: 1_000_000_000,
    discountBps: 1000,
    color: "#60a5fa",
    description: "10% off every order after 1B GP completed.",
    sortOrder: 2,
    active: true,
  },
  {
    key: "master",
    name: "Master",
    minLifetimeGp: 3_000_000_000,
    discountBps: 1500,
    color: "#ffd166",
    description: "15% off every order after 3B GP completed.",
    sortOrder: 3,
    active: true,
  },
  {
    key: "legend",
    name: "Legend",
    minLifetimeGp: 10_000_000_000,
    discountBps: 2000,
    color: "#ff2a55",
    description: "20% off every order after 10B GP completed.",
    sortOrder: 4,
    active: true,
  },
];

export function toLoyaltyTier(row: {
  key: string;
  name: string;
  minLifetimeGp: number;
  discountBps: number;
  color: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
}): LoyaltyTier {
  return {
    key: row.key,
    name: row.name,
    minLifetimeGp: Number(row.minLifetimeGp),
    discountBps: row.discountBps,
    color: row.color,
    description: row.description,
    sortOrder: row.sortOrder,
    active: row.active,
  };
}

export function sortTiers(tiers: LoyaltyTier[]): LoyaltyTier[] {
  return [...tiers].sort((a, b) => {
    if (a.minLifetimeGp !== b.minLifetimeGp) {
      return a.minLifetimeGp - b.minLifetimeGp;
    }
    return a.sortOrder - b.sortOrder;
  });
}

export async function getTiers(): Promise<LoyaltyTier[]> {
  const rows = await getDb()
    .select()
    .from(loyaltyTiers)
    .orderBy(asc(loyaltyTiers.minLifetimeGp), asc(loyaltyTiers.sortOrder));
  if (rows.length === 0) return DEFAULT_TIERS;
  return sortTiers(rows.map(toLoyaltyTier));
}

export function resolveTier(
  lifetimeGP: number,
  tiers: LoyaltyTier[]
): LoyaltyTier {
  const active = sortTiers(tiers.filter((t) => t.active));
  const spend = Math.max(0, lifetimeGP);
  let current: LoyaltyTier | null = null;
  for (const tier of active) {
    if (tier.minLifetimeGp <= spend) current = tier;
  }
  if (current) return current;

  const fallback =
    active.find((t) => t.minLifetimeGp === 0) ??
    ({
      key: "member",
      name: "Member",
      minLifetimeGp: 0,
      discountBps: 0,
      color: "#94a3b8",
      description: null,
      sortOrder: 0,
      active: true,
    } satisfies LoyaltyTier);
  return fallback;
}

export function buildTierSummary(
  lifetimeGP: number,
  tiers: LoyaltyTier[]
): TierSummary {
  const spend = Math.max(0, Math.floor(lifetimeGP));
  const active = sortTiers(tiers.filter((t) => t.active));
  const current = resolveTier(spend, active);

  const next =
    active.find(
      (t) =>
        t.minLifetimeGp > spend && t.minLifetimeGp > current.minLifetimeGp
    ) ?? null;

  let progressPercent = 100;
  let gpToNext = 0;
  if (next) {
    const baseline = Math.min(current.minLifetimeGp, spend);
    const span = Math.max(1, next.minLifetimeGp - baseline);
    const done = Math.max(0, spend - baseline);
    progressPercent = Math.min(100, Math.max(0, Math.round((done / span) * 100)));
    gpToNext = Math.max(0, next.minLifetimeGp - spend);
  }

  return {
    lifetimeGP: spend,
    current,
    next,
    progressPercent,
    gpToNext,
    discountPercent: current.discountBps / 100,
  };
}

export function computeDiscount(
  subtotalGP: number,
  discountBps: number
): { discountGP: number; totalGP: number; discountBps: number } {
  const subtotal = Math.max(0, Math.floor(subtotalGP));
  const bps = Math.min(9000, Math.max(0, Math.floor(discountBps)));
  const discountGP = Math.min(
    subtotal,
    Math.floor((subtotal * bps) / 10_000)
  );
  return {
    discountGP,
    totalGP: subtotal - discountGP,
    discountBps: bps,
  };
}
