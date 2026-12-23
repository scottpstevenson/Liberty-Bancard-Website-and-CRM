/** Focused real-session/PostgreSQL regression cases; no snapshots/log artifacts are written. */
import assert from 'node:assert/strict';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
assert.equal(process.env.BACKGROUND_JOB_PROFILE,'off');
const h=await stage3BHttpFixture(async app=>{
 (await import('../server/routes/imports')).registerImportsRoutes(app);
 (await import('../server/routes/lead-ops')).registerLeadOpsRoutes(app);
 (await import('../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 (await import('../server/routes/deals')).registerDealsRoutes(app);
 (await import('../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
},undefined,{backgroundProfile:'off'});
const sql=async(q:string,v:unknown[]=[]) =>(await h.pool.query(q,v)).rows;
try{
 const selected=process.env.PR17_CASE??'7';
 if(selected==='7'){
  await sql(`INSERT INTO sunbiz_entities(entity_name,vertical,score,enrichment_status) SELECT 'Synthetic corpus '||i,CASE WHEN i%2=0 THEN 'Retail' ELSE 'Other' END,'warm','pending' FROM generate_series(1,100000)i`);
  const {storage}=await import('../server/storage');let scans=0;const original=storage.getSunbizAggregateStats.bind(storage);storage.getSunbizAggregateStats=async()=>{scans++;return original()};
  const start=performance.now();const responses=await Promise.all(Array.from({length:4},()=>h.request('manager','GET','/api/outreach/status')));const elapsedMs=Math.round(performance.now()-start);
  assert.ok(responses.every(r=>r.status===200),JSON.stringify(responses.map(r=>r.body)));
  console.log(JSON.stringify({case:7,syntheticRows:100000,concurrentRequests:4,aggregateScans:scans,elapsedMs}));
  assert.equal(scans,1,'concurrent outreach status reads must share one real corpus aggregation');
  const stats=await Promise.all(Array.from({length:4},()=>h.request('manager','GET','/api/lead-ops/stats')));assert.ok(stats.every(r=>r.status===200&&r.body.statsAvailable&&r.body.total===100000));assert.ok(stats.every(r=>r.body.sampledAt===stats[0].body.sampledAt),'concurrent Lead Ops reads must use one sampled snapshot');
  assert.equal((await h.request('merchant','GET','/api/outreach/status')).status,403);
  const explain=await sql(`EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) SELECT COALESCE(vertical,'Unclassified'),count(*) FROM sunbiz_entities GROUP BY 1`);console.log(JSON.stringify({case:7,plan:explain[0]['QUERY PLAN']}));
 }
 if(selected==='9'){
  const email=h.email('agent'),owner='  '+email.toUpperCase()+'  ';
  const contact=(await sql(`INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Owned','Case','2025550199',$1,'production') RETURNING id`,[email]))[0];
  const deal=(await sql(`INSERT INTO deals(name,contact_id,owner,stage,pipeline,record_class) VALUES('Mixed case owner',$1,$2,'New Lead','sales','production') RETURNING id,updated_at`,[contact.id,owner]))[0];
  await sql(`INSERT INTO deals(name,stage,pipeline,record_class) VALUES('Unassigned private exclusion','New Lead','sales','production')`);
  const list=await h.request('agent','GET','/api/deals?pipeline=sales');assert.equal(list.status,200,JSON.stringify(list.body));assert.equal(list.body.total,1);assert.equal(list.body.data[0].id,deal.id);
  const archive=await h.request('agent','POST','/api/deals/bulk-archive',{items:[{id:deal.id,updatedAt:deal.updated_at.toISOString()}],expectedActorId:h.userId('agent'),expectedAccountVersion:1,commandId:(await import('node:crypto')).randomUUID()},true);assert.equal(archive.status,200,JSON.stringify(archive.body));
  assert.equal((await h.request('other','GET','/api/deals?pipeline=sales')).body.total,0);
 }
 if(selected==='10'){
  const c=(await sql(`INSERT INTO contacts(first_name,last_name,phone,email,assigned_to,record_class) VALUES('No','Contact','','',$1,'production') RETURNING id`,[h.email('manager')]))[0];
  const d=(await sql(`INSERT INTO deals(name,contact_id,owner,stage,pipeline,record_class) VALUES('No contact method',$1,$2,'New Lead','sales','production') RETURNING id`,[c.id,h.email('manager')]))[0];
  const rows=await sql(`INSERT INTO tasks(title,contact_id,deal_id,assigned_to) SELECT 'SLA synthetic '||i,$1,$2,$3 FROM generate_series(1,2)i RETURNING id,authority_fence`,[c.id,d.id,h.email('manager')]);
  const b={kind:'task',operation:'trash',items:[{id:rows[1].id,expectedFence:rows[1].authority_fence}],reason:'Retain synthetic obligation',expectedActorId:h.userId('manager'),expectedAccountVersion:1};
  const p=await h.request('manager','POST','/api/work-trash/preview',b,true);assert.equal(p.status,200);const gone=await h.request('manager','POST','/api/work-trash/confirm',{...b,fingerprint:p.body.fingerprint,commandId:(await import('node:crypto')).randomUUID(),confirmed:true},true);assert.equal(gone.status,200);
  const clear=await h.request('manager','POST','/api/lead-ops/clear-sla-tasks',{},true);assert.equal(clear.status,200,JSON.stringify(clear.body));assert.equal(clear.body.cleared,1);
  const active=(await sql('SELECT * FROM tasks WHERE id=$1',[rows[0].id]))[0],trashed=(await sql('SELECT * FROM tasks WHERE id=$1',[rows[1].id]))[0];assert.equal(active.authority_state,'cancelled');assert.equal(trashed.authority_state,'open');assert.equal(trashed.authority_fence,1);assert.ok(trashed.deleted_at);
  const {storage}=await import('../server/storage');await storage.bulkAssignTasks(rows.map(r=>r.id),h.email('agent'));const after=(await sql('SELECT * FROM tasks WHERE id=$1',[rows[1].id]))[0];assert.equal(after.assigned_to,trashed.assigned_to);assert.equal(after.authority_fence,trashed.authority_fence);
 }
 assert.equal(h.externalCalls(),0);console.log('PASS PR17 Operations case '+selected+'; real sessions/PostgreSQL, providers blocked.');
}finally{await h.close()}
