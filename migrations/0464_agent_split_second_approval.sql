CREATE TABLE IF NOT EXISTS agent_split_approvals (
 id uuid PRIMARY KEY, agent_id integer NOT NULL REFERENCES agents(id),
 expected_updated_at timestamp, old_percent integer, proposed_percent integer NOT NULL CHECK(proposed_percent BETWEEN 0 AND 100),
 requested_by varchar NOT NULL REFERENCES users(id), requester_version integer NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 approved_by varchar REFERENCES users(id), approved_at timestamptz, consumed_at timestamptz,
 CHECK(approved_by IS NULL OR approved_by<>requested_by)
);
CREATE INDEX IF NOT EXISTS agent_split_approvals_agent ON agent_split_approvals(agent_id,requested_at DESC);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION enforce_agent_split_approval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE approval agent_split_approvals%ROWTYPE;
BEGIN
 IF NEW.commission_split_percent IS NOT DISTINCT FROM OLD.commission_split_percent THEN RETURN NEW; END IF;
 SELECT * INTO approval FROM agent_split_approvals
 WHERE id::text=current_setting('crm.agent_split_approval',true) AND agent_id=OLD.id FOR UPDATE;
 IF NOT FOUND OR approval.approved_by IS NULL OR approval.approved_by=approval.requested_by
 OR approval.consumed_at IS NOT NULL OR approval.expires_at<=now()
 OR approval.expected_updated_at IS DISTINCT FROM OLD.updated_at
 OR approval.old_percent IS DISTINCT FROM OLD.commission_split_percent
 OR approval.proposed_percent IS DISTINCT FROM NEW.commission_split_percent
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=approval.requested_by AND role='admin' AND account_state='active' AND account_version=approval.requester_version)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=approval.approved_by AND role='admin' AND account_state='active') THEN
 RAISE EXCEPTION 'Commission split requires a current second administrator approval' USING ERRCODE='23514';
 END IF;
 UPDATE agent_split_approvals SET consumed_at=now() WHERE id=approval.id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS agents_split_second_approval ON agents;
CREATE TRIGGER agents_split_second_approval BEFORE UPDATE OF commission_split_percent ON agents FOR EACH ROW EXECUTE FUNCTION enforce_agent_split_approval();
