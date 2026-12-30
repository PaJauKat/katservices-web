import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  orderImages,
  orderItems,
  orders,
  reviews,
} from "../lib/db/schema";
import { loadLocalEnv } from "./load-env";

/**
 * Idempotent migration of legacy Vercel Blob JSON records into Postgres.
 *
 * Reads:
 *   orders/{KAT-XXXXXX}.json
 *   review-tokens/{sha256}.json
 *
 * Photos stay in Vercel Blob; only their metadata is copied to order_images.
 * Existing orders in Postgres are skipped, so the script can be re-run safely.
 *
 * Usage:
 *   npm run db:migrate-blobs
 *   npm run db:migrate-blobs -- --dry-run
 */

interface LegacyOrderItem {
  name?: unknown;
  meta?: unknown;
  qty?: unknown;
  lineGP?: unknown;
}

interface LegacyOrderImage {
  id?: unknown;
  pathname?: unknown;
  contentType?: unknown;
  size?: unknown;
  alt?: unknown;
  uploadedAt?: unknown;
}

interface LegacyReview {
  id?: unknown;
  rating?: unknown;
  feedback?: unknown;
  displayName?: unknown;
  anonymous?: unknown;
  createdAt?: unknown;
  status?: unknown;
}

interface LegacyOrder {
  id?: unknown;
  createdAt?: unknown;
  discord?: unknown;
  currency?: unknown;
  items?: unknown;
  totalGP?: unknown;
  subtotalGP?: unknown;
  discountBps?: unknown;
  discountGP?: unknown;
  tierKey?: unknown;
  status?: unknown;
  completedAt?: unknown;
  reviewToken?: unknown;
  reviewTokenHash?: unknown;
  reviewTokenCreatedAt?: unknown;
  reviewTokenExpiresAt?: unknown;
  images?: unknown;
  review?: unknown;
}

interface LegacyTokenRecord {
  orderId?: unknown;
  createdAt?: unknown;
  expiresAt?: unknown;
}

