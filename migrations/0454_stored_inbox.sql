-- Stored Inbox reads never poll providers. Existing source/work identities remain intact.
ALTER TABLE inbox_items ADD COLUMN IF NOT EXISTS source_projection jsonb;
CREATE INDEX IF NOT EXISTS inbox_stored_all_page_idx ON inbox_items((coalesce(source_received_at,created_at AT TIME ZONE 'UTC')) DESC,id DESC);
CREATE INDEX IF NOT EXISTS inbox_stored_page_idx ON inbox_items(source_item_type,(coalesce(source_received_at,created_at AT TIME ZONE 'UTC')) DESC,id DESC);
CREATE INDEX IF NOT EXISTS inbox_stored_owner_page_idx ON inbox_items(owner_id,source_item_type,(coalesce(source_received_at,created_at AT TIME ZONE 'UTC')) DESC,id DESC);
CREATE INDEX IF NOT EXISTS inbox_stored_search_idx ON inbox_items USING gin(to_tsvector('simple',coalesce(source_body,'')||' '||coalesce(source_projection->>'subject','')||' '||coalesce(source_projection->>'sender','')));
CREATE INDEX IF NOT EXISTS inbox_contact_scope_idx ON contacts(assigned_to,id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS inbox_reply_thread_idx ON communication_events((metadata->>'nativeThreadId'),created_at DESC) WHERE direction='outbound';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_store_inbox_event(e communication_events) RETURNS void LANGUAGE plpgsql AS $$
DECLARE channel_key text;source_key text;m jsonb:=coalesce(e.metadata,'{}');
BEGIN
 IF e.direction<>'inbound' OR e.provider<>'ghl' OR e.channel NOT IN('email','sms','chat') THEN RETURN;END IF;
 channel_key:=CASE WHEN e.channel='chat' THEN 'ghl_chat' ELSE e.channel END;
 source_key:=CASE WHEN e.channel='email' THEN 'ghl_email' WHEN e.channel='sms' THEN 'ghl_sms' ELSE 'ghl_chat' END;
 INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_received_at,contact_id,deal_id,source_projection)
 VALUES('canonical:local','event:'||e.id,channel_key,coalesce(m->>'nativeThreadId',m->>'threadId',m->>'conversationId'),e.body,e.created_at AT TIME ZONE 'UTC',e.contact_id,e.deal_id,
 jsonb_build_object('source',source_key,'subject',e.subject,'sender',coalesce(m->>'from',m->>'sender'),'provider','ghl','accountId',coalesce(m->>'nativeAccountId',m->>'providerAccountId',m->>'locationId'),'visibility',CASE WHEN m->>'visibility'='Restricted' THEN 'Restricted' ELSE 'Team' END,'allowedUserIds',coalesce(m->'allowedUserIds','[]'),'observedAt',clock_timestamp()))
 ON CONFLICT DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION crm_store_inbox_audit(e audit_logs) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d jsonb:=coalesce(e.details,'{}');
BEGIN
 IF e.action NOT IN('inbound_message_processed','inbound_email_received','email_inbound') OR (e.action='inbound_message_processed' AND d->>'channel'<>'email') THEN RETURN;END IF;
 -- A canonical writer already retains the same exact event; never duplicate it.
 IF d->>'communicationEventId' ~ '^[0-9]+$' AND EXISTS(SELECT 1 FROM communication_events WHERE id=(d->>'communicationEventId')::bigint AND provider='ghl') THEN RETURN;END IF;
 INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,source_body,source_received_at,contact_id,source_projection)
 VALUES('audit:local','email:'||e.id,'email',coalesce(d->>'body',d->>'message',d->>'text',d->>'snippet',''),e.created_at AT TIME ZONE 'UTC',CASE WHEN e.entity_type='contact' AND EXISTS(SELECT 1 FROM contacts WHERE id=e.entity_id) THEN e.entity_id END,
 jsonb_build_object('source','email_audit','subject',d->>'subject','sender',d->>'senderEmail','isRead',CASE WHEN d->>'isRead'='true' THEN true ELSE false END,'visibility',CASE WHEN d->>'visibility'='Restricted' THEN 'Restricted' ELSE 'Team' END,'observedAt',clock_timestamp())) ON CONFLICT DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION crm_store_inbox_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='communication_events' THEN PERFORM crm_store_inbox_event(NEW);ELSE PERFORM crm_store_inbox_audit(NEW);END IF;RETURN NEW;
END $$;
CREATE TRIGGER crm_store_inbox_canonical AFTER INSERT ON communication_events FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_trigger();
CREATE TRIGGER crm_store_inbox_audit AFTER INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_trigger();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_inbox_backfill_progress(source text PRIMARY KEY,last_id bigint NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO crm_inbox_backfill_progress(source) VALUES('canonical'),('audit') ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_store_inbox_chat(c live_chats) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m live_chat_messages;
BEGIN
 SELECT * INTO m FROM live_chat_messages WHERE chat_id=c.id AND sender_type='visitor' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF NOT FOUND THEN RETURN;END IF;
 INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_received_at,contact_id,source_projection)
 VALUES('live_chat:local','session:'||c.id,'site',c.session_id,m.content,m.created_at AT TIME ZONE 'UTC',c.contact_id,
 jsonb_build_object('source','live_chat','sender',coalesce(c.visitor_name,c.visitor_email),'liveChatSessionId',c.session_id,'liveChatStatus',c.status,'visibility','Team','observedAt',clock_timestamp()))
 ON CONFLICT((coalesce(source_namespace,'legacy')),source_item_id) DO UPDATE SET
 source_body=excluded.source_body,source_received_at=excluded.source_received_at,contact_id=excluded.contact_id,source_projection=excluded.source_projection,
 status=CASE WHEN excluded.source_received_at>inbox_items.source_received_at THEN 'new' ELSE inbox_items.status END,version=inbox_items.version+1,updated_at=now()
 WHERE excluded.source_received_at>inbox_items.source_received_at OR excluded.contact_id IS DISTINCT FROM inbox_items.contact_id;
END $$;
CREATE OR REPLACE FUNCTION crm_store_inbox_chat_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c live_chats;
BEGIN
 IF NEW.sender_type='visitor' THEN SELECT * INTO c FROM live_chats WHERE id=NEW.chat_id;PERFORM crm_store_inbox_chat(c);END IF;RETURN NEW;
END $$;
CREATE TRIGGER crm_store_inbox_chat_message AFTER INSERT ON live_chat_messages FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_chat_trigger();
INSERT INTO crm_inbox_backfill_progress(source) VALUES('site') ON CONFLICT DO NOTHING;
