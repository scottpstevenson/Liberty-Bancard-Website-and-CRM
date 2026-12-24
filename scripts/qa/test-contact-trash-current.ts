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
  await one("INSERT INTO sequence_enrollments(deal_id,status) VALUES($1,'active') RETURNING *",[d.id]);
  const b={kind:'deal',operation:'trash',ids:[d.id],filterSnapshot:{}},p=await request('manager','POST','/api/operations/recovery/preview',b);assert.equal(p.status,200);assert.equal(p.body.blocked,0,JSON.stringify(p.body));
  const body={selectionId:p.body.id,fingerprint:p.body.fingerprint,commandId:randomUUID(),confirmed:true};
  const r=await request('manager','POST','/api/operations/recovery/confirm',body);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await request('manager','POST','/api/operations/recovery/confirm',body)).body.replayed,true);
  assert.equal((await one('SELECT status FROM sequence_enrollments WHERE deal_id=$1',[d.id])).status,'paused');
  const state=await request('admin','GET','/api/operations/recovery/states?kind=deal&ids='+d.id);assert.equal(state.status,200);assert.equal(state.body.states[d.id],'trash');
  const restore=await request('admin','POST','/api/operations/recovery/preview',{...b,operation:'restore'});assert.equal(restore.status,200);assert.equal((await request('admin','POST','/api/operations/recovery/confirm',{selectionId:restore.body.id,fingerprint:restore.body.fingerprint,commandId:randomUUID(),confirmed:true})).status,200);
  assert.equal((await one('SELECT status FROM sequence_enrollments WHERE deal_id=$1',[d.id])).status,'paused');assert.equal((await one('SELECT archived_at FROM deals WHERE id=$1',[d.id])).archived_at,null);
  return 'Manager Deal Trash, admin same-ID restore, retained receipt, authoritative Trash state label and paused enrollment never resumed.';
 });
 await check('TR05',async()=>{
  const query='/api/operations/recovery/states?kind=contact&ids='+c.id;
  assert.equal((await request('agent','GET',query)).status,403);assert.equal((await request('admin','GET',query)).body.states[c.id],'active');
  const p=await request('admin','POST','/api/operations/recovery/preview',{kind:'contact',operation:'trash',ids:[],allMatching:true,filterSnapshot:{q:'Morgan'}});assert.equal(p.status,200);assert.equal(p.body.matched,1);
  const late=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Morgan','Late',$1,'2025550137',$2,'production') RETURNING *",[randomUUID()+'@example.test',h.email('agent')]);
  const r=await request('admin','POST','/api/operations/recovery/confirm',{selectionId:p.body.id,fingerprint:p.body.fingerprint,commandId:randomUUID(),confirmed:true});assert.equal(r.status,200);assert.deepEqual(r.body.ids,[c.id]);assert.equal((await one('SELECT archived_at FROM contacts WHERE id=$1',[late.id])).archived_at,null);
  await commit('restore');return 'Read-only state labels retain management boundary; actual all-matching selection excludes a late matching Contact and restores exact selected ID.';
 });
 await check('TR06',async()=>{assert.equal(h.externalCalls(),0);assert.equal(nativeDeletes,0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);return 'No provider, remote-delete or blocked external network attempts.'});
}finally{
 writeFileSync('docs/crm-completion/qa/expanded-trash/contacts/runtime-results.json',JSON.stringify({sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),scope:'Current Contact and Deal local Archive/Trash/Restore HTTP acceptance',checks,nativeDeletes,externalCalls:h.externalCalls()},null,2)+'\n');
 console.log(JSON.stringify(checks,null,2));await h.close();
}
if(checks.some(c=>c.verdict!=='PASS'))process.exitCode=1;
