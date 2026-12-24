-- Explicit company/person associations; names or shared mailboxes never grant access.
CREATE TABLE crm_partner_workspace_links (
 org_id integer NOT NULL REFERENCES partner_organizations(id), partner_id integer NOT NULL REFERENCES partners(id),
 company_id integer REFERENCES companies(id), linked_by varchar NOT NULL REFERENCES users(id), linked_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(partner_id), PRIMARY KEY(org_id,partner_id)
);