const ORDER_ID_RE = /^KAT-[A-Z0-9]{6}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set(["pending", "approved", "hidden"]);

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function int(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function nonNegativeInt(value: unknown): number {
  return Math.max(0, int(value));
}

function dateOrNull(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateOrNow(value: unknown): Date {
  return dateOrNull(value) ?? new Date();
}

function normalizeOrder(
  raw: LegacyOrder,
  tokensByOrder: Map<string, { hash: string; record: LegacyTokenRecord }>
): {
  order: typeof orders.$inferInsert;
  items: Omit<typeof orderItems.$inferInsert, "orderId">[];
  images: Omit<typeof orderImages.$inferInsert, "orderId">[];
  review: Omit<typeof reviews.$inferInsert, "orderId"> | null;
} | null {
  const id = text(raw.id).trim();
  if (!ORDER_ID_RE.test(id)) return null;

  const legacyTotal = nonNegativeInt(raw.totalGP);
  const subtotal = nonNegativeInt(raw.subtotalGP ?? legacyTotal);
  const discount = Math.min(subtotal, nonNegativeInt(raw.discountGP ?? 0));
  const discountBps = nonNegativeInt(raw.discountBps ?? 0);
  const total =
    raw.totalGP !== undefined ? legacyTotal : Math.max(0, subtotal - discount);

  const tokenRecord = tokensByOrder.get(id);
  const plainToken = optionalText(raw.reviewToken);
  const hash =
    optionalText(raw.reviewTokenHash) ?? tokenRecord?.hash ?? null;
  const tokenCreatedAt =
    dateOrNull(raw.reviewTokenCreatedAt) ??
    dateOrNull(tokenRecord?.record.createdAt);
  const tokenExpiresAt =
    dateOrNull(raw.reviewTokenExpiresAt) ??
    dateOrNull(tokenRecord?.record.expiresAt);

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = rawItems
    .map((entry) => entry as LegacyOrderItem)
    .filter((entry) => entry && typeof entry === "object")
    .map((entry, index) => ({
      name: text(entry.name, "Service").slice(0, 200) || "Service",
      meta: optionalText(entry.meta),
      qty: Math.max(1, int(entry.qty, 1)),
      lineGp: nonNegativeInt(entry.lineGP),
      position: index,
    }));

  const rawImages = Array.isArray(raw.images) ? raw.images : [];
  const seenImageIds = new Set<string>();
  const images: Omit<typeof orderImages.$inferInsert, "orderId">[] = [];
  for (const entry of rawImages) {
    if (!entry || typeof entry !== "object") continue;
    const img = entry as LegacyOrderImage;
    const pathname = optionalText(img.pathname);
    if (!pathname) continue;
    const rawId = text(img.id);
    const imageId = UUID_RE.test(rawId) ? rawId : randomUUID();
    if (seenImageIds.has(imageId)) continue;
    seenImageIds.add(imageId);
    images.push({
      id: imageId,
      pathname,
      contentType: text(img.contentType, "image/jpeg") || "image/jpeg",
      size: nonNegativeInt(img.size),
      alt: text(img.alt).slice(0, 300),
      uploadedAt: dateOrNow(img.uploadedAt),
    });
  }

  let review: Omit<typeof reviews.$inferInsert, "orderId"> | null = null;
  if (raw.review && typeof raw.review === "object") {
    const r = raw.review as LegacyReview;
    const rating = Math.min(5, Math.max(1, int(r.rating, 5)));
    const status = REVIEW_STATUSES.has(text(r.status))
      ? text(r.status)
      : "pending";
    const createdAt = dateOrNow(r.createdAt);
    review = {
      id: UUID_RE.test(text(r.id)) ? text(r.id) : randomUUID(),
      rating,
      feedback: text(r.feedback).slice(0, 1000),
      displayName: optionalText(r.displayName),
      anonymous: Boolean(r.anonymous),
      status,
      createdAt,
      updatedAt: createdAt,
    };
  }

  const status = text(raw.status) === "completed" ? "completed" : "pending";
  const completedAt =
    status === "completed" ? dateOrNull(raw.completedAt) ?? dateOrNow(raw.createdAt) : null;

  return {
    order: {
      id,
      userId: null,
      discord: text(raw.discord).slice(0, 64),
      currency: text(raw.currency, "GP").slice(0, 8) || "GP",
      subtotalGp: subtotal,
      discountBps,
      discountGp: discount,
      totalGp: total,
      tierKey: optionalText(raw.tierKey),
      status,
      completedAt,
      reviewToken: plainToken,
      reviewTokenHash: hash,
      reviewTokenCreatedAt: hash ? tokenCreatedAt : null,
      reviewTokenExpiresAt: hash ? tokenExpiresAt : null,
      createdAt: dateOrNow(raw.createdAt),
      updatedAt: new Date(),
    },
    items,
    images,
    review,
  };
}

async function main() {
  loadLocalEnv();

  const dryRun = process.argv.includes("--dry-run");
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Set DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL before migrating."
    );
  }

  // Import dynamically so loadLocalEnv() runs before storage checks env vars.
  const { listJson } = await import("../lib/storage");
  const [orderEntries, tokenEntries] = await Promise.all([
    listJson<LegacyOrder>("orders/"),
    listJson<LegacyTokenRecord>("review-tokens/"),
  ]);

  const tokensByOrder = new Map<
    string,
    { hash: string; record: LegacyTokenRecord }
  >();
  for (const entry of tokenEntries) {
    const orderId = text(entry.value?.orderId).trim();
    if (!orderId) continue;
    const hash = path.basename(entry.pathname).replace(/\.json$/i, "");
    if (!hash) continue;
    tokensByOrder.set(orderId, { hash, record: entry.value });
  }

  const normalized = orderEntries
    .map((entry) => normalizeOrder(entry.value, tokensByOrder))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  console.log(
    `Found ${orderEntries.length} Blob order JSON file(s), ${normalized.length} valid, ${tokenEntries.length} token file(s).`
  );

  if (normalized.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  if (dryRun) {
    console.log("Dry run enabled: Postgres was not modified.");
    return;
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool);
  let inserted = 0;
  let skipped = 0;
  let failed = 0;
  const seen = new Set<string>();

  try {
    for (const entry of normalized) {
      const id = entry.order.id;
      if (seen.has(id)) {
        skipped += 1;
        continue;
      }
      seen.add(id);

      try {
        const existing = await db
          .select({ id: orders.id })
          .from(orders)
          .where(eq(orders.id, id))
          .limit(1);
        if (existing.length > 0) {
          skipped += 1;
          continue;
        }

        await db.transaction(async (tx) => {
          await tx.insert(orders).values(entry.order);
          if (entry.items.length > 0) {
            await tx.insert(orderItems).values(
              entry.items.map((item) => ({ ...item, orderId: id }))
            );
          }
          if (entry.images.length > 0) {
            await tx.insert(orderImages).values(
              entry.images.map((image) => ({ ...image, orderId: id }))
            );
          }
          if (entry.review) {
            const review = entry.review;
            // Empty legacy feedback still needs a non-empty row on some DBs;
            // preserve it verbatim when possible.
            await tx.insert(reviews).values({ ...review, orderId: id });
          }
        });
        inserted += 1;
        console.log(`  migrated ${id}`);
      } catch (err) {
        failed += 1;
        console.error(
          `  failed ${id}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `Done. Inserted: ${inserted}, skipped (already exist): ${skipped}, failed: ${failed}.`
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
