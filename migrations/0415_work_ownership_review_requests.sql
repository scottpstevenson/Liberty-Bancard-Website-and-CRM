-- A review request grants no access and does not transfer linked-record ownership.
CREATE TABLE IF NOT EXISTS crm_work_ownership_reviews (
 id serial PRIMARY KEY, task_id integer NOT NULL REFERENCES tasks(id), requested_by varchar NOT NULL REFERENCES users(id),
 proposed_assignee varchar NOT NULL REFERENCES users(id), reviewer_id varchar NOT NULL REFERENCES users(id),
 expected_fence integer NOT NULL, reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 2000),
 command_id uuid NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','declined','resolved','withdrawn')),
 decision_reason text, decided_by varchar REFERENCES users(id), decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 UNIQUE(requested_by,command_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_open_work_ownership_review ON crm_work_ownership_reviews(task_id,requested_by) WHERE state='pending';
