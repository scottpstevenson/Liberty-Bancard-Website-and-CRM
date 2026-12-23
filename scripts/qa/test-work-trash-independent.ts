/** Independent scoped Work Trash HTTP checks. No browser mocks or remote effects. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});process.env.APP_URL='https://liberty.example.test';
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
 (await import('../../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 (await import('../../server/routes/workflows')).registerWorkflowsRoutes(app);
},undefined,{backgroundProfile:'off'});
const rows=async(s:string,a:unknown[]=[]) => (await h.pool.query(s,a)).rows;
const one=async(s:string,a:unknown[]=[]) => (await rows(s,a))[0];
const results:Array<{id:string;verdict:string;evidence:string}>=[];
async function check(id:string,fn:()=>Promise<string>){try{results.push({id,verdict:'PASS',evidence:await fn()})}catch(e){results.push({id,verdict:'FAIL',evidence:String(e instanceof Error?e.stack:e)})}}
const intent=(kind:string,row:any,operation='trash',role='manager')=>({kind,operation,items:[{id:row.id,expectedFence:row.authority_fence}],reason:'Independent local retention review',expectedActorId:h.userId(role),expectedAccountVersion:1});
const preview=(b:any,role='manager')=>h.request(role,'POST','/api/work-trash/preview',b);
const confirm=(b:any,p:any,role='manager',commandId=randomUUID())=>h.request(role,'POST','/api/work-trash/confirm',{...b,fingerprint:p.fingerprint,commandId,confirmed:true});
const move=async(kind:string,row:any,operation='trash',role='manager')=>{const b=intent(kind,row,operation,role),p=await preview(b,role);assert.equal(p.status,200,JSON.stringify(p.body));assert.equal(p.body.blocked,0,JSON.stringify(p.body));const r=await confirm(b,p.body,role);assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
const sourceTable={task:'tasks',ticket:'tickets',rfi:'rfis'};
try{
 const contact=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Morgan','Sloan',$1,'2025550136',$2,'production') RETURNING *",[randomUUID()+'@example.test',h.email('agent')]);
 const work:any={};
 work.task=await one("INSERT INTO tasks(title,contact_id,assigned_to,canonical_assignee,due_date,ghl_task_id,status) VALUES('Retain native task',$1,$2,$2,'2026-12-30T12:00:00Z','LOCAL-ONLY-NATIVE-ID','completed') RETURNING *",[contact.id,h.email('agent')]);
 work.ticket=await one("INSERT INTO tickets(subject,description,contact_id,assigned_to,status) VALUES('Retain closed case','Private original',$1,$2,'Closed') RETURNING *",[contact.id,h.email('agent')]);
 work.rfi=await one("INSERT INTO rfis(subject,description,contact_id,assigned_to,status,response) VALUES('Retain response','Private original',$1,$2,'Responded','Original answer') RETURNING *",[contact.id,h.email('agent')]);
 await one("INSERT INTO ticket_comments(ticket_id,content,author_name,is_internal) VALUES($1,'Private retained comment','Owner',true) RETURNING *",[work.ticket.id]);
 await one("INSERT INTO review_queue(source_type,source_id,status) VALUES('rfi',$1,'pending') RETURNING *",[work.rfi.id]);
 for(const kind of ['task','ticket','rfi'] as const)await check('WT-'+kind,async()=>{
  const original=work[kind],table=sourceTable[kind],b=intent(kind,original),p=await preview(b);assert.equal(p.status,200);assert.equal(p.body.blocked,0,JSON.stringify(p.body));
  const denied=await preview(intent(kind,original,'trash','other'),'other');assert.equal(denied.status,200);assert.equal(denied.body.blocked,1);assert.equal(denied.body.results[0].label,'Unavailable work');
  for(const role of ['merchant','affiliate','partner'])assert.equal((await h.request(role,'GET','/api/work-trash')).status,403);
  assert.equal((await h.request('manager','POST','/api/work-trash/preview',b,false)).status,403);
  assert.equal((await preview({...b,expectedActorId:h.userId('admin')})).status,409);
  const commandId=randomUUID(),applied=await confirm(b,p.body,'manager',commandId);assert.equal(applied.status,200,JSON.stringify(applied.body));
  assert.equal((await confirm(b,p.body,'manager',commandId)).body.replayed,true);
  const privateList=await h.request('other','GET','/api/work-trash');assert.equal(privateList.status,200);assert.ok(!privateList.body.items.some((r:any)=>r.kind===kind&&r.id===original.id));
  const ownList=await h.request('agent','GET','/api/work-trash');assert.ok(ownList.body.items.some((r:any)=>r.kind===kind&&r.id===original.id));
  const own=await one('SELECT * FROM '+table+' WHERE id=$1',[original.id]);
  for(const key of Object.keys(original).filter(k=>!['authority_fence','deleted_at','updated_at'].includes(k)))assert.deepEqual(own[key],original[key],kind+' retained '+key);
  assert.equal((await h.request('manager','GET','/api/'+table+'/'+original.id)).status,404);
  const listed=await h.request('manager','GET','/api/'+table);assert.equal(listed.status,200,JSON.stringify(listed.body));assert.ok((kind==='ticket'?listed.body.data:listed.body).every((r:any)=>r.id!==original.id));
  await assert.rejects(()=>rows('UPDATE '+table+' SET '+(kind==='task'?'title':'subject')+'='+(kind==='task'?'title':'subject')+' WHERE id=$1',[original.id]),/local Trash/);
  await assert.rejects(()=>rows('DELETE FROM '+table+' WHERE id=$1',[original.id]),/local Trash/);
  if(kind==='ticket')await assert.rejects(()=>rows("INSERT INTO ticket_comments(ticket_id,content) VALUES($1,'Forbidden stale child')",[original.id]),/local Trash/);
  if(kind==='rfi')await assert.rejects(()=>rows("UPDATE review_queue SET status='approved' WHERE source_type='rfi' AND source_id=$1",[original.id]),/local Trash/);
  await one('UPDATE contacts SET assigned_to=$2 WHERE id=$1 RETURNING *',[contact.id,h.email('other')]);
  const revoked=await confirm({...b,expectedActorId:h.userId('agent')},p.body,'agent');assert.equal(revoked.status,409);
  assert.equal((await confirm(b,p.body,'manager',commandId)).body.replayed,true,'Management retains current authority');
  const nowHidden=await h.request('agent','GET','/api/work-trash');assert.ok(!nowHidden.body.items.some((r:any)=>r.kind===kind&&r.id===original.id));
  await one('UPDATE contacts SET assigned_to=$2 WHERE id=$1 RETURNING *',[contact.id,h.email('agent')]);
  const stale=await preview(intent(kind,original,'restore','agent'),'agent');assert.equal(stale.body.blocked,1);
  await move(kind,own,'restore','agent');
  const restored=await one('SELECT * FROM '+table+' WHERE id=$1',[original.id]);
  for(const key of Object.keys(original).filter(k=>!['authority_fence','deleted_at','updated_at'].includes(k)))assert.deepEqual(restored[key],original[key]);
  if(kind==='task')assert.equal(restored.deleted_at,null);
  return 'Actual manager Trash, current owning agent restore; unrelated agent hidden/blocked, nonstaff/CSRF/actor denial, retained native identity/status/owner/deadline/content, default and exact read exclusion, source/child SQL guards and replay.';
 });
 await check('WT-LINKS-BULK',async()=>{
  const ticket=await one('SELECT * FROM tickets WHERE id=$1',[work.ticket.id]);
  const child=await one("INSERT INTO tasks(title,contact_id,ticket_id,assigned_to) VALUES('Reviewed separately',$1,$2,$3) RETURNING *",[contact.id,ticket.id,h.email('agent')]);
  const p=await preview(intent('ticket',ticket));assert.equal(p.body.blocked,1);assert.equal((await confirm(intent('ticket',ticket),p.body)).status,409);
  assert.equal((await one('SELECT deleted_at FROM tasks WHERE id=$1',[child.id])).deleted_at,null);
  const task=await one('SELECT * FROM tasks WHERE id=$1',[work.task.id]);
  const mixed={...intent('task',task),items:[{id:task.id,expectedFence:task.authority_fence},{id:child.id,expectedFence:99}]};
  const mp=await preview(mixed);assert.equal(mp.body.blocked,1);assert.equal((await confirm(mixed,mp.body)).status,409);assert.equal((await one('SELECT deleted_at FROM tasks WHERE id=$1',[task.id])).deleted_at,null);
  assert.equal((await preview({...mixed,expectedActorId:h.userId('agent')},'agent')).status,404);
  await move('task',child);await move('ticket',ticket,'trash','admin');
  const childNow=await one('SELECT * FROM tasks WHERE id=$1',[child.id]);const cp=await preview(intent('task',childNow,'restore'));assert.equal(cp.body.blocked,1,'Parent case must restore first');
  await move('ticket',await one('SELECT * FROM tickets WHERE id=$1',[ticket.id]),'restore','admin');await move('task',childNow,'restore','manager');
  assert.equal((await one('SELECT count(*)::int n FROM ticket_comments WHERE ticket_id=$1',[ticket.id])).n,1);
  return 'Linked Task blocks case Trash without cascade; stale mixed selection atomic; agent bulk denied; explicit parent-first recovery retains internal comments.';
 });
 await check('WT-EGRESS',async()=>{assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);return 'Zero provider and blocked external attempts, including native-linked Task round-trip.'});
}finally{
 writeFileSync('docs/crm-completion/qa/expanded-trash/work/runtime-results.json',JSON.stringify({sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),requiredSchemaMigrations:['0443','0444','0446'],results,externalCalls:h.externalCalls()},null,2)+'\n');console.log(JSON.stringify(results,null,2));await h.close();
}
if(results.some(r=>r.verdict!=='PASS'))process.exitCode=1;
