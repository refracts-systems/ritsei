-- Custom SQL migration file, put your code below! --
-- owners: process
-- reviewed: 2026-12-02
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: allow only a recorded invoice preflight recovery to reopen a terminal job

CREATE FUNCTION process.protect_invoice_preflight_job_resume()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, process
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_preflight_job_resumes_immutable',
      MESSAGE = 'invoice preflight job resume evidence cannot change';
  END IF;
  PERFORM 1 FROM process.jobs
    WHERE tenant_id = NEW.tenant_id AND id = NEW.job_id
      AND lease_generation = NEW.lease_generation
      AND job_type = 'communication.invoice.send'
      AND status = 'manual_recovery'
      AND last_error = 'invoice_communication_preflight_failed'
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_preflight_job_resumes_recoverable',
      MESSAGE = 'job is not recoverable as invoice preflight';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_preflight_job_resumes_protect
BEFORE INSERT OR UPDATE OR DELETE ON process.invoice_preflight_job_resumes
FOR EACH ROW EXECUTE FUNCTION process.protect_invoice_preflight_job_resume();
--> statement-breakpoint
CREATE TRIGGER invoice_preflight_job_resumes_no_truncate
BEFORE TRUNCATE ON process.invoice_preflight_job_resumes
FOR EACH STATEMENT EXECUTE FUNCTION process.protect_invoice_preflight_job_resume();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION process.enforce_job_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, process
AS $$
BEGIN
  IF OLD.status::text = 'manual_recovery' AND NEW.status::text = 'pending'
     AND OLD.job_type = 'communication.invoice.send'
     AND OLD.last_error = 'invoice_communication_preflight_failed'
     AND NEW.lease_generation = OLD.lease_generation
     AND NEW.id = OLD.id AND NEW.tenant_id = OLD.tenant_id
     AND NEW.job_type = OLD.job_type AND NEW.idempotency_key = OLD.idempotency_key
     AND NEW.fence_scope = OLD.fence_scope AND NEW.payload = OLD.payload
     AND NEW.attempts = OLD.attempts AND NEW.priority = OLD.priority
     AND NEW.correlation_id = OLD.correlation_id AND NEW.created_at = OLD.created_at
     AND NEW.last_error IS NULL
     AND EXISTS (SELECT 1 FROM process.invoice_preflight_job_resumes
       WHERE tenant_id = OLD.tenant_id AND job_id = OLD.id
         AND lease_generation = OLD.lease_generation) THEN
    RETURN NEW;
  END IF;
  IF OLD.status::text IN ('completed', 'failed', 'manual_recovery')
    AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'process_jobs_state_transition_check', MESSAGE = 'invalid job state transition';
  END IF;
  IF OLD.status::text = 'pending' AND NEW.status::text NOT IN ('pending', 'leased') THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'process_jobs_state_transition_check', MESSAGE = 'invalid job state transition';
  ELSIF OLD.status::text = 'leased'
    AND NEW.status::text NOT IN ('leased', 'pending', 'completed', 'failed', 'manual_recovery') THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'process_jobs_state_transition_check', MESSAGE = 'invalid job state transition';
  END IF;
  RETURN NEW;
END;
$$;
