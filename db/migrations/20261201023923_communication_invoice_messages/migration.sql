-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0148 stores a tenant-scoped frozen invoice communication preview

CREATE TABLE "communication"."invoice_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tenant_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"requested_by" text NOT NULL,
	"document_artifact_id" uuid NOT NULL,
	"document_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_messages_tenant_id_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "invoice_messages_request_key" UNIQUE("tenant_id","idempotency_key"),
	CONSTRAINT "invoice_messages_key_check" CHECK ("idempotency_key" ~ '[^[:space:]]' and char_length("idempotency_key") <= 256 and
      "requested_by" ~ '[^[:space:]]' and char_length("requested_by") <= 256),
	CONSTRAINT "invoice_messages_document_hash_check" CHECK ("document_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "invoice_messages_snapshot_check" CHECK ((jsonb_typeof("snapshot") = 'object' and
      octet_length("snapshot"::text) <= 262144 and
      "snapshot"->'intent'->>'communicationId' = "id"::text and
      "snapshot"->'intent'->>'tenantId' = "tenant_id"::text and
      "snapshot"->'intent'->>'intentType' = 'invoice-issued' and
      "snapshot"->'intent'->>'idempotencyKey' = "idempotency_key" and
      "snapshot"->'intent'->'subject'->>'owner' = 'billing' and
      "snapshot"->'intent'->'subject'->>'type' = 'customer_invoice' and
      "snapshot"->'intent'->'subject'->>'id' = "invoice_id"::text and
      "snapshot"->'intent'->'sourceEvent' = 'null'::jsonb and
      "snapshot"->'artifact'->>'tenantId' = "tenant_id"::text and
      "snapshot"->'artifact'->>'communicationId' = "id"::text and
      "snapshot"->'preparedEmail'->>'communicationId' = "id"::text and
      "snapshot"->'preparedEmail'->>'artifactId' = "snapshot"->'artifact'->>'artifactId' and
      "snapshot"->'preparedEmail'->'attachments'->0->>'documentArtifactId' = "document_artifact_id"::text) is true)
);
--> statement-breakpoint
ALTER TABLE "communication"."invoice_messages" ADD CONSTRAINT "invoice_messages_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "auth"."tenants"("id");
