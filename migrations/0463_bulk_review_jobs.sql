CREATE TABLE IF NOT EXISTS crm_bulk_review_jobs (
 actor_id text NOT NULL,run_id uuid NOT NULL,command_id uuid NOT NULL,
 next_row integer NOT NULL DEFAULT 0 CHECK(next_row>=0),
 results jsonb NOT NULL DEFAULT '[]'::jsonb,
 state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','complete','interrupted')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,run_id),UNIQUE(actor_id,command_id)
);
