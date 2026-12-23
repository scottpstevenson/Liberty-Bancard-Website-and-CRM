-- Match the existing owned-only population using normalized dashboard identities.
CREATE INDEX CONCURRENTLY IF NOT EXISTS contacts_owner_identity_idx ON contacts(lower(btrim(assigned_to))) WHERE archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS deals_owner_identity_idx ON deals(lower(btrim(owner))) WHERE archived_at IS NULL AND record_class='production';
