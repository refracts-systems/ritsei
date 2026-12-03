-- owners: process
-- reviewed: 2026-12-02
-- generated-by: drizzle-kit 1.0.0-rc.4
CREATE TABLE "process"."invoice_preflight_job_resumes" (
	"tenant_id" uuid,
	"job_id" uuid,
	"lease_generation" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_preflight_job_resumes_pkey" PRIMARY KEY("tenant_id","job_id","lease_generation"),
	CONSTRAINT "invoice_preflight_job_resumes_generation_check" CHECK ("lease_generation" > 0)
);
--> statement-breakpoint
ALTER TABLE "process"."jobs" ADD CONSTRAINT "process_jobs_tenant_id_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "process"."invoice_preflight_job_resumes" ADD CONSTRAINT "invoice_preflight_job_resumes_job_fkey" FOREIGN KEY ("tenant_id","job_id") REFERENCES "process"."jobs"("tenant_id","id");
