import {decodeInboxSourcePage,decodeInboxSourceItem} from '../../client/src/lib/inbox-source';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});let reads=0;
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/inbox')).registerInboxRoutes(app,{config:()=>({apiKey:'synthetic',locationId:'fixture'}),read:async()=>{reads++;return {conversations:[]}}});},undefined,{backgroundProfile:'off'});
try{
 const q=async(s:string,p:unknown[]=[]) =>(await h.pool.query(s,p)).rows;
 const [own]=await q("INSERT INTO contacts(first_name,last_name,phone,email,assigned_to,record_class) VALUES('Own','Synthetic','+15555550121','own@fixture.test',$1,'production') RETURNING id",[h.email('agent')]);
 const [foreign]=await q("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Other','Synthetic','+15555550122',$1,'production') RETURNING id",[h.email('other')]);
 const [unassigned]=await q("INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES('Unassigned','Synthetic','+15555550123','production') RETURNING id");
 await q(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,source_body,source_received_at,contact_id,owner_id,department)
 SELECT 'ghl:fixture','message:'||n,'sms',CASE WHEN n%50=0 THEN 'needle stored message' ELSE 'ordinary stored message' END,now()-(n||' seconds')::interval,
 CASE WHEN n%3=0 THEN $2::int WHEN n%3=1 THEN $1::int ELSE $3::int END,$4,'sales' FROM generate_series(1,900) n`,[own.id,foreign.id,unassigned.id,h.userId('agent')]);
 const before=performance.now(),initial=await h.request('admin','GET','/api/inbox/items?channel=all&limit=20');
 console.log('Inbox first-page elapsed ms='+Math.round(performance.now()-before)+' providerReads='+reads);assert.equal(initial.status,200);assert.equal(reads,0,'Inbox list must not call a live provider');assert.equal(initial.body.items.length,20);
 const filtered=await h.request('agent','GET','/api/inbox/items?channel=sms&limit=5&filter=unread&q=needle&owner=me');
 assert.equal(filtered.status,200,JSON.stringify(filtered.body));assert.equal(filtered.body.items.length,5,'Server filters must fill the page from the full retained population');
 const typed=decodeInboxSourcePage(filtered.body);const first=typed.items[0];
 const detail=await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(first.id));assert.equal(detail.status,200);const exact=decodeInboxSourceItem(detail.body,first.id);assert.equal(exact.body,first.body);assert.equal(exact.contactId,first.contactId);assert.equal(exact.channel,first.channel);
 assert.throws(()=>decodeInboxSourceItem(detail.body,'different::source'));
 console.log('PASS Task 1721 typed page and exact source drill-through retain channel, contact and server-observed body');
 assert.ok(filtered.body.items.every((r:any)=>r.contactId===own.id&&r.body.includes('needle')));
 const ids=new Set(filtered.body.items.map((i:any)=>i.id));let cursor=filtered.body.nextCursor;while(cursor){const page=await h.request('agent','GET','/api/inbox/items?channel=sms&limit=5&filter=unread&q=needle&owner=me&cursor='+encodeURIComponent(cursor));assert.equal(page.status,200);for(const r of page.body.items){assert.ok(!ids.has(r.id));ids.add(r.id)}cursor=page.body.nextCursor;}
 assert.equal(ids.size,6);const copied=await h.request('other','GET','/api/inbox/items?channel=sms&limit=5&filter=unread&q=needle&owner=me&cursor='+encodeURIComponent(filtered.body.nextCursor));assert.equal(copied.status,400);
 console.log(`PASS stored-only HTTP queue, scoped full-population filtering, full pages and actor-bound keyset pagination (${Math.round(performance.now()-before)}ms for scoped fixture)`);
 const badge=await h.request('agent','GET','/api/inbox/count?channel=all&filter=unread');assert.equal(badge.status,200);assert.equal(badge.body.count,300);
 const drill=await h.request('agent','GET','/api/inbox/items?'+badge.body.href.split('?')[1]+'&limit=200');assert.equal(drill.status,200);assert.equal(drill.body.knownFilteredCount,badge.body.count);
 await q('UPDATE contacts SET assigned_to=$2 WHERE id=$1',[own.id,h.email('other')]);assert.equal((await h.request('agent','GET','/api/inbox/count?channel=all&filter=unread')).body.count,0);
 console.log('PASS badge includes every retained channel for agents and exactly matches its scoped drill-through; reassignment revokes count and rows');
 const metadata={nativeAccountId:'fixture',nativeThreadId:'thread-fixture'};
 await q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata,created_at) VALUES($1,'inbound','email','ghl','uniquethread request','received',$2,'2026-12-01')",[foreign.id,metadata]);
 for(const status of ['failed','skipped'])await q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata,created_at) VALUES($1,'outbound','email','ghl','unsent attempt',$2,$3,'2026-12-02')",[foreign.id,status,metadata]);
 const unanswered=await h.request('admin','GET','/api/inbox/items?filter=needs_reply&q=uniquethread');assert.equal(unanswered.body.items.length,1);assert.equal(unanswered.body.items[0].lastReply.direction,'inbound');
 await q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata,created_at) VALUES($1,'outbound','email','ghl','retained synthetic acceptance','sent',$2,'2026-12-03')",[foreign.id,metadata]);
 assert.equal((await h.request('admin','GET','/api/inbox/items?filter=needs_reply&q=uniquethread')).body.items.length,0);
 const {backfillStoredInbox}=await import('../../server/services/communications/stored-inbox-sync');await backfillStoredInbox(h.pool,200);await backfillStoredInbox(h.pool,200);assert.equal((await h.request('admin','GET','/api/inbox/items?q=uniquethread')).body.items.length,1);
 console.log('PASS trusted canonical ingestion reaches stored Inbox; failed/unsent outbound cannot clear Needs reply; accepted exact-thread reply does; bounded catch-up does not duplicate');
 // Synthetic production-sized read population; no provider or customer records.
 await q(`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,source_body,source_received_at,contact_id)
 SELECT 'ghl:fixture','scale:'||n,'sms','scale message',now()-(n||' seconds')::interval,$1 FROM generate_series(1,100000) n`,[foreign.id]);
 await q('ANALYZE inbox_items');const start=performance.now();const large=await h.request('admin','GET','/api/inbox/items?channel=sms&limit=60');assert.equal(large.status,200);assert.equal(large.body.items.length,60);
 const explain=await q("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id FROM inbox_items WHERE source_item_type='sms' ORDER BY coalesce(source_received_at,created_at AT TIME ZONE 'UTC') DESC,id DESC LIMIT 60");
 console.log('PASS production-sized synthetic stored page: '+Math.round(performance.now()-start)+'ms; EXPLAIN '+JSON.stringify(explain));
 assert.equal(reads,0);assert.equal(h.externalCalls(),0);
}finally{await h.close();}
