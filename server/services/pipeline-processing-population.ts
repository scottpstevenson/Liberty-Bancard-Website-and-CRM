/** Last 30 completed UTC days, split into equal 15-day periods. Only full,
 * finite registered-MID evidence can classify zero activity or a decline. */
export const pipelineProcessingCtes=`
 processing_days AS (
  SELECT DISTINCT ON (m.deal_id,m.date) m.* FROM mid_daily_stats m JOIN scoped d ON d.id=m.deal_id AND d.mid=m.mid
  JOIN generate_series((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-30,(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-1,interval '1 day') day ON m.date=to_char(day,'YYYY-MM-DD')
  WHERE m.date>=to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-30,'YYYY-MM-DD')
    AND m.date<to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,'YYYY-MM-DD')
  ORDER BY m.deal_id,m.date,m.fetched_at DESC NULLS LAST,m.id DESC
 ), processing AS (
  SELECT deal_id,count(*)=30 AND bool_and(volume::text NOT IN ('NaN','Infinity','-Infinity') AND volume>=0) AS known,
   count(*)::int AS observed_days,sum(volume::numeric) AS total_volume,
   sum(volume::numeric) FILTER(WHERE date<to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-15,'YYYY-MM-DD')) AS first_volume,
   sum(volume::numeric) FILTER(WHERE date>=to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-15,'YYYY-MM-DD')) AS second_volume,
   CASE WHEN count(tx_count)=30 THEN sum(tx_count)::int END AS tx_count,
   CASE WHEN count(chargeback_count)=30 THEN sum(chargeback_count)::int END AS chargeback_count,
   max(date) AS latest_date,max(fetched_at) AS fetched_at,
   array_agg(volume ORDER BY date) AS sparkline
  FROM processing_days GROUP BY deal_id
 ), processing_facts AS (
  SELECT *,CASE WHEN known AND first_volume>0 THEN (second_volume-first_volume)/first_volume*100 END AS trend_pct FROM processing
 )`;
