-- Local recovery only. Does not register workers, enable readers or authorize sends.
CREATE TABLE IF NOT EXISTS crm_communication_accounts (
 source text NOT NULL CHECK(source IN ('gmail','sales','ghl','site_chat','form','call')),
 account_id text NOT NULL, owner_user_id text, direction text NOT NULL CHECK(direction IN ('read','write','bidirectional')),
 permissions jsonb NOT NULL DEFAULT '[]', state text NOT NULL DEFAULT 'closed',
 cursor text, cursor_expires_at timestamptz, last_read_at timestamptz, last_write_at timestamptz,
 last_error text, excluded integer NOT NULL DEFAULT 0 CHECK(excluded>=0), version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(source,account_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source text NOT NULL, account_id text NOT NULL,
 provider_event_id text NOT NULL, provider_message_id text NOT NULL, native_thread_id text,
 kind text NOT NULL CHECK(kind IN ('message','form_activity','internal_note','delivery')),
 direction text NOT NULL CHECK(direction IN ('inbound','outbound')), occurred_at timestamptz NOT NULL,
 payload jsonb NOT NULL, payload_hash text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source,account_id,provider_event_id),
 FOREIGN KEY(source,account_id) REFERENCES crm_communication_accounts(source,account_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_outbox (
 receipt_id uuid PRIMARY KEY REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','applied','failed','dead_letter')),
 attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
 last_error text, applied_at timestamptz
);
CREATE INDEX IF NOT EXISTS crm_comm_outbox_ready ON crm_communication_outbox(next_attempt_at,receipt_id) WHERE state IN ('pending','failed');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source text NOT NULL, account_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('identity','field_conflict','repair','uncertain_send')),
 record_key text NOT NULL, reason text NOT NULL, expected_version integer NOT NULL,
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','resolved','archived')),
 details jsonb NOT NULL DEFAULT '{}', resolution jsonb, owner_id text,
 version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz,
 FOREIGN KEY(source,account_id) REFERENCES crm_communication_accounts(source,account_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_comm_review_open ON crm_communication_reviews(source,account_id,kind,record_key) WHERE state='open';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_commands (
 actor_id text NOT NULL, command_id uuid NOT NULL, payload_hash text NOT NULL,
 result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,command_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_audit (
 id bigserial PRIMARY KEY, actor_id text NOT NULL, command_id text NOT NULL, action text NOT NULL,
 source text NOT NULL, account_id text NOT NULL, before_state jsonb, after_state jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
-- Associations reference evidence; they never copy message bodies into a company.
CREATE TABLE IF NOT EXISTS crm_communication_identity_links (
 observation_id uuid PRIMARY KEY REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT,
 canonical_event_id integer NOT NULL REFERENCES communication_events(id) ON DELETE RESTRICT,
 reviewed_by text NOT NULL, command_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
