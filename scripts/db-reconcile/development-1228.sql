\set ON_ERROR_STOP on
-- One-time, development-only. Use psql -X in Liberty's Replit workspace.
-- Default is a full rollback. Never include this in the migration journal or a startup hook.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='40s';
SET LOCAL idle_in_transaction_session_timeout='20s';
SET LOCAL search_path=pg_catalog,public;
SET LOCAL timezone='UTC';

DO $identity$
BEGIN
  IF current_database() <> 'heliumdb' OR pg_is_in_recovery()
     OR (SELECT oid FROM pg_database WHERE datname=current_database()) <> 16384
     OR encode(sha256(convert_to((SELECT system_identifier::text FROM pg_control_system()),'UTF8')),'hex')
        IS DISTINCT FROM '92189c35f98cca5f2dca765d6e9d3dc1d0304a9ebcc85339a309dd9dd04fe74c'
     OR EXISTS (SELECT FROM pg_event_trigger)
  THEN RAISE EXCEPTION 'Refusing unverified development target'; END IF;
END $identity$;

LOCK TABLE drizzle.__drizzle_migrations, public.contact_provider_projections,
  public.ghl_projection_operations, public.system_settings IN SHARE MODE NOWAIT;
LOCK TABLE public.agent_payouts, public.contact_lead_scoring_jobs, public.master_leads,
  public.merchant_profiles, public.mi09_cohort_validation_runs, public.analytics_events,
  public.sfp_outreach_eligibility, public.cro03b_field_candidates, public.cro03c_request_hop_receipts,
  public.cro03c_commands, public.users, public.auth_actions, public.executive_weekly_snapshots,
  public.sending_identities IN ACCESS EXCLUSIVE MODE NOWAIT;

CREATE TEMP VIEW guard_state AS SELECT
  (SELECT count(*)=527 AND md5(string_agg(concat_ws('/',id,created_at,hash),',' ORDER BY id))='9e77fff202598e3794324777245d8c65'
   FROM drizzle.__drizzle_migrations) AS history_ok,
  (SELECT count(*)=20108 AND sum(dispatch_count)=0 AND count(*) FILTER(WHERE state='processing')=0
     AND md5(string_agg(concat_ws('/',id,contact_id,dispatch_count,state),',' ORDER BY id))='3cf3fb93e9f6639de78f12becdcac1db'
   FROM public.contact_provider_projections WHERE provider='ghl')
   AND NOT EXISTS (SELECT FROM public.ghl_projection_operations) AS exports_ok,
  (SELECT md5(string_agg(to_jsonb(s)::text,',' ORDER BY key)) FROM public.system_settings s
   WHERE key IN ('ghlSyncControl','ghl_export_policy')) AS controls;

CREATE TEMP VIEW dev_catalog AS
SELECT kind, count(*), md5(string_agg(row_data, E'\n' ORDER BY row_data COLLATE "C")) AS fingerprint
FROM (
  SELECT 'table' kind,json_build_array(relname,relkind,relrowsecurity,relforcerowsecurity)::text row_data
    FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','S','v','m')
  UNION ALL SELECT 'column',json_build_array(c.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid),a.attcollation::regcollation::text)::text
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL SELECT 'constraint',json_build_array(conrelid::regclass::text,conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred)::text FROM pg_constraint WHERE connamespace='public'::regnamespace
  UNION ALL SELECT 'index',json_build_array(pg_get_indexdef(indexrelid),indisvalid,indisready,indislive,indisreplident,indisclustered)::text
    FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relnamespace='public'::regnamespace
  UNION ALL SELECT 'trigger',json_build_array(pg_get_triggerdef(t.oid),tgenabled)::text FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE NOT tgisinternal AND c.relnamespace='public'::regnamespace
  UNION ALL SELECT 'routine',json_build_array(oid::regprocedure::text,pg_get_functiondef(oid))::text FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind IN ('f','p')
  UNION ALL SELECT 'view',json_build_array(relname,pg_get_viewdef(oid))::text FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('v','m')
  UNION ALL SELECT 'policy',json_build_array(tablename,policyname,permissive,roles,cmd,qual,with_check)::text FROM pg_policies WHERE schemaname='public'
  UNION ALL SELECT 'enum',json_build_array(t.typname,e.enumlabel,e.enumsortorder)::text FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid WHERE t.typnamespace='public'::regnamespace
) objects GROUP BY kind ORDER BY kind;

