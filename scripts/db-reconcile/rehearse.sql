-- psql -X -f scripts/db-reconcile/rehearse.sql in the disposable gap fixture.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';
DO $$ BEGIN
  IF current_database() <> 'liberty_integrated_1227_test'
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR inet_server_port() IS DISTINCT FROM 55973 THEN
    RAISE EXCEPTION 'Expected disposable rehearsal target';
  END IF;
END $$;
-- The disposable fresh-reference fixture contains the seed that production lacks.
DELETE FROM public.system_settings WHERE key='ghl_export_policy';
CREATE TEMP TABLE before_history ON COMMIT DROP AS TABLE drizzle.__drizzle_migrations;
\ir structures/repair.sql
\ir native/repair.sql
\ir current-effects.sql
\ir structures/repair.sql
\ir native/repair.sql
\ir current-effects.sql
DO $$ BEGIN
 IF EXISTS((TABLE before_history EXCEPT ALL TABLE drizzle.__drizzle_migrations)
    UNION ALL (TABLE drizzle.__drizzle_migrations EXCEPT ALL TABLE before_history)) THEN
    RAISE EXCEPTION 'Migration history changed';
 END IF;
 IF to_regclass('public.meta_website_delivery') IS NULL OR to_regclass('public.meta_crm_feedback') IS NULL THEN
    RAISE EXCEPTION 'Missing Meta relation';
 END IF;
END $$;
ROLLBACK;
