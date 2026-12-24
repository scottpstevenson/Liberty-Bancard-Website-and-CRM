-- Voicemail reaches the stored Inbox. 0454 accepts email, SMS and chat only. This is a separate routine and trigger so
-- the reviewed 0454 bodies stay byte-identical (a replaced body would be refused as drift by the production reconciler).
-- Local only: no provider call, no send. Older rows are copied by the existing bounded history worker, not here.
CREATE OR REPLACE FUNCTION crm_store_inbox_voicemail(e communication_events) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m jsonb:=coalesce(e.metadata,'{}');native_id text:=coalesce(e.ghl_message_id,e.external_message_id);
BEGIN
 IF e.direction<>'inbound' OR e.provider IS DISTINCT FROM 'ghl' OR e.channel<>'voicemail' THEN RETURN;END IF;
 -- The signed webhook may already have stored this exact voicemail for the same contact; add its transcript, never a second row.
 IF native_id IS NOT NULL AND e.contact_id IS NOT NULL THEN
  UPDATE inbox_items i SET source_body=coalesce(nullif(i.source_body,''),e.body),version=i.version+1,updated_at=now(),
   source_projection=coalesce(i.source_projection,'{}')||jsonb_build_object('durationSeconds',m->'duration','hasRecording',m->>'mediaUrl' IS NOT NULL,'observedAt',clock_timestamp())
  WHERE i.contact_id=e.contact_id AND i.source_item_type='voicemail' AND i.source_namespace LIKE 'ghl:%' AND i.source_item_id='message:'||native_id;
  IF FOUND THEN RETURN;END IF;
 END IF;
 INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_received_at,contact_id,deal_id,source_projection)
 VALUES('canonical:local','event:'||e.id,'voicemail',coalesce(m->>'nativeThreadId',m->>'ghlConversationId',m->>'conversationId'),e.body,e.created_at AT TIME ZONE 'UTC',e.contact_id,e.deal_id,
 jsonb_build_object('source','ghl_voicemail','subject',e.subject,'sender',m->>'callerName','provider','ghl','accountId',coalesce(m->>'nativeAccountId',m->>'providerAccountId',m->>'locationId'),
 'durationSeconds',m->'duration','hasRecording',m->>'mediaUrl' IS NOT NULL,'visibility',CASE WHEN m->>'visibility'='Restricted' THEN 'Restricted' ELSE 'Team' END,'allowedUserIds',coalesce(m->'allowedUserIds','[]'),'observedAt',clock_timestamp()))
 ON CONFLICT DO NOTHING;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_store_inbox_voicemail_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM crm_store_inbox_voicemail(NEW);RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS crm_store_inbox_voicemail ON communication_events;
--> statement-breakpoint
CREATE TRIGGER crm_store_inbox_voicemail AFTER INSERT ON communication_events FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_voicemail_trigger();
