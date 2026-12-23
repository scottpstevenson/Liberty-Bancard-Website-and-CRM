CREATE TABLE IF NOT EXISTS crm_collaborations (
 id serial PRIMARY KEY,
 deal_id integer REFERENCES deals(id),
 company_id integer REFERENCES companies(id),
 owner_id varchar NOT NULL REFERENCES users(id),
 member_id varchar NOT NULL REFERENCES users(id),
 granted_by varchar NOT NULL REFERENCES users(id),
 command_id uuid NOT NULL,
 version integer NOT NULL DEFAULT 1,
 operations text[] NOT NULL DEFAULT ARRAY['summary','respond_to_task'] CHECK(operations=ARRAY['summary','respond_to_task']),
 expires_at timestamptz NOT NULL,
 granted_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 revoked_by varchar REFERENCES users(id),
 reason text,
 CHECK (num_nonnulls(deal_id,company_id)=1 AND owner_id<>member_id),
 UNIQUE(granted_by,command_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_current_deal_member ON crm_collaborations(deal_id,member_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_current_company_member ON crm_collaborations(company_id,member_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_member_grants ON crm_collaborations(member_id) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS crm_delegations (
 id serial PRIMARY KEY, grant_id integer NOT NULL REFERENCES crm_collaborations(id),
 task text NOT NULL CHECK(length(trim(task)) BETWEEN 1 AND 180),
 created_by varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, declined_at timestamptz, completed_at timestamptz,
 CHECK(declined_at IS NULL OR accepted_at IS NULL),
 CHECK(completed_at IS NULL OR accepted_at IS NOT NULL), UNIQUE(created_by,command_id)
);
CREATE INDEX IF NOT EXISTS crm_delegated_work ON crm_delegations(grant_id,id);
CREATE OR REPLACE FUNCTION crm_end_collaboration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='deals' THEN
   UPDATE crm_collaborations SET revoked_at=now(),reason='deal_changed' WHERE deal_id=NEW.id AND revoked_at IS NULL;
 ELSIF TG_TABLE_NAME='companies' THEN
   UPDATE crm_collaborations SET revoked_at=now(),reason='company_changed' WHERE company_id=NEW.id AND revoked_at IS NULL;
 ELSE
   UPDATE crm_collaborations SET revoked_at=now(),reason='account_changed' WHERE (member_id=NEW.id OR owner_id=NEW.id) AND revoked_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_end_deal_sharing ON deals;
CREATE TRIGGER crm_end_deal_sharing AFTER UPDATE ON deals FOR EACH ROW WHEN
 ((OLD.owner,OLD.contact_id,OLD.company_id,OLD.record_class,OLD.archived_at) IS DISTINCT FROM
 (NEW.owner,NEW.contact_id,NEW.company_id,NEW.record_class,NEW.archived_at)) EXECUTE FUNCTION crm_end_collaboration();
DROP TRIGGER IF EXISTS crm_end_company_sharing ON companies;
CREATE TRIGGER crm_end_company_sharing AFTER UPDATE ON companies FOR EACH ROW WHEN
 ((OLD.created_by_user_id,OLD.record_class) IS DISTINCT FROM (NEW.created_by_user_id,NEW.record_class)) EXECUTE FUNCTION crm_end_collaboration();
DROP TRIGGER IF EXISTS crm_end_account_sharing ON users;
CREATE TRIGGER crm_end_account_sharing AFTER UPDATE ON users FOR EACH ROW WHEN
 ((OLD.role,OLD.email,OLD.account_state) IS DISTINCT FROM (NEW.role,NEW.email,NEW.account_state)) EXECUTE FUNCTION crm_end_collaboration();
CREATE TABLE IF NOT EXISTS crm_collaboration_commands (
 actor_id varchar NOT NULL REFERENCES users(id), command_id uuid NOT NULL, fingerprint text NOT NULL,
 grant_id integer NOT NULL REFERENCES crm_collaborations(id), receipt jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,command_id)
);
CREATE OR REPLACE FUNCTION crm_end_contact_sharing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE crm_collaborations g SET revoked_at=now(),reason='contact_changed'
 FROM deals d WHERE d.id=g.deal_id AND d.contact_id=NEW.id AND g.revoked_at IS NULL;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_end_contact_sharing ON contacts;
CREATE TRIGGER crm_end_contact_sharing AFTER UPDATE ON contacts FOR EACH ROW WHEN
 ((OLD.archived_at,OLD.record_class) IS DISTINCT FROM (NEW.archived_at,NEW.record_class)
 OR (lower(btrim(coalesce(NEW.first_name,'')||' '||coalesce(NEW.last_name,'')))='liberty qatest'
 AND lower(coalesce(NEW.email,'')) ~ '^no-email-[0-9a-f-]+@no-email[.]libertybancard[.]internal$'
 AND right(regexp_replace(coalesce(NEW.phone,''),'[^0-9]','','g'),7) ~ '^55501[0-9]{2}$')) EXECUTE FUNCTION crm_end_contact_sharing();

CREATE OR REPLACE FUNCTION crm_fence_revocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Retired shares are immutable'; END IF;
 NEW.version=OLD.version+1;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_collaboration_version ON crm_collaborations;
CREATE TRIGGER crm_collaboration_version BEFORE UPDATE ON crm_collaborations FOR EACH ROW EXECUTE FUNCTION crm_fence_revocation();
CREATE OR REPLACE FUNCTION crm_end_marked_test_sharing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind='contacts' THEN
  -- A grant takes a shared lock on this contact. Wait for it before revoking.
  PERFORM id FROM contacts WHERE id::text=NEW.source_id FOR UPDATE;
  UPDATE crm_collaborations g SET revoked_at=now(),reason='contact_test'
  FROM deals d WHERE d.id=g.deal_id AND d.contact_id::text=NEW.source_id AND g.revoked_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_end_marked_test_sharing ON staff_test_records;
CREATE TRIGGER crm_end_marked_test_sharing AFTER INSERT OR UPDATE ON staff_test_records FOR EACH ROW EXECUTE FUNCTION crm_end_marked_test_sharing();
