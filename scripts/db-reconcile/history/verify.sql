\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
-- psql entry point. No DDL, temporary objects, writes, function invocations with
-- side effects, or EXPLAIN ANALYZE. Run as a role permitted to SELECT these tables.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=public,pg_catalog;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='1500ms';
SELECT json_build_object('check','context','database',current_database(),'read_only',current_setting('transaction_read_only'),'snapshot_at',transaction_timestamp(),'server_version',current_setting('server_version'))::text;
\ir expected-ledger.sql
\ir catalog-contracts.sql
\ir data-checks.sql
ROLLBACK;
