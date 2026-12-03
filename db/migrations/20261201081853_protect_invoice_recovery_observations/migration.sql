-- Custom SQL migration file, put your code below! --
-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: preserve operator reports and bind new reports to an unresolved attempt

CREATE FUNCTION communication.protect_invoice_recovery_observation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_recovery_observations_immutable',
      MESSAGE = 'invoice recovery observations cannot be changed';
  END IF;

  PERFORM 1 FROM communication.invoice_deliveries
    WHERE tenant_id = NEW.tenant_id AND id = NEW.delivery_id
      AND attempt_id = NEW.attempt_id AND status = 'reconciling'
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_recovery_observations_pending',
      MESSAGE = 'invoice recovery observation requires an unresolved attempt';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_recovery_observations_protect
BEFORE INSERT OR UPDATE OR DELETE ON communication.invoice_recovery_observations
FOR EACH ROW EXECUTE FUNCTION communication.protect_invoice_recovery_observation();
--> statement-breakpoint
CREATE TRIGGER invoice_recovery_observations_no_truncate
BEFORE TRUNCATE ON communication.invoice_recovery_observations
FOR EACH STATEMENT EXECUTE FUNCTION communication.protect_invoice_recovery_observation();