DO $reconcile$
DECLARE
  original jsonb;
  final_state jsonb;
  before_schema jsonb;
  desired constant jsonb := '{
    "table":"e0b81bbf5ed11534d15de092d8421be9","column":"550224fb170ffd605cb6a55dc00465f1",
    "index":"966b8ac8977dff05b36decf905360afd","constraint":"7732bee16836d43b1c2e9d2c7192ccaf",
    "trigger":"a6ff298ace8cee393b0d069fdbf80e9e","routine":"b1a696a90f3ceb50e215c4673aa387da",
    "view":"7a7df1f010f09455dcdd122a7d157f31"
  }';
  prior constant jsonb := desired || '{
    "column":"ea7eac2885f79216ce7d230336d628e1","constraint":"c7871fcc42b11d322cf182f5cd49397f",
    "index":"d22cdfecbe16d53f39bd375c1c040e68"
  }'::jsonb;
BEGIN
  SELECT to_jsonb(g) INTO original FROM pg_temp.guard_state g;
  IF (original @> '{"history_ok":true,"exports_ok":true}') IS NOT TRUE THEN
    RAISE EXCEPTION 'Development ledger or HighLevel baseline changed';
  END IF;
  SELECT jsonb_object_agg(kind,fingerprint) INTO before_schema FROM pg_temp.dev_catalog;
  IF before_schema = desired THEN
    RAISE NOTICE 'Development already reconciled';
    RETURN;
  END IF;
  IF before_schema IS DISTINCT FROM prior THEN RAISE EXCEPTION 'Unexpected development schema'; END IF;

  CREATE INDEX agent_payouts_agent_user_id_idx ON public.agent_payouts (agent_user_id);
  CREATE INDEX agent_payouts_status_idx ON public.agent_payouts (status);
  CREATE INDEX contact_lead_scoring_jobs_status_idx ON public.contact_lead_scoring_jobs (status);
  CREATE INDEX master_leads_fit_tier_idx ON public.master_leads (fit_tier);
  CREATE INDEX master_leads_promoted_at_idx ON public.master_leads (promoted_at);
  CREATE INDEX master_leads_status_source_idx ON public.master_leads (status, source);
  CREATE INDEX master_leads_vertical_idx ON public.master_leads (vertical);
  ALTER TABLE public.merchant_profiles ADD CONSTRAINT merchant_profiles_referral_code_unique UNIQUE (referral_code);
  ALTER TABLE public.mi09_cohort_validation_runs ADD CONSTRAINT mi09_cohort_validation_runs_status_check
    CHECK (status = ANY (ARRAY['pending'::text,'running'::text,'completed'::text,'failed'::text]));

  -- Keep continuous unique coverage while upgrading the application conflict target.
  CREATE UNIQUE INDEX liberty_dev_event_full ON public.analytics_events (event_id);
  DROP INDEX public.analytics_events_event_id_idx RESTRICT;
  ALTER INDEX public.liberty_dev_event_full RENAME TO analytics_events_event_id_idx;
  -- Both recipient-scoped successors must already be valid in the pinned starting schema.
  ALTER TABLE public.sfp_outreach_eligibility
    DROP CONSTRAINT sfp_outreach_eligibility_cohort_run_id_business_id_policy_v_key RESTRICT;

  -- Match the expression trees used in production. Keep the same bounds and allowed values.
  ALTER TABLE public.cro03b_field_candidates
    DROP CONSTRAINT cro03b_candidate_score_chk,
    ADD CONSTRAINT cro03b_candidate_score_chk CHECK (authority_rank >= 0 AND authority_rank <= 1000 AND (confidence >= 0 AND confidence <= 100));
  ALTER TABLE public.cro03c_request_hop_receipts
    DROP CONSTRAINT cro03c_hop_bounds_chk,
    ADD CONSTRAINT cro03c_hop_bounds_chk CHECK (hop_number >= 0 AND hop_number <= 99 AND bytes >= 0);
  ALTER TABLE public.cro03c_commands
    DROP CONSTRAINT cro03c_initial_validation_caps_chk,
    ADD CONSTRAINT cro03c_initial_validation_caps_chk CHECK (command_type <> 'initial_batch' OR
      ((caps->>'validationMaxUnits')::integer >= 1 AND (caps->>'validationMaxUnits')::integer <= 100
       AND (caps->>'validationMaxAmountMicros')::bigint >= 0 AND (caps->>'validationPriceScheduleVersion')::integer >= 1
       AND (caps->>'validationPriceScheduleHash') ~ '^[0-9a-f]{64}$'));
  ALTER TABLE public.users
    DROP CONSTRAINT users_account_state_supported,
    ADD CONSTRAINT users_account_state_supported CHECK (account_state::text = ANY (ARRAY['active'::varchar::text,'deactivated'::varchar::text]));
  ALTER TABLE public.auth_actions
    DROP CONSTRAINT auth_actions_delivery_disposition_check,
    ADD CONSTRAINT auth_actions_delivery_disposition_check CHECK (delivery_disposition::text = ANY
      (ARRAY['pending'::varchar::text,'sent'::varchar::text,'definite_failure'::varchar::text,'ambiguous'::varchar::text])),
    DROP CONSTRAINT auth_actions_purpose_check,
    ADD CONSTRAINT auth_actions_purpose_check CHECK (purpose::text = ANY
      (ARRAY['user_password_reset'::varchar::text,'user_email_verification'::varchar::text,'merchant_activation'::varchar::text,
        'partner_password_reset'::varchar::text,'partner_invite'::varchar::text,'partner_org_activation'::varchar::text,
        'partner_org_password_reset'::varchar::text,'agent_rep_invite'::varchar::text]));

  -- Defaults only. No existing values are rewritten.
  ALTER TABLE public.executive_weekly_snapshots
    ALTER COLUMN closed_won_revenue SET DEFAULT '0'::numeric,
    ALTER COLUMN closed_won_volume SET DEFAULT '0'::numeric,
    ALTER COLUMN gross_margin_pct SET DEFAULT '0'::numeric,
    ALTER COLUMN gross_profit SET DEFAULT '0'::numeric,
    ALTER COLUMN gross_profit_monthly SET DEFAULT '0'::numeric,
    ALTER COLUMN net_margin_pct SET DEFAULT '0'::numeric,
    ALTER COLUMN net_profit SET DEFAULT '0'::numeric,
    ALTER COLUMN net_profit_monthly SET DEFAULT '0'::numeric,
    ALTER COLUMN pipeline_value SET DEFAULT '0'::numeric;
  ALTER TABLE public.sending_identities ALTER COLUMN counter_date SET DEFAULT (now() AT TIME ZONE 'America/New_York');

  IF (SELECT jsonb_object_agg(kind,fingerprint) FROM pg_temp.dev_catalog) IS DISTINCT FROM desired THEN
    RAISE EXCEPTION 'Repaired schema differs from production';
  END IF;
  SELECT to_jsonb(g) INTO final_state FROM pg_temp.guard_state g;
  IF final_state IS DISTINCT FROM original THEN RAISE EXCEPTION 'Development ledger or export state changed'; END IF;
  RAISE NOTICE 'Matched production schema with unchanged development history and exports';
END $reconcile$;

-- Plan the actual conflict target without executing an insert.
EXPLAIN (COSTS OFF) INSERT INTO public.analytics_events(event_id) VALUES (NULL) ON CONFLICT(event_id) DO NOTHING;
DROP VIEW pg_temp.guard_state,pg_temp.dev_catalog;
\if :{?apply_dev}
  SELECT :'apply_dev' = 'liberty-development-1228' AS confirmed \gset
  \if :confirmed
    COMMIT;
  \else
    ROLLBACK;
    DO $$ BEGIN RAISE EXCEPTION 'Incorrect confirmation. Rolled back.'; END $$;
  \endif
\else
  ROLLBACK;
  \echo 'Rehearsal rolled back.'
\endif
