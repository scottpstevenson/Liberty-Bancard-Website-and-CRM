-- Native projection review must not roll back a successfully retained upstream event.
CREATE OR REPLACE FUNCTION crm_quarantine_native_receipt(src text,account text,event_id text,reason text,details jsonb)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO crm_communication_accounts(source,account_id,direction,state) VALUES(src,account,'read','closed') ON CONFLICT DO NOTHING;
 INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
 VALUES(src,account,'repair',event_id,reason,1,details)
 ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_capture_native_communication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb:=to_jsonb(NEW); m jsonb:=coalesce(j->'metadata','{}'::jsonb); src text; account text;
 event_id text; message_id text; thread_id text; happened timestamptz; event_kind text:='message'; direction text:='inbound';
 canonical integer; observation uuid; native uuid; payload jsonb; prior jsonb; existing integer;
BEGIN
 IF TG_TABLE_NAME='communication_events' AND TG_OP='UPDATE' AND EXISTS(
   SELECT 1 FROM crm_communication_receipts c WHERE c.payload ? 'canonicalEventId' AND c.payload->>'canonicalEventId'=j->>'id') THEN RETURN NEW;END IF;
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
 ELSE
  PERFORM crm_quarantine_native_receipt('ghl','unresolved:'||TG_TABLE_NAME,coalesce(j->>'event_key',j->>'id',md5(j::text)),'UNSUPPORTED_NATIVE_RECEIPT',jsonb_build_object('nativeTable',TG_TABLE_NAME));RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='ghl_provider_event_receipts' AND lower(coalesce(j->>'event_type','')) !~ '(message|sms|email|chat|voicemail|form)' THEN
  PERFORM crm_quarantine_native_receipt(src,account,event_id,'UNSUPPORTED_NATIVE_RECEIPT',jsonb_build_object('nativeTable',TG_TABLE_NAME,'eventType',j->>'event_type'));RETURN NEW;
 END IF;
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
  IF prior<>payload THEN
   PERFORM crm_quarantine_native_receipt(src,account,event_id,'NATIVE_RECEIPT_CONTENT_CONFLICT',jsonb_build_object('receiptId',observation,'retainedPayloadHash',md5(prior::text),'incomingObservation',payload));RETURN NEW;
  END IF;
 END IF;
 INSERT INTO crm_communication_outbox(receipt_id) VALUES(observation) ON CONFLICT DO NOTHING;
 -- Last observation health is refreshed by the bounded background tick, never per webhook.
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
    -- The bounded local projector completes outbox/optional enabled upkeep.
   END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;

