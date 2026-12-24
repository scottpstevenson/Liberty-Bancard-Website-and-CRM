-- Exact future audience is an additional held admission scope, never a replacement
-- for the current package, a release, a send claim or a provider permission.
CREATE TABLE IF NOT EXISTS crm_campaign_future_adoptions (
 revision_id uuid PRIMARY KEY REFERENCES crm_campaign_future_revisions(id) ON DELETE RESTRICT,
 actor_id text NOT NULL,command_id uuid NOT NULL,content_hash text NOT NULL,audience_hash text NOT NULL,
 audience_bindings jsonb NOT NULL CHECK(jsonb_typeof(audience_bindings)='array'),expires_at timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('adopted_held','rolled_back')),version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),rolled_back_at timestamptz
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_future_package_admitted(package_id uuid,contact_id integer,generation integer,email_hash text)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
  SELECT 1 FROM crm_campaign_future_adoptions a JOIN crm_campaign_future_revisions r ON r.id=a.revision_id
  JOIN campaigns c ON c.id=r.campaign_id AND c.status='draft'
  JOIN follow_up_sequences s ON s.id=r.sequence_id AND s.status='paused' AND s.retired_at IS NULL
  JOIN sfp_campaign_package_versions p ON p.id=r.package_version_id AND p.content_hash=a.content_hash
  CROSS JOIN LATERAL jsonb_array_elements(a.audience_bindings) binding
  WHERE r.package_version_id=package_id AND a.state='adopted_held'
   -- Preview expiry closes new adoption admission, without invalidating an
   -- already-released immutable journey. This pin is recorded-fact evidence;
   -- the canonical owner still requires its finite live release at every send.
   AND (a.expires_at>now() OR EXISTS(
    SELECT 1 FROM sequence_enrollments e WHERE e.sequence_id=r.sequence_id AND e.contact_id=$2
     AND e.status IN ('active','paused')
     AND e.metadata->'canonicalRelease'->'binding'->>'packageVersionId'=package_id::text
     AND e.metadata->'canonicalRelease'->'binding'->>'emailHash'=email_hash
     AND e.metadata->'canonicalRelease'->'binding'->>'emailGeneration'=generation::text
     AND coalesce(e.metadata->'canonicalRelease'->>'endedReason','')=''
   ))
   AND binding->>'contactId'=contact_id::text AND binding->>'generation'=generation::text
   AND binding->>'emailTokenHash'=email_hash
 );
$$;
