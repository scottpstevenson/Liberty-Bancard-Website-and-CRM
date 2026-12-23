CREATE TABLE crm_recovery_state (
 kind text NOT NULL CHECK(kind IN ('contact','deal')), record_id integer NOT NULL,
 state text NOT NULL CHECK(state IN ('archive','trash')), changed_by varchar NOT NULL REFERENCES users(id),
 changed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(kind,record_id)
);
CREATE TABLE crm_frozen_selections (
 id uuid PRIMARY KEY, actor_id varchar NOT NULL REFERENCES users(id), account_version integer NOT NULL,
 kind text NOT NULL CHECK(kind IN ('contact','deal')), operation text NOT NULL CHECK(operation IN ('archive','trash','restore')),
 filter_snapshot jsonb NOT NULL, selection jsonb NOT NULL, expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 created_at timestamptz NOT NULL DEFAULT now()
);
