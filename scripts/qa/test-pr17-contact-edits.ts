import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/contacts')).registerContactsRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;
const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const own=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Versioned','Fixture','versioned@example.test','+15555550121',$1,'production') RETURNING id`,[h.email('agent')])).rows[0];
 const free=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Unassigned','Fixture','unassigned@example.test','+15555550122','production') RETURNING id`)).rows[0];
 eq((await h.request('admin','PUT','/api/contacts/'+own.id,{firstName:'Missing version'})).status,400,'Missing expected version refuses update');
 const before=(await h.request('agent','GET','/api/contacts/'+own.id)).body;
 assert.ok(Number.isInteger(before.editVersion));
 eq((await h.request('agent','PUT','/api/contacts/'+free.id,{firstName:'Forbidden',expectedVersion:1})).status,404,'Agent cannot edit an unassigned contact');
 const agent=(await h.request('agent','GET','/api/auth/user')).body;
 eq((await h.request('agent','PUT','/api/contacts/'+own.id,{firstName:'Wrong actor',expectedVersion:before.editVersion,expectedActorId:h.userId('other'),expectedAccountVersion:agent.accountVersion})).status,409,'Captured editor cannot submit as another actor');
 eq((await h.request('agent','PUT','/api/contacts/'+own.id,{firstName:'Wrong authority',expectedVersion:before.editVersion,expectedActorId:agent.id,expectedAccountVersion:agent.accountVersion+1})).status,409,'Changed account version refuses captured editor');
 const intent={firstName:'Reviewed edit',expectedVersion:before.editVersion};
 const results=await Promise.all([h.request('agent','PUT','/api/contacts/'+own.id,intent),h.request('agent','PUT','/api/contacts/'+own.id,{...intent,firstName:'Concurrent edit'})]);
 eq(results.map(r=>r.status).sort(),[200,409],'Concurrent same-version requests commit exactly one edit');
 const winner=results.find(r=>r.status===200)!.body;
 eq(winner.editVersion,before.editVersion+1,'Committed edit advances database version');
 eq((await h.request('agent','PUT','/api/contacts/'+own.id,{...intent,firstName:'Stale overwrite'})).status,409,'Stale version returns conflict');
 eq((await h.request('agent','GET','/api/contacts/'+own.id)).body.firstName,winner.firstName,'Stale write preserves winning data');
 await h.pool.query('UPDATE contacts SET assigned_to=$1 WHERE id=$2',[h.email('other'),own.id]);
 eq((await h.request('agent','PUT','/api/contacts/'+own.id,{firstName:'Old owner',expectedVersion:winner.editVersion})).status,404,'Reassignment revokes former owner edit access');
 eq(h.externalCalls(),0,'No provider calls');
 console.log(`PASS ${checks} real HTTP/PostgreSQL contact edit checks`);
}finally{await h.close()}
process.exit(0);
