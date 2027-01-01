import { createHash, randomBytes } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  orderImages,
  orderItems,
  orders,
  reviews,
  users,
} from "@/lib/db/schema";
import type {
  OrderImage,
  OrderItemSnapshot,
  OrderRecord,
  OrderStatus,
  PublicReview,
  ReviewRecord,
  ReviewStats,
  ReviewStatus,
} from "@/lib/review-types";
import {
  isPaymentMethodId,
  type PaymentMethodId,
  type PaymentStatus,
} from "@/lib/payment-types";
import { isFiatCurrency } from "@/lib/exchange";

export const ORDER_ID_RE = /^KAT-[A-Z0-9]{6}$/;

export function isValidOrderId(id: string): boolean {
  return typeof id === "string" && ORDER_ID_RE.test(id);
}

type OrderRow = typeof orders.$inferSelect;
type OrderItemRow = typeof orderItems.$inferSelect;
type OrderImageRow = typeof orderImages.$inferSelect;
type ReviewRow = typeof reviews.$inferSelect;

interface JoinedOrderRow {
  order: OrderRow;
  user: {
    id: string;
    email: string | null;
    name: string | null;
    discordUsername: string | null;
  } | null;
}

function mapReview(row: ReviewRow): ReviewRecord {
  return {
    id: row.id,
    rating: row.rating,
    feedback: row.feedback,
    displayName: row.displayName,
    anonymous: row.anonymous,
    createdAt: row.createdAt.toISOString(),
    status: row.status as ReviewStatus,
  };
}

function mapOrderStatus(value: string): OrderStatus {
  return value === "completed" ? "completed" : "pending";
}

function mapOrder(
  row: JoinedOrderRow,
  items: OrderItemRow[],
  images: OrderImageRow[],
  review: ReviewRow | undefined
): OrderRecord {
  const order = row.order;
  return {
    id: order.id,
    createdAt: order.createdAt.toISOString(),
    discord: order.discord,
    currency: order.currency,
    paymentMethod: isPaymentMethodId(order.paymentMethod)
      ? order.paymentMethod
      : null,
    paymentStatus: order.paymentStatus === "paid" ? "paid" : "unpaid",
    paymentUrl: order.paymentUrl ?? null,
    paymentCurrency: isFiatCurrency(order.paymentCurrency)
      ? order.paymentCurrency
      : null,
    paymentAmount: order.paymentAmount ?? null,
    paymentRate: order.paymentRate ?? null,
    items: items.map((item) => ({
      name: item.name,
      meta: item.meta,
      qty: item.qty,
      lineGP: Number(item.lineGp),
    })),
    subtotalGP: Number(order.subtotalGp),
    discountBps: order.discountBps,
    discountGP: Number(order.discountGp),
    totalGP: Number(order.totalGp),
    tierKey: order.tierKey,
    status: mapOrderStatus(order.status),
    completedAt: order.completedAt ? order.completedAt.toISOString() : null,
    reviewToken: order.reviewToken,
    reviewTokenHash: order.reviewTokenHash,
    reviewTokenCreatedAt: order.reviewTokenCreatedAt
      ? order.reviewTokenCreatedAt.toISOString()
      : null,
    reviewTokenExpiresAt: order.reviewTokenExpiresAt
      ? order.reviewTokenExpiresAt.toISOString()
      : null,
    images: images.map((img) => ({
      id: img.id,
      pathname: img.pathname,
      contentType: img.contentType,
      size: img.size,
      alt: img.alt,
      uploadedAt: img.uploadedAt.toISOString(),
    })),
    review: review ? mapReview(review) : null,
    userId: order.userId,
    account: row.user
      ? {
          id: row.user.id,
          email: row.user.email,
          name: row.user.name,
          discordUsername: row.user.discordUsername,
        }
      : null,
  };
}

