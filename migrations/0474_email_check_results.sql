-- Keeps ZeroBounce's exact answer next to the existing append-only receipt, and records nationwide checking runs.
-- Additive. provider_observations stays the only send authority; nothing here allows a send or spends a credit.
CREATE TABLE IF NOT EXISTS email_check_results (
  operation_id uuid PRIMARY KEY REFERENCES provider_operations(id) ON DELETE RESTRICT,
  email_token_hash text NOT NULL
    CONSTRAINT email_check_results_hash_check CHECK (email_token_hash ~ '^[a-f0-9]{64}$'),
  label text NOT NULL
    CONSTRAINT email_check_results_label_check CHECK (label IN ('valid','shared_inbox','catch_all','unknown','invalid','spam_trap','abuse','disposable','global_suppression','do_not_mail')),
  provider_status text,
  provider_sub_status text,
  checked_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS email_check_results_address_idx ON email_check_results (email_token_hash, checked_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS nationwide_email_check_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'running'
    CONSTRAINT nationwide_email_check_runs_state_check CHECK (state IN ('running','finished','stopped')),
  credit_limit integer NOT NULL
    CONSTRAINT nationwide_email_check_runs_limit_check CHECK (credit_limit > 0),
  credits_used integer NOT NULL DEFAULT 0
    CONSTRAINT nationwide_email_check_runs_used_check CHECK (credits_used >= 0 AND credits_used <= credit_limit),
  processed integer NOT NULL DEFAULT 0,
  stop_reason text,
  started_by text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
--> statement-breakpoint
-- One run at a time.
CREATE UNIQUE INDEX IF NOT EXISTS nationwide_email_check_runs_single_uidx ON nationwide_email_check_runs (state) WHERE state = 'running';
--> statement-breakpoint
-- The daily credit limit counts today's ZeroBounce operations before every check.
CREATE INDEX IF NOT EXISTS provider_operations_zerobounce_day_idx ON provider_operations (created_at) WHERE provider = 'zerobounce';
