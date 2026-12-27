#!/usr/bin/env python3
"""Rebuild repair.sql from the frozen reviewed catalog manifest (no database access)."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent

def quote(s):
    return "'" + s.replace("'", "''") + "'"

def build():
    m = json.loads((HERE / 'manifest.json').read_text())
    assert len(m['functions']) == 49 and len(m['triggers']) == 97
    out = ['''-- Native reconciliation, source d829519de5152505d7eb053397c850cfcf8483e2.
-- TRANSACTION BODY ONLY: caller must BEGIN, stop on errors, and COMMIT/ROLLBACK.
-- No history, data backfills, function replacements, or trigger drops.
-- Catalog fingerprints are intentional exact comparisons, not whitespace normalization.
SET LOCAL search_path = pg_catalog, public;
SET LOCAL check_function_bodies = on;
SET LOCAL lock_timeout = '10s';
SELECT pg_catalog.pg_advisory_xact_lock(1279415124, 12274997);
''']
    # Stable lock ordering prevents writes between existing-row validation and attachment.
    out += ['LOCK TABLE ' + ', '.join('public.' + t['name'] for t in m['tables']) + ' IN SHARE ROW EXCLUSIVE MODE;\n']
    table_rows = ',\n'.join('(' + ','.join(map(quote,[t['name'],t['reference'],t['production']])) + ')' for t in m['tables'])
    function_rows = ',\n'.join('(' + ','.join([quote(f['signature']),quote(f['hash']),str(f.get('required',False)).lower()]) + ')' for f in m['functions']+m['dependencies'])
    trigger_rows = ',\n'.join('(' + ','.join(map(quote,[t['t'],t['n'],t['d'],t['ok']])) + ')' for t in m['triggers'])
    index_rows = ',\n'.join('(' + ','.join(map(quote,[i['t'],i['n'],i['d']])) + ')' for i in m['indexes'])
    catalog = '''DO $native_catalog$
DECLARE expected record; actual text; object_oid oid;
BEGIN
  IF current_setting('session_replication_role') <> 'origin' THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_REQUIRES_ORIGIN_REPLICATION_ROLE';
  END IF;
  FOR expected IN SELECT * FROM (VALUES
TABLE_ROWS
  ) AS contracts(name, reference_hash, production_hash) LOOP
    object_oid := to_regclass('public.' || quote_ident(expected.name));
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=object_oid AND relkind='r' AND NOT relispartition AND NOT relrowsecurity) THEN
      RAISE EXCEPTION 'NATIVE_RELATION_DRIFT: % (missing, partitioned, or RLS)', expected.name;
    END IF;
    SELECT md5(string_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,
      md5(coalesce(pg_get_expr(d.adbin,d.adrelid),'')))::text,E'\\n' ORDER BY a.attname))
      INTO actual FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
     WHERE a.attrelid=object_oid AND a.attnum>0 AND NOT a.attisdropped;
    IF actual IS DISTINCT FROM expected.reference_hash AND actual IS DISTINCT FROM expected.production_hash THEN
      RAISE EXCEPTION 'NATIVE_COLUMN_DRIFT: %', expected.name;
    END IF;
    -- Canonical bodies use unqualified relations. Refuse shadowing in this session.
    IF to_regclass(quote_ident(expected.name)) IS DISTINCT FROM object_oid THEN
      RAISE EXCEPTION 'NATIVE_RELATION_SHADOWED: %', expected.name;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
FUNCTION_ROWS
  ) AS functions(signature, fingerprint, required) LOOP
    object_oid := to_regprocedure('public.' || expected.signature);
    IF object_oid IS NULL THEN
      IF expected.required THEN RAISE EXCEPTION 'NATIVE_DEPENDENCY_MISSING: %', expected.signature; END IF;
    ELSIF md5(pg_get_functiondef(object_oid)) IS DISTINCT FROM expected.fingerprint THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_DRIFT: %', expected.signature;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
      AND proname=split_part(expected.signature,'(',1) AND oid IS DISTINCT FROM object_oid) THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_OVERLOAD_DRIFT: %', expected.signature;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
TRIGGER_ROWS
  ) AS triggers(relation, name, definition, enabled) LOOP
    SELECT oid INTO object_oid FROM pg_trigger
     WHERE tgrelid=to_regclass('public.' || quote_ident(expected.relation)) AND tgname=expected.name;
    IF object_oid IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE oid=object_oid AND NOT tgisinternal AND tgparentid=0
        AND pg_get_triggerdef(oid)=expected.definition AND tgenabled::text=expected.enabled
    ) THEN RAISE EXCEPTION 'NATIVE_TRIGGER_DRIFT: %.%', expected.relation, expected.name; END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
INDEX_ROWS
  ) AS indexes(relation, name, definition) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid=to_regclass('public.' || quote_ident(expected.relation)) AND c.relname=expected.name
      AND i.indisvalid AND i.indisready AND i.indislive AND i.indisunique AND i.indimmediate
      AND pg_get_indexdef(i.indexrelid)=expected.definition) THEN
      RAISE EXCEPTION 'NATIVE_UNIQUE_DEPENDENCY_DRIFT: %.%', expected.relation, expected.name;
    END IF;
  END LOOP;
END
$native_catalog$;
'''.replace('TABLE_ROWS',table_rows).replace('FUNCTION_ROWS',function_rows).replace('TRIGGER_ROWS',trigger_rows).replace('INDEX_ROWS',index_rows)
    out += [catalog, (HERE / 'row-checks.sql').read_text()]
    for f in m['functions']:
        # CREATE, never CREATE OR REPLACE: concurrent creation must fail closed.
        definition = f['definition'].replace('CREATE OR REPLACE FUNCTION','CREATE FUNCTION',1)
        assert '$native_ddl$' not in definition
        out += [f"DO $native_create$ BEGIN\n  IF to_regprocedure({quote('public.' + f['signature'])}) IS NULL THEN\n    EXECUTE $native_ddl${definition}$native_ddl$;\n  END IF;\nEND $native_create$;\n"]
    for t in m['triggers']:
        out += [f"DO $native_create$ BEGIN\n  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid={quote('public.'+t['t'])}::regclass AND tgname={quote(t['n'])}) THEN\n    EXECUTE {quote(t['d'])};\n  END IF;\nEND $native_create$;\n"]
    # Revalidate exact definitions and status after DDL, then assert no missing targets.
    out += [catalog, '''DO $native_complete$ BEGIN
  IF EXISTS (SELECT 1 FROM (VALUES
''' + ',\n'.join('('+quote('public.'+f['signature'])+')' for f in m['functions']) + ''') AS wanted(signature) WHERE to_regprocedure(signature) IS NULL) THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_INCOMPLETE_FUNCTIONS';
  END IF;
  IF (SELECT count(*) FROM pg_trigger t JOIN (VALUES
''' + ',\n'.join('('+quote(t['t'])+','+quote(t['n'])+')' for t in m['triggers']) + ''') AS wanted(relation,name)
    ON t.tgrelid=to_regclass('public.' || quote_ident(wanted.relation)) AND t.tgname=wanted.name) <> 97 THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_INCOMPLETE_TRIGGERS';
  END IF;
END $native_complete$;
''']
    return '\n'.join(out)

if __name__ == '__main__':
    (HERE / 'repair.sql').write_text(build())
