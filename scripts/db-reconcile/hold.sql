-- Transaction precondition before ANY repair DDL. This does not change consent settings.
DO $hold$
DECLARE queue_count bigint; queue_hash text; attempts bigint;
BEGIN
  IF NOT pg_try_advisory_xact_lock(73190421) THEN RAISE EXCEPTION 'GHL control change in progress'; END IF;
  LOCK TABLE public.contact_provider_projections, public.ghl_projection_operations, public.system_settings,
    public.outbound_inflight_sends IN SHARE ROW EXCLUSIVE MODE;
  IF NOT EXISTS (SELECT FROM public.system_settings WHERE key='ghlSyncControl'
      AND value @> '{"enabled":false,"permissionsEnabled":false}'::jsonb
      AND NOT coalesce((value->>'transitioning')::boolean,false))
    OR EXISTS (SELECT FROM public.outbound_inflight_sends WHERE granted_epoch<0 AND expires_at>now())
    OR EXISTS (SELECT FROM public.contact_provider_projections WHERE provider='ghl' AND state='processing')
    THEN RAISE EXCEPTION 'GHL writes not demonstrably disabled and drained'; END IF;
  SELECT count(*),md5(string_agg(id::text,',' ORDER BY id)),sum(dispatch_count)
    INTO queue_count,queue_hash,attempts FROM public.contact_provider_projections
    WHERE provider='ghl' AND state IN ('pending','retry') AND created_at<=timestamp '2026-12-27 15:40:19.009151';
  IF (WITH cohort AS MATERIALIZED (
      SELECT id,contact_id,dispatch_count,state FROM public.contact_provider_projections
      WHERE provider='ghl' AND state IN ('pending','retry')
        AND created_at <= timestamp '2026-12-27 15:40:19.009151'
    ) SELECT count(*)=153071 AND sum(dispatch_count)=39
      AND md5(string_agg(concat_ws('/',id,contact_id,dispatch_count,state),',' ORDER BY id))='2634f4f0f1567867dccc57171461591e'
      AND (SELECT count(*)=43 AND count(*) FILTER (WHERE o.state='reserved')=0
        AND md5(string_agg(concat_ws('/',o.id,o.projection_id,o.contact_id,o.state),',' ORDER BY o.id))='dcf161c3c98ad2e94085284d9b19df7a'
        FROM public.ghl_projection_operations o JOIN cohort p ON p.id=o.projection_id)
    FROM cohort) IS NOT TRUE OR queue_count<>153071 OR queue_hash IS DISTINCT FROM '8f394c58580b5c5a903f4d4b751603c0'
    OR attempts IS DISTINCT FROM 39 THEN RAISE EXCEPTION 'GHL backlog changed; review required'; END IF;
  -- Two new profile updates arrived after the backup snapshot. No new
  -- operation, counter, or unrelated row is allowed into the repair window.
  IF EXISTS (SELECT FROM public.contact_provider_projections WHERE provider='ghl'
       AND state IN ('pending','retry') AND created_at IS NULL)
    OR (SELECT CASE WHEN inet_server_addr() IS NULL AND current_database() ~ '^restored_[a-f0-9]{20}$' AND count(*)=0
               THEN false ELSE count(*)<>2 OR
         md5(string_agg(concat_ws('/',p.id,p.contact_id,p.dispatch_count,p.state),',' ORDER BY p.id))
           IS DISTINCT FROM '8b1ddb7d25113037b312365635e1d9a3'
         OR count(*) FILTER(WHERE p.source_kind='profile_update' AND p.state='pending'
            AND p.export_disposition='current_intake' AND p.dispatch_count=0
            AND NOT EXISTS(SELECT FROM public.ghl_projection_operations o WHERE o.projection_id=p.id))<>2 END
       FROM public.contact_provider_projections p
       WHERE p.provider='ghl' AND p.created_at>timestamp '2026-12-27 15:40:19.009151')
    THEN RAISE EXCEPTION 'Additional GHL projections changed; review required'; END IF;
END $hold$;
