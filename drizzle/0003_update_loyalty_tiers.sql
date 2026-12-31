UPDATE "loyalty_tiers" SET "discount_bps" = 500, "description" = '5% off every order after 250M GP completed.', "updated_at" = now() WHERE "key" = 'veteran';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "discount_bps" = 1000, "description" = '10% off every order after 1B GP completed.', "updated_at" = now() WHERE "key" = 'elite';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "discount_bps" = 1500, "description" = '15% off every order after 3B GP completed.', "updated_at" = now() WHERE "key" = 'master';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "discount_bps" = 2000, "description" = '20% off every order after 10B GP completed.', "updated_at" = now() WHERE "key" = 'legend';
