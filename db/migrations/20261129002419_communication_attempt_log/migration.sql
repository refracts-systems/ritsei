-- owners: communication
-- reviewed: 2026-11-29
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0138 persists every delivery attempt in a table the database keeps append-only

CREATE SCHEMA "communication";
--> statement-breakpoint
CREATE TABLE "communication"."delivery_attempts" (
	"attempt_id" uuid PRIMARY KEY,
	"tenant_id" uuid NOT NULL,
	"communication_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"provider_id" text NOT NULL,
	"status" text NOT NULL,
	"provider_message_id" text,
	"provider_evidence_id" uuid,
	"failure_code" text,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_attempts_number_key" UNIQUE("tenant_id","communication_id","attempt_number"),
	CONSTRAINT "delivery_attempts_number_check" CHECK ("attempt_number" > 0),
	CONSTRAINT "delivery_attempts_status_check" CHECK ("status" in ('planned', 'sending', 'accepted', 'delivered', 'bounced', 'rejected', 'complained', 'failed', 'unknown'))
);
--> statement-breakpoint
ALTER TABLE "communication"."delivery_attempts" ADD CONSTRAINT "delivery_attempts_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "auth"."tenants"("id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION communication.refuse_attempt_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  RAISE EXCEPTION USING
    ERRCODE = '23514',
    CONSTRAINT = 'delivery_attempts_append_only',
    MESSAGE = 'delivery attempts are append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER delivery_attempts_append_only_trigger
BEFORE UPDATE OR DELETE ON communication.delivery_attempts
FOR EACH ROW EXECUTE FUNCTION communication.refuse_attempt_change();
