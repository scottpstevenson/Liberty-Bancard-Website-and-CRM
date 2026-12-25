/** Real local manual contact creation, ownership and lost acknowledgement. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/contacts')).registerContactsRoutes(app);
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
},undefined,{backgroundProfile:'off'});
const path='/api/contacts', key=randomUUID();
const input={firstName:'Casey',lastName:'Synthetic',phone:'+12025550136',email:h.prefix+'-new@example.test',companyName:'New local contact'};
const create=(role='agent',id:string=key,body:object=input)=>h.request(role,'POST',path,body,true,{'Idempotency-Key':id});
const contacts=async()=> (await h.pool.query('SELECT id,assigned_to,record_class FROM contacts WHERE email=$1',[input.email])).rows;
try{
 h.loseNextSuccessfulResponse('POST',path,'truncate');
 await assert.rejects(create());
 assert.equal(h.responseLossCount(),1);
 const rows=await contacts();
 assert.equal(rows.length,1);
 const id=rows[0].id;
 const detail=(role:string)=>h.request(role,'GET',path+'/'+id+'/detail?section=overview');
 assert.equal((await detail('agent')).status,200);
 assert.equal((await detail('other')).status,404);
 assert.equal(rows[0].assigned_to,h.email('agent'));
 assert.equal(rows[0].record_class,'production','a contact an agent types in needs no approval');
 const approved=(await h.pool.query("SELECT actor_id,approver_id,event_namespace FROM commercial_classification_events WHERE subject_type='contact' AND subject_id=$1",[id])).rows;
 assert.equal(approved.length,1);assert.equal(approved[0].event_namespace,'staff-entered-contact');assert.equal(approved[0].approver_id,null);
 // The approval belongs to that one entry: another person, another contact or another kind of source cannot use it.
 const {classifyStaffEnteredContact}=await import('../../server/services/commercial-classification-authority');
 const {db}=await import('../../server/db');
 const {writeContact}=await import('../../server/services/contact-writer');
 const form=await writeContact({mode:'local_only',mutation:{firstName:'Form',lastName:'Lead',email:h.prefix+'-form@example.test',phone:''} as any,
  provenance:{sourceCategory:'manual_crm',sourceType:'dashboard',eventKey:'internal-contact:'+randomUUID(),actorType:'system'},actor:{actorType:'system',actorId:null}});
 assert.equal(form.recordClass,'unknown','a public form stored under the same source still waits for review');
 const actorId=approved[0].actor_id;
 const claim=(sourceEventId:number,contactId:number,actor=actorId)=>db.transaction(tx=>classifyStaffEnteredContact({contactId,sourceEventId,actorId:actor,transaction:tx}));
 await assert.rejects(claim(form._sourceEventId,form.id),/STAFF_ENTRY_NOT_PROVED/);
 const ownEvent=Number((await h.pool.query('SELECT primary_source_event_id e FROM contacts WHERE id=$1',[id])).rows[0].e);
 await assert.rejects(claim(ownEvent,form.id),/collision|STAFF_ENTRY/);
 assert.equal((await h.pool.query('SELECT record_class FROM contacts WHERE id=$1',[form.id])).rows[0].record_class,'unknown');
 // Typing in somebody who is already saved never changes the type that record already has.
 const again=await create('admin',randomUUID(),{firstName:'Form',lastName:'Lead',email:h.prefix+'-form@example.test',phone:'+12025550137',companyName:'Form business'});
 assert.equal(again.body.id,form.id,JSON.stringify(again.body));assert.equal(again.body.recordClass,'unknown');
 const retry=await create();
 assert.equal(retry.body.id,id);assert.equal(retry.body._handoff.replay,true);
 assert.equal((await create('other')).status,403);
 assert.equal((await create('agent',randomUUID(),{...input,assignedTo:h.email('other')})).status,403);
 const occurrences=async()=>Number((await h.pool.query('SELECT count(*) n FROM contact_source_events WHERE contact_id=$1',[id])).rows[0].n);
 assert.equal(await occurrences(),1);
 await h.pool.query('UPDATE contacts SET assigned_to=$1 WHERE id=$2',[h.email('other'),id]);
 for(const k of [key,randomUUID()]){
   const denied=await create('agent',k);
   assert.equal(denied.status,404,JSON.stringify(denied.body));
   assert.equal(denied.body.id,undefined);
   assert.ok(!JSON.stringify(denied.body).includes(input.email));
 }
 assert.equal((await detail('agent')).status,404);
 assert.equal((await detail('other')).status,200);
 assert.equal(await occurrences(),1);
 assert.deepEqual(await contacts(),[{...rows[0],assigned_to:h.email('other')}]);
 await h.pool.query('UPDATE contacts SET assigned_to=$1,archived_at=now() WHERE id=$2',[h.email('agent'),id]);
 assert.equal((await create()).status,404);
 assert.equal((await contacts()).length,1);
 for(const role of ['admin','manager']){
   const created=await create(role,randomUUID(),{...input,email:h.prefix+'-'+role+'-new@example.test'});
   assert.ok([201,202].includes(created.status),JSON.stringify(created.body));
   assert.equal(created.body.assignedTo,null);
   assert.equal(created.body.recordClass,'production');
   assert.equal((await h.request(role,'GET',path+'/'+created.body.id+'/detail')).status,200);
 }
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS agent contact creation, lost response, current assignment, matched identity, transfer and archived replay');
}finally{await h.close()}
