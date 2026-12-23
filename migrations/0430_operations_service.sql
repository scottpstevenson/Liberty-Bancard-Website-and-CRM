-- Local support only: no delivery worker, outbox or provider effect.
CREATE TABLE crm_portal_replies (
 id bigserial PRIMARY KEY, ticket_id integer NOT NULL REFERENCES tickets(id),
 author_id varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL,
 content text NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 5000),
 audience text NOT NULL CHECK(audience='merchant'), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(author_id,command_id)
);
CREATE INDEX crm_portal_reply_thread ON crm_portal_replies(ticket_id,id);
CREATE TABLE crm_service_actions (
 ticket_id integer PRIMARY KEY REFERENCES tickets(id), next_action text NOT NULL,
 waiting_on_merchant boolean NOT NULL DEFAULT false, version integer NOT NULL DEFAULT 1,
 updated_by varchar NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_merchant_milestones (
 profile_id integer PRIMARY KEY REFERENCES merchant_profiles(id),
 milestone text NOT NULL, equipment text, tracking text, contact_name text, contact_email text,
 version integer NOT NULL DEFAULT 1, updated_by varchar NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
