ALTER TABLE "orders" ADD COLUMN "payment_method" text DEFAULT 'osrsgp' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_status" text DEFAULT 'unpaid' NOT NULL;