CREATE TABLE IF NOT EXISTS crm_deal_changes (
 actor_id text NOT NULL, command_id uuid NOT NULL,
 operation text NOT NULL CHECK(operation IN ('archive','restore')),
 selection jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,command_id)
);
