import { eq, sql } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  buildTierSummary,
  getTiers,
} from "@/lib/loyalty";
import {
  claimOrdersByDiscord,
  getUserLifetimeSpend,
} from "@/lib/reviews";
import type { AccountSummary, TierSummary } from "@/lib/review-types";

export interface SessionUserInput {
  id: string;
  email?: string | null;
  name?: string | null;
  image?: string | null;
}

export type UserRow = typeof users.$inferSelect;

const DISCORD_LOOKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DISCORD_RETRY_INTERVAL_MS = 10 * 60 * 1000;

function cleanText(input: unknown, max: number): string | null {
  if (typeof input !== "string") return null;
  const value = input
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
  return value.length > 0 ? value : null;
}

function normalizeEmail(input: unknown): string | null {
  const value = cleanText(input, 254);
  return value ? value.toLowerCase() : null;
}

interface DiscordAccountRow {
  id: string;
  accountId: string | null;
  hasAccessToken: boolean;
}

async function readDiscordAccount(
  authUserId: string
): Promise<DiscordAccountRow | null> {
  try {
    const db = getDb();
    const result = await db.execute(sql`
      select id, "accountId", ("accessToken" is not null) as "hasAccessToken"
      from neon_auth.account
      where "userId" = ${authUserId}::uuid and "providerId" = 'discord'
      limit 1
    `);
    const rows = (result as unknown as { rows?: DiscordAccountRow[] }).rows;
    return rows?.[0] ?? null;
  } catch (err) {
    console.error(
      "Could not read linked Discord account",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

interface LinkedProviderRow {
  providerId: string;
}

async function readLinkedProviders(
  authUserId: string
): Promise<Set<string>> {
  try {
    const db = getDb();
    const result = await db.execute(sql`
      select distinct "providerId"
      from neon_auth.account
      where "userId" = ${authUserId}::uuid
    `);
    const rows = (result as unknown as { rows?: LinkedProviderRow[] }).rows;
    return new Set(
      (rows ?? [])
        .map((row) => row.providerId)
        .filter((provider): provider is string => typeof provider === "string")
    );
  } catch (err) {
    console.error(
      "Could not read linked sign-in providers",
      err instanceof Error ? err.message : err
    );
    return new Set();
  }
}

/**
 * OAuth tokens in `neon_auth.account` are encrypted at rest by Neon Auth, so
 * they cannot be used directly. `auth.getAccessToken` asks the auth server to
 * decrypt (and refresh if needed) the token for the current session.
 */
async function getDiscordAccessToken(
  account: DiscordAccountRow
): Promise<string | null> {
  if (!account.hasAccessToken) return null;
  try {
    const result = await auth.getAccessToken({ accountId: account.id });
    if (result?.error && result.error.code !== "feature_not_supported") {
      console.error(
        "Neon Auth refused to share Discord access token",
        result.error.status,
        result.error.code ?? result.error.message
      );
    }
    const token = result?.data?.accessToken;
    return typeof token === "string" && token.length > 0 ? token : null;
  } catch (err) {
    console.error(
      "Could not obtain Discord access token",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

interface DiscordProfile {
  id: string | null;
  username: string;
}

async function fetchDiscordProfile(
  accessToken: string
): Promise<DiscordProfile | null> {
  try {
    const res = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error("Discord profile request failed", res.status);
      return null;
    }
    const data = (await res.json()) as {
      id?: unknown;
      username?: unknown;
    };
    if (typeof data.username !== "string" || !data.username.trim()) {
      return null;
    }
    return {
      id: typeof data.id === "string" ? data.id : null,
      username: data.username.trim().slice(0, 64),
    };
  } catch (err) {
    console.error(
      "Discord profile request threw",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function syncDiscordIdentity(row: UserRow): Promise<UserRow> {
  const now = new Date();
  const account = await readDiscordAccount(row.authUserId);

  let username = row.discordUsername;
  let discordId = row.discordId;

  if (account) {
    discordId = account.accountId ?? discordId;
    const accessToken = await getDiscordAccessToken(account);
    if (accessToken) {
      const profile = await fetchDiscordProfile(accessToken);
      if (profile) {
        username = profile.username;
        discordId = profile.id ?? discordId;
      }
    }
  }

  // If Discord is linked but the username could not be fetched yet (for
  // example from a Server Component request without an Origin header), leave
  // the timestamp empty so the next API request retries immediately.
  const needsRetry = Boolean(account && !username);
  const [updated] = await getDb()
    .update(users)
    .set({
      discordUsername: username,
      discordId,
      discordSyncedAt: needsRetry ? null : now,
      updatedAt: now,
    })
    .where(eq(users.id, row.id))
    .returning();

  return updated ?? row;
}

/**
 * Creates or refreshes the application user row for a Neon Auth user and
 * opportunistically syncs their verified Discord username (used to link
 * historical guest orders). Never exposes auth tokens.
 */
export async function syncAccountUser(
  authUser: SessionUserInput
): Promise<UserRow> {
  const db = getDb();
  const now = new Date();
  const email = normalizeEmail(authUser.email);
  const name = cleanText(authUser.name, 120);
  const image = cleanText(authUser.image, 500);

  const [base] = await db
    .insert(users)
    .values({
      authUserId: authUser.id,
      email,
      name,
      image,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: users.authUserId,
      set: {
        email,
        name,
        image,
        updatedAt: now,
      },
    })
    .returning();

  if (!base) {
    throw new Error("Could not persist account profile.");
  }

  const lastSync = base.discordSyncedAt?.getTime() ?? 0;
  // Retry frequently until the verified Discord username is fetched, then
  // refresh once a day (the profile rarely changes).
  const interval = base.discordUsername
    ? DISCORD_LOOKUP_INTERVAL_MS
    : DISCORD_RETRY_INTERVAL_MS;
  const row =
    now.getTime() - lastSync < interval
      ? base
      : await syncDiscordIdentity(base);

  // Always claim any still-unlinked guest orders placed with the verified
  // Discord username (for example a guest order created after sign-up).
  if (row.discordUsername) {
    try {
      await claimOrdersByDiscord(row.id, [row.discordUsername]);
    } catch (err) {
      console.error(
        "Could not link orders to Discord identity",
        err instanceof Error ? err.message : err
      );
    }
  }

  return row;
}

export function userRowToAccountUser(
  row: UserRow,
  linkedProviders: Iterable<string> = []
): AccountSummary["user"] {
  const providers = new Set(linkedProviders);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image,
    discordUsername: row.discordUsername,
    discordId: row.discordId,
    username: row.username,
    rankingAnonymous: row.rankingAnonymous,
    rankingHidden: row.rankingHidden,
    discordLinked:
      providers.has("discord") || Boolean(row.discordId || row.discordUsername),
    googleLinked: providers.has("google"),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getTierSummaryForUser(
  userId: string
): Promise<TierSummary> {
  const [lifetimeGP, tiers] = await Promise.all([
    getUserLifetimeSpend(userId),
    getTiers(),
  ]);
  return buildTierSummary(lifetimeGP, tiers);
}

export async function getAccountSummary(
  authUser: SessionUserInput
): Promise<{ account: AccountSummary; userRow: UserRow }> {
  const userRow = await syncAccountUser(authUser);
  const [lifetimeGP, tiers, linkedProviders] = await Promise.all([
    getUserLifetimeSpend(userRow.id),
    getTiers(),
    readLinkedProviders(userRow.authUserId),
  ]);
  const tier = buildTierSummary(lifetimeGP, tiers);
  return {
    userRow,
    account: {
      user: userRowToAccountUser(userRow, linkedProviders),
      tier,
      tiers,
    },
  };
}
