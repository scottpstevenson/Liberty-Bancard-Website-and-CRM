-- GoHighLevel settings read the latest activity and the last 24 hours; both scanned and sorted the whole log.
CREATE INDEX CONCURRENTLY IF NOT EXISTS ghl_activity_log_created_at_idx ON ghl_activity_log(created_at DESC,id DESC);
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS ghl_activity_log_contact_created_at_idx ON ghl_activity_log(contact_id,created_at DESC) WHERE contact_id IS NOT NULL;
--> statement-breakpoint
-- Lead Ops lists hot, warm, cold, then the rest; without this the first page sorts the whole registry.
CREATE INDEX CONCURRENTLY IF NOT EXISTS sunbiz_entities_priority_order_idx ON sunbiz_entities((CASE score WHEN 'hot' THEN 1 WHEN 'warm' THEN 2 WHEN 'cold' THEN 3 ELSE 4 END),enriched_at DESC NULLS LAST,created_at DESC,id DESC);
--> statement-breakpoint
-- Lead Ops lists the newest canonical businesses first.
CREATE INDEX CONCURRENTLY IF NOT EXISTS businesses_canonical_recent_idx ON businesses(created_at DESC,id DESC) WHERE record_class='canonical';
