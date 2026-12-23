-- Share preferences only. Each record read retains its existing actor scope.
CREATE TABLE IF NOT EXISTS crm_saved_view_team_grants (
 view_id integer NOT NULL REFERENCES saved_filters(id) ON DELETE RESTRICT,
 team text NOT NULL CHECK(length(trim(team)) BETWEEN 1 AND 180),
 granted_by varchar NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 granted_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 PRIMARY KEY(view_id,team)
);
CREATE INDEX IF NOT EXISTS crm_saved_view_team_live ON crm_saved_view_team_grants(team,view_id) WHERE revoked_at IS NULL;
