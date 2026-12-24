CREATE TABLE IF NOT EXISTS crm_company_relationship_reviews (
 id serial PRIMARY KEY, company_id integer NOT NULL REFERENCES companies(id), business_id integer NOT NULL REFERENCES businesses(id),
 source_kind text NOT NULL, source_id text NOT NULL, snapshot_hash text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','archived')),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 2000), proposed_by varchar NOT NULL REFERENCES users(id),
 reviewed_by varchar REFERENCES users(id), reviewed_at timestamptz, link_id integer REFERENCES crm_business_company_links(id),
 created_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 UNIQUE(company_id,business_id,source_kind,source_id,snapshot_hash)
);
-- Parent/location structure is explicit and never inferred from a DBA or domain.
CREATE TABLE IF NOT EXISTS crm_company_relationships (
 id serial PRIMARY KEY, parent_company_id integer NOT NULL REFERENCES companies(id), child_company_id integer NOT NULL REFERENCES companies(id),
 relationship text NOT NULL CHECK(relationship IN ('parent','location')), reviewed_by varchar NOT NULL REFERENCES users(id),
 reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), archived_at timestamptz,
 CHECK(parent_company_id<>child_company_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_company_relationship_active ON crm_company_relationships(parent_company_id,child_company_id,relationship) WHERE archived_at IS NULL;
