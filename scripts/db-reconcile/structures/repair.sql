-- Transaction body: caller owns BEGIN/COMMIT and production authorization.
-- PostgreSQL 16. No ledger writes, seed replay, data rewrites, or destructive DDL.
-- One DO statement makes this body atomic even if invoked without an outer transaction.
-- Bound lock acquisition; caller should also choose an appropriate statement_timeout.
DO $structures$
DECLARE
  r record;
  actual record;
  target oid;
  definition text;
BEGIN
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog, public', true);
  PERFORM pg_catalog.set_config('lock_timeout', '5s', true);
  -- Prevent two copies of this repair from racing; transaction-scoped, nonblocking.
  IF NOT pg_catalog.pg_try_advisory_xact_lock(1227, 483) THEN
    RAISE EXCEPTION 'Structure reconciliation is already running';
  END IF;

  -- Verify/lock prerequisites before DDL. Keep existing rows stable for uniqueness/checks.
  FOR r IN SELECT DISTINCT x.t FROM jsonb_to_recordset($manifest$[
  {
    "t": "agent_payouts",
    "n": "agent_user_id",
    "typ": "character varying",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "agent_payouts",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  },
  {
    "t": "contact_lead_scoring_jobs",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "vertical",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "fit_tier",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "source",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "promoted_at",
    "typ": "timestamp without time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3c9fdbee6a790a785deec6ee4c63300f"
  },
  {
    "t": "merchant_profiles",
    "n": "referral_code",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "inbound_requests",
    "n": "id",
    "typ": "uuid",
    "nn": true,
    "def": "f3b72bb359a50b640590970a2ab8e514"
  },
  {
    "t": "mi09_cohort_validation_runs",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
]$manifest$::jsonb) AS x(t text,n text,typ text,nn boolean,def text) ORDER BY x.t LOOP
    target := to_regclass(format('public.%I', r.t));
    IF target IS NULL OR NOT EXISTS (SELECT FROM pg_class WHERE oid=target AND relkind='r') THEN
      RAISE EXCEPTION 'Missing or nonordinary prerequisite table public.%', r.t;
    END IF;
    EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE', r.t);
  END LOOP;
  FOR r IN SELECT * FROM jsonb_to_recordset($manifest$[
  {
    "t": "agent_payouts",
    "n": "agent_user_id",
    "typ": "character varying",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "agent_payouts",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  },
  {
    "t": "contact_lead_scoring_jobs",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "vertical",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "fit_tier",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "source",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "promoted_at",
    "typ": "timestamp without time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "master_leads",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3c9fdbee6a790a785deec6ee4c63300f"
  },
  {
    "t": "merchant_profiles",
    "n": "referral_code",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "inbound_requests",
    "n": "id",
    "typ": "uuid",
    "nn": true,
    "def": "f3b72bb359a50b640590970a2ab8e514"
  },
  {
    "t": "mi09_cohort_validation_runs",
    "n": "status",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
]$manifest$::jsonb) AS x(t text,n text,typ text,nn boolean,def text) LOOP
    IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid=to_regclass(format('public.%I',r.t))
      AND attname=r.n AND attnum>0 AND NOT attisdropped AND format_type(atttypid,atttypmod)=r.typ) THEN
      RAISE EXCEPTION 'Prerequisite column type mismatch: %.% (expected %)', r.t,r.n,r.typ;
    END IF;
  END LOOP;
  IF EXISTS (SELECT FROM public.merchant_profiles WHERE referral_code IS NOT NULL GROUP BY referral_code HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Duplicate nonnull merchant referral codes; no repair applied';
  END IF;
  IF EXISTS (SELECT FROM public.mi09_cohort_validation_runs WHERE status NOT IN ('pending','running','completed','failed')) THEN
    RAISE EXCEPTION 'Invalid MI09 cohort run status; no repair applied';
  END IF;

  -- Latest Meta contracts: 0481 and 0483; constraints/indexes reconciled below.
  CREATE TABLE IF NOT EXISTS public.meta_website_delivery (
    event_name text NOT NULL,
    event_id uuid NOT NULL,
    first_attempt timestamptz NOT NULL DEFAULT now(),
    lease_token uuid,
    lease_until timestamptz,
    attempts integer NOT NULL DEFAULT 1,
    delivered_at timestamptz,
    last_result text NOT NULL DEFAULT 'sending'
  );
  CREATE TABLE IF NOT EXISTS public.meta_crm_feedback (
    request_id uuid NOT NULL,
    stage text NOT NULL,
    event_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    reviewed_by text NOT NULL,
    reviewed_at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'pending',
    attempts integer NOT NULL DEFAULT 0,
    next_attempt timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    cancelled_by text,
    cancelled_at timestamptz
  );
  IF EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
    AND relname IN ('meta_website_delivery','meta_crm_feedback')
    AND (relkind<>'r' OR relrowsecurity OR relforcerowsecurity)) THEN
    RAISE EXCEPTION 'Unexpected Meta relation kind or row-security policy; inspect before reconciliation';
  END IF;
  LOCK TABLE public.meta_website_delivery,public.meta_crm_feedback IN SHARE ROW EXCLUSIVE MODE;
  -- IF NOT EXISTS alone is insufficient: reject partial/wrong tables, types, nullability,
  -- generated/identity columns and defaults. Default hashes are pg_get_expr MD5 from
  -- the audited PostgreSQL 16 reference, not migration file hashes.
  FOR r IN SELECT * FROM jsonb_to_recordset($manifest$[
  {
    "t": "meta_website_delivery",
    "n": "event_name",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "event_id",
    "typ": "uuid",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "lease_token",
    "typ": "uuid",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "lease_until",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "delivered_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "first_attempt",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  },
  {
    "t": "meta_website_delivery",
    "n": "attempts",
    "typ": "integer",
    "nn": true,
    "def": "c4ca4238a0b923820dcc509a6f75849b"
  },
  {
    "t": "meta_website_delivery",
    "n": "last_result",
    "typ": "text",
    "nn": true,
    "def": "f7fe7b937795c0602892a5c29e9eb60e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "request_id",
    "typ": "uuid",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "stage",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "event_id",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "occurred_at",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "reviewed_by",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "sent_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "cancelled_by",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "cancelled_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "reviewed_at",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  },
  {
    "t": "meta_crm_feedback",
    "n": "state",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  },
  {
    "t": "meta_crm_feedback",
    "n": "attempts",
    "typ": "integer",
    "nn": true,
    "def": "cfcd208495d565ef66e7dff9f98764da"
  },
  {
    "t": "meta_crm_feedback",
    "n": "next_attempt",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  }
]$manifest$::jsonb) AS x(t text,n text,typ text,nn boolean,def text) LOOP
    SELECT format_type(a.atttypid,a.atttypmod) typ,a.attnotnull nn,
      md5(coalesce(pg_get_expr(d.adbin,d.adrelid),'')) def,a.attidentity ident,a.attgenerated gen
      INTO actual FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE a.attrelid=to_regclass(format('public.%I',r.t)) AND a.attname=r.n AND a.attnum>0 AND NOT a.attisdropped;
    IF NOT FOUND OR actual.typ IS DISTINCT FROM r.typ OR actual.nn IS DISTINCT FROM r.nn
      OR actual.def IS DISTINCT FROM r.def OR actual.ident<>'' OR actual.gen<>'' THEN
      RAISE EXCEPTION 'Meta column definition mismatch: %.%',r.t,r.n;
    END IF;
  END LOOP;
  IF EXISTS (SELECT FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
    WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('meta_website_delivery','meta_crm_feedback')
    AND a.attnum>0 AND NOT a.attisdropped AND NOT EXISTS (
      SELECT FROM jsonb_to_recordset($manifest$[
  {
    "t": "meta_website_delivery",
    "n": "event_name",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "event_id",
    "typ": "uuid",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "lease_token",
    "typ": "uuid",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "lease_until",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "delivered_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_website_delivery",
    "n": "first_attempt",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  },
  {
    "t": "meta_website_delivery",
    "n": "attempts",
    "typ": "integer",
    "nn": true,
    "def": "c4ca4238a0b923820dcc509a6f75849b"
  },
  {
    "t": "meta_website_delivery",
    "n": "last_result",
    "typ": "text",
    "nn": true,
    "def": "f7fe7b937795c0602892a5c29e9eb60e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "request_id",
    "typ": "uuid",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "stage",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "event_id",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "occurred_at",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "reviewed_by",
    "typ": "text",
    "nn": true,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "sent_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "cancelled_by",
    "typ": "text",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "cancelled_at",
    "typ": "timestamp with time zone",
    "nn": false,
    "def": "d41d8cd98f00b204e9800998ecf8427e"
  },
  {
    "t": "meta_crm_feedback",
    "n": "reviewed_at",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  },
  {
    "t": "meta_crm_feedback",
    "n": "state",
    "typ": "text",
    "nn": true,
    "def": "3d0c12821e68f0fc31291c72ad568aa9"
  },
  {
    "t": "meta_crm_feedback",
    "n": "attempts",
    "typ": "integer",
    "nn": true,
    "def": "cfcd208495d565ef66e7dff9f98764da"
  },
  {
    "t": "meta_crm_feedback",
    "n": "next_attempt",
    "typ": "timestamp with time zone",
    "nn": true,
    "def": "75230039beb12ce952f24927f2bfa2f2"
  }
]$manifest$::jsonb) AS x(t text,n text) WHERE x.t=c.relname AND x.n=a.attname)) THEN
    RAISE EXCEPTION 'Unexpected Meta columns; inspect before reconciliation';
  END IF;

  -- Validate existing named constraints rather than silently accepting name collisions.
  -- ADD CHECK/UNIQUE validates all existing rows; FK points to the current intake owner.
  FOR r IN SELECT * FROM jsonb_to_recordset($manifest$[
  {
    "t": "mi09_cohort_validation_runs",
    "n": "mi09_cohort_validation_runs_status_check",
    "d": "CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'completed'::text, 'failed'::text])))",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_event_id_key",
    "d": "UNIQUE (event_id)",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_pkey",
    "d": "PRIMARY KEY (request_id, stage)",
    "ok": true
  },
  {
    "t": "meta_website_delivery",
    "n": "meta_website_delivery_pkey",
    "d": "PRIMARY KEY (event_name, event_id)",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_request_id_fkey",
    "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id) ON DELETE CASCADE",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_state_check",
    "d": "CHECK ((state = ANY (ARRAY['pending'::text, 'retry'::text, 'sent'::text, 'blocked'::text, 'failed'::text, 'cancelled'::text])))",
    "ok": true
  },
  {
    "t": "merchant_profiles",
    "n": "merchant_profiles_referral_code_unique",
    "d": "UNIQUE (referral_code)",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_stage_check",
    "d": "CHECK ((stage = ANY (ARRAY['Contacted'::text, 'QualifiedLead'::text, 'ApplicationSubmitted'::text, 'Approved'::text, 'ConvertedLead'::text])))",
    "ok": true
  },
  {
    "t": "meta_website_delivery",
    "n": "meta_website_delivery_event_name_check",
    "d": "CHECK ((event_name = ANY (ARRAY['PageView'::text, 'Lead'::text])))",
    "ok": true
  }
]$manifest$::jsonb) AS x(t text,n text,d text,ok boolean) LOOP
    SELECT pg_get_constraintdef(c.oid) d,c.convalidated ok INTO actual FROM pg_constraint c
      WHERE c.conrelid=to_regclass(format('public.%I',r.t)) AND c.conname=r.n;
    IF FOUND THEN
      IF actual.d IS DISTINCT FROM r.d OR NOT actual.ok THEN
        RAISE EXCEPTION 'Conflicting or unvalidated constraint %.%',r.t,r.n;
      END IF;
    ELSE
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s',r.t,r.n,r.d);
    END IF;
  END LOOP;

  -- Includes indexes automatically created by PK/UNIQUE constraints, checked here too.
  FOR r IN SELECT * FROM jsonb_to_recordset($manifest$[
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_due",
    "d": "public.meta_crm_feedback USING btree (next_attempt) WHERE (state = ANY (ARRAY['pending'::text, 'retry'::text]))",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_event_id_key",
    "d": "UNIQUE public.meta_crm_feedback USING btree (event_id)",
    "ok": true
  },
  {
    "t": "master_leads",
    "n": "master_leads_status_source_idx",
    "d": "public.master_leads USING btree (status, source)",
    "ok": true
  },
  {
    "t": "merchant_profiles",
    "n": "merchant_profiles_referral_code_unique",
    "d": "UNIQUE public.merchant_profiles USING btree (referral_code)",
    "ok": true
  },
  {
    "t": "meta_crm_feedback",
    "n": "meta_crm_feedback_pkey",
    "d": "UNIQUE public.meta_crm_feedback USING btree (request_id, stage)",
    "ok": true
  },
  {
    "t": "master_leads",
    "n": "master_leads_promoted_at_idx",
    "d": "public.master_leads USING btree (promoted_at)",
    "ok": true
  },
  {
    "t": "agent_payouts",
    "n": "agent_payouts_agent_user_id_idx",
    "d": "public.agent_payouts USING btree (agent_user_id)",
    "ok": true
  },
  {
    "t": "agent_payouts",
    "n": "agent_payouts_status_idx",
    "d": "public.agent_payouts USING btree (status)",
    "ok": true
  },
  {
    "t": "master_leads",
    "n": "master_leads_fit_tier_idx",
    "d": "public.master_leads USING btree (fit_tier)",
    "ok": true
  },
  {
    "t": "meta_website_delivery",
    "n": "meta_website_delivery_pkey",
    "d": "UNIQUE public.meta_website_delivery USING btree (event_name, event_id)",
    "ok": true
  },
  {
    "t": "meta_website_delivery",
    "n": "meta_website_delivery_created",
    "d": "public.meta_website_delivery USING btree (first_attempt)",
    "ok": true
  },
  {
    "t": "master_leads",
    "n": "master_leads_vertical_idx",
    "d": "public.master_leads USING btree (vertical)",
    "ok": true
  },
  {
    "t": "contact_lead_scoring_jobs",
    "n": "contact_lead_scoring_jobs_status_idx",
    "d": "public.contact_lead_scoring_jobs USING btree (status)",
    "ok": true
  }
]$manifest$::jsonb) AS x(t text,n text,d text,ok boolean) LOOP
    target := to_regclass(format('public.%I',r.n));
    IF target IS NULL THEN
      definition := CASE WHEN r.d LIKE 'UNIQUE %' THEN 'UNIQUE ' ELSE '' END;
      EXECUTE format('CREATE %sINDEX %I ON %s',definition,r.n,regexp_replace(r.d,'^UNIQUE ',''));
      target := to_regclass(format('public.%I',r.n));
    END IF;
    SELECT regexp_replace(pg_get_indexdef(i.indexrelid),'^CREATE (UNIQUE )?INDEX [^ ]+ ON ',E'\\1') d,
      i.indisvalid AND i.indisready AND i.indislive AND i.indimmediate ok,
      i.indrelid INTO actual FROM pg_index i WHERE i.indexrelid=target;
    IF NOT FOUND OR actual.d IS DISTINCT FROM r.d OR NOT actual.ok
      OR actual.indrelid<>to_regclass(format('public.%I',r.t)) THEN
      RAISE EXCEPTION 'Conflicting or unusable index %.%',r.t,r.n;
    END IF;
  END LOOP;
END
$structures$;
