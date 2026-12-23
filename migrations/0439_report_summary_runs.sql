-- In-app snapshots only. This table enables no timer, email or provider work.
CREATE TABLE crm_report_runs (
 id uuid PRIMARY KEY, request_id uuid NOT NULL REFERENCES crm_report_requests(id),
 user_id varchar NOT NULL REFERENCES users(id), account_version integer NOT NULL,
 scheduled_for timestamptz NOT NULL, report jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(request_id,scheduled_for)
);
CREATE TRIGGER crm_keep_report_run BEFORE UPDATE OR DELETE ON crm_report_runs FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
