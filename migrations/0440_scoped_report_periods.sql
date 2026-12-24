-- A run stores only a period. Sensitive populations are always rebuilt under current access.
ALTER TABLE crm_report_requests ADD COLUMN IF NOT EXISTS paused_at timestamptz;
CREATE TABLE IF NOT EXISTS crm_report_periods (
 request_id uuid NOT NULL REFERENCES crm_report_requests(id), opening timestamptz NOT NULL,
 closing timestamptz NOT NULL, generated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(request_id,closing), CHECK (opening<closing)
);
CREATE INDEX IF NOT EXISTS crm_report_owner ON crm_report_requests(user_id,account_version,created_at DESC);
