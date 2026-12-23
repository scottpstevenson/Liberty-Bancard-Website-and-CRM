ALTER TABLE crm_campaign_future_revisions ADD COLUMN IF NOT EXISTS setup jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_campaign_revision_reviews (
 revision_id uuid PRIMARY KEY REFERENCES crm_campaign_future_revisions(id) ON DELETE RESTRICT,
 content_hash text NOT NULL,setup_hash text NOT NULL,campaign_revision integer NOT NULL,
 preview_id integer NOT NULL REFERENCES campaign_previews(id) ON DELETE RESTRICT,
 actor_id text NOT NULL,command_id uuid NOT NULL,reviewed_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_campaign_revision_commands (
 actor_id text NOT NULL,command_id uuid NOT NULL,payload_hash text NOT NULL,result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(actor_id,command_id)
);
