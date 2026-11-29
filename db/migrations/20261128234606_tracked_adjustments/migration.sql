-- owners: inventory
-- reviewed: 2026-11-29
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0137 lets an adjustment of a tracked item name its lots or serials, kept on the movement for retries, and marks a serial removed by an adjustment as missing

ALTER TYPE "inventory"."serial_status" ADD VALUE 'missing';--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD COLUMN "identity" jsonb;--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD CONSTRAINT "movements_identity_check" CHECK ("identity" is null or jsonb_typeof("identity") = 'object');
