-- Append-only local command receipts provide audit and replay identity, without provider work.
CREATE TABLE IF NOT EXISTS crm_records_commands (
 actor_id varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL, kind text NOT NULL,
 fingerprint text NOT NULL, receipt jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,command_id)
);
CREATE INDEX IF NOT EXISTS crm_records_commands_kind ON crm_records_commands(kind,created_at);
