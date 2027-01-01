import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Application tables live in the `public` schema.
 * Authentication tables are managed by Neon Auth in the `neon_auth` schema;
 * `users.authUserId` stores the `neon_auth.user.id` of the signed-in account.
 */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authUserId: text("auth_user_id").notNull(),
    email: text("email"),
    name: text("name"),
    image: text("image"),
    discordUsername: text("discord_username"),
    discordId: text("discord_id"),
    discordSyncedAt: timestamp("discord_synced_at", {
      withTimezone: true,
      mode: "date",
    }),
    /** Public ranking username chosen by the customer (optional). */
    username: text("username"),
    /** When true, the ranking shows a masked username (first letter + asterisks). */
    rankingAnonymous: boolean("ranking_anonymous").notNull().default(true),
    /** When true, the account is completely excluded from the public ranking. */
    rankingHidden: boolean("ranking_hidden").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("users_auth_user_id_idx").on(t.authUserId)]
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    discord: text("discord").notNull().default(""),
    currency: text("currency").notNull().default("GP"),
    paymentMethod: text("payment_method"),
    paymentStatus: text("payment_status").notNull().default("unpaid"),
    paymentUrl: text("payment_url"),
    paymentCurrency: text("payment_currency"),
    paymentAmount: doublePrecision("payment_amount"),
    paymentRate: doublePrecision("payment_rate"),
    subtotalGp: bigint("subtotal_gp", { mode: "number" }).notNull(),
    discountBps: integer("discount_bps").notNull().default(0),
    discountGp: bigint("discount_gp", { mode: "number" }).notNull().default(0),
    totalGp: bigint("total_gp", { mode: "number" }).notNull(),
    tierKey: text("tier_key"),
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    /** Plain token kept only for the admin panel and the order owner's account page. */
    reviewToken: text("review_token"),
    reviewTokenHash: text("review_token_hash"),
    reviewTokenCreatedAt: timestamp("review_token_created_at", {
      withTimezone: true,
      mode: "date",
    }),
    reviewTokenExpiresAt: timestamp("review_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("orders_user_id_idx").on(t.userId),
    index("orders_status_idx").on(t.status),
    uniqueIndex("orders_review_token_hash_idx").on(t.reviewTokenHash),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    meta: text("meta"),
    qty: integer("qty").notNull().default(1),
    lineGp: bigint("line_gp", { mode: "number" }).notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("order_items_order_id_idx").on(t.orderId)]
);

export const orderImages = pgTable(
  "order_images",
  {
    id: uuid("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    pathname: text("pathname").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    alt: text("alt").notNull().default(""),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("order_images_order_id_idx").on(t.orderId)]
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    feedback: text("feedback").notNull(),
    displayName: text("display_name"),
    anonymous: boolean("anonymous").notNull().default(false),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("reviews_order_id_idx").on(t.orderId),
    index("reviews_status_idx").on(t.status),
  ]
);

export const loyaltyTiers = pgTable(
  "loyalty_tiers",
  {
    key: text("key").primaryKey(),
    name: text("name").notNull(),
    minLifetimeGp: bigint("min_lifetime_gp", { mode: "number" }).notNull(),
    /** Discount in basis points (1% = 100 bps). */
    discountBps: integer("discount_bps").notNull().default(0),
    color: text("color").notNull().default("#94a3b8"),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("loyalty_tiers_min_lifetime_gp_idx").on(t.minLifetimeGp)]
);
