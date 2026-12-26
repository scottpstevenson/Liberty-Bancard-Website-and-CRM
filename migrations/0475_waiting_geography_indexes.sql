-- The free industry job looks up businesses that are on hold because their location is not settled.
-- Without these it reread its whole history, and every location, on each run and hit the 30-second limit.
-- Additive: indexes only.
CREATE INDEX IF NOT EXISTS sfp_classification_items_waiting_idx ON sfp_classification_items (business_id, created_at) WHERE state = 'skipped';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS business_locations_business_idx ON business_locations (business_id);
--> statement-breakpoint
-- Already present on long-lived databases (added by hand); a new database never got it.
CREATE INDEX IF NOT EXISTS idx_contacts_business_id ON contacts (business_id);
