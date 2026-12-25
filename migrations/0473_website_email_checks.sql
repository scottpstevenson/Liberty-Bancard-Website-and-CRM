-- Free website email check: what kind of address was published, on which page, and a durable memory of each site check.

-- Labels on staged evidence. Existing rows stay unlabelled (NULL); no row is rewritten.
ALTER TABLE free_discovery_candidates
  ADD COLUMN IF NOT EXISTS email_kind text,
  ADD COLUMN IF NOT EXISTS evidence_kind text,
  ADD COLUMN IF NOT EXISTS source_url text;
--> statement-breakpoint
ALTER TABLE free_discovery_candidates DROP CONSTRAINT IF EXISTS free_discovery_candidates_email_kind_chk;
--> statement-breakpoint
ALTER TABLE free_discovery_candidates ADD CONSTRAINT free_discovery_candidates_email_kind_chk
  CHECK (email_kind IN ('business_inbox','named_person','provider_mailbox'));
--> statement-breakpoint
ALTER TABLE free_discovery_candidates DROP CONSTRAINT IF EXISTS free_discovery_candidates_evidence_kind_chk;
--> statement-breakpoint
ALTER TABLE free_discovery_candidates ADD CONSTRAINT free_discovery_candidates_evidence_kind_chk
  CHECK (evidence_kind IN ('mailto','visible_text','jsonld'));
--> statement-breakpoint

-- One row per business and website. A completed row is final for that website and rule version; only a changed website,
-- a newer rule version or a due retry after a temporary failure opens the site again.
CREATE TABLE IF NOT EXISTS website_email_checks (
  business_id integer NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  domain text NOT NULL,
  rule_version integer NOT NULL,
  status text NOT NULL DEFAULT 'claimed',
  outcome text,
  attempts integer NOT NULL DEFAULT 0,
  emails_found integer NOT NULL DEFAULT 0,
  emails_staged integer NOT NULL DEFAULT 0,
  pages_read jsonb NOT NULL DEFAULT '[]'::jsonb,
  generation_id uuid REFERENCES free_discovery_generations(id) ON DELETE SET NULL,
  claim_token uuid,
  claim_expires_at timestamptz,
  last_attempt_at timestamptz,
  next_retry_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_email_checks_pkey PRIMARY KEY (business_id, domain),
  CONSTRAINT website_email_checks_status_chk CHECK (status IN ('claimed','completed','retry','exhausted')),
  CONSTRAINT website_email_checks_outcome_chk
    CHECK (outcome IN ('emails_found','no_email','site_unavailable','temporary_failure')),
  CONSTRAINT website_email_checks_state_chk CHECK (
    (status <> 'claimed' OR (claim_token IS NOT NULL AND claim_expires_at IS NOT NULL))
    AND (status <> 'retry' OR next_retry_at IS NOT NULL)
    AND (status <> 'completed' OR (completed_at IS NOT NULL AND outcome IN ('emails_found','no_email','site_unavailable'))))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS website_email_checks_domain_idx ON website_email_checks(domain);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS website_email_checks_open_idx ON website_email_checks(status, next_retry_at) WHERE status IN ('claimed','retry');
