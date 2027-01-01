import { createHash } from "node:crypto";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { orders, users } from "@/lib/db/schema";
import { getTiers, resolveTier } from "@/lib/loyalty";
import type { LoyaltyTier } from "@/lib/review-types";

export interface PublicRankingEntry {
  rank: number;
  userId: string;
  displayName: string;
  anonymous: boolean;
  totalGP: number;
  ordersCount: number;
  tier: LoyaltyTier;
}

export interface PublicRanking {
  entries: PublicRankingEntry[];
  totalGP: number;
  rankedPlayers: number;
}

export interface RankingProgress {
  rank: number;
  totalRanked: number;
}

export const RANKING_USERNAME_MIN = 3;
export const RANKING_USERNAME_MAX = 20;

const ALIAS_ADJECTIVES = [
  "Mochi",
  "Cloud",
  "Starry",
  "Sakura",
  "Honey",
  "Peach",
  "Velvet",
  "Lunar",
  "Sunny",
  "Sugar",
  "Magical",
  "Sleepy",
  "Lucky",
  "Cocoa",
  "Cosmic",
  "Pastel",
  "Sparkly",
  "Fluffy",
  "Boba",
  "Minty",
  "Berry",
  "Dreamy",
  "Cozy",
  "Shiny",
] as const;

const ALIAS_ANIMALS = [
  "Kitten",
  "Fox",
  "Bunny",
  "Panda",
  "Shiba",
  "Owl",
  "Dragon",
  "Axolotl",
  "Penguin",
  "Raccoon",
  "Hamster",
  "Phoenix",
  "Tanuki",
  "Koala",
  "Seal",
  "Corgi",
  "Squirrel",
  "Fawn",
  "Moth",
  "Otter",
  "Duckling",
  "Ferret",
  "Chinchilla",
  "Red Panda",
] as const;

const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "anonymous",
  "anonimo",
  "anon",
  "katservices",
  "kat",
  "katarina",
  "support",
  "mod",
  "moderator",
  "owner",
  "staff",
]);

/**
 * Stable, cute codename derived from the account UUID. It never reveals the
 * user's email, Discord name or RuneScape name, and stays the same across
 * ranking updates so anonymous players can still follow their position.
 */
export function getRankingAlias(userId: string): string {
  const digest = createHash("sha256").update(`kat-ranking:${userId}`).digest();
  const adjective = ALIAS_ADJECTIVES[digest[0]! % ALIAS_ADJECTIVES.length]!;
  const animal = ALIAS_ANIMALS[digest[1]! % ALIAS_ANIMALS.length]!;
  const code = (digest.readUInt32BE(2) % 9000) + 1000;
  return `${adjective} ${animal} #${code}`;
}

export function resolveRankingName(input: {
  userId: string;
  username: string | null;
  rankingAnonymous: boolean;
}): { displayName: string; anonymous: boolean } {
  if (!input.rankingAnonymous && input.username) {
    return { displayName: input.username, anonymous: false };
  }
  return { displayName: getRankingAlias(input.userId), anonymous: true };
}

export type UsernameValidation =
  | { ok: true; username: string | null }
  | { ok: false; error: string };

export function validateRankingUsername(input: unknown): UsernameValidation {
  if (input === null || input === undefined) {
    return { ok: true, username: null };
  }
  if (typeof input !== "string") {
    return { ok: false, error: "Username must be text." };
  }
  const username = input.replace(/\s+/g, " ").trim();
  if (username.length === 0) {
    return { ok: true, username: null };
  }
  if (
    username.length < RANKING_USERNAME_MIN ||
    username.length > RANKING_USERNAME_MAX
  ) {
    return {
      ok: false,
      error: `Username must be ${RANKING_USERNAME_MIN}–${RANKING_USERNAME_MAX} characters long.`,
    };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*[A-Za-z0-9]$/.test(username)) {
    return {
      ok: false,
      error:
        "Use only letters, numbers, spaces, _ or -, starting and ending with a letter or number.",
    };
  }
  if (RESERVED_USERNAMES.has(username.toLowerCase())) {
    return { ok: false, error: "That username is reserved. Please pick another." };
  }
  return { ok: true, username };
}

/**
 * Public ranking: only accounts with completed orders and positive GP spend.
 * Guest orders are not tied to an account and are therefore not listed.
 */
