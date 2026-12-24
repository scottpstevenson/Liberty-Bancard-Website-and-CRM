import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
import {decodeInboxSourcePage,decodeInboxSourceItem,inboxRowOpenState} from '../../client/src/lib/inbox-source';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/inbox')).registerInboxRoutes(app);},undefined,{backgroundProfile:'off'});
try{
 const audit=(await h.pool.query("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','system',null,'{\"subject\":\"Synthetic populated journey\",\"body\":\"Unlinked fixture message\"}') RETURNING id")).rows[0];
 const id='audit:local::email:'+audit.id;
 const page=await h.request('admin','GET','/api/inbox/items?channel=all&filter=all&limit=60');assert.equal(page.status,200);const typed=decodeInboxSourcePage(page.body);const row=typed.items.find(item=>item.id===id);assert.ok(row);assert.equal(page.body.resultScope,'retained_local_messages');assert.equal(page.body.complete,true);assert.ok(page.body.sourceStatus.every((source:any)=>source.status==='ok'));
 assert.equal(inboxRowOpenState(row).openable,true,'Trusted unlinked audit email must retain its authorized read-only drill-through');
 const detail=await h.request('admin','GET','/api/inbox/items/'+encodeURIComponent(id));assert.equal(detail.status,200);assert.equal(decodeInboxSourceItem(detail.body,id).body,'Unlinked fixture message');assert.equal(detail.body.contactId,null);
 const agent=await h.request('agent','GET','/api/inbox/items?channel=all&filter=all&limit=60');assert.ok(!agent.body.items.some((item:any)=>item.id===id));assert.equal((await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(id))).status,404);
 assert.equal(h.externalCalls(),0);console.log('PASS populated Inbox contract: complete retained page remains source-limited; trusted unlinked audit email opens read-only for staff and stays denied to agents');
}finally{await h.close();}
