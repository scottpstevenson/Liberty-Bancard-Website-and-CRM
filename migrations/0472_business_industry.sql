-- Descriptive industry of a business (all industries, all states). Outreach targeting does not read these tables.
CREATE TABLE IF NOT EXISTS business_industries (
 business_id integer PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
 status text NOT NULL, industry text, specialty text, source text, confidence numeric(4,3),
 reason_codes jsonb NOT NULL DEFAULT '[]'::jsonb, evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
 evidence_hash text NOT NULL, rules_version integer NOT NULL, ai_priority integer, ai_input_hash text,
 held_asked_hash text, held_attempts integer NOT NULL DEFAULT 0, held_done boolean NOT NULL DEFAULT false,
 site_domain text, site_state text, site_types text, site_content_hash text,
 site_attempts integer NOT NULL DEFAULT 0, site_checked_at timestamptz,
 ai_answer jsonb, decided_by text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT business_industries_status_check CHECK (status IN ('assigned','held','unresolved','no_evidence')),
 CONSTRAINT business_industries_assigned_check CHECK ((status='assigned')=(industry IS NOT NULL) AND (status<>'assigned' OR (source IS NOT NULL AND confidence IS NOT NULL)))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS business_industries_ai_queue_idx ON business_industries(ai_priority,business_id) WHERE status IN ('unresolved','no_evidence') AND ai_priority IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS business_industries_industry_idx ON business_industries(industry,business_id) WHERE status='assigned';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS business_industry_history (
 id bigserial PRIMARY KEY, business_id integer NOT NULL, before jsonb, after jsonb NOT NULL,
 actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS business_industry_history_business_idx ON business_industry_history(business_id,id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS industry_ai_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), step text NOT NULL, model text NOT NULL, business_count integer NOT NULL,
 state text NOT NULL DEFAULT 'reserved', reserved_micros bigint NOT NULL, settled_micros bigint,
 prompt_tokens integer, cached_tokens integer, completion_tokens integer, error_code text, provider_reference text,
 created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 CONSTRAINT industry_ai_requests_step_check CHECK (step IN ('held','website')),
 CONSTRAINT industry_ai_requests_state_check CHECK (state IN ('reserved','settled','released','unclear')),
 CONSTRAINT industry_ai_requests_amount_check CHECK (reserved_micros>0 AND (settled_micros IS NULL OR settled_micros>=0))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS industry_ai_requests_created_idx ON industry_ai_requests(created_at);
