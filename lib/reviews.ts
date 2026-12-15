import { createHash, randomBytes } from "node:crypto";
import { deleteFile, listJson, readJson, writeJson } from "@/lib/storage";
import type {
  OrderRecord,
  PublicReview,
  ReviewStats,
  ReviewStatus,
} from "@/lib/review-types";

export const ORDER_ID_RE = /^KAT-[A-Z0-9]{6}$/;

export function isValidOrderId(id: string): boolean {
  return ORDER_ID_RE.test(id);
}

export function orderPath(id: string): string {
  return `orders/${id}.json`;
}

export async function readOrder(id: string): Promise<OrderRecord | null> {
  if (!isValidOrderId(id)) return null;
  return readJson<OrderRecord>(orderPath(id));
}

export async function saveOrder(order: OrderRecord): Promise<void> {
  await writeJson(orderPath(order.id), order);
}

export async function listOrders(): Promise<OrderRecord[]> {
  const entries = await listJson<OrderRecord>("orders/");
  return entries
    .map((e) => e.value)
    .filter((o) => o && typeof o.id === "string")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface ReviewTokenRecord {
  orderId: string;
  createdAt: string;
  expiresAt: string;
}

function tokenPath(hash: string): string {
  return `review-tokens/${hash}.json`;
}

export function reviewLinkDays(): number {
  const raw = Number(process.env.REVIEW_LINK_DAYS ?? "90");
  if (!Number.isFinite(raw)) return 90;
  return Math.min(365, Math.max(1, Math.floor(raw)));
}

export function generateReviewToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Marca una orden como completada y (si hace falta) genera su link secreto
 * de feedback. Regenerar invalida el token anterior.
 */
export async function completeOrder(
  orderId: string,
  regenerate = false
): Promise<OrderRecord | null> {
  const order = await readOrder(orderId);
  if (!order) return null;

  const now = Date.now();
  if (order.status !== "completed") {
    order.status = "completed";
    order.completedAt = new Date(now).toISOString();
  }

  const existingValid = Boolean(
    order.reviewToken &&
      order.reviewTokenHash &&
      order.reviewTokenExpiresAt &&
      new Date(order.reviewTokenExpiresAt).getTime() > now
  );

  if (!existingValid || regenerate) {
    if (order.reviewTokenHash) {
      await deleteFile(tokenPath(order.reviewTokenHash));
    }
    const token = generateReviewToken();
    const hash = hashToken(token);
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(
      now + reviewLinkDays() * 24 * 60 * 60 * 1000
    ).toISOString();

    order.reviewToken = token;
    order.reviewTokenHash = hash;
    order.reviewTokenCreatedAt = createdAt;
    order.reviewTokenExpiresAt = expiresAt;

    await writeJson(tokenPath(hash), {
      orderId: order.id,
      createdAt,
      expiresAt,
    } satisfies ReviewTokenRecord);
  }

  await saveOrder(order);
  return order;
}

export async function getOrderByReviewToken(
  token: string
): Promise<{ order: OrderRecord; tokenRecord: ReviewTokenRecord } | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) {
    return null;
  }
  const hash = hashToken(token);
  const tokenRecord = await readJson<ReviewTokenRecord>(tokenPath(hash));
  if (!tokenRecord?.orderId) return null;
  const order = await readOrder(tokenRecord.orderId);
  if (!order || order.reviewTokenHash !== hash) return null;
  return { order, tokenRecord };
}

export function toPublicReview(order: OrderRecord): PublicReview | null {
  const review = order.review;
  if (!review || review.status !== "approved") return null;
  const serviceNames: string[] = [];
  for (const item of order.items) {
    if (!serviceNames.includes(item.name)) serviceNames.push(item.name);
  }
  return {
    orderId: order.id,
    rating: review.rating,
    feedback: review.feedback,
    displayName: review.anonymous
      ? "Anonymous"
      : review.displayName || "Anonymous",
    anonymous: review.anonymous,
    createdAt: review.createdAt,
    serviceNames: serviceNames.slice(0, 6),
    images: (order.images || []).map((img) => ({
      id: img.id,
      url: `/api/media/${order.id}/${img.id}`,
      alt: img.alt,
    })),
  };
}

export async function listPublicReviews(): Promise<PublicReview[]> {
  const orders = await listOrders();
  return orders
    .map(toPublicReview)
    .filter((r): r is PublicReview => r !== null)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function computeReviewStats(reviews: PublicReview[]): ReviewStats {
  const distribution: ReviewStats["distribution"] = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };
  let total = 0;
  for (const review of reviews) {
    const rating = Math.min(5, Math.max(1, Math.round(review.rating)));
    distribution[rating as 1 | 2 | 3 | 4 | 5] += 1;
    total += rating;
  }
  const count = reviews.length;
  return {
    count,
    average: count > 0 ? Math.round((total / count) * 10) / 10 : 0,
    distribution,
  };
}

export async function setReviewStatus(
  orderId: string,
  status: ReviewStatus
): Promise<OrderRecord | null> {
  const order = await readOrder(orderId);
  if (!order?.review) return null;
  order.review.status = status;
  await saveOrder(order);
  return order;
}
