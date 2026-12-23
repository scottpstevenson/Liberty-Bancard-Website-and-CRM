-- Companies are relationship workspaces; businesses retain their inventory identity.
-- No matching, merging, classification, MID rewrite, or backfill occurs on migration.
CREATE TABLE IF NOT EXISTS crm_business_company_links (
 id serial PRIMARY KEY, company_id integer NOT NULL REFERENCES companies(id),
 business_id integer NOT NULL REFERENCES businesses(id), relationship text NOT NULL CHECK(relationship IN ('legal_entity','dba','location')),
 source_kind text NOT NULL, source_id text NOT NULL, reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 2000),
 reviewed_by varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), archived_at timestamptz, archived_by varchar REFERENCES users(id),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), UNIQUE(reviewed_by,command_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_one_workspace_per_business ON crm_business_company_links(business_id) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_company_business_active ON crm_business_company_links(company_id,business_id) WHERE archived_at IS NULL;
