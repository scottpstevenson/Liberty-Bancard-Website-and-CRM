import catalog from "./crm.generated.json";
import type { NativeObjectEntry } from "./reconciler";

// Publish supplies relations, columns and foreign keys. Only install the reviewed
// native definitions absent from that schema. Never replace a drifted definition.
const literal = (s:string) => "'" + s.replaceAll("'", "''") + "'";
const values = (rows:string[][]) => rows.map(r=>"("+r.map(literal).join(",")+")").join(",\n");
const functions = values(catalog.functions.map(f=>[f.name, f.ddl]));
const triggers = values(catalog.triggers.map(t=>[t.name,t.relation,t.ddl]));
const triggerInstalls = values(catalog.triggers.map(t=>[t.name,t.relation,t.install ?? t.ddl]));
const required = [...new Set([...catalog.tables,...catalog.triggers.map(t=>t.relation)])];
const prerequisites = `
  NOT EXISTS (SELECT 1 FROM (VALUES ${values(required.map(t=>[t]))}) v(name)
    WHERE to_regclass('public.'||v.name) IS NULL)
  AND NOT EXISTS (SELECT 1 FROM (VALUES ('contacts','edit_version'),('companies','steward_user_id'),
    ('communication_events','receipt_key'),('inbox_items','source_projection')) v(rel,col)
    WHERE NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid=to_regclass('public.'||v.rel)
      AND attname=v.col AND NOT attisdropped))
  AND EXISTS (SELECT FROM pg_constraint WHERE conrelid=to_regclass('public.communication_events')
    AND conname='communication_events_contact_id_fkey' AND confrelid=to_regclass('public.contacts')
    AND confdeltype='r' AND convalidated)`;
const routineCheck = `
  SELECT v.name, p.oid IS NULL AS missing, pg_get_functiondef(p.oid)=v.ddl AS matches
  FROM (VALUES ${functions}) v(name,ddl) LEFT JOIN pg_proc p ON p.pronamespace='public'::regnamespace AND p.proname=v.name`;
const triggerCheck = `
  SELECT v.name, t.oid IS NULL AS missing, (pg_get_triggerdef(t.oid)=v.ddl AND t.tgenabled='O') AS matches
  FROM (VALUES ${triggers}) v(name,rel,ddl) LEFT JOIN pg_trigger t
    ON t.tgrelid=to_regclass('public.'||v.rel) AND t.tgname=v.name`;
const checks = routineCheck + " UNION ALL " + triggerCheck;
export const CRM_NATIVE_ENTRY:NativeObjectEntry = {
  id:"crm-reviewed-guards",version:"0409-0466",
  verifySql:`SELECT (${prerequisites}) AND NOT EXISTS (
    SELECT FROM (${checks}) checks WHERE missing OR matches IS NOT TRUE
  ) AS repair_verified`,
  installSql:`SET LOCAL lock_timeout='1500ms';
  SET LOCAL statement_timeout='45s';
  SET LOCAL search_path=public,pg_catalog;
  DO $crm_preflight$
  DECLARE obj record;
  BEGIN
    IF NOT (${prerequisites}) THEN RAISE EXCEPTION 'CRM_PUBLISH_PREREQUISITE_MISSING'; END IF;
    IF EXISTS (SELECT FROM (${checks}) checks WHERE NOT missing AND matches IS NOT TRUE)
      THEN RAISE EXCEPTION 'CRM_ROUTINE_DRIFT'; END IF;
    FOR obj IN SELECT * FROM (VALUES ${functions}) v(name,ddl) LOOP
      IF NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=obj.name)
        THEN EXECUTE replace(obj.ddl,'CREATE OR REPLACE FUNCTION public.'||obj.name||'(', 'CREATE FUNCTION public.'||obj.name||'('); END IF;
    END LOOP;
    FOR obj IN SELECT * FROM (VALUES ${triggerInstalls}) v(name,rel,ddl) ORDER BY rel,name LOOP
      IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid=to_regclass('public.'||obj.rel) AND tgname=obj.name)
        THEN EXECUTE obj.ddl; END IF;
    END LOOP;
  END $crm_preflight$;`,
};
/** Read-only list of the objects that fail the same comparison, for the administrator alert. */
export const CRM_NATIVE_MISMATCHES=`SELECT checks.name,(${prerequisites}) AS prerequisites FROM (${checks}) checks WHERE missing OR matches IS NOT TRUE ORDER BY 1`;
