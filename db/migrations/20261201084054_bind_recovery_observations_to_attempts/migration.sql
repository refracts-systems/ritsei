-- Custom SQL migration file, put your code below! --
-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: bind operator reports to an actual unknown attempt as well as its delivery

CREATE OR REPLACE FUNCTION communication.protect_invoice_recovery_observation()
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

  PERFORM 1 FROM communication.invoice_deliveries AS delivery
    WHERE delivery.tenant_id = NEW.tenant_id AND delivery.id = NEW.delivery_id
      AND delivery.attempt_id = NEW.attempt_id AND delivery.status = 'reconciling'
      AND EXISTS (
        SELECT 1 FROM communication.delivery_attempts AS attempt
        WHERE attempt.attempt_id = delivery.attempt_id
          AND attempt.tenant_id = delivery.tenant_id
          AND attempt.communication_id = delivery.communication_id
          AND attempt.status = 'unknown'
      )
    FOR UPDATE OF delivery;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      CONSTRAINT = 'invoice_recovery_observations_pending',
      MESSAGE = 'invoice recovery observation requires an unresolved attempt';
  END IF;

  RETURN NEW;
END;
$$;
