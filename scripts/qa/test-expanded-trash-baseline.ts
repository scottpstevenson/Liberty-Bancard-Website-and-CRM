/** Expanded-scope baseline. Actual registered HTTP authorities, private DB only. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
let nativeDeletes=0;
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app,{nativeTaskDeleteTransport:async()=>{nativeDeletes++;throw Error('REMOTE_DELETE_FORBIDDEN')}});
},undefined,{backgroundProfile:'off'});
const request=(role:string,method:string,path:string,body?:unknown,csrf=true)=>h.request(role,method,path,body,csrf,{'X-Operations-Actor':h.userId(role),'X-Operations-Version':'1'});
const rows=async(s:string,a:unknown[]=[]) => (await h.pool.query(s,a)).rows;
const one=async(s:string,a:unknown[]=[]) => (await rows(s,a))[0];
const checks:Array<{id:string;verdict:string;evidence:string}>=[];
async function check(id:string,fn:()=>Promise<string>){try{checks.push({id,verdict:'PASS',evidence:await fn()})}catch(e){checks.push({id,verdict:'FAIL',evidence:String(e instanceof Error?e.stack:e)})}}
try{
 const c=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Morgan','Hale',$1,'2025550129',$2,'production') RETURNING *",[randomUUID()+'@example.test',h.email('agent')]);
 const d=await one("INSERT INTO deals(name,contact_id,owner,record_class) VALUES('Retained relationship',$1,$2,'production') RETURNING *",[c.id,h.email('agent')]);
 const t=await one("INSERT INTO tasks(title,contact_id,assigned_to,canonical_assignee) VALUES('Retained source work',$1,$2,$2) RETURNING *",[c.id,h.email('agent')]);
 const preview=(operation:string)=>request('admin','POST','/api/operations/recovery/preview',{kind:'contact',operation,ids:[c.id],filterSnapshot:{}});
 const commit=async(operation:string)=>{
  const p=await preview(operation);assert.equal(p.status,200,JSON.stringify(p.body));assert.equal(p.body.blocked,0,JSON.stringify(p.body));
  const body={selectionId:p.body.id,fingerprint:p.body.fingerprint,commandId:randomUUID(),confirmed:true};
  const r=await request('admin','POST','/api/operations/recovery/confirm',body);assert.equal(r.status,200,JSON.stringify(r.body));
  const replay=await request('admin','POST','/api/operations/recovery/confirm',body);assert.equal(replay.status,200);assert.equal(replay.body.replayed,true);return r.body;
 };
 await check('TR01',async()=>{
  for(const role of ['agent','other','merchant','affiliate','partner']){
   const r=await request(role,'POST','/api/operations/recovery/preview',{kind:'contact',operation:'trash',ids:[c.id],filterSnapshot:{}});assert.ok([403,404].includes(r.status),role+':'+r.status);
  }
  assert.equal((await request('admin','POST','/api/operations/recovery/preview',{kind:'contact',operation:'trash',ids:[c.id],filterSnapshot:{}},false)).status,403);
  return 'Actual role and missing-CSRF denials; no local transition.';
 });
 await check('TR02',async()=>{
  await commit('archive');
  const list=await request('admin','GET','/api/local-archive?state=archive&kind=contact');assert.equal(list.status,200);assert.ok(list.body.rows.some((r:any)=>r.id===c.id));
  assert.equal((await request('admin','GET','/api/local-archive?state=trash&kind=contact')).body.rows.some((r:any)=>r.id===c.id),false);
  await commit('restore');return 'Archive is separately listed; restore and repeated command return exact retained identity.';
 });
 await check('TR03',async()=>{
  const before={deal:await one('SELECT * FROM deals WHERE id=$1',[d.id]),task:await one('SELECT * FROM tasks WHERE id=$1',[t.id])};
  const r=await commit('trash');assert.equal(r.providerEffects,false);assert.equal(r.outreachResumed,false);
  assert.ok((await request('admin','GET','/api/local-archive?state=trash&kind=contact')).body.rows.some((r:any)=>r.id===c.id));
  assert.deepEqual(await one('SELECT * FROM deals WHERE id=$1',[d.id]),before.deal);assert.deepEqual(await one('SELECT * FROM tasks WHERE id=$1',[t.id]),before.task);
  await commit('restore');assert.equal((await one('SELECT * FROM contacts WHERE id=$1',[c.id])).archived_at,null);
  return 'Trash distinct from Archive, linked Deal/Task rows unchanged byte-for-field, same Contact ID restored, receipt replay safe.';
 });
 await check('TR04',async()=>{
  const native=await one("INSERT INTO tasks(title,contact_id,assigned_to,canonical_assignee,ghl_task_id) VALUES('Native linked work',$1,$2,$2,'never-call-native') RETURNING *",[c.id,h.email('agent')]);
  const body={expectedActorId:h.userId('admin'),expectedAccountVersion:1,expectedFence:native.authority_fence,recordClass:'production',commandId:randomUUID()};
  const r=await request('admin','DELETE','/api/tasks/'+native.id,body);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.changed,1);assert.equal(r.body.providerEffects,false);
  // Local Trash now covers a task that also exists in the outside system: only the CRM copy moves, and nothing is sent.
  const after=await one('SELECT * FROM tasks WHERE id=$1',[native.id]);assert.ok(after.deleted_at);assert.equal(after.ghl_task_id,'never-call-native');assert.equal(after.title,native.title);assert.equal(after.assigned_to,native.assigned_to);
  assert.equal((await one("SELECT count(*)::int n FROM crm_work_trash WHERE object_kind='task' AND object_id=$1",[native.id])).n,1);assert.equal(nativeDeletes,0);
  return 'Registered DELETE moves only the local copy of a native-linked Task to Trash; the native link is kept and no native transport is dispatched.';
 });
 await check('TR05',async()=>{
  for(const kind of ['task','ticket','company','location'])assert.equal((await request('admin','POST','/api/operations/recovery/preview',{kind,operation:'trash',ids:[c.id],filterSnapshot:{}})).status,400,kind);
  return 'Baseline recovery contract rejects Task/Ticket/Company/Location kinds: explicit new-scope gaps, not successful new acceptance.';
 });
 await check('TR06',async()=>{assert.equal(h.externalCalls(),0);assert.equal(nativeDeletes,0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);return 'No provider, remote-delete or blocked external network attempts.'});
}finally{
 writeFileSync('docs/crm-completion/qa/expanded-trash/baseline/runtime-results.json',JSON.stringify({sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),scope:'Baseline protection and unsupported-kind observations; expanded acceptance not approved',checks,nativeDeletes,externalCalls:h.externalCalls()},null,2)+'\n');
 console.log(JSON.stringify(checks,null,2));await h.close();
}
if(checks.some(c=>c.verdict!=='PASS'))process.exitCode=1;
