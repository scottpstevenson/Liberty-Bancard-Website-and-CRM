-- Only the closed CRM queue entry moves. Preserve the submitted source and work links.
ALTER TABLE crm_intake_accountability ADD COLUMN trashed_at timestamptz,
 ADD COLUMN trashed_by text,
 ADD CONSTRAINT crm_closed_intake_trash CHECK (
 (trashed_at IS NULL AND trashed_by IS NULL) OR
 (trashed_at IS NOT NULL AND trashed_by IS NOT NULL AND closed_at IS NOT NULL AND source_kind='forms'));
CREATE INDEX crm_intake_trash_recent ON crm_intake_accountability (trashed_at DESC,source_id)
 WHERE trashed_at IS NOT NULL;
