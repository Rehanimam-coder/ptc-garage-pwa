-- Preserve business and audit rows when a login account is removed.
-- Actor/recipient references become NULL; the records themselves remain intact.
-- profiles.user_id is intentionally excluded and still cascades with auth.users.
DO $$
DECLARE
  fk RECORD;
  col_name TEXT;
BEGIN
  FOR fk IN
    SELECT c.conname, c.conrelid, c.conkey
    FROM pg_constraint c
    WHERE c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
      AND c.conrelid IN (
        SELECT cl.oid
        FROM pg_class cl
        JOIN pg_namespace ns ON ns.oid = cl.relnamespace
        WHERE ns.nspname = 'public'
      )
      AND c.conrelid <> 'public.profiles'::regclass
      AND c.confdeltype <> 'n'
  LOOP
    IF array_length(fk.conkey, 1) <> 1 THEN
      RAISE EXCEPTION 'Unexpected composite user foreign key: %', fk.conname;
    END IF;

    SELECT a.attname INTO col_name
    FROM pg_attribute a
    WHERE a.attrelid = fk.conrelid
      AND a.attnum = fk.conkey[1];

    EXECUTE format('ALTER TABLE %s ALTER COLUMN %I DROP NOT NULL', fk.conrelid::regclass, col_name);
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.conrelid::regclass, fk.conname);
    EXECUTE format(
      'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES auth.users(id) ON DELETE SET NULL',
      fk.conrelid::regclass, fk.conname, col_name
    );
  END LOOP;
END $$;
