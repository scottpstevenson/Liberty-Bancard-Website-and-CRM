/** Item 2: actual sessions, CSRF, Postgres and production Trash authorization. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../server/routes/work-trash')).registerWorkTrash(app),undefined,{backgroundProfile:'off'});
try{
 const ids:number[]=[];
 for(const owner of [h.email('agent'),h.email('other'),null]){
  const c=(await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Route','Privacy','2025550188',$1,'production') RETURNING id",[owner])).rows[0];
  const task=(await h.pool.query("INSERT INTO tasks(title,contact_id,assigned_to,canonical_assignee,source) VALUES($1,$2,$3,$3,'manual') RETURNING id",['Synthetic retained work '+ids.length,c.id,owner])).rows[0];ids.push(task.id);
  const intent={kind:'task',operation:'trash',items:[{id:task.id,expectedFence:0}],reason:'Synthetic route privacy verification',expectedActorId:h.userId('manager'),expectedAccountVersion:1};
  const p=await h.request('manager','POST','/api/work-trash/preview',intent);assert.equal(p.status,200,JSON.stringify(p.body));assert.equal(p.body.blocked,0);
  const saved=await h.request('manager','POST','/api/work-trash/confirm',{...intent,fingerprint:p.body.fingerprint,commandId:randomUUID(),confirmed:true});assert.equal(saved.status,200,JSON.stringify(saved.body));
 }
 const agent=await h.request('agent','GET','/api/work-trash');assert.equal(agent.status,200,JSON.stringify(agent.body));assert.deepEqual(agent.body.items.map((r:any)=>r.id),[ids[0]],'agent sees only currently owned work, never other or unassigned work');
 const manager=await h.request('manager','GET','/api/work-trash');assert.equal(manager.status,200);assert.deepEqual(manager.body.items.map((r:any)=>r.id),ids);
 for(const role of ['merchant','partner'])assert.equal((await h.request(role,'GET','/api/work-trash')).status,403);
 assert.match(agent.headers.get('cache-control')??'',/no-store/);assert.equal(h.externalCalls(),0);
 console.log('PASS item 2: agent route has private owned-only Trash; other/unassigned work hidden; management retains scope; merchant/partner denied; zero providers');
}finally{await h.close()}
