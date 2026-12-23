CREATE INDEX CONCURRENTLY IF NOT EXISTS mid_stats_deal_mid_date_idx ON mid_daily_stats(deal_id,mid,date,fetched_at DESC,id DESC) INCLUDE(volume,tx_count,chargeback_count);
