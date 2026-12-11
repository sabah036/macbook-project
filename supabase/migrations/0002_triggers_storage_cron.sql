-- Triggers, atomic internal code generator, storage buckets, and pg_cron reservation release

-- 1. Auto-update updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_units_updated_at
BEFORE UPDATE ON units
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_listings_updated_at
BEFORE UPDATE ON listings
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Atomic internal_code generator: MB-YYMM-NNN
CREATE SEQUENCE IF NOT EXISTS unit_code_seq START 1;

CREATE OR REPLACE FUNCTION next_internal_code()
RETURNS TEXT AS $$
DECLARE
  yymm TEXT;
  seq_num INTEGER;
BEGIN
  yymm := to_char(now(), 'YYMM');
  seq_num := nextval('unit_code_seq');
  RETURN 'MB-' || yymm || '-' || lpad(seq_num::TEXT, 3, '0');
END;
$$ LANGUAGE plpgsql;

-- 3. Lock checklist & publish gate trigger (FR-4, FR-7, FR-9)
CREATE OR REPLACE FUNCTION enforce_publish_locks()
RETURNS TRIGGER AS $$
DECLARE
  chk RECORD;
BEGIN
  IF NEW.status IN ('ready', 'published') AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NEW.serial_number IS NULL OR length(trim(NEW.serial_number)) < 8 THEN
      RAISE EXCEPTION 'Serial number is required before marking unit Ready or Published';
    END IF;

    IF NEW.selling_price IS NULL OR NEW.selling_price <= 0 THEN
      RAISE EXCEPTION 'Selling price (BDT) must be greater than 0 before marking Ready or Published';
    END IF;

    SELECT activation_lock_off, mdm_free, firmware_password_off
      INTO chk
      FROM unit_checks
      WHERE unit_id = NEW.id;

    IF NOT FOUND OR NOT (chk.activation_lock_off AND chk.mdm_free AND chk.firmware_password_off) THEN
      RAISE EXCEPTION 'Lock checklist (Activation Lock, MDM, Firmware Password) must be confirmed off before Ready or Published';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_enforce_publish_locks
BEFORE UPDATE ON units
FOR EACH ROW EXECUTE FUNCTION enforce_publish_locks();

-- 4. Automatic price history logging (FR-25)
CREATE OR REPLACE FUNCTION log_price_change()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.selling_price IS DISTINCT FROM NEW.selling_price THEN
    INSERT INTO price_history (unit_id, old_price, new_price)
    VALUES (NEW.id, OLD.selling_price, NEW.selling_price);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_log_price_change
AFTER UPDATE ON units
FOR EACH ROW EXECUTE FUNCTION log_price_change();

-- 5. Storage buckets (FR-5, FR-10)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('spec-originals', 'spec-originals', false),
  ('product-photos', 'product-photos', true)
ON CONFLICT (id) DO NOTHING;

-- 6. Reservation expiry helper + pg_cron schedule (FR-13)
CREATE OR REPLACE FUNCTION release_expired_reservations()
RETURNS INTEGER AS $$
DECLARE
  released_count INTEGER := 0;
BEGIN
  WITH released AS (
    UPDATE units
       SET status = COALESCE(pre_reserve_status, 'published'),
           reserved_until = NULL,
           pre_reserve_status = NULL
     WHERE status = 'reserved'
       AND reserved_until IS NOT NULL
       AND reserved_until < now()
    RETURNING id, status
  ),
  logged AS (
    INSERT INTO audit_log (unit_id, actor_name, source, field, old_value, new_value, reason)
    SELECT id, 'system', 'system', 'status', '"reserved"'::jsonb, to_jsonb(status::text), 'Reservation hold expired'
    FROM released
  )
  SELECT count(*) INTO released_count FROM released;

  RETURN released_count;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'release-expired-reservations',
      '*/15 * * * *',
      'SELECT release_expired_reservations();'
    );
  END IF;
END $$;
