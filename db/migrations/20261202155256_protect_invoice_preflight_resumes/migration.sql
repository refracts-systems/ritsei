-- Custom SQL migration file, put your code below! --
-- owners: communication
-- reviewed: 2026-12-02
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: retain resume records and only record a delivery that has never started

CREATE FUNCTION communication.protect_invoice_preflight_resume()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_preflight_resumes_immutable',
      MESSAGE = 'invoice preflight resume records cannot be changed';
  END IF;

  PERFORM 1 FROM communication.invoice_deliveries
    WHERE tenant_id = NEW.tenant_id AND id = NEW.delivery_id
      AND status = 'queued' AND attempt_id IS NULL
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_preflight_resumes_not_started',
      MESSAGE = 'invoice preflight resume requires a delivery that has not started';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_preflight_resumes_protect
BEFORE INSERT OR UPDATE OR DELETE ON communication.invoice_preflight_resumes
FOR EACH ROW EXECUTE FUNCTION communication.protect_invoice_preflight_resume();
--> statement-breakpoint
CREATE TRIGGER invoice_preflight_resumes_no_truncate
BEFORE TRUNCATE ON communication.invoice_preflight_resumes
FOR EACH STATEMENT EXECUTE FUNCTION communication.protect_invoice_preflight_resume();
