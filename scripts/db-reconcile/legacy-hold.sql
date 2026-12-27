-- Restore only 0375's unattempted, unsubstantiated legacy classifications.
DO $legacy$
DECLARE n int; fingerprint text;
BEGIN
  LOCK TABLE public.contact_source_events IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*),md5(string_agg(id::text,',' ORDER BY id)) INTO n,fingerprint
    FROM public.contact_provider_projections p
WHERE p.provider='ghl' AND p.state IN('pending','retry') AND p.export_disposition='current_intake' AND p.source_kind='legacy' AND p.dispatch_count=0
AND NOT EXISTS(SELECT 1 FROM contact_source_events e WHERE e.contact_id=p.contact_id AND e.source_category IN('website_form','partner_referral','merchant_application','manual_crm') AND e.created_at >= (coalesce((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key='ghl_export_policy'),'2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC'));
  IF n=0 THEN RETURN; END IF;
  IF n<>6800 OR fingerprint IS DISTINCT FROM '44050ab944758621c53285f2badb1781'
    THEN RAISE EXCEPTION 'Legacy cohort changed'; END IF;
  UPDATE public.contact_provider_projections p
    SET export_disposition='historical_hold',export_reason='no_current_intake_evidence',updated_at=now()
WHERE p.provider='ghl' AND p.state IN('pending','retry') AND p.export_disposition='current_intake' AND p.source_kind='legacy' AND p.dispatch_count=0
AND NOT EXISTS(SELECT 1 FROM contact_source_events e WHERE e.contact_id=p.contact_id AND e.source_category IN('website_form','partner_referral','merchant_application','manual_crm') AND e.created_at >= (coalesce((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key='ghl_export_policy'),'2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC'));
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n<>6800 OR EXISTS(SELECT FROM public.contact_provider_projections p
WHERE p.provider='ghl' AND p.state IN('pending','retry') AND p.export_disposition='current_intake' AND p.source_kind='legacy' AND p.dispatch_count=0
AND NOT EXISTS(SELECT 1 FROM contact_source_events e WHERE e.contact_id=p.contact_id AND e.source_category IN('website_form','partner_referral','merchant_application','manual_crm') AND e.created_at >= (coalesce((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key='ghl_export_policy'),'2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC')))
    THEN RAISE EXCEPTION 'Legacy hold incomplete'; END IF;
END $legacy$;
