-- Coordinator: allocate the next migration number and journal entry. No historical backfill.
CREATE TABLE crm_attribution_coverage(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),started_at timestamptz NOT NULL DEFAULT clock_timestamp());
INSERT INTO crm_attribution_coverage DEFAULT VALUES;
CREATE TRIGGER crm_keep_attribution_coverage BEFORE UPDATE OR DELETE ON crm_attribution_coverage FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
CREATE TABLE crm_attribution_occurrences(
 id bigserial PRIMARY KEY,source_kind text NOT NULL,source_id text NOT NULL,stage text NOT NULL
 CHECK(stage IN ('inquiry','opportunity_created','opportunity_reviewed','application','boarding','live_merchant','residual_reconciled')),
 revision integer NOT NULL,deal_id integer,inquiry_id uuid,occurred_at timestamptz,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 time_basis text NOT NULL CHECK(time_basis IN ('source_timestamp','recorded_transition','staff_review')),
 valid boolean NOT NULL DEFAULT true,details jsonb NOT NULL DEFAULT '{}',replaces_id bigint UNIQUE REFERENCES crm_attribution_occurrences(id),
 UNIQUE(source_kind,source_id,stage,revision)
);
CREATE INDEX crm_attribution_occurrence_scope ON crm_attribution_occurrences(deal_id,recorded_at,stage);
CREATE TRIGGER crm_keep_attribution_occurrence BEFORE UPDATE OR DELETE ON crm_attribution_occurrences FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence();
CREATE FUNCTION crm_append_attribution_occurrence(kind text,key text,checkpoint text,deal integer,inquiry uuid,occurred timestamptz,basis text,is_valid boolean,facts jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE prior crm_attribution_occurrences%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(kind||':'||key||':'||checkpoint,0));
 SELECT * INTO prior FROM crm_attribution_occurrences WHERE source_kind=kind AND source_id=key AND stage=checkpoint ORDER BY revision DESC LIMIT 1;
 IF prior.id IS NOT NULL AND prior.deal_id IS NOT DISTINCT FROM deal AND prior.inquiry_id IS NOT DISTINCT FROM inquiry AND prior.occurred_at IS NOT DISTINCT FROM occurred AND prior.valid=is_valid AND prior.details=facts THEN RETURN; END IF;
 INSERT INTO crm_attribution_occurrences(source_kind,source_id,stage,revision,deal_id,inquiry_id,occurred_at,time_basis,valid,details,replaces_id)
 VALUES(kind,key,checkpoint,coalesce(prior.revision,0)+1,deal,inquiry,occurred,basis,is_valid,facts,prior.id);
END $$;
CREATE FUNCTION crm_capture_attribution_occurrence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n jsonb:=to_jsonb(NEW); o jsonb; d integer; i uuid; t timestamptz;
BEGIN
 IF TG_OP='UPDATE' THEN o:=to_jsonb(OLD); END IF;
 IF TG_TABLE_NAME='inbound_requests' THEN
  PERFORM crm_append_attribution_occurrence('inquiry',n->>'id','inquiry',(n->>'deal_id')::integer,(n->>'id')::uuid,(n->>'source_received_at')::timestamptz,'source_timestamp',true,jsonb_build_object('source',n->>'source_category','sourceType',n->>'source_type','sourceClass',n->>'source_class'));
 ELSIF TG_TABLE_NAME='deals' THEN
  d:=(n->>'id')::integer;i:=(n->>'inbound_request_id')::uuid;
  IF TG_OP='INSERT' OR n->>'inbound_request_id' IS DISTINCT FROM o->>'inbound_request_id' THEN
   PERFORM crm_append_attribution_occurrence('deal',d::text,'opportunity_created',d,i,((n->>'created_at')::timestamp AT TIME ZONE 'UTC'),'source_timestamp',true,'{}');
  END IF;
  IF coalesce(n->>'boarding_status','not_submitted')<>'not_submitted' AND NOT EXISTS(SELECT 1 FROM crm_attribution_occurrences WHERE source_kind='deal' AND source_id=d::text AND stage='boarding') THEN
   PERFORM crm_append_attribution_occurrence('deal',d::text,'boarding',d,i,clock_timestamp(),'recorded_transition',coalesce(n->>'boarding_status','not_submitted')<>'not_submitted',jsonb_build_object('status',n->>'boarding_status'));
  END IF;
 ELSIF TG_TABLE_NAME='merchant_applications' THEN
  IF n->>'submitted_at' IS NOT NULL OR o->>'submitted_at' IS NOT NULL THEN
   PERFORM crm_append_attribution_occurrence('application',n->>'id','application',(n->>'deal_id')::integer,NULL,((n->>'submitted_at')::timestamp AT TIME ZONE 'UTC'),'source_timestamp',n->>'submitted_at' IS NOT NULL,'{}');
  END IF;
 ELSIF TG_TABLE_NAME='merchant_mids' THEN
  IF n->>'activated_at' IS NOT NULL OR o->>'activated_at' IS NOT NULL THEN
   PERFORM crm_append_attribution_occurrence('merchant_mid',n->>'id','live_merchant',(n->>'deal_id')::integer,NULL,((n->>'activated_at')::timestamp AT TIME ZONE 'UTC'),'source_timestamp',n->>'activated_at' IS NOT NULL,'{}');
  END IF;
 ELSIF TG_TABLE_NAME='crm_finance_reviews' THEN
  PERFORM crm_append_attribution_occurrence('finance_review',n->>'line_id','residual_reconciled',(n->>'deal_id')::integer,NULL,(n->>'reviewed_at')::timestamptz,'source_timestamp',true,jsonb_build_object('lineId',n->>'line_id'));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_capture_inquiry AFTER INSERT OR UPDATE ON inbound_requests FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence();
CREATE TRIGGER crm_capture_deal_occurrence AFTER INSERT OR UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence();
CREATE TRIGGER crm_capture_application AFTER INSERT OR UPDATE ON merchant_applications FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence();
CREATE TRIGGER crm_capture_live_merchant AFTER INSERT OR UPDATE ON merchant_mids FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence();
CREATE TRIGGER crm_capture_residual_review AFTER INSERT ON crm_finance_reviews FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence();
