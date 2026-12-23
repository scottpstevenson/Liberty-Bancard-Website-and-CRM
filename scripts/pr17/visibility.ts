import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/inbox')).registerInboxRoutes(app);(await import('../../server/routes/sent-email')).registerSentEmailRoutes(app);},undefined,{backgroundProfile:'off'});
try{
 const [contact]=(await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Synthetic','Restricted','+15555550198',$1,'production') RETURNING id",[h.email('agent')])).rows;
 const [event]=(await h.pool.query("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata) VALUES($1,'inbound','email','ghl','synthetic private content','received',$2) RETURNING id",[contact.id,{visibility:'Restricted',allowedUserIds:[h.userId('agent')]}])).rows;
 const id='canonical:local::event:'+event.id;
 assert.equal((await h.request('manager','GET','/api/inbox/items/'+encodeURIComponent(id))).status,404,'Restricted detail cannot bypass the queue visibility scope');
 assert.equal((await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(id))).status,200);
 assert.equal((await h.request('manager','POST','/api/inbox/reply',{sourceItemId:id,body:'Synthetic unsent draft'})).status,404,'The body-based reply endpoint must not bypass the Restricted fence');
 const identityResponse=await fetch(h.base+'/api/inbox/items/'+encodeURIComponent(id)+'/reply-identity',{headers:{Cookie:h.sessions.get('agent')!.cookie}});assert.equal(identityResponse.status,200,'Composer must show the server-selected reply identity');const identity=await identityResponse.json();assert.equal(identity.from,'support@libertybancard.com');assert.equal(identity.canSend,false);
 const denied=await h.request('manager','GET','/api/inbox/contacts/'+contact.id+'/thread');assert.equal(denied.status,200);assert.ok(!JSON.stringify(denied.body).includes('synthetic private content'));
 const allowed=await h.request('agent','GET','/api/inbox/contacts/'+contact.id+'/thread');assert.ok(JSON.stringify(allowed.body).includes('synthetic private content'));assert.ok(JSON.stringify(allowed.body).includes('Restricted'));
 await h.pool.query("UPDATE inbox_items SET source_projection=jsonb_set(source_projection,'{allowedUserIds}','[]') WHERE source_namespace='canonical:local' AND source_item_id=$1",['event:'+event.id]);
 await h.pool.query("UPDATE communication_events SET metadata=metadata-'allowedUserIds' WHERE id=$1",[event.id]);
 assert.equal((await h.request('agent','GET','/api/inbox/items/'+encodeURIComponent(id))).status,404);
 const after=await h.request('agent','GET','/api/inbox/contacts/'+contact.id+'/thread');assert.ok(!JSON.stringify(after.body).includes('synthetic private content'));
 const [seq]=(await h.pool.query("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Synthetic restricted export','paused','manual',$1) RETURNING id",[h.userId('manager')])).rows;
 const [attempt]=(await h.pool.query("INSERT INTO outbound_send_log(idempotency_key,sequence_id,contact_id,channel,status,to_address,sent_at) VALUES('synthetic:restricted:export',$1,$2,'email_smtp','sent','restricted@fixture.test',now()) RETURNING id",[seq.id,contact.id])).rows;
 await h.pool.query("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata) VALUES($1,'outbound','email','smtp','private synthetic sent content','sent',$2)",[contact.id,{visibility:'Restricted',sfp:{sendId:String(attempt.id)}}]);
 const raw=async(role:string)=>{const res=await fetch(h.base+'/api/inbox/sent-email?mode=export&from='+encodeURIComponent(new Date(Date.now()-86400000).toISOString())+'&until='+encodeURIComponent(new Date(Date.now()+86400000).toISOString())+'&sequenceId='+seq.id,{headers:{Cookie:h.sessions.get(role)!.cookie}});return {status:res.status,raw:await res.text()};};
 const exports=await raw('manager');assert.equal(exports.status,200);assert.ok(!exports.raw.includes('restricted@fixture.test'),'Export must retain the same Restricted fence as detail');
 const adminExport=await raw('admin');assert.ok(adminExport.raw.includes('restricted@fixture.test'));assert.ok(adminExport.raw.includes('Restricted'));
 assert.equal(h.externalCalls(),0);console.log('PASS Restricted detail/timeline share current explicit scope; revocation hides previously accessible bodies without provider reads');
}finally{await h.close();}
