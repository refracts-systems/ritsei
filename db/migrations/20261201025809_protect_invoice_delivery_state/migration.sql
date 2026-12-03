-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: ADR-0148 preserves delivery identity and rejects invalid state transitions

CREATE FUNCTION communication.protect_invoice_delivery()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_deliveries_immutable',
      MESSAGE = 'invoice deliveries cannot be deleted';
  END IF;

  IF ROW(NEW.id, NEW.tenant_id, NEW.communication_id, NEW.document_artifact_id,
         NEW.recipient_hash, NEW.job_id, NEW.requested_by, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.tenant_id, OLD.communication_id, OLD.document_artifact_id,
         OLD.recipient_hash, OLD.job_id, OLD.requested_by, OLD.created_at) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_deliveries_identity',
      MESSAGE = 'invoice delivery identity cannot change';
  END IF;

  IF OLD.status = 'queued' AND NEW.status = 'sending'
     AND NEW.attempt_generation = NEW.lease_generation THEN
    RETURN NEW;
  END IF;

  IF ((OLD.status = 'sending' AND NEW.status IN ('accepted', 'failed', 'reconciling')) OR
      (OLD.status = 'reconciling' AND NEW.status IN ('accepted', 'failed')))
     AND NEW.attempt_id = OLD.attempt_id
     AND NEW.attempt_generation = OLD.attempt_generation
     AND NEW.started_at = OLD.started_at
     AND NEW.lease_generation >= OLD.lease_generation THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_deliveries_transition',
    MESSAGE = 'invalid invoice delivery transition';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_deliveries_protect_trigger
BEFORE UPDATE OR DELETE ON communication.invoice_deliveries
FOR EACH ROW EXECUTE FUNCTION communication.protect_invoice_delivery();
--> statement-breakpoint
CREATE TRIGGER invoice_deliveries_no_truncate_trigger
BEFORE TRUNCATE ON communication.invoice_deliveries
FOR EACH STATEMENT EXECUTE FUNCTION communication.protect_invoice_delivery();
