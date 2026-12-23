-- Observe existing durable writers in their own transactions. No provider,
-- scheduler, native reader setting, campaign status or outbound gate is changed.
CREATE INDEX IF NOT EXISTS crm_comm_receipt_native_message ON crm_communication_receipts(source,account_id,provider_message_id);
CREATE OR REPLACE FUNCTION crm_project_local_receipt(receipt uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r crm_communication_receipts; canonical integer; previous integer;
BEGIN
 SELECT * INTO r FROM crm_communication_receipts WHERE id=receipt;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECEIPT_UNAVAILABLE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM crm_communication_accounts WHERE source=r.source AND account_id=r.account_id AND state='active' FOR SHARE) THEN RETURN 'paused';END IF;
 SELECT canonical_event_id INTO canonical FROM crm_communication_identity_links WHERE observation_id=receipt;
 IF canonical IS NULL AND NOT (r.payload ? 'canonicalEventId') THEN
  SELECT CASE WHEN count(DISTINCT (c.payload->>'canonicalEventId')::integer)=1 THEN min((c.payload->>'canonicalEventId')::integer) END INTO canonical
   FROM crm_communication_receipts c WHERE c.source=r.source AND c.account_id=r.account_id AND c.provider_message_id=r.provider_message_id AND c.payload ? 'canonicalEventId';
  IF canonical IS NOT NULL THEN
   INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id)
    VALUES(receipt,canonical,'native_transaction',receipt) ON CONFLICT DO NOTHING;
  END IF;
 END IF;
 IF canonical IS NULL AND r.payload ? 'canonicalEventId' THEN
  canonical := (r.payload->>'canonicalEventId')::integer;
  IF NOT EXISTS(SELECT 1 FROM communication_events WHERE id=canonical) THEN RAISE EXCEPTION 'CANONICAL_EVENT_UNAVAILABLE'; END IF;
  INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id)
   VALUES(receipt,canonical,'native_transaction',receipt) ON CONFLICT DO NOTHING;
 END IF;
 IF canonical IS NULL THEN
  INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
   VALUES(r.source,r.account_id,'repair',r.id::text,'CANONICAL_MESSAGE_LINK_REQUIRED',1,jsonb_build_object('receiptId',r.id))
   ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING;
  RETURN 'review';
 END IF;
 UPDATE crm_communication_reviews SET state='resolved',resolution=jsonb_build_object('canonicalEventId',canonical),resolved_at=now(),version=version+1
  WHERE source=r.source AND account_id=r.account_id AND kind='repair' AND record_key=r.id::text AND state='open';
 RETURN 'linked';
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_capture_native_communication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb:=to_jsonb(NEW); m jsonb:=coalesce(j->'metadata','{}'::jsonb); src text; account text;
 event_id text; message_id text; thread_id text; happened timestamptz; event_kind text:='message'; direction text:='inbound';
 canonical integer; observation uuid; native uuid; payload jsonb; prior jsonb; existing integer;
