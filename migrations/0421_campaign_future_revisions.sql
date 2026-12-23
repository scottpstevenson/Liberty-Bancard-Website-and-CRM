-- A future revision owns separate draft/paused runtime rows. Existing
-- enrollment.sequence_id and all original step IDs remain unchanged.
CREATE TABLE IF NOT EXISTS crm_campaign_future_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id text NOT NULL, command_id uuid NOT NULL,
 payload_hash text NOT NULL, parent_version_id uuid NOT NULL REFERENCES sfp_campaign_package_versions(id) ON DELETE RESTRICT,
 package_version_id uuid NOT NULL REFERENCES sfp_campaign_package_versions(id) ON DELETE RESTRICT,
 campaign_id integer NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
 sequence_id integer NOT NULL REFERENCES follow_up_sequences(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor_id,command_id)
);
