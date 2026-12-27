-- Only replace the exact, unpopulated, nonunique predecessor seen in the census.
DO $cover$
DECLARE def text;
BEGIN
  SELECT pg_get_indexdef(indexrelid) INTO def FROM pg_index
    WHERE indexrelid='public.mid_stats_deal_mid_date_idx'::regclass
      AND indisvalid AND indisready AND indislive AND NOT indisreplident AND NOT indisclustered;
  IF def='CREATE INDEX mid_stats_deal_mid_date_idx ON public.mid_daily_stats USING btree (deal_id, mid, date, fetched_at DESC, id DESC) INCLUDE (volume, tx_count, chargeback_count)' THEN RETURN; END IF;
  IF def IS DISTINCT FROM 'CREATE INDEX mid_stats_deal_mid_date_idx ON public.mid_daily_stats USING btree (deal_id, mid, date, fetched_at DESC, id DESC)'
    THEN RAISE EXCEPTION 'Unexpected MID index definition'; END IF;
  LOCK TABLE public.mid_daily_stats IN SHARE MODE NOWAIT;
  IF EXISTS (SELECT FROM public.mid_daily_stats) THEN RAISE EXCEPTION 'Online index review required'; END IF;
  CREATE INDEX liberty_mid_cover_candidate ON public.mid_daily_stats (deal_id,mid,date,fetched_at DESC,id DESC)
    INCLUDE (volume,tx_count,chargeback_count);
  DROP INDEX public.mid_stats_deal_mid_date_idx;
  ALTER INDEX public.liberty_mid_cover_candidate RENAME TO mid_stats_deal_mid_date_idx;
END $cover$;
