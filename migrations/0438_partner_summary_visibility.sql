-- Portal summaries require an explicit staff choice. Existing associations remain private.
ALTER TABLE crm_partner_workspace_links ADD COLUMN portal_visible boolean NOT NULL DEFAULT false;
ALTER TABLE crm_partner_workspace_links ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
