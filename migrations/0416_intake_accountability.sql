-- Explicit proposed service targets are stored separately from task completion deadlines.
CREATE TABLE IF NOT EXISTS crm_intake_accountability (
 source_kind text NOT NULL, source_id text NOT NULL, next_action text NOT NULL CHECK(length(trim(next_action)) BETWEEN 3 AND 1000),
 owner_id varchar NOT NULL REFERENCES users(id), escalation_owner_id varchar NOT NULL REFERENCES users(id),
 response_due_at timestamptz NOT NULL, responded_at timestamptz, waiting_reason text,
 paused_at timestamptz, closed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by varchar NOT NULL REFERENCES users(id), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 PRIMARY KEY(source_kind,source_id), CHECK(paused_at IS NULL OR length(trim(waiting_reason))>=3)
);
