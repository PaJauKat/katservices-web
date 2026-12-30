CREATE TABLE "loyalty_tiers" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"min_lifetime_gp" bigint NOT NULL,
	"discount_bps" integer DEFAULT 0 NOT NULL,
	"color" text DEFAULT '#94a3b8' NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_images" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"pathname" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" text NOT NULL,
	"name" text NOT NULL,
	"meta" text,
	"qty" integer DEFAULT 1 NOT NULL,
	"line_gp" bigint NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"discord" text DEFAULT '' NOT NULL,
	"currency" text DEFAULT 'GP' NOT NULL,
	"subtotal_gp" bigint NOT NULL,
	"discount_bps" integer DEFAULT 0 NOT NULL,
	"discount_gp" bigint DEFAULT 0 NOT NULL,
	"total_gp" bigint NOT NULL,
	"tier_key" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp with time zone,
	"review_token" text,
	"review_token_hash" text,
	"review_token_created_at" timestamp with time zone,
	"review_token_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" text NOT NULL,
	"rating" integer NOT NULL,
	"feedback" text NOT NULL,
	"display_name" text,
	"anonymous" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" text NOT NULL,
	"email" text,
	"name" text,
	"image" text,
	"discord_username" text,
	"discord_id" text,
	"discord_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_images" ADD CONSTRAINT "order_images_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loyalty_tiers_min_lifetime_gp_idx" ON "loyalty_tiers" USING btree ("min_lifetime_gp");--> statement-breakpoint
CREATE INDEX "order_images_order_id_idx" ON "order_images" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_order_id_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_user_id_idx" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_review_token_hash_idx" ON "orders" USING btree ("review_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_order_id_idx" ON "reviews" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "reviews_status_idx" ON "reviews" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "users_auth_user_id_idx" ON "users" USING btree ("auth_user_id");--> statement-breakpoint
INSERT INTO "loyalty_tiers" ("key", "name", "min_lifetime_gp", "discount_bps", "color", "description", "sort_order", "active") VALUES
	('adventurer', 'Adventurer', 0, 0, '#94a3b8', 'Every KatServices customer starts here.', 0, true),
	('veteran', 'Veteran', 250000000, 300, '#c084fc', '3% off every order after 250M GP completed.', 1, true),
	('elite', 'Elite', 1000000000, 500, '#60a5fa', '5% off every order after 1B GP completed.', 2, true),
	('master', 'Master', 3000000000, 800, '#ffd166', '8% off every order after 3B GP completed.', 3, true),
	('legend', 'Legend', 10000000000, 1200, '#ff2a55', '12% off every order after 10B GP completed.', 4, true)
ON CONFLICT ("key") DO NOTHING;