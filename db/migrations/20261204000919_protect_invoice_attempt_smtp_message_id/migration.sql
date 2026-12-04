-- Custom SQL migration file, put your code below! --
-- owners: communication
-- reviewed: 2026-12-04
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: require the identifier before a new SMTP attempt and preserve it in later transitions

CREATE FUNCTION communication.protect_invoice_smtp_message_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  IF OLD.status = 'queued' AND NEW.status = 'sending' THEN
    IF NEW.smtp_message_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_deliveries_message_id_required',
        MESSAGE = 'an SMTP attempt must have a message id before submission';
    END IF;
  ELSIF NEW.smtp_message_id IS DISTINCT FROM OLD.smtp_message_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_deliveries_message_id_immutable',
      MESSAGE = 'an SMTP attempt message id cannot change';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_deliveries_protect_smtp_message_id_trigger
BEFORE UPDATE ON communication.invoice_deliveries
FOR EACH ROW EXECUTE FUNCTION communication.protect_invoice_smtp_message_id();
