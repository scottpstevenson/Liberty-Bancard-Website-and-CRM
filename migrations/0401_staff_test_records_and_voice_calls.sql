-- Additive. Staff-test markers keep labelled test submissions (and their review history) out of production lists and
-- queues without deleting anything. Voice call events are the durable, de-duplicated record of incoming Google Voice
-- call notifications that became CRM follow-up tasks. No historical backfill, no customer message is sent from either.
CREATE TABLE IF NOT EXISTS staff_test_records (
  source_kind text NOT NULL,
  source_id text NOT NULL,
  reason text NOT NULL,
  marked_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_kind, source_id),
  CONSTRAINT staff_test_records_kind_check CHECK (source_kind IN ('forms','merchants','applications','introductions','referrals','merchant_referrals'))
);

CREATE TABLE IF NOT EXISTS voice_call_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'google_voice',
  provider_message_id text NOT NULL,
  call_key text NOT NULL,
  called_number text NOT NULL,
  caller_number text,
  caller_name text,
  call_state text NOT NULL,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  contact_id integer REFERENCES contacts(id),
  task_id integer REFERENCES tasks(id),
  CONSTRAINT voice_call_events_state_check CHECK (call_state IN ('missed','voicemail','answered','unknown')),
  CONSTRAINT voice_call_events_provider_check CHECK (provider = 'google_voice'),
  CONSTRAINT voice_call_events_message_uidx UNIQUE (provider, provider_message_id),
  CONSTRAINT voice_call_events_call_key_uidx UNIQUE (provider, call_key)
);
CREATE INDEX IF NOT EXISTS voice_call_events_occurred_idx ON voice_call_events (occurred_at DESC);
