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
 assert.equal(rows[0].record_class,'unknown');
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
   assert.equal((await h.request(role,'GET',path+'/'+created.body.id+'/detail')).status,200);
 }
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS agent contact creation, lost response, current assignment, matched identity, transfer and archived replay');
}finally{await h.close()}
