import assert from 'node:assert/strict';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/contacts')).registerContactsRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 await h.pool.query(`UPDATE users SET first_name='Casey',last_name='Owner' WHERE id=$1`,[h.userId('agent')]);
 const c=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class,lifecycle_state,last_contacted_at) VALUES('Lifecycle','Fixture','lifecycle@example.test','+15555550128',$1,'production','PROSPECT','2027-01-01') RETURNING id`,[h.email('agent')])).rows[0];
 const free=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,last_contacted_at) VALUES('Unassigned','Fixture','unassigned-fact@example.test','+15555550129','production','2027-01-01') RETURNING id`)).rows[0];
 await h.pool.query(`INSERT INTO communication_events(contact_id,direction,channel,provider,created_at) VALUES($1,'outbound','email','manual','2026-12-22 12:00:00'),($1,'inbound','sms','manual','2026-12-23 12:00:00')`,[c.id]);
 await h.pool.query(`INSERT INTO communication_events(contact_id,direction,channel,provider,status,created_at) VALUES($1,'outbound','email','manual','failed','2027-01-01 12:00:00')`,[c.id]);
 const people=(await h.request('admin','GET','/api/contacts?limit=50')).body.data;const row=people.find((r:any)=>r.id===c.id);eq(row.assignedToName,'Casey Owner','People row resolves actual assigned owner name');eq(row.lifecycleState,'PROSPECT','People row retains recorded lifecycle');eq(new Date(row.lastCommunicationAt).toISOString(),'2026-12-23T12:00:00.000Z','Last touch comes from the latest actual communication');eq(people.find((r:any)=>r.id===free.id).lastCommunicationAt,null,'No communication evidence remains unknown despite manual last-contacted timestamp');
 const scoped=(await h.request('agent','GET','/api/contacts?limit=50')).body.data;eq(scoped.some((r:any)=>r.id===free.id),false,'Private agent list cannot see unassigned contacts');eq(scoped.some((r:any)=>r.id===c.id),true,'Private agent sees assigned contact');eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP people facts checks`);
}finally{await h.close()}
process.exit(0);
