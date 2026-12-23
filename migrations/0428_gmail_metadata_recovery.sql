-- Recovery never grants readiness. Incremental history must catch up from the pre-scan anchor.
CREATE TABLE IF NOT EXISTS crm_gmail_metadata_recovery (
 account_email text PRIMARY KEY REFERENCES gmail_mailbox_reader_state(account_email) ON DELETE RESTRICT,
 anchor_history_id text NOT NULL, page_token text, scanned integer NOT NULL DEFAULT 0,
 state text NOT NULL CHECK(state IN ('scanning','catchup')), version integer NOT NULL DEFAULT 1,
 last_error text, updated_at timestamptz NOT NULL DEFAULT now()
);
