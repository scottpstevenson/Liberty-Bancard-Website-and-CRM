-- Transaction precondition before ANY repair DDL. This does not change consent settings.
DO $hold$
DECLARE queue_count bigint; queue_hash text; attempts bigint;
BEGIN
  IF NOT pg_try_advisory_xact_lock(73190421) THEN RAISE EXCEPTION 'GHL control change in progress'; END IF;
  IF NOT EXISTS (SELECT FROM public.system_settings WHERE key='ghlSyncControl'
      AND value @> '{"enabled":false,"permissionsEnabled":false}'::jsonb
      AND NOT coalesce((value->>'transitioning')::boolean,false))
    OR EXISTS (SELECT FROM public.outbound_inflight_sends WHERE granted_epoch<0 AND expires_at>now())
    OR EXISTS (SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state='processing')
    THEN RAISE EXCEPTION 'GHL writes not demonstrably disabled and drained'; END IF;
  SELECT count(*),md5(string_agg(id::text,',' ORDER BY id)),sum(dispatch_count)
    INTO queue_count,queue_hash,attempts FROM public.contact_provider_projections
    WHERE provider='ghl' AND state IN ('pending','retry');
  IF queue_count<>153071 OR queue_hash IS DISTINCT FROM '8f394c58580b5c5a903f4d4b751603c0'
    OR attempts IS DISTINCT FROM 39 THEN RAISE EXCEPTION 'GHL backlog changed; review required'; END IF;
END $hold$;