async function loadOrders(where?: SQL): Promise<OrderRecord[]> {
  const db = getDb();
  const selection = db
    .select({
      order: orders,
      user: {
        id: users.id,
        email: users.email,
        name: users.name,
        discordUsername: users.discordUsername,
      },
    })
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id));

  const rows: JoinedOrderRow[] = where
    ? await selection.where(where).orderBy(desc(orders.createdAt))
    : await selection.orderBy(desc(orders.createdAt));

  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.order.id);

  const [itemRows, imageRows, reviewRows] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(orderItems.position)),
    db
      .select()
      .from(orderImages)
      .where(inArray(orderImages.orderId, ids))
      .orderBy(asc(orderImages.uploadedAt)),
    db.select().from(reviews).where(inArray(reviews.orderId, ids)),
  ]);

  const itemsByOrder = new Map<string, OrderItemRow[]>();
  for (const item of itemRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }
  const imagesByOrder = new Map<string, OrderImageRow[]>();
  for (const image of imageRows) {
    const list = imagesByOrder.get(image.orderId) ?? [];
    list.push(image);
    imagesByOrder.set(image.orderId, list);
  }
  const reviewByOrder = new Map<string, ReviewRow>();
  for (const review of reviewRows) reviewByOrder.set(review.orderId, review);

  return rows.map((row) =>
    mapOrder(
      row,
      itemsByOrder.get(row.order.id) ?? [],
      imagesByOrder.get(row.order.id) ?? [],
      reviewByOrder.get(row.order.id)
    )
  );
}

export async function readOrder(id: string): Promise<OrderRecord | null> {
  if (!isValidOrderId(id)) return null;
  const found = await loadOrders(eq(orders.id, id));
  return found[0] ?? null;
}

export async function orderIdExists(id: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.id, id))
    .limit(1);
  return Boolean(row);
}

export async function listOrders(): Promise<OrderRecord[]> {
  return loadOrders();
}

export async function listUserOrders(userId: string): Promise<OrderRecord[]> {
  return loadOrders(eq(orders.userId, userId));
}

export interface CreateOrderInput {
  id: string;
  userId: string | null;
  discord: string;
  currency: string;
  paymentMethod?: PaymentMethodId | null;
  paymentStatus?: PaymentStatus;
  paymentUrl?: string | null;
  items: OrderItemSnapshot[];
  subtotalGP: number;
  discountBps: number;
  discountGP: number;
  totalGP: number;
  tierKey: string | null;
  createdAt?: string;
}

export async function createOrder(
  input: CreateOrderInput
): Promise<OrderRecord | null> {
  const db = getDb();
  const createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
  await db.transaction(async (tx) => {
    await tx.insert(orders).values({
      id: input.id,
      userId: input.userId,
      discord: input.discord,
      currency: input.currency,
      paymentMethod: input.paymentMethod ?? null,
      paymentStatus: input.paymentStatus ?? "unpaid",
      paymentUrl: input.paymentUrl ?? null,
      subtotalGp: input.subtotalGP,
      discountBps: input.discountBps,
      discountGp: input.discountGP,
      totalGp: input.totalGP,
      tierKey: input.tierKey,
      status: "pending",
      createdAt,
      updatedAt: createdAt,
    });
    if (input.items.length > 0) {
      await tx.insert(orderItems).values(
        input.items.map((item, index) => ({
          orderId: input.id,
          name: item.name,
          meta: item.meta ?? null,
          qty: item.qty,
          lineGp: item.lineGP,
          position: index,
        }))
      );
    }
  });
  return readOrder(input.id);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface ReviewTokenRecord {
  orderId: string;
  createdAt: string;
  expiresAt: string;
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

  const db = getDb();
  const now = Date.now();
  const updates: Partial<typeof orders.$inferInsert> = {
    updatedAt: new Date(now),
  };

  if (order.status !== "completed") {
    updates.status = "completed";
    updates.completedAt = new Date(now);
  }

  const existingValid = Boolean(
    order.reviewToken &&
      order.reviewTokenHash &&
      order.reviewTokenExpiresAt &&
      new Date(order.reviewTokenExpiresAt).getTime() > now
  );

  if (!existingValid || regenerate) {
    const token = generateReviewToken();
    const hash = hashToken(token);
    updates.reviewToken = token;
    updates.reviewTokenHash = hash;
    updates.reviewTokenCreatedAt = new Date(now);
    updates.reviewTokenExpiresAt = new Date(
      now + reviewLinkDays() * 24 * 60 * 60 * 1000
    );
  }

  await db.update(orders).set(updates).where(eq(orders.id, orderId));
  return readOrder(orderId);
}

export async function getOrderByReviewToken(
  token: string
): Promise<{ order: OrderRecord; tokenRecord: ReviewTokenRecord } | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) {
    return null;
  }
  const hash = hashToken(token);
  const db = getDb();
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.reviewTokenHash, hash))
    .limit(1);
  if (!row) return null;
  const order = await readOrder(row.id);
  if (
    !order ||
    order.reviewTokenHash !== hash ||
    !order.reviewTokenCreatedAt ||
    !order.reviewTokenExpiresAt
  ) {
    return null;
  }
  return {
    order,
    tokenRecord: {
      orderId: order.id,
      createdAt: order.reviewTokenCreatedAt,
      expiresAt: order.reviewTokenExpiresAt,
    },
  };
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
  const db = getDb();
  const approved = await db
    .select({ orderId: reviews.orderId })
    .from(reviews)
    .where(eq(reviews.status, "approved"))
    .orderBy(desc(reviews.createdAt));
  if (approved.length === 0) return [];

  const orderIds = approved.map((r) => r.orderId);
  const loaded = await loadOrders(inArray(orders.id, orderIds));
  const byId = new Map(loaded.map((order) => [order.id, order]));

  const out: PublicReview[] = [];
  for (const id of orderIds) {
    const order = byId.get(id);
    if (!order) continue;
    const review = toPublicReview(order);
    if (review) out.push(review);
  }
  return out;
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

