CREATE INDEX CONCURRENTLY IF NOT EXISTS crm_deal_movement_period ON crm_deal_movements(recorded_at,deal_id,id);
