-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: ADR-0148 keeps the reviewed invoice communication snapshot immutable

CREATE FUNCTION communication.refuse_invoice_message_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, communication
AS $$
BEGIN
  RAISE EXCEPTION USING
    ERRCODE = '23514',
    CONSTRAINT = 'invoice_messages_immutable',
    MESSAGE = 'invoice communication snapshots are immutable';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_messages_immutable_trigger
BEFORE UPDATE OR DELETE ON communication.invoice_messages
FOR EACH ROW EXECUTE FUNCTION communication.refuse_invoice_message_change();
--> statement-breakpoint
CREATE TRIGGER invoice_messages_no_truncate_trigger
BEFORE TRUNCATE ON communication.invoice_messages
FOR EACH STATEMENT EXECUTE FUNCTION communication.refuse_invoice_message_change();
