ALTER TABLE outbound_send_log ADD COLUMN IF NOT EXISTS smtp_receipt jsonb;
--> statement-breakpoint
ALTER TABLE sfp_seed_sent_emails ADD COLUMN IF NOT EXISTS smtp_receipt jsonb;