export interface AddReviewInput {
  rating: number;
  feedback: string;
  displayName: string | null;
  anonymous: boolean;
}

export async function addReview(
  orderId: string,
  input: AddReviewInput
): Promise<ReviewRecord> {
  const db = getDb();
  const now = new Date();
  const [row] = await db
    .insert(reviews)
    .values({
      orderId,
      rating: input.rating,
      feedback: input.feedback,
      displayName: input.displayName,
      anonymous: input.anonymous,
      // Las reseñas se publican al instante; el admin puede ocultarlas o
      // eliminarlas después si es necesario.
      status: "approved",
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return mapReview(row);
}

export interface ReviewUpdateInput {
  rating?: number;
  feedback?: string;
  displayName?: string | null;
  anonymous?: boolean;
  status?: ReviewStatus;
}

export async function updateReview(
  orderId: string,
  patch: ReviewUpdateInput
): Promise<OrderRecord | null> {
  const db = getDb();
  const set: Partial<typeof reviews.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.rating !== undefined) set.rating = patch.rating;
  if (patch.feedback !== undefined) set.feedback = patch.feedback;
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.anonymous !== undefined) set.anonymous = patch.anonymous;
  if (patch.status !== undefined) set.status = patch.status;

  const updated = await db
    .update(reviews)
    .set(set)
    .where(eq(reviews.orderId, orderId))
    .returning({ id: reviews.id });
  if (updated.length === 0) return null;
  return readOrder(orderId);
}

export async function setReviewStatus(
  orderId: string,
  status: ReviewStatus
): Promise<OrderRecord | null> {
  return updateReview(orderId, { status });
}

export async function deleteReview(orderId: string): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(reviews)
    .where(eq(reviews.orderId, orderId))
    .returning({ id: reviews.id });
  return deleted.length > 0;
}

export async function deleteOrder(orderId: string): Promise<boolean> {
  if (!isValidOrderId(orderId)) return false;
  const db = getDb();
  // Items, images and the review are removed by ON DELETE CASCADE.
  const deleted = await db
    .delete(orders)
    .where(eq(orders.id, orderId))
    .returning({ id: orders.id });
  return deleted.length > 0;
}

export async function addOrderImage(
  orderId: string,
  image: OrderImage
): Promise<OrderRecord | null> {
  const db = getDb();
  await db.insert(orderImages).values({
    id: image.id,
    orderId,
    pathname: image.pathname,
    contentType: image.contentType,
    size: image.size,
    alt: image.alt,
    uploadedAt: new Date(image.uploadedAt),
  });
  return readOrder(orderId);
}

export async function deleteOrderImage(
  orderId: string,
  imageId: string
): Promise<boolean> {
  const db = getDb();
  const deleted = await db
    .delete(orderImages)
    .where(and(eq(orderImages.id, imageId), eq(orderImages.orderId, orderId)))
    .returning({ id: orderImages.id });
  return deleted.length > 0;
}

