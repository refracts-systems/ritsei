-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: retain tenant-scoped operator reports for unresolved invoice delivery attempts

CREATE TABLE "communication"."invoice_recovery_observations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tenant_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"observer_id" text NOT NULL,
	"session_id" text NOT NULL,
	"observation" text NOT NULL,
	"reference_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_recovery_observations_request_key" UNIQUE("tenant_id","idempotency_key"),
	CONSTRAINT "invoice_recovery_observations_identity_check" CHECK ("idempotency_key" ~ '[^[:space:]]' and char_length("idempotency_key") <= 256 and
      "observer_id" ~ '[^[:space:]]' and char_length("observer_id") <= 256 and
      "session_id" ~ '[^[:space:]]' and char_length("session_id") <= 256),
	CONSTRAINT "invoice_recovery_observations_value_check" CHECK (("observation" = 'inconclusive' or
        ("observation" in ('provider_accepted_reported', 'provider_not_accepted_reported', 'sender_stopped_reported') and "reference_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "communication"."invoice_deliveries" ADD CONSTRAINT "invoice_deliveries_attempt_identity_key" UNIQUE("tenant_id","id","attempt_id");--> statement-breakpoint
ALTER TABLE "communication"."invoice_recovery_observations" ADD CONSTRAINT "invoice_recovery_observations_attempt_fkey" FOREIGN KEY ("tenant_id","delivery_id","attempt_id") REFERENCES "communication"."invoice_deliveries"("tenant_id","id","attempt_id");
