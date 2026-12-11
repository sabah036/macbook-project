-- Reservation fixes (FR-13)
-- 1. Every path that sets status = 'reserved' (app, AI assistant, SQL) gets a hold window.
-- 2. Schedule expiry with pg_cron where the extension can be installed.

CREATE OR REPLACE FUNCTION set_reservation_window()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'reserved' AND OLD.status IS DISTINCT FROM 'reserved' THEN
    NEW.pre_reserve_status := COALESCE(NEW.pre_reserve_status, OLD.status);
    NEW.reserved_until := COALESCE(NEW.reserved_until, now() + interval '2 days');
  ELSIF NEW.status IS DISTINCT FROM 'reserved' THEN
    NEW.reserved_until := NULL;
    NEW.pre_reserve_status := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_units_reservation_window ON units;
CREATE TRIGGER trg_units_reservation_window
  BEFORE UPDATE OF status ON units
  FOR EACH ROW EXECUTE FUNCTION set_reservation_window();

DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron unavailable (%); expired holds are released when inventory is loaded', SQLERRM;
  END;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'release-expired-reservations';
    PERFORM cron.schedule(
      'release-expired-reservations',
      '*/15 * * * *',
      'SELECT release_expired_reservations();'
    );
  END IF;
END $$;
