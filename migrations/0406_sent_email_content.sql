ALTER TABLE outbound_send_log ADD COLUMN IF NOT EXISTS sent_content jsonb;

CREATE TABLE IF NOT EXISTS sfp_seed_sent_emails (
  id serial PRIMARY KEY,
  occurrence_id uuid NOT NULL UNIQUE,
  recipient text NOT NULL,
  sender text NOT NULL,
  subject text NOT NULL,
  step integer NOT NULL,
  sent_at timestamptz NOT NULL,
  content jsonb NOT NULL
);
