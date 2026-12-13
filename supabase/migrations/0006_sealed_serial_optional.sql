-- Brand-new sealed MacBooks may be listed without a serial number (owner's decision, 14 Dec 2026).
-- Used MacBooks still need a serial of at least 8 characters before Ready or Published.
-- A serial that is entered must still be at least 8 characters, sealed or not.
CREATE OR REPLACE FUNCTION enforce_publish_locks()
RETURNS TRIGGER AS $$
DECLARE
  chk RECORD;
BEGIN
  IF NEW.status IN ('ready', 'published') AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NEW.serial_number IS NULL OR length(trim(NEW.serial_number)) = 0 THEN
      IF NEW.condition_grade IS DISTINCT FROM 'sealed' THEN
        RAISE EXCEPTION 'Serial number is required before marking unit Ready or Published';
      END IF;
    ELSIF length(trim(NEW.serial_number)) < 8 THEN
      RAISE EXCEPTION 'Serial number must be at least 8 characters';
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
