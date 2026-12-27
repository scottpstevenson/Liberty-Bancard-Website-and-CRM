-- Migration 0324. Remove only the inspected predecessor with both successors active.
DO $recipient$
DECLARE r regclass := 'public.sfp_outreach_eligibility'::regclass;
BEGIN
  LOCK TABLE public.sfp_outreach_eligibility IN ACCESS EXCLUSIVE MODE NOWAIT;
  IF (SELECT count(*) FROM pg_index i
      WHERE i.indrelid=r AND i.indisunique AND i.indisvalid AND i.indisready AND i.indislive AND i.indimmediate
      AND pg_get_indexdef(i.indexrelid) IN (
        'CREATE UNIQUE INDEX sfp_outreach_run_business_recipient_policy_uidx ON public.sfp_outreach_eligibility USING btree (cohort_run_id, business_id, policy_version, normalized_value_hash)',
        'CREATE UNIQUE INDEX sfp_outreach_run_business_unresolved_policy_uidx ON public.sfp_outreach_eligibility USING btree (cohort_run_id, business_id, policy_version) WHERE (normalized_value_hash IS NULL)'
      ))<>2 THEN RAISE EXCEPTION 'Recipient protections missing'; END IF;
  IF EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid=r AND c.contype='u'
      AND c.conname='sfp_outreach_eligibility_cohort_run_id_business_id_policy_v_key'
      AND pg_get_constraintdef(c.oid)='UNIQUE (cohort_run_id, business_id, policy_version)') THEN
    ALTER TABLE public.sfp_outreach_eligibility DROP CONSTRAINT sfp_outreach_eligibility_cohort_run_id_business_id_policy_v_key RESTRICT;
  END IF;
  IF EXISTS(SELECT FROM pg_index i WHERE i.indrelid=r AND i.indisunique AND i.indpred IS NULL
    AND (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(i.indkey) WITH ORDINALITY k(num,n)
      JOIN pg_attribute a ON a.attrelid=r AND a.attnum=k.num WHERE k.n<=i.indnkeyatts)
      =ARRAY['cohort_run_id','business_id','policy_version']) THEN RAISE EXCEPTION 'Conflicting business-wide uniqueness'; END IF;
END $recipient$;
