ALTER TABLE saved_filters ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE saved_filters ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE saved_filters ADD COLUMN IF NOT EXISTS layout jsonb NOT NULL DEFAULT '{"version":1,"columns":[],"sorts":[],"viewType":"table"}'::jsonb;
ALTER TABLE saved_filters ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS crm_saved_view_grants (
 view_id integer NOT NULL REFERENCES saved_filters(id), member_id varchar NOT NULL REFERENCES users(id),
 granted_by varchar NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz, PRIMARY KEY(view_id,member_id)
);
