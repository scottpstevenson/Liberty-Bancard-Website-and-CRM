-- Transaction body only. Refuse a changed population and any linked validation evidence.
DO $effects$
DECLARE affected integer;
BEGIN
  PERFORM set_config('search_path','pg_catalog, public',true);
  PERFORM set_config('lock_timeout','3s',true);
  LOCK TABLE public.contacts, public.validation_intents, public.system_settings IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO affected FROM public.contacts
    WHERE email_status='valid' AND email_validation_updated_at IS NULL;
  IF affected NOT IN (0,12) OR (affected=12 AND (
      SELECT md5(string_agg(c.id::text,',' ORDER BY c.id)) FROM public.contacts c
      WHERE c.email_status='valid' AND c.email_validation_updated_at IS NULL
    ) IS DISTINCT FROM '7bff75fda412807a3fc9e750a262a89c') OR EXISTS (
      SELECT FROM public.contacts c WHERE email_status='valid' AND email_validation_updated_at IS NULL
        AND (c.email_token_hash IS NOT NULL OR EXISTS (SELECT FROM public.validation_intents i WHERE i.contact_id=c.id))
  ) THEN RAISE EXCEPTION 'Review changed 0360 population or validation evidence'; END IF;
  UPDATE public.contacts SET email_status='unvalidated'
    WHERE email_status='valid' AND email_validation_updated_at IS NULL;
  IF EXISTS (SELECT FROM public.contacts WHERE email_status='valid' AND email_validation_updated_at IS NULL)
    THEN RAISE EXCEPTION 'Undated validations remain'; END IF;
  -- Exclude existing contacts from export. Never replace a configured policy.
  INSERT INTO public.system_settings(key,value,updated_at)
  VALUES ('ghl_export_policy','{"version":1,"existingPopulation":{"enabled":false},"currentIntakeSince":"2026-10-23T04:00:00Z","legacyPhases":{"deals":false,"tasks":false,"companies":false}}'::jsonb,now())
  ON CONFLICT(key) DO NOTHING;
  IF NOT EXISTS(SELECT FROM public.system_settings WHERE key='ghl_export_policy'
      AND value @> '{"existingPopulation":{"enabled":false}}'::jsonb
      AND value->>'currentIntakeSince' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      AND isfinite((value->>'currentIntakeSince')::timestamptz))
    THEN RAISE EXCEPTION 'Unsafe HighLevel policy or invalid cutoff'; END IF;
  INSERT INTO public.conversion_evidence_checkpoints(source_type,status,reason) VALUES
 ('inbound_request','partial','New canonical accepted sales requests only; historical reconciliation not run'),
 ('statement_request','partial','New durable requests only; historical reconciliation not run'),
 ('statement_upload','partial','New retained document bindings only; historical reconciliation not run'),
 ('proposal_send','partial','Definitive proposal email send timestamps; other channel evidence unavailable'),
 ('merchant_application','partial','Canonical started/submitted transitions; historical reconciliation not run'),
 ('deal_transition','partial','New Closed Won transitions; no inferred historical stage events'),
 ('phase7_feedback','unavailable','Signed provider subscription, authenticated reply reader continuity and human qualification coverage require certification'),
 ('qualified_reply','unavailable','Only verified message-linked human qualification can supply engagement; browser events excluded')
 ON CONFLICT DO NOTHING;
END $effects$;
