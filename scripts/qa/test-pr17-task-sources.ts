import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app),undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const actor=(await h.request('admin','GET','/api/auth/user')).body;
 const created=await h.request('admin','POST','/api/tasks',{title:'Manual recorded source',assignedTo:h.email('agent'),commandId:randomUUID(),expectedActorId:actor.id,expectedAccountVersion:actor.accountVersion});eq(created.status,201,'Real manual task creation succeeds');
 eq((await h.request('admin','GET',`/api/tasks/${created.body.id}/evidence`)).body.typedSource?.kind,'manual','Human producer gives typed manual source');
 eq((await h.request('agent','GET',`/api/tasks/${created.body.id}/evidence`)).body.typedSource?.kind,'manual','Assigned rep sees manual source without request access');
 for(const [source,producer,expected] of [['sla','sla','automation'],['ghl','ghl','native'],[null,'legacy','unrecorded']] as const){
  const task=(await h.pool.query(`INSERT INTO tasks(title,source,producer) VALUES('Source fixture',$1,$2) RETURNING id`,[source,producer])).rows[0];
  eq((await h.request('admin','GET',`/api/tasks/${task.id}/evidence`)).body.typedSource?.kind,expected,'Recorded '+String(source)+' has explicit source type');
 }
 const staff=(await h.pool.query(`INSERT INTO tasks(title,source,producer) VALUES('Staff fixture','staff_test','intake_center') RETURNING id`)).rows[0];
 const request=randomUUID();await h.pool.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash) VALUES($1::uuid,$1::text,$1::text,repeat('a',64),'website_form','general_inquiry','sales_request','fixture','system','fixture',repeat('a',64))`,[request]);
 await h.pool.query(`INSERT INTO intake_operations(source_kind,source_id,request_id,task_id,ready) VALUES('forms',$1::text,$1::uuid,$2,true)`,[request,staff.id]);
 eq((await h.request('admin','GET',`/api/tasks/${staff.id}/evidence`)).body.typedSource?.kind,'staff_test','Authorized ready staff-test task has typed source');
 eq((await h.request('agent','GET',`/api/tasks/${staff.id}/evidence`)).status,404,'Staff-test source does not widen rep access');eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP task source checks`);
}finally{await h.close()}
process.exit(0);
