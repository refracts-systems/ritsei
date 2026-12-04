-- owners: communication
-- reviewed: 2026-12-04
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: preserve the submitted MIME identifier separately from any relay identifier

ALTER TABLE "communication"."delivery_attempts" ADD COLUMN "smtp_message_id" text;--> statement-breakpoint
ALTER TABLE "communication"."invoice_deliveries" ADD COLUMN "smtp_message_id" text;--> statement-breakpoint
ALTER TABLE "communication"."delivery_attempts" ADD CONSTRAINT "delivery_attempts_message_id_check" CHECK ("smtp_message_id" is null or "smtp_message_id" ~ ('^<' || "attempt_id"::text || '@[a-z0-9.-]+>$'));--> statement-breakpoint
ALTER TABLE "communication"."invoice_deliveries" ADD CONSTRAINT "invoice_deliveries_message_id_check" CHECK ("smtp_message_id" is null or ("attempt_id" is not null and "smtp_message_id" ~ ('^<' || "attempt_id"::text || '@[a-z0-9.-]+>$')));
