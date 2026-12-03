-- owners: communication
-- reviewed: 2026-12-02
-- generated-by: drizzle-kit 1.0.0-rc.4
CREATE TABLE "communication"."invoice_preflight_resumes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tenant_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"job_generation" bigint NOT NULL,
	"idempotency_key" text NOT NULL,
	"actor_id" text NOT NULL,
	"session_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_preflight_resumes_request_key" UNIQUE("tenant_id","idempotency_key"),
	CONSTRAINT "invoice_preflight_resumes_generation_key" UNIQUE("tenant_id","delivery_id","job_generation"),
	CONSTRAINT "invoice_preflight_resumes_generation_check" CHECK ("job_generation" > 0),
	CONSTRAINT "invoice_preflight_resumes_text_check" CHECK ("idempotency_key" ~ '[^[:space:]]' and char_length("idempotency_key") <= 256 and
      "actor_id" ~ '[^[:space:]]' and char_length("actor_id") <= 256 and
      "session_id" ~ '[^[:space:]]' and char_length("session_id") <= 256 and
      "reason" ~ '[^[:space:]]' and char_length("reason") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "communication"."invoice_preflight_resumes" ADD CONSTRAINT "invoice_preflight_resumes_delivery_fkey" FOREIGN KEY ("tenant_id","delivery_id") REFERENCES "communication"."invoice_deliveries"("tenant_id","id");
