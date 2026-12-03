-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0148 binds delivery ownership to a frozen invoice communication

CREATE TABLE "communication"."invoice_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tenant_id" uuid NOT NULL,
	"communication_id" uuid NOT NULL,
	"document_artifact_id" uuid NOT NULL,
	"recipient_hash" text NOT NULL,
	"job_id" uuid NOT NULL,
	"requested_by" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempt_id" uuid,
	"attempt_generation" bigint DEFAULT 0 NOT NULL,
	"lease_generation" bigint DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_deliveries_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "invoice_deliveries_communication_key" UNIQUE("tenant_id","communication_id"),
	CONSTRAINT "invoice_deliveries_document_recipient_key" UNIQUE("tenant_id","document_artifact_id","recipient_hash"),
	CONSTRAINT "invoice_deliveries_job_key" UNIQUE("tenant_id","job_id"),
	CONSTRAINT "invoice_deliveries_recipient_hash_check" CHECK ("recipient_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "invoice_deliveries_requester_check" CHECK ("requested_by" ~ '[^[:space:]]' and char_length("requested_by") <= 256),
	CONSTRAINT "invoice_deliveries_state_check" CHECK (("status" = 'queued' and "attempt_id" is null and "started_at" is null and "attempt_generation" = 0 and "lease_generation" = 0) or
      ("status" in ('sending', 'reconciling', 'accepted', 'failed') and "attempt_id" is not null and "started_at" is not null and "attempt_generation" > 0 and "lease_generation" >= "attempt_generation"))
);
--> statement-breakpoint
ALTER TABLE "communication"."invoice_deliveries" ADD CONSTRAINT "invoice_deliveries_message_fkey" FOREIGN KEY ("tenant_id","communication_id") REFERENCES "communication"."invoice_messages"("tenant_id","id");
