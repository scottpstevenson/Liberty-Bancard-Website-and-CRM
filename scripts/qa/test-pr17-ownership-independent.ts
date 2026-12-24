import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);
},undefined,{backgroundProfile:'off'});
const one=async(text:string,args:unknown[]=[]) =>(await h.pool.query(text,args)).rows[0];
try{
 const contact=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Private','Synthetic','5550005002',$1,'production') RETURNING id",[h.email('agent')]);
 const tasks=[];
 for(const contactId of [null,null,contact.id])tasks.push(await one("INSERT INTO tasks(title,source,contact_id) VALUES('Unassigned synthetic','manual',$1) RETURNING id,authority_fence",[contactId]));
 async function queue(unassigned:number,claimable:number,awaiting:number){
  for(const [cohort,total] of [['unassigned',unassigned],['claimable',claimable],['awaiting_manager',awaiting]] as const){
   const response=await h.request('manager','GET','/api/records/ownership-queue?cohort='+cohort);
   assert.equal(response.status,200,JSON.stringify(response.body));
   assert.deepEqual([response.body.unassigned,response.body.claimable,response.body.awaiting_manager],[unassigned,claimable,awaiting]);
   assert.equal(response.body.total,total);assert.equal(response.body.items.length,total);
   assert.ok(response.body.items.every((row:any)=>cohort==='unassigned'||row.claimable===(cohort==='claimable')));
  }
 }
 await queue(3,2,1);
 const request=async(task:typeof tasks[number])=>{
  const body={taskId:task.id,expectedFence:task.authority_fence,proposedAssignee:h.userId('manager'),reviewerId:h.userId('manager'),reason:'Review the exact isolated task',commandId:randomUUID()};
  const response=await h.request('admin','POST','/api/records/ownership-reviews',body);
  assert.equal(response.status,200,JSON.stringify(response.body));return response.body;
 };
 const pending=await request(tasks[0]);await queue(3,1,2);
 const decide=async(review:any,decision:'approved'|'declined',role='manager')=>h.request(role,'POST','/api/records/ownership-reviews/'+review.id+'/decision',{expectedVersion:review.version,decision,reason:'Explicit isolated review decision',commandId:randomUUID()});
 assert.equal((await decide(pending,'approved','agent')).status,404);
 assert.equal((await decide(pending,'approved')).status,200);await queue(2,1,1);
 const linked=await request(tasks[2]);
 assert.equal((await decide(linked,'approved')).status,409,'Review cannot silently transfer linked private ownership');
 assert.equal((await one('SELECT assigned_to FROM contacts WHERE id=$1',[contact.id])).assigned_to,h.email('agent'));
 const declined=await decide(linked,'declined');assert.equal(declined.status,200,JSON.stringify(declined.body));await queue(2,1,1);
 for(const role of ['merchant','partner'])assert.equal((await h.request(role,'GET','/api/records/ownership-queue')).status,403);
 assert.equal(h.externalCalls(),0);
 console.log('PASS ownership cohorts: exact counts/rows across request, approval, linked-handoff refusal and rejection; no broadened owner access or external effects');
}finally{await h.close()}
