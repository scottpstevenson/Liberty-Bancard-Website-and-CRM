CREATE TABLE crm_staff_directory (
 user_id varchar PRIMARY KEY REFERENCES users(id), team text, is_test boolean NOT NULL DEFAULT false,
 updated_by varchar NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_operations_receipts (
 actor_id varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL, fingerprint text NOT NULL,
 receipt jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,command_id)
);
