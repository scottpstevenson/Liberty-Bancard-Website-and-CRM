-- History starts at installation; pre-install history is explicitly unavailable.
CREATE TABLE crm_movement_coverage (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), started_at timestamptz NOT NULL);
INSERT INTO crm_movement_coverage VALUES(true,clock_timestamp());
CREATE TABLE crm_deal_movements (
 id bigserial PRIMARY KEY, deal_id integer NOT NULL REFERENCES deals(id),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 event_kind text NOT NULL CHECK(event_kind IN ('baseline','created','changed')),
 before_state jsonb, after_state jsonb NOT NULL
);
CREATE INDEX crm_deal_movement_rebuild ON crm_deal_movements(deal_id,recorded_at,id);
CREATE FUNCTION crm_capture_deal_movement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b jsonb; a jsonb;
BEGIN
 a=jsonb_build_object('stage',NEW.stage,'owner',NEW.owner,'pipeline',NEW.pipeline,'recordClass',NEW.record_class,'archived',NEW.archived_at IS NOT NULL);
 IF TG_OP='UPDATE' THEN
 b=jsonb_build_object('stage',OLD.stage,'owner',OLD.owner,'pipeline',OLD.pipeline,'recordClass',OLD.record_class,'archived',OLD.archived_at IS NOT NULL);
 IF a=b THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO crm_deal_movements(deal_id,event_kind,before_state,after_state) VALUES(NEW.id,CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'changed' END,b,a);
 RETURN NEW;
END $$;
CREATE TRIGGER crm_capture_deal_movement AFTER INSERT OR UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION crm_capture_deal_movement();
CREATE FUNCTION crm_keep_operations_evidence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Operations evidence is append only'; END $$;
CREATE TRIGGER crm_keep_movement BEFORE UPDATE OR DELETE ON crm_deal_movements FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
CREATE TABLE crm_report_requests (
 id uuid PRIMARY KEY, user_id varchar NOT NULL REFERENCES users(id), account_version integer NOT NULL,
 definition jsonb NOT NULL, cadence text NOT NULL CHECK(cadence IN ('once','daily','weekly')),
 delivery text NOT NULL DEFAULT 'in_app' CHECK(delivery='in_app'), created_at timestamptz NOT NULL DEFAULT now()
);

-- Capture changes before taking the baseline, then commit bounded ID batches.
CREATE TABLE crm_movement_baseline_progress (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 high_water integer NOT NULL, last_id integer NOT NULL DEFAULT 0, complete boolean NOT NULL DEFAULT false
);
INSERT INTO crm_movement_baseline_progress(singleton,high_water) SELECT true,coalesce(max(id),0) FROM deals;
CREATE FUNCTION crm_protect_movement_baseline_deletion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT (SELECT complete FROM crm_movement_baseline_progress WHERE singleton) THEN
  RAISE EXCEPTION 'Movement baseline is being installed. Retry deletion after it completes.' USING ERRCODE='55P03';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER crm_protect_movement_baseline_deletion BEFORE DELETE ON deals FOR EACH ROW EXECUTE FUNCTION crm_protect_movement_baseline_deletion();
UPDATE crm_movement_coverage SET started_at=clock_timestamp();
-- migrate:deal-baseline-batches
