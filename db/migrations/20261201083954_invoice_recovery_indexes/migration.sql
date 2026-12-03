-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: support tenant-scoped recovery and observation pagination

CREATE INDEX "invoice_deliveries_recovery_queue_idx" ON "communication"."invoice_deliveries" ("tenant_id","status","id");--> statement-breakpoint
CREATE INDEX "invoice_recovery_observations_delivery_idx" ON "communication"."invoice_recovery_observations" ("tenant_id","delivery_id","id");
