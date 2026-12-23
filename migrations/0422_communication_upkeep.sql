-- Only deterministic derived last-touch is implemented. Opt-outs, ownership,
-- stage, consent and outbound release have no writable field in this policy.
CREATE TABLE IF NOT EXISTS crm_communication_upkeep_policy (
 source text NOT NULL, account_id text NOT NULL, enabled boolean NOT NULL DEFAULT false,
 field text NOT NULL CHECK(field='last_contacted_at'),
 PRIMARY KEY(source,account_id,field),
 FOREIGN KEY(source,account_id) REFERENCES crm_communication_accounts(source,account_id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_communication_upkeep_receipts (
 command_id uuid PRIMARY KEY, receipt_id uuid NOT NULL REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT,
 contact_id integer NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
 before_state jsonb NOT NULL, after_state jsonb NOT NULL, source_version integer NOT NULL,
 state text NOT NULL CHECK(state IN ('applied','undone')), actor_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), undone_at timestamptz
);
