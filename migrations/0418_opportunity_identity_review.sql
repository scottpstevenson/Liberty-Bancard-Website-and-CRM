-- Intentionally no inference/backfill from contact type, name, stage or email.
ALTER TABLE deals ADD COLUMN IF NOT EXISTS opportunity_type text CHECK(opportunity_type IN ('merchant','partner_recruitment'));
CREATE TABLE IF NOT EXISTS crm_merchant_handoff_reviews (
 deal_id integer PRIMARY KEY REFERENCES deals(id), company_id integer NOT NULL REFERENCES companies(id),
 owner_id varchar NOT NULL REFERENCES users(id), assigned_agent_id integer REFERENCES agents(id), agent_disposition text NOT NULL CHECK(agent_disposition IN ('assigned','house_account','not_applicable')),
 location_business_id integer NOT NULL REFERENCES businesses(id), account_evidence_ref text NOT NULL,
 reviewed_by varchar NOT NULL REFERENCES users(id), reviewed_at timestamptz NOT NULL DEFAULT now(),
 deal_version_snapshot jsonb NOT NULL, version integer NOT NULL DEFAULT 1
);
