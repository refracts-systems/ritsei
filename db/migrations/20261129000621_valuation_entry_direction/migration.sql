-- owners: inventory
-- reviewed: 2026-11-29
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0137 lets a count of a tracked item lose one lot and gain another, so a source may value one loss and one gain of the same item

ALTER TABLE "inventory"."valuation_entries" DROP CONSTRAINT "valuation_entries_source_item_key";--> statement-breakpoint
CREATE UNIQUE INDEX "valuation_entries_source_item_direction_key" ON "inventory"."valuation_entries" ("tenant_id","source_type","source_id","item_id",("quantity" > 0));
