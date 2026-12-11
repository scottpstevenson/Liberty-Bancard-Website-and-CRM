CREATE TABLE IF NOT EXISTS employee_training_progress (
  user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guide_id text NOT NULL,
  assigned_at timestamptz,
  assigned_by varchar,
  due_on date,
  completed_at timestamptz,
  signed_off_at timestamptz,
  signed_off_by varchar,
  CONSTRAINT employee_training_progress_pkey PRIMARY KEY (user_id, guide_id),
  CONSTRAINT employee_training_progress_guide_chk
    CHECK (guide_id IN ('prospecting', 'how-to-sell', 'statement-review', 'closing', 'onboarding', 'quick-start')),
  CONSTRAINT employee_training_progress_signoff_chk
    CHECK (signed_off_at IS NULL OR completed_at IS NOT NULL)
);
