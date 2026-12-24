-- Keep communication evidence attached to the archived contact. Never merge
-- historical messages by subject, sender or proximity in time.
ALTER TABLE communication_events DROP CONSTRAINT IF EXISTS communication_events_contact_id_fkey,
  ADD CONSTRAINT communication_events_contact_id_fkey FOREIGN KEY(contact_id) REFERENCES contacts(id) ON DELETE RESTRICT NOT VALID;
--> statement-breakpoint
ALTER TABLE communication_events ADD COLUMN IF NOT EXISTS receipt_key text;
--> statement-breakpoint
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS comm_receipt_key_uidx ON communication_events(receipt_key);

--> statement-breakpoint
ALTER TABLE communication_events VALIDATE CONSTRAINT communication_events_contact_id_fkey;