export async function listPublicRanking(): Promise<PublicRanking> {
  const db = getDb();
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      rankingAnonymous: users.rankingAnonymous,
      totalGp: sql<string>`coalesce(sum(${orders.totalGp}), 0)::text`,
      ordersCount: sql<string>`count(${orders.id})::text`,
    })
    .from(users)
    .innerJoin(
      orders,
      and(eq(orders.userId, users.id), eq(orders.status, "completed"))
    )
    .where(eq(users.rankingHidden, false))
    .groupBy(users.id, users.username, users.rankingAnonymous)
    .having(sql`sum(${orders.totalGp}) > 0`)
    .orderBy(desc(sql`sum(${orders.totalGp})`), asc(users.id));

  if (rows.length === 0) {
    return { entries: [], totalGP: 0, rankedPlayers: 0 };
  }

  const tiers = await getTiers();
  let previousTotal: number | null = null;
  let previousRank = 0;
  let platformTotal = 0;

  const entries = rows.map((row, index): PublicRankingEntry => {
    const totalGP = Number(row.totalGp);
    const rank = previousTotal === totalGP ? previousRank : index + 1;
    previousTotal = totalGP;
    previousRank = rank;
    platformTotal += totalGP;

    const { displayName, anonymous } = resolveRankingName({
      userId: row.id,
      username: row.username,
      rankingAnonymous: row.rankingAnonymous,
    });

    return {
      rank,
      userId: row.id,
      displayName,
      anonymous,
      totalGP,
      ordersCount: Number(row.ordersCount),
      tier: resolveTier(totalGP, tiers),
    };
  });

  return {
    entries,
    totalGP: platformTotal,
    rankedPlayers: entries.length,
  };
}

/**
 * Returns the account's current position in the public ranking, or null when
 * the account has no completed spend (and is therefore not listed yet).
 */
export async function getRankingProgress(
  userId: string,
  lifetimeGP: number
): Promise<RankingProgress | null> {
  if (!Number.isFinite(lifetimeGP) || lifetimeGP <= 0) return null;
  const db = getDb();
  const result = await db.execute(sql`
    with ranked as (
      select ${orders.userId} as user_id, sum(${orders.totalGp}) as total
      from ${orders}
      where ${orders.status} = 'completed'
        and ${orders.userId} is not null
        and ${orders.userId} in (
          select ${users.id} from ${users} where ${users.rankingHidden} = false
        )
      group by ${orders.userId}
      having sum(${orders.totalGp}) > 0
    )
    select
      (select count(*)::int from ranked) as "totalRanked",
      (select count(*)::int from ranked where total > ${lifetimeGP}) as ahead,
      exists(select 1 from ranked where user_id = ${userId}) as listed
  `);
  const rows = (
    result as unknown as {
      rows?: { totalRanked?: number; ahead?: number; listed?: boolean }[];
    }
  ).rows;
  const row = rows?.[0];
  if (!row?.listed) return null;
  const totalRanked = Number(row.totalRanked ?? 0);
  const ahead = Number(row.ahead ?? 0);
  if (totalRanked === 0) return null;
  return { rank: ahead + 1, totalRanked };
}

export async function getRankingUserIdForAuthUser(
  authUserId: string
): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.authUserId, authUserId))
    .limit(1);
  return row?.id ?? null;
}

export interface RankingProfileUpdateInput {
  username?: unknown;
  rankingAnonymous?: unknown;
}

export type UpdateRankingProfileResult =
  | {
      ok: true;
      username: string | null;
      rankingAnonymous: boolean;
      rankingAlias: string;
      rankingName: string;
    }
  | { ok: false; status: number; error: string };

export async function updateUserRankingProfile(
  userId: string,
  patch: RankingProfileUpdateInput
): Promise<UpdateRankingProfileResult> {
  const db = getDb();
  const [current] = await db
    .select({
      id: users.id,
      username: users.username,
      rankingAnonymous: users.rankingAnonymous,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!current) {
    return { ok: false, status: 404, error: "Account not found." };
  }

  if (
    patch.rankingAnonymous !== undefined &&
    typeof patch.rankingAnonymous !== "boolean"
  ) {
    return { ok: false, status: 400, error: "Invalid ranking privacy option." };
  }
  const rankingAnonymous =
    typeof patch.rankingAnonymous === "boolean"
      ? patch.rankingAnonymous
      : current.rankingAnonymous;

  let nextUsername = current.username;
  if (patch.username !== undefined) {
    const parsed = validateRankingUsername(patch.username);
    if (!parsed.ok) {
      return { ok: false, status: 400, error: parsed.error };
    }
    nextUsername = parsed.username;
  }

  if (!rankingAnonymous && !nextUsername) {
    return {
      ok: false,
      status: 400,
      error:
        "Choose a username first if you want your name to appear on the public ranking.",
    };
  }

  if (nextUsername) {
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          ne(users.id, userId),
          sql`lower(${users.username}) = ${nextUsername.toLowerCase()}`
        )
      )
      .limit(1);
    if (taken) {
      return {
        ok: false,
        status: 409,
        error: "That username is already taken. Please pick another one.",
      };
    }
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        username: nextUsername,
        rankingAnonymous,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning({
        username: users.username,
        rankingAnonymous: users.rankingAnonymous,
      });

    if (!updated) {
      return { ok: false, status: 404, error: "Account not found." };
    }

    const rankingAlias = getRankingAlias(userId);
    const { displayName } = resolveRankingName({
      userId,
      username: updated.username,
      rankingAnonymous: updated.rankingAnonymous,
    });
    return {
      ok: true,
      username: updated.username,
      rankingAnonymous: updated.rankingAnonymous,
      rankingAlias,
      rankingName: displayName,
    };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      return {
        ok: false,
        status: 409,
        error: "That username is already taken. Please pick another one.",
      };
    }
    throw err;
  }
}