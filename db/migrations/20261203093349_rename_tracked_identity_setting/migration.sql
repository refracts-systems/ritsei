-- Custom SQL migration file, put your code below! --
-- owners: inventory
-- reviewed: 2026-12-03
-- generated-by: drizzle-kit 1.0.0-rc.4 (custom)
-- rationale: ADR-0153 renames the transaction setting that the valued receipt and issue use to move stock of a tracked item

CREATE OR REPLACE FUNCTION inventory.require_tracked_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, inventory
AS $$
BEGIN
  IF NEW.kind IN ('receipt', 'issue')
    AND EXISTS (
      SELECT 1 FROM inventory.items
      WHERE tenant_id = NEW.tenant_id AND id = NEW.item_id AND tracking <> 'none'
    )
    AND coalesce(current_setting('tumaata.tracked_identity', true), '') <> 'on'
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      CONSTRAINT = 'tracked_item_requires_identity',
      MESSAGE = 'stock of a tracked item moves only with its lot or serial';
  END IF;

  RETURN NEW;
END;
$$;
