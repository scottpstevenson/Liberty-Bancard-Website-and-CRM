ALTER TABLE partner_organizations
 ADD COLUMN IF NOT EXISTS archived_at timestamptz,
 ADD COLUMN IF NOT EXISTS archive_prior_status text,
 ADD COLUMN IF NOT EXISTS archive_version integer NOT NULL DEFAULT 1;
