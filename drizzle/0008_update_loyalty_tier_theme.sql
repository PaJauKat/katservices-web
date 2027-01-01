UPDATE "loyalty_tiers" SET "key" = 'iron', "name" = 'Iron', "color" = '#9aa7b8', "description" = 'Every KatServices customer starts here.', "sort_order" = 0, "updated_at" = now() WHERE "key" = 'adventurer';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "key" = 'mithril', "name" = 'Mithril', "color" = '#6ea8fe', "description" = '5% off every order after 250M GP completed.', "sort_order" = 1, "updated_at" = now() WHERE "key" = 'veteran';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "key" = 'adamant', "name" = 'Adamant', "color" = '#4cd98a', "description" = '10% off every order after 1B GP completed.', "sort_order" = 2, "updated_at" = now() WHERE "key" = 'elite';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "key" = 'runite', "name" = 'Runite', "color" = '#f6c453', "description" = '15% off every order after 3B GP completed.', "sort_order" = 3, "updated_at" = now() WHERE "key" = 'master';--> statement-breakpoint
UPDATE "loyalty_tiers" SET "key" = 'dragon', "name" = 'Dragon', "color" = '#ff3b55', "description" = '20% off every order after 10B GP completed.', "sort_order" = 4, "updated_at" = now() WHERE "key" = 'legend';--> statement-breakpoint
UPDATE "orders" SET "tier_key" = 'iron' WHERE "tier_key" = 'adventurer';--> statement-breakpoint
UPDATE "orders" SET "tier_key" = 'mithril' WHERE "tier_key" = 'veteran';--> statement-breakpoint
UPDATE "orders" SET "tier_key" = 'adamant' WHERE "tier_key" = 'elite';--> statement-breakpoint
UPDATE "orders" SET "tier_key" = 'runite' WHERE "tier_key" = 'master';--> statement-breakpoint
UPDATE "orders" SET "tier_key" = 'dragon' WHERE "tier_key" = 'legend';
