CREATE TABLE IF NOT EXISTS crm_communication_native_links (
 observation_id uuid PRIMARY KEY REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT,
 native_table text NOT NULL CHECK(native_table IN ('live_chat_messages','inbound_requests')),
 native_id text NOT NULL,contact_id integer REFERENCES contacts(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_capture_first_party_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb:=to_jsonb(NEW);src text;account text;direction text:='inbound';kind text;happened timestamptz;event jsonb;receipt uuid;
BEGIN
 IF TG_TABLE_NAME='live_chat_messages' THEN
  src:='site_chat';account:='first_party:site_chat';kind:=CASE WHEN j->>'sender_type' IN ('visitor','agent') THEN 'message' ELSE 'internal_note' END;
  direction:=CASE WHEN j->>'sender_type'='visitor' THEN 'inbound' ELSE 'outbound' END;
  happened:=(j->>'created_at')::timestamp AT TIME ZONE 'UTC';
 ELSIF TG_TABLE_NAME='inbound_requests' THEN
  IF coalesce(j->>'caller_scope','') NOT LIKE 'public:%' OR coalesce(j->>'source_category','')<>'website_form' THEN RETURN NEW;END IF;
  src:='form';account:='first_party:website_forms';kind:='form_activity';happened:=(j->>'source_received_at')::timestamptz;
 ELSE RAISE EXCEPTION 'UNSUPPORTED_FIRST_PARTY_RECEIPT';END IF;
 event:=jsonb_build_object('source',src,'accountId',account,'providerEventId',TG_TABLE_NAME||':'||(j->>'id'),
   'providerMessageId',j->>'id','nativeThreadId',coalesce(j->>'chat_id',j->>'id'),'occurredAt',to_char(happened AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'direction',direction,'kind',kind,'participants','[]'::jsonb,'nativeTable',TG_TABLE_NAME,'nativeId',j->>'id');
 INSERT INTO crm_communication_accounts(source,account_id,direction,state) VALUES(src,account,'read','active') ON CONFLICT DO NOTHING;
 INSERT INTO crm_communication_receipts(source,account_id,provider_event_id,provider_message_id,native_thread_id,kind,direction,occurred_at,payload,payload_hash)
  VALUES(src,account,event->>'providerEventId',j->>'id',event->>'nativeThreadId',kind,direction,happened,event,md5(event::text))
  ON CONFLICT(source,account_id,provider_event_id) DO NOTHING RETURNING id INTO receipt;
 IF receipt IS NOT NULL THEN INSERT INTO crm_communication_outbox(receipt_id) VALUES(receipt);END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 IF to_regclass('live_chat_messages') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_site_chat ON live_chat_messages;
  CREATE TRIGGER crm_capture_site_chat AFTER INSERT ON live_chat_messages FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt();
 END IF;
 IF to_regclass('inbound_requests') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_public_form ON inbound_requests;
  CREATE TRIGGER crm_capture_public_form AFTER INSERT ON inbound_requests FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt();
 END IF;
 IF to_regprocedure('crm_project_canonical_receipt(uuid)') IS NULL THEN
  ALTER FUNCTION crm_project_local_receipt(uuid) RENAME TO crm_project_canonical_receipt;
 END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_project_local_receipt(receipt uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r crm_communication_receipts;contact integer;found_native boolean:=false;
BEGIN
 SELECT * INTO r FROM crm_communication_receipts WHERE id=receipt;
 IF NOT FOUND THEN RAISE EXCEPTION 'RECEIPT_UNAVAILABLE';END IF;
 IF NOT (r.payload ? 'nativeTable') THEN RETURN crm_project_canonical_receipt(receipt);END IF;
 IF NOT EXISTS(SELECT 1 FROM crm_communication_accounts WHERE source=r.source AND account_id=r.account_id AND state='active' FOR SHARE) THEN RETURN 'paused';END IF;
 IF r.source='site_chat' AND r.account_id='first_party:site_chat' AND r.payload->>'nativeTable'='live_chat_messages' THEN
  SELECT c.contact_id,true INTO contact,found_native FROM live_chat_messages m JOIN live_chats c ON c.id=m.chat_id
   WHERE m.id=(r.payload->>'nativeId')::integer AND m.id::text=r.provider_message_id;
 ELSIF r.source='form' AND r.account_id='first_party:website_forms' AND r.payload->>'nativeTable'='inbound_requests' THEN
  SELECT i.contact_id,true INTO contact,found_native FROM inbound_requests i
   WHERE i.id=(r.payload->>'nativeId')::uuid AND i.id::text=r.provider_message_id AND i.caller_scope LIKE 'public:%' AND i.source_category='website_form';
 END IF;
 IF NOT coalesce(found_native,false) THEN RAISE EXCEPTION 'NATIVE_RECORD_UNAVAILABLE';END IF;
 INSERT INTO crm_communication_native_links(observation_id,native_table,native_id,contact_id)
  VALUES(receipt,r.payload->>'nativeTable',r.payload->>'nativeId',contact) ON CONFLICT DO NOTHING;
 RETURN 'native_record_linked';
END $$;
