/** Last 30 completed UTC days, split into equal 15-day periods. Only full,
 * finite registered-MID evidence can classify zero activity or a decline. */
// mid_daily_stats_mid_date_unique guarantees one reading per MID and date.
// Compute the 30 exact day keys once. Each scoped deal supplies one stage,
// so carrying it through grouping avoids a second potentially quadratic
// join to the same authorized cohort when PostgreSQL underestimates its size.
export const pipelineProcessingCtes=`
 processing_days AS (
  SELECT d.stage,m.deal_id,m.date,m.volume,m.tx_count,m.chargeback_count,m.fetched_at
  FROM scoped d JOIN mid_daily_stats m ON m.deal_id=d.id AND m.mid=d.mid
  WHERE m.date=ANY(ARRAY(SELECT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-n,'YYYY-MM-DD') FROM generate_series(1,30)n))
 ), processing AS (
  SELECT deal_id,max(stage) AS stage,count(*)=30 AND bool_and(volume::text NOT IN ('NaN','Infinity','-Infinity') AND volume>=0) AS known,
   count(*)::int AS observed_days,sum(volume::numeric) AS total_volume,
   sum(volume::numeric) FILTER(WHERE date<(SELECT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-15,'YYYY-MM-DD'))) AS first_volume,
   sum(volume::numeric) FILTER(WHERE date>=(SELECT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-15,'YYYY-MM-DD'))) AS second_volume,
   CASE WHEN count(tx_count)=30 THEN sum(tx_count)::int END AS tx_count,
   CASE WHEN count(chargeback_count)=30 THEN sum(chargeback_count)::int END AS chargeback_count,
   max(date) AS latest_date,max(fetched_at) AS fetched_at,
   array_agg(volume ORDER BY date) AS sparkline
  FROM processing_days GROUP BY deal_id
 ), processing_facts AS (
  SELECT *,CASE WHEN known AND first_volume>0 THEN (second_volume-first_volume)/first_volume*100 END AS trend_pct FROM processing
 )`;
