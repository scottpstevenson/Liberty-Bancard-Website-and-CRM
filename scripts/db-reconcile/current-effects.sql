-- Transaction body only. Refuse a changed population and any linked validation evidence.
DO $effects$
DECLARE affected integer;
BEGIN
  PERFORM set_config('search_path','pg_catalog, public',true);
  PERFORM set_config('lock_timeout','3s',true);
  LOCK TABLE public.contacts, public.validation_intents, public.system_settings IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO affected FROM public.contacts
    WHERE email_status='valid' AND email_validation_updated_at IS NULL;
  IF affected NOT IN (0,12) OR EXISTS (
      SELECT FROM public.contacts c WHERE email_status='valid' AND email_validation_updated_at IS NULL
        AND (c.email_token_hash IS NOT NULL OR EXISTS (SELECT FROM public.validation_intents i WHERE i.contact_id=c.id))
  ) THEN RAISE EXCEPTION 'Review changed 0360 population or validation evidence'; END IF;
  UPDATE public.contacts SET email_status='unvalidated'
    WHERE email_status='valid' AND email_validation_updated_at IS NULL;
  IF EXISTS (SELECT FROM public.contacts WHERE email_status='valid' AND email_validation_updated_at IS NULL)
    THEN RAISE EXCEPTION 'Undated validations remain'; END IF;
  -- Persist the existing runtime defaults only. Never replace a configured policy.
  INSERT INTO public.system_settings(key,value,updated_at)
  VALUES ('ghl_export_policy','{"version":1,"currentIntakeSince":"2026-10-23T04:00:00Z","legacyPhases":{"deals":false,"tasks":false,"companies":false}}'::jsonb,now())
  ON CONFLICT(key) DO NOTHING;
END $effects$;
