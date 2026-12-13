-- Main previously included 0404 without 0401–0403. A database at that
-- migration timestamp will skip the restored lower entries. Converge
-- forward while preserving the actual migration ledger and existing rows.
CREATE TABLE IF NOT EXISTS staff_test_records (
  source_kind text NOT NULL,
  source_id text NOT NULL,
  reason text NOT NULL,
  marked_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_kind, source_id),
  CONSTRAINT staff_test_records_kind_check
    CHECK (source_kind IN ('forms','merchants','applications','introductions','referrals','merchant_referrals','contacts'))
);
--> statement-breakpoint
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
  provider_status text,
  duration_seconds integer,
  CONSTRAINT voice_call_events_state_check CHECK (call_state IN ('missed','voicemail','answered','unknown')),
  CONSTRAINT voice_call_events_provider_check CHECK (provider IN ('google_voice','ghl')),
  CONSTRAINT voice_call_events_message_uidx UNIQUE (provider, provider_message_id),
  CONSTRAINT voice_call_events_call_key_uidx UNIQUE (provider, call_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS voice_call_events_occurred_idx ON voice_call_events (occurred_at DESC);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'voice_call_events'::regclass AND attname = 'provider_status' AND NOT attisdropped
  ) THEN
    ALTER TABLE voice_call_events ADD COLUMN provider_status text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'voice_call_events'::regclass AND attname = 'duration_seconds' AND NOT attisdropped
  ) THEN
    ALTER TABLE voice_call_events ADD COLUMN duration_seconds integer;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'voice_call_events'::regclass AND conname = 'voice_call_events_provider_check'
      AND convalidated AND strpos(pg_get_constraintdef(oid), quote_literal('ghl')) > 0
  ) THEN
    ALTER TABLE voice_call_events DROP CONSTRAINT IF EXISTS voice_call_events_provider_check;
    ALTER TABLE voice_call_events ADD CONSTRAINT voice_call_events_provider_check CHECK (provider IN ('google_voice','ghl'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'staff_test_records'::regclass AND conname = 'staff_test_records_kind_check'
      AND convalidated AND strpos(pg_get_constraintdef(oid), quote_literal('contacts')) > 0
  ) THEN
    ALTER TABLE staff_test_records DROP CONSTRAINT IF EXISTS staff_test_records_kind_check;
    ALTER TABLE staff_test_records ADD CONSTRAINT staff_test_records_kind_check
      CHECK (source_kind IN ('forms','merchants','applications','introductions','referrals','merchant_referrals','contacts'));
  END IF;
END $$;