/**
 * Vincula pedidos antiguos (sin cuenta) a un usuario cuando coincide su
 * username de Discord verificado vía OAuth.
 */
export async function claimOrdersByDiscord(
  userId: string,
  handles: string[]
): Promise<string[]> {
  const normalized = Array.from(
    new Set(
      handles
        .map((handle) => handle.trim().replace(/^@/, "").toLowerCase())
        .filter(Boolean)
    )
  );
  if (normalized.length === 0) return [];
  const db = getDb();
  const conditions = normalized.map(
    (handle) =>
      sql`btrim(lower(${orders.discord}), ' @') = ${handle}`
  );
  const updated = await db
    .update(orders)
    .set({ userId, updatedAt: new Date() })
    .where(and(isNull(orders.userId), or(...conditions)))
    .returning({ id: orders.id });
  return updated.map((row) => row.id);
}

/**
 * Links a guest order to the signed-in account when the customer signs in
 * later to pay it (for example to unlock account-only payment methods).
 */
export async function attachOrderToUser(
  orderId: string,
  userId: string
): Promise<void> {
  if (!isValidOrderId(orderId)) return;
  const db = getDb();
  await db
    .update(orders)
    .set({ userId, updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), isNull(orders.userId)));
}

export async function setOrderPaymentStatus(
  orderId: string,
  status: PaymentStatus
): Promise<OrderRecord | null> {
  if (!isValidOrderId(orderId)) return null;
  const db = getDb();
  await db
    .update(orders)
    .set({ paymentStatus: status, updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  return readOrder(orderId);
}

export interface SetOrderPaymentInput {
  paymentMethod: PaymentMethodId;
  paymentUrl: string | null;
  paymentCurrency: string | null;
  paymentAmount: number | null;
  paymentRate: number | null;
}

export async function setOrderPayment(
  orderId: string,
  input: SetOrderPaymentInput
): Promise<OrderRecord | null> {
  if (!isValidOrderId(orderId)) return null;
  const db = getDb();
  await db
    .update(orders)
    .set({
      paymentMethod: input.paymentMethod,
      paymentUrl: input.paymentUrl,
      paymentCurrency: input.paymentCurrency,
      paymentAmount: input.paymentAmount,
      paymentRate: input.paymentRate,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderId));
  return readOrder(orderId);
}

export type DeleteCancellableOrderResult =
  | { status: "deleted"; imagePathnames: string[] }
  | { status: "not_found" }
  | { status: "paid" }
  | { status: "completed" };

/**
 * Cancels an unpaid pending order by deleting it completely.
 * Items, images and review are removed by ON DELETE CASCADE.
 */
export async function deleteCancellableOrder(
  orderId: string
): Promise<DeleteCancellableOrderResult> {
  if (!isValidOrderId(orderId)) return { status: "not_found" };
  const db = getDb();
  return db.transaction(
    async (tx): Promise<DeleteCancellableOrderResult> => {
      const [current] = await tx
        .select({ status: orders.status, paymentStatus: orders.paymentStatus })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      if (!current) return { status: "not_found" };
      if (current.status === "completed") return { status: "completed" };
      if (current.paymentStatus === "paid") return { status: "paid" };

      const images = await tx
        .select({ pathname: orderImages.pathname })
        .from(orderImages)
        .where(eq(orderImages.orderId, orderId));

      const deleted = await tx
        .delete(orders)
        .where(
          and(
            eq(orders.id, orderId),
            ne(orders.status, "completed"),
            ne(orders.paymentStatus, "paid")
          )
        )
        .returning({ id: orders.id });

      if (deleted.length === 0) {
        const [latest] = await tx
          .select({ status: orders.status, paymentStatus: orders.paymentStatus })
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!latest) return { status: "not_found" };
        return latest.status === "completed"
          ? { status: "completed" }
          : { status: "paid" };
      }

      return {
        status: "deleted",
        imagePathnames: images.map((image) => image.pathname),
      };
    }
  );
}

export async function getUserLifetimeSpend(userId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({
      total: sql<string>`coalesce(sum(${orders.totalGp}), 0)::bigint`,
    })
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.status, "completed")));
  return Number(row?.total ?? 0);
}
