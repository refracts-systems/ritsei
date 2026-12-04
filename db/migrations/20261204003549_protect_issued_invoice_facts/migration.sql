-- owners: sales, billing
-- reviewed: 2026-12-04
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: protect the denomination, confirmed terms and issued snapshot from updates

CREATE FUNCTION sales.protect_order_pricing_currency()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sales AS $$
BEGIN
  IF NEW.currency IS DISTINCT FROM OLD.currency THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'order_pricing_currency_immutable',
      MESSAGE = 'the priced currency cannot change';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER quotation_pricing_currency_immutable_trigger
BEFORE UPDATE OF currency ON sales.quotations
FOR EACH ROW EXECUTE FUNCTION sales.protect_order_pricing_currency();
--> statement-breakpoint
CREATE TRIGGER order_pricing_currency_immutable_trigger
BEFORE UPDATE OF currency ON sales.orders
FOR EACH ROW EXECUTE FUNCTION sales.protect_order_pricing_currency();
--> statement-breakpoint
CREATE FUNCTION sales.protect_order_receivable_terms()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, sales AS $$
BEGIN
  IF NOT (OLD.status = 'draft' AND NEW.status = 'confirmed')
    AND ROW(NEW.receivable_term_id, NEW.receivable_term_name, NEW.receivable_net_days)
      IS DISTINCT FROM ROW(OLD.receivable_term_id, OLD.receivable_term_name, OLD.receivable_net_days) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'order_receivable_terms_immutable',
      MESSAGE = 'payment terms can only be set at order confirmation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER order_receivable_terms_immutable_trigger
BEFORE UPDATE OF receivable_term_id, receivable_term_name, receivable_net_days ON sales.orders
FOR EACH ROW EXECUTE FUNCTION sales.protect_order_receivable_terms();
--> statement-breakpoint
CREATE FUNCTION billing.protect_invoice_issuance_facts()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, billing AS $$
BEGIN
  IF NEW.issued_snapshot IS DISTINCT FROM OLD.issued_snapshot
    OR NEW.due_date IS DISTINCT FROM OLD.due_date THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'invoice_issuance_facts_immutable',
      MESSAGE = 'the issued snapshot and due date cannot change';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_issuance_facts_immutable_trigger
BEFORE UPDATE OF issued_snapshot, due_date ON billing.invoices
FOR EACH ROW EXECUTE FUNCTION billing.protect_invoice_issuance_facts();
