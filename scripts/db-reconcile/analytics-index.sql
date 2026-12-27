-- 0109 and shared/schema.ts require unqualified ON CONFLICT(event_id).
-- 0040's partial unique index cannot arbitrate that production statement.
DO $analytics$
DECLARE definition text;
BEGIN
  LOCK TABLE public.analytics_events IN SHARE MODE NOWAIT;
  SELECT pg_get_indexdef(indexrelid) INTO definition FROM pg_index
    WHERE indexrelid='public.analytics_events_event_id_idx'::regclass
      AND indisunique AND indisvalid AND indisready AND indislive AND NOT indisreplident AND NOT indisclustered;
  IF definition='CREATE UNIQUE INDEX analytics_events_event_id_idx ON public.analytics_events USING btree (event_id) WHERE (event_id IS NOT NULL)' THEN
    IF pg_relation_size('public.analytics_events')>16777216 THEN RAISE EXCEPTION 'Online analytics index review required'; END IF;
    CREATE UNIQUE INDEX liberty_analytics_full_candidate ON public.analytics_events(event_id);
    DROP INDEX public.analytics_events_event_id_idx RESTRICT;
    ALTER INDEX public.liberty_analytics_full_candidate RENAME TO analytics_events_event_id_idx;
  ELSIF definition IS DISTINCT FROM 'CREATE UNIQUE INDEX analytics_events_event_id_idx ON public.analytics_events USING btree (event_id)' THEN
    RAISE EXCEPTION 'Unexpected analytics index definition';
  END IF;
  -- Plan the application's exact conflict target. No analytics event is inserted.
  EXECUTE 'EXPLAIN INSERT INTO public.analytics_events(event_id) VALUES (NULL) ON CONFLICT(event_id) DO NOTHING';
END $analytics$;
