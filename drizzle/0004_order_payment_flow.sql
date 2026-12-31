ALTER TABLE "orders" ALTER COLUMN "payment_method" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "payment_method" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_currency" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_amount" double precision;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_rate" double precision;