BEGIN
 IF TG_TABLE_NAME='communication_events' THEN
  canonical:=(j->>'id')::integer;
  src:=CASE WHEN j->>'channel'='form' THEN 'form' WHEN j->>'channel'='call' THEN 'call'
    WHEN j->>'provider'='gmail' THEN 'gmail' WHEN j->>'provider'='smtp' THEN 'sales'
    WHEN j->>'provider'='ghl' THEN 'ghl' WHEN j->>'channel' IN ('chat','portal') AND j->>'provider' IN ('internal','manual') THEN 'site_chat' ELSE NULL END;
  IF src IS NULL THEN RETURN NEW;END IF;
  account:=coalesce(m->>'nativeAccountId',m->>'providerAccountId',m->>'mailboxId',m->>'locationId');
  -- The warm Gmail writer retains a fingerprint. Recover the actual mailbox
  -- from its durable evidence, never from an environment credential.
  IF src='gmail' AND m#>>'{websiteLifecycle,evidenceId}' ~ '^[0-9]+$' AND to_regclass('website_inbound_evidence') IS NOT NULL THEN
   EXECUTE 'SELECT account_email FROM website_inbound_evidence WHERE id=$1' INTO account USING (m#>>'{websiteLifecycle,evidenceId}')::integer;
  END IF;
  account:=coalesce(account,'unresolved:canonical:'||coalesce(j->>'provider','local'));
  event_id:='canonical:'||canonical;
  message_id:=coalesce(m->>'nativeMessageId',m#>>'{sfp,salesMessageId}',j->>'ghl_message_id',j->>'external_message_id',event_id);
  thread_id:=coalesce(m->>'nativeThreadId',m->>'threadId',m#>>'{sfp,threadId}');
  direction:=j->>'direction';
  event_kind:=CASE WHEN j->>'channel'='form' THEN 'form_activity' WHEN m->>'kind'='internal_note' THEN 'internal_note' ELSE 'message' END;
  happened:=(j->>'created_at')::timestamp AT TIME ZONE 'UTC';
 ELSIF TG_TABLE_NAME='website_inbound_evidence' THEN
  src:='gmail';account:=j->>'account_email';event_id:='gmail-evidence:'||(j->>'id');
  message_id:=j->>'provider_message_id';thread_id:=j->>'thread_id';
  happened:=coalesce((j->>'received_at')::timestamptz,(j->>'created_at')::timestamptz);
  event_kind:=CASE WHEN j->>'kind'='bounce' THEN 'delivery' ELSE 'message' END;
 ELSIF TG_TABLE_NAME='ghl_provider_event_receipts' THEN
  src:='ghl';account:=coalesce(j->>'location_id','unresolved:ghl');event_id:=j->>'event_key';
  message_id:=coalesce(j->>'remote_event_id',event_id);happened:=coalesce((j->>'event_at')::timestamptz,(j->>'received_at')::timestamp AT TIME ZONE 'UTC');
  event_kind:=CASE WHEN lower(j->>'event_type') LIKE '%message%' THEN 'message' ELSE 'form_activity' END;
 ELSE RAISE EXCEPTION 'UNSUPPORTED_NATIVE_RECEIPT'; END IF;
 payload:=jsonb_build_object('source',src,'accountId',account,'providerEventId',event_id,'providerMessageId',message_id,
   'nativeThreadId',thread_id,'occurredAt',to_char(happened AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'direction',direction,'kind',event_kind,'participants','[]'::jsonb);
 IF canonical IS NOT NULL THEN payload:=payload||jsonb_build_object('canonicalEventId',canonical);END IF;
 INSERT INTO crm_communication_accounts(source,account_id,direction,state)
  VALUES(src,account,'read','active') ON CONFLICT DO NOTHING;
 INSERT INTO crm_communication_receipts(source,account_id,provider_event_id,provider_message_id,native_thread_id,kind,direction,occurred_at,payload,payload_hash)
  VALUES(src,account,event_id,message_id,thread_id,event_kind,direction,happened,payload,md5(payload::text))
  ON CONFLICT(source,account_id,provider_event_id) DO NOTHING RETURNING id INTO observation;
 IF observation IS NULL THEN
  SELECT c.id,c.payload INTO observation,prior FROM crm_communication_receipts c WHERE source=src AND account_id=account AND provider_event_id=event_id;
  IF prior<>payload THEN RAISE EXCEPTION 'NATIVE_RECEIPT_CONTENT_CONFLICT'; END IF;
 END IF;
 INSERT INTO crm_communication_outbox(receipt_id) VALUES(observation) ON CONFLICT DO NOTHING;
 UPDATE crm_communication_accounts SET last_read_at=now() WHERE source=src AND account_id=account;
 -- Bind other retained observations of exactly this native message. A second
 -- canonical contact association is reviewable, never silently overwritten.
 IF canonical IS NOT NULL AND EXISTS(SELECT 1 FROM crm_communication_accounts WHERE source=src AND account_id=account AND state='active' FOR SHARE) THEN
  FOR native IN SELECT id FROM crm_communication_receipts WHERE source=src AND account_id=account AND provider_message_id=message_id LOOP
   SELECT canonical_event_id INTO existing FROM crm_communication_identity_links WHERE observation_id=native;
   IF existing IS NOT NULL AND existing<>canonical THEN
    INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
     VALUES(src,account,'identity',native::text,'CANONICAL_ASSOCIATION_CONFLICT',1,jsonb_build_object('receiptId',native,'canonicalEventId',canonical))
     ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING;
   ELSE
    INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id)
     VALUES(native,canonical,'native_transaction',native) ON CONFLICT DO NOTHING;
    PERFORM crm_project_local_receipt(native);
    UPDATE crm_communication_outbox SET state='applied',applied_at=now(),last_error=NULL WHERE receipt_id=native;
   END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS crm_capture_communication_event ON communication_events;
CREATE TRIGGER crm_capture_communication_event AFTER INSERT ON communication_events FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication();
DO $$ BEGIN
 IF to_regclass('website_inbound_evidence') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_gmail_evidence ON website_inbound_evidence;
  CREATE TRIGGER crm_capture_gmail_evidence AFTER INSERT ON website_inbound_evidence FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication();
 END IF;
 IF to_regclass('ghl_provider_event_receipts') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_ghl_receipt ON ghl_provider_event_receipts;
  CREATE TRIGGER crm_capture_ghl_receipt AFTER INSERT ON ghl_provider_event_receipts FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication();
 END IF;
END $$;
