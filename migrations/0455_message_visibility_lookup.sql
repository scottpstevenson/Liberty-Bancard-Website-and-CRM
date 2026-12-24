-- Register in the coordinator's separately committed concurrent-index phase.
CREATE INDEX CONCURRENTLY IF NOT EXISTS communication_events_send_identity_idx ON communication_events ((metadata#>>'{sfp,sendId}')) WHERE metadata#>>'{sfp,sendId}' IS NOT NULL;
