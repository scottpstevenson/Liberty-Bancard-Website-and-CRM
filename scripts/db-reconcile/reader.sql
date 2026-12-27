-- One-time provisioning inside an administrator-owned transaction.
-- No login/password until privileges have been independently verified.
CREATE ROLE liberty_release_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE liberty_release_reader SET default_transaction_read_only = on;
ALTER ROLE liberty_release_reader SET statement_timeout = '12s';
CREATE SCHEMA liberty_release;
REVOKE ALL ON SCHEMA liberty_release FROM PUBLIC;
CREATE VIEW liberty_release.effects WITH (security_barrier=true) AS
SELECT
    (SELECT count(DISTINCT source) FROM public.crm_inbox_backfill_progress
      WHERE source IN ('canonical','audit','site') AND last_id >= 0)=3 AS inbox,
    (SELECT count(DISTINCT source_type) FROM public.conversion_evidence_checkpoints
      WHERE source_type IN ('inbound_request','statement_request','statement_upload','proposal_send',
        'merchant_application','deal_transition','phase7_feedback','qualified_reply'))=8 AS conversion,
    EXISTS(SELECT FROM public.crm_movement_baseline_progress WHERE last_id<=high_water) AS movement,
    EXISTS(SELECT FROM public.crm_movement_coverage WHERE started_at IS NOT NULL) AS movement_coverage,
    EXISTS(SELECT FROM public.crm_attribution_coverage WHERE started_at IS NOT NULL) AS attribution,
    EXISTS(SELECT FROM public.system_settings WHERE key='ghl_export_policy'
      AND value->>'currentIntakeSince' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      AND isfinite((value->>'currentIntakeSince')::timestamptz)) AS export_policy,
    (WITH cohort AS MATERIALIZED (
      SELECT id,contact_id,dispatch_count,state FROM public.contact_provider_projections
      WHERE provider='ghl' AND state IN ('pending','retry')
        AND created_at <= timestamp '2026-12-27 15:40:19.009151'
    ) SELECT count(*)=153071 AND sum(dispatch_count)=39
      AND md5(string_agg(concat_ws('/',id,contact_id,dispatch_count,state),',' ORDER BY id))='2634f4f0f1567867dccc57171461591e'
      AND (SELECT count(*)=43 AND count(*) FILTER (WHERE o.state='reserved')=0
        AND md5(string_agg(concat_ws('/',o.id,o.projection_id,o.contact_id,o.state),',' ORDER BY o.id))='dcf161c3c98ad2e94085284d9b19df7a'
        FROM public.ghl_projection_operations o JOIN cohort p ON p.id=o.projection_id)
    FROM cohort) AS protected_queue,
    (NOT EXISTS(SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state IN ('pending','retry','processing'))
      OR (EXISTS(SELECT FROM public.system_settings WHERE key='ghlSyncControl'
          AND value @> '{"enabled":false}'::jsonb
          AND NOT coalesce((value->>'transitioning')::boolean,false))
        AND EXISTS(SELECT FROM public.system_settings WHERE key='ghl_export_policy'
          AND value @> '{"existingPopulation":{"enabled":false}}'::jsonb)
        AND NOT EXISTS(SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state='processing')
        )) AS export_hold,
    NOT EXISTS(SELECT FROM public.contacts WHERE email_status='valid' AND email_validation_updated_at IS NULL) AS validation;
REVOKE ALL ON liberty_release.effects FROM PUBLIC;
GRANT USAGE ON SCHEMA liberty_release,drizzle TO liberty_release_reader;
GRANT SELECT ON liberty_release.effects TO liberty_release_reader;
GRANT SELECT (hash,created_at) ON drizzle.__drizzle_migrations TO liberty_release_reader;
