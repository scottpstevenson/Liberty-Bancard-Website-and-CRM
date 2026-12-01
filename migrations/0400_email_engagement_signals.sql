CREATE TABLE IF NOT EXISTS email_engagement_signals (
  source text NOT NULL,
  message_id integer NOT NULL,
  signal text NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, message_id, signal),
  CONSTRAINT email_engagement_source_chk CHECK (source IN ('sequence','campaign')),
  CONSTRAINT email_engagement_signal_chk CHECK (signal IN ('open','click'))
);

CREATE INDEX IF NOT EXISTS cro07_provider_engagement_exposure_idx
  ON cro07_verified_outcomes (exposure_id)
  WHERE receipt_kind = 'signed_provider' AND kind IN ('open','click');
