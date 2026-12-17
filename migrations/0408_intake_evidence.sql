CREATE TABLE IF NOT EXISTS intake_evidence (
  receipt text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now(),
  domain text,
  hosts text[] NOT NULL DEFAULT '{}',
  dns_at timestamptz,
  network_token text,
  session_token text,
  wording_token text,
  facts jsonb NOT NULL,
  reviewed_by text,
  reviewed_at timestamptz,
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS intake_evidence_received_idx ON intake_evidence(received_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS intake_evidence_dns_idx ON intake_evidence(received_at) WHERE dns_at IS NULL AND domain IS NOT NULL;
