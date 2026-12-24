/** Independent real-session request/master Trash checks; task-owned DB only. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});process.env.APP_URL='https://liberty.example.test';
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
 (await import('../../server/routes/intake-center')).registerIntakeCenterRoutes(app);
},undefined,{backgroundProfile:'off'});
const one=async(s:string,a:unknown[]=[]) => (await h.pool.query(s,a)).rows[0];
const results:Array<{id:string;verdict:string;evidence:string}>=[];
async function check(id:string,fn:()=>Promise<string>){try{results.push({id,verdict:'PASS',evidence:await fn()})}catch(e){results.push({id,verdict:'FAIL',evidence:String(e instanceof Error?e.stack:e)})}}
const request=async(sourceClass='sales_request',closed=true)=>{
 const r=await one("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,attribution_refs) VALUES($1,$2,$3,'website_form','estimate_form',$4,$5,'system','test',$3,$6) RETURNING *",[randomUUID(),randomUUID(),'a'.repeat(64),sourceClass,'test:'+h.prefix,JSON.stringify({submittedName:'Private retained request'})]);
 await one("INSERT INTO crm_intake_accountability(source_kind,source_id,next_action,owner_id,escalation_owner_id,response_due_at,closed_at,updated_by) VALUES('forms',$1,'Review retained source',$2,$2,now(),CASE WHEN $3 THEN now() ELSE NULL END,$2) RETURNING *",[r.id,h.userId('manager'),closed]);return r;
};
const change=(role:string,r:any,operation='trash',version=1,commandId=randomUUID())=>h.request(role,'POST','/api/records/request-trash',{id:r.id,operation,version,commandId});
try{
 await check('RM01',async()=>{
  const r=await request(),task=await one("INSERT INTO tasks(title,status,authority_state) VALUES('Retained private source','completed','completed') RETURNING *");
  await one("INSERT INTO intake_operations(source_kind,source_id,task_id,request_id,ready) VALUES('forms',$1,$2,$3,true) RETURNING *",[r.id,task.id,r.id]);
  const link=await one("SELECT * FROM intake_operations WHERE source_id=$1",[r.id]);
  for(const role of ['agent','other','merchant','affiliate','partner']){
   assert.ok([403,404].includes((await change(role,r)).status),role);
   assert.ok([403,404].includes((await h.request(role,'GET','/api/records/request-trash')).status),role+' inventory');
  }
  assert.equal((await h.request('manager','POST','/api/records/request-trash',{id:r.id,operation:'trash',version:1,commandId:randomUUID()},false)).status,403);
  const commandId=randomUUID(),deleted=await change('manager',r,'trash',1,commandId);assert.equal(deleted.status,200,JSON.stringify(deleted.body));
  assert.deepEqual((await change('manager',r,'trash',1,commandId)).body,deleted.body);
  assert.equal((await change('admin',r,'trash',1,commandId)).status,409,'Other actor never receives private replay receipt');
  assert.equal((await one('SELECT count(*)::int n FROM crm_records_commands WHERE command_id=$1',[commandId])).n,1);
  assert.equal((await h.request('manager','GET','/api/intake-center/records/forms/'+r.id)).status,409);
  const listed=await h.request('manager','GET','/api/records/request-trash');assert.equal(listed.status,200);assert.ok(listed.body.rows.some((v:any)=>v.id===r.id));
  assert.deepEqual(await one('SELECT * FROM inbound_requests WHERE id=$1',[r.id]),r);assert.deepEqual(await one('SELECT * FROM tasks WHERE id=$1',[task.id]),task);assert.deepEqual(await one('SELECT * FROM intake_operations WHERE source_id=$1',[r.id]),link);
  assert.equal((await change('manager',r,'restore',1)).status,409);
  const restored=await change('admin',r,'restore',2);assert.equal(restored.status,200,JSON.stringify(restored.body));
  assert.equal((await one("SELECT trashed_at FROM crm_intake_accountability WHERE source_id=$1",[r.id])).trashed_at,null);
  assert.deepEqual(await one('SELECT * FROM inbound_requests WHERE id=$1',[r.id]),r);
  return 'Manager trash, admin restore, real role/CSRF denial, actor-private receipt, stale refusal, exact submission/task/link unchanged.';
 });
 await check('RM02',async()=>{
  const open=await request('sales_request',false),privacy=await request('privacy_request');
  assert.equal((await change('admin',open)).status,409);assert.equal((await change('manager',privacy)).status,409);assert.equal((await change('admin',privacy)).status,409);
  assert.equal((await h.request('manager','GET','/api/records/request-trash')).body.rows.some((v:any)=>v.id===privacy.id),false);
  for(const source of ['support_request','fulfillment_request']){const r=await request(source),removed=await change('admin',r);assert.equal(removed.status,200,JSON.stringify(removed.body));assert.equal((await change('manager',r,'restore',2)).status,200);}
  return 'Open queue and closed privacy receipt protected; eligible closed support and fulfillment round-trip through both management roles.';
 });
 const company=await one("INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Independent retained master','production',$1) RETURNING *",[h.userId('agent')]);
 const location=await one("INSERT INTO businesses(canonical_name,normalized_name,record_class) VALUES('Independent retained location','independent retained location','production') RETURNING *");
 const contact=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,business_id,record_class) VALUES('Jordan','Vale',$1,'2025550128',$2,$3,'production') RETURNING *",[randomUUID()+'@example.test',h.email('agent'),location.id]);
 await one("INSERT INTO contact_companies(contact_id,company_id,role,is_primary) VALUES($1,$2,'Owner',true) RETURNING *",[contact.id,company.id]);
 const deal=await one("INSERT INTO deals(contact_id,company_id,owner,stage,record_class) VALUES($1,$2,$3,'Closed Lost','production') RETURNING *",[contact.id,company.id,h.email('agent')]);
 const task=await one("INSERT INTO tasks(title,contact_id,deal_id,status,authority_state) VALUES('Completed retained task',$1,$2,'completed','completed') RETURNING *",[contact.id,deal.id]);
 await one("INSERT INTO documents(contact_id,deal_id,type,file_name,status) VALUES($1,$2,'statement','retained-source.pdf','approved') RETURNING *",[contact.id,deal.id]);
 await one("INSERT INTO merchant_residuals(contact_id,deal_id,merchant_mid,month,revenue,net_revenue) VALUES($1,$2,'retained-local-mid','2026-11','100.01','70.01') RETURNING *",[contact.id,deal.id]);
 const snapshot=async()=>Object.fromEntries(await Promise.all(['companies','businesses','contacts','contact_companies','deals','tasks','documents','merchant_residuals'].map(async table=>[table,(await h.pool.query('SELECT * FROM '+table+' ORDER BY id')).rows])));
 for(const kind of ['company','location'])await check('RM-'+kind,async()=>{
  const id=kind==='company'?company.id:location.id;
  const plan=(role:string,state:string)=>({kind,ids:[id],patch:{retention:state},reason:'Independently reviewed exact local dependencies',expectedActorId:h.userId(role),expectedAccountVersion:1});
  const preview=(role:string,state:string)=>h.request(role,'POST','/api/records/local-changes/preview',plan(role,state));
  const commit=async(role:string,state:string)=>{
   const p=await preview(role,state);assert.equal(p.status,200,JSON.stringify(p.body));assert.equal(p.body.blocked,0,JSON.stringify(p.body));
   const body={...plan(role,state),fingerprint:p.body.fingerprint,commandId:randomUUID(),confirmed:true};
   const r=await h.request(role,'POST','/api/records/local-changes/confirm',body);assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual((await h.request(role,'POST','/api/records/local-changes/confirm',body)).body,r.body);return r.body;
  };
  for(const role of ['agent','other']){assert.equal((await preview(role,'trashed')).status,404);assert.equal((await h.request(role,'GET','/api/records/master-retention?kind='+kind+'&state=trashed')).status,404);}
  const before=await snapshot();
  for(const prior of ['active','archived']){
   if(prior==='archived')await commit('admin','archived');
   await commit('manager','trashed');
   const p=await h.request('admin','GET','/api/records/master-retention?kind='+kind+'&state=trashed');assert.equal(p.status,200);assert.equal(p.body.items.find((v:any)=>v.id===id)?.restoreState,prior);
   assert.equal((await preview('admin','active')).body.blocked,1,'Direct state bypass refused');
   await commit('admin','restore');
   assert.equal((await one('SELECT state FROM crm_master_record_retention WHERE kind=$1 AND record_id=$2',[kind,id])).state,prior);
   if(prior==='archived')await commit('manager','active');
   assert.deepEqual(await snapshot(),before,'All source/financial/link/work rows retained');
  }
  const stale=await preview('manager','trashed');
  await one("UPDATE tasks SET authority_state='open' WHERE id=$1 RETURNING *",[task.id]);
  assert.equal((await h.request('manager','POST','/api/records/local-changes/confirm',{...plan('manager','trashed'),fingerprint:stale.body.fingerprint,commandId:randomUUID(),confirmed:true})).status,409);
  const blocked=await preview('admin','trashed');assert.equal(blocked.body.blocked,1);assert.ok(blocked.body.results[0].dependencyDetails.some((d:any)=>d.kind==='tasks'&&d.id===task.id&&d.blocking));
  await one("UPDATE tasks SET authority_state='completed' WHERE id=$1 RETURNING *",[task.id]);
  return 'Actual manager/admin Active and Archived Trash round-trips, prior-state restore, role/inventory denial, immutable source graph/financials, replay, stale and named open-task refusal.';
 });
 await check('RM-COMPANY-LIST',async()=>{await(await import('./company-directory-ui-independent')).exerciseCompanyDirectoryActions(h);return 'Actual CompanyDirectory row Edit/Trash controls, real named impact, cancel/no mutation and owning-rep grant boundary pass.'});
 await check('RM-EGRESS',async()=>{assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);return 'Zero live or blocked provider calls; no provider original mutated.'});
}finally{
 writeFileSync('docs/crm-completion/qa/expanded-trash/request-master/runtime-results.json',JSON.stringify({sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),requiredSchemaMigrations:['0443','0446'],results,externalCalls:h.externalCalls()},null,2)+'\n');
 console.log(JSON.stringify(results,null,2));await h.close();
}
if(results.some(r=>r.verdict!=='PASS'))process.exitCode=1;

// Component query timers are cleared; exit only after awaited fixture cleanup.
process.exit(process.exitCode??0);
