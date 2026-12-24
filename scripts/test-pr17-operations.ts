/** Focused real-session/PostgreSQL regression cases; no snapshots/log artifacts are written. */
import assert from 'node:assert/strict';
import {formatBusinessDateTime} from '../shared/business-time';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
assert.equal(process.env.BACKGROUND_JOB_PROFILE,'off');
const h=await stage3BHttpFixture(async app=>{
 if(process.env.PR17_CASE==='37')(await import('../server/routes/admin')).registerAdminRoutes(app);
 (await import('../server/routes/imports')).registerImportsRoutes(app);
 (await import('../server/routes/partner-orgs')).registerPartnerOrgsRoutes(app);
 (await import('../server/routes/lead-ops')).registerLeadOpsRoutes(app);
 (await import('../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 (await import('../server/routes/deals')).registerDealsRoutes(app);
 (await import('../server/routes/analytics')).registerAnalyticsRoutes(app);
 (await import('../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);
 (await import('../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
},undefined,{backgroundProfile:'off'});
const sql=async(q:string,v:unknown[]=[]) =>(await h.pool.query(q,v)).rows;
try{
 const selected=process.env.PR17_CASE??'7';
 if(selected==='37'){
  await h.pool.query(await (await import('node:fs/promises')).readFile(new URL('../migrations/0464_agent_split_second_approval.sql',import.meta.url),'utf8'));
  const a=(await sql(`INSERT INTO agents(first_name,last_name,email,commission_split_percent) VALUES('Synthetic','Split','split-test@example.test',50) RETURNING id,updated_at`))[0];
  const direct=await h.request('admin','PATCH',`/api/agents/${a.id}`,{commissionSplitPercent:34,expectedUpdatedAt:a.updated_at.toISOString()},true);
  assert.equal(direct.status,409,'direct split PATCH must require a separate administrator approval');
  assert.equal((await sql('SELECT commission_split_percent FROM agents WHERE id=$1',[a.id]))[0].commission_split_percent,50);
  const payout=(await sql(`INSERT INTO agent_payouts(agent_user_id,period_month,gross_residual,agent_share,status) VALUES($1,'2026-12','100.00','50.00','approved') RETURNING *`,[h.userId('agent')]))[0];
  const residual=(await sql(`INSERT INTO merchant_residuals(agent_id,month,revenue,agent_commission) VALUES($1,'2026-12','100.00','50.00') RETURNING *`,[a.id]))[0];
  const path=`/api/agents/${a.id}/split-approvals`;
  const propose=()=>h.request('admin','POST',path,{proposedPercent:34,expectedUpdatedAt:a.updated_at.toISOString()},true);
  assert.equal((await h.request('manager','POST',path,{proposedPercent:34,expectedUpdatedAt:a.updated_at.toISOString()},true)).status,403);
  const request=await propose();assert.equal(request.status,201,JSON.stringify(request.body));
  assert.equal((await h.request('admin','POST',`${path}/${request.body.id}/approve`,{},true)).status,403,'self approval denied');
  assert.equal((await h.request('manager','POST',`${path}/${request.body.id}/approve`,{},true)).status,403);
  await assert.rejects(()=>sql('UPDATE agents SET commission_split_percent=34 WHERE id=$1',[a.id]),/second administrator approval/,'raw storage bypass fails closed');
  const {storage}=await import('../server/storage');await assert.rejects(()=>storage.updateAgent(a.id,{commissionSplitPercent:34}),/second administrator approval/);
  // Change only the isolated fixture account into a distinct administrator.
  await sql("UPDATE users SET role='admin' WHERE id=$1",[h.userId('manager')]);
  assert.equal((await h.request('manager','POST',`/api/agents/${a.id+999}/split-approvals/${request.body.id}/approve`,{},true)).status,404);
  assert.equal((await h.request('manager','POST',`${path}/${request.body.id}/approve`,{proposedPercent:99},true)).status,400);
  assert.equal((await h.request('agent','GET',path)).status,403);
  const approve=()=>h.request('manager','POST',`${path}/${request.body.id}/approve`,{},true);
  const results=await Promise.all([approve(),approve()]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results));
  assert.equal((await sql('SELECT commission_split_percent FROM agents WHERE id=$1',[a.id]))[0].commission_split_percent,34);
  const receipt=(await sql('SELECT * FROM agent_split_approvals WHERE id=$1',[request.body.id]))[0];assert.equal(receipt.requested_by,h.userId('admin'));assert.equal(receipt.approved_by,h.userId('manager'));assert.ok(receipt.consumed_at);
  assert.deepEqual((await sql('SELECT * FROM agent_payouts WHERE id=$1',[payout.id]))[0],payout);
  assert.deepEqual((await sql('SELECT * FROM merchant_residuals WHERE id=$1',[residual.id]))[0],residual);
  const audits=await sql("SELECT * FROM audit_logs WHERE entity_type='agent' AND entity_id=$1 AND action='agent.split.approve'",[a.id]);assert.equal(audits.length,1);
  assert.equal((await propose()).status,409,'stale request version denied');
  const current=(await sql('SELECT updated_at FROM agents WHERE id=$1',[a.id]))[0].updated_at.toISOString();
  const next=await h.request('admin','POST',path,{proposedPercent:40,expectedUpdatedAt:current},true);assert.equal(next.status,201);
  await h.request('admin','PATCH',`/api/agents/${a.id}`,{territory:'Changed during review',expectedUpdatedAt:current},true);
  assert.equal((await h.request('manager','POST',`${path}/${next.body.id}/approve`,{},true)).status,409,'intervening profile edit invalidates approval');
  const microVersion=(await sql('SELECT updated_at FROM agents WHERE id=$1',[a.id]))[0].updated_at.toISOString();
  const micro=await h.request('admin','POST',path,{proposedPercent:40,expectedUpdatedAt:microVersion},true);assert.equal(micro.status,201);
  await sql("UPDATE agents SET updated_at=updated_at+interval '1 microsecond' WHERE id=$1",[a.id]);
  assert.equal((await h.request('manager','POST',`${path}/${micro.body.id}/approve`,{},true)).status,409,'database fence retains sub-millisecond precision');
  const fresh=(await sql('SELECT updated_at FROM agents WHERE id=$1',[a.id]))[0].updated_at.toISOString();
  const expired=await h.request('admin','POST',path,{proposedPercent:40,expectedUpdatedAt:fresh},true);assert.equal(expired.status,201);
  await sql("UPDATE agent_split_approvals SET expires_at=now()-interval '1 minute' WHERE id=$1",[expired.body.id]);
  assert.equal((await h.request('manager','POST',`${path}/${expired.body.id}/approve`,{},true)).status,409);
  const disabled=await h.request('admin','POST',path,{proposedPercent:40,expectedUpdatedAt:fresh},true);assert.equal(disabled.status,201);
  await sql("UPDATE users SET account_state='deactivated',account_version=account_version+1 WHERE id=$1",[h.userId('admin')]);
  assert.equal((await h.request('manager','POST',`${path}/${disabled.body.id}/approve`,{},true)).status,409);
  assert.equal((await sql('SELECT commission_split_percent FROM agents WHERE id=$1',[a.id]))[0].commission_split_percent,34);

 }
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
  const {storage}=await import('../server/storage');await assert.rejects(()=>storage.bulkAssignTasks(rows.map(r=>r.id),h.email('agent')),/Assignee does not own/);await storage.bulkAssignTasks(rows.map(r=>r.id),h.email('manager'));const after=(await sql('SELECT * FROM tasks WHERE id=$1',[rows[1].id]))[0];assert.equal(after.assigned_to,trashed.assigned_to);assert.equal(after.authority_fence,trashed.authority_fence);
 }
 if(selected==='12'){
  await sql(`INSERT INTO deals(name,owner,stage,pipeline,record_class,mid) SELECT 'Synthetic page '||i,$1,'New Lead','sales','production','MID'||i FROM generate_series(1,100)i`,[h.email('manager')]);
  await sql(`INSERT INTO mid_daily_stats(deal_id,mid,date,volume,tx_count,chargeback_count) SELECT d.id,d.mid,to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-n,'YYYY-MM-DD'),CASE WHEN d.id%2=0 THEN 0 ELSE 10 END,0,0 FROM deals d CROSS JOIN generate_series(1,30)n`);
  let captured:{text:string;values:any[]}|undefined;const original=h.pool.query.bind(h.pool);(h.pool as any).query=(...args:any[])=>{if(typeof args[0]==='string'&&args[0].includes('scoped AS MATERIALIZED')&&args[0].includes('processing_days'))captured={text:args[0],values:args[1]};return (original as any)(...args)};
  const page=await h.request('manager','GET','/api/deals?pipeline=sales&limit=10');assert.equal(page.status,200,JSON.stringify(page.body));assert.equal(page.body.total,100);assert.equal(page.body.data.length,10);assert.equal(Object.values(page.body.stageDistribution).reduce((a:any,b:any)=>a+b,0),100);assert.ok(captured);
  const plan=(await original('EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) '+captured!.text,captured!.values)).rows[0]['QUERY PLAN'][0].Plan;
  const find=(node:any):any=>node['Subplan Name']==='CTE scoped'?node:node.Plans?.map(find).find(Boolean);assert.equal(find(plan)?.['Actual Rows'],10,'processing facts must aggregate the visible page, not every authorized deal');
  const zero=await h.request('manager','GET','/api/deals?pipeline=sales&limit=10&processingSignal=no_activity');assert.equal(zero.status,200);assert.equal(zero.body.total,50);assert.equal(zero.body.data.length,10);assert.ok(zero.body.data.every((d:any)=>d.processingSummary.totalVolume===0));
  console.log(JSON.stringify({case:12,total:page.body.total,page:page.body.data.length,processingScopeRows:find(plan)['Actual Rows'],noActivityTotal:zero.body.total}));
 }
 if(selected==='24'){
  const request=(await sql(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,attribution_refs,lifecycle_state) VALUES('staff-test-followup','staff-test-followup',repeat('b',64),'website_form','appointment_booked','sales_request','fixture','system','cro05a-v4',repeat('b',64),$1::jsonb,'accepted') RETURNING id`,[JSON.stringify({businessName:'LIBERTY INTERNAL QA DO NOT CONTACT'})]))[0];
  const task=await(await import('../server/services/intake-center')).createIntakeFollowupTask('forms',request.id);assert.ok(task);assert.equal(task.source,'staff_test');
  const operation=(await sql('SELECT * FROM intake_operations WHERE task_id=$1',[task.id]))[0];assert.equal(operation.ready,false);
  const exact=await h.request('admin','GET','/api/tasks/'+task.id);assert.equal(exact.status,200,JSON.stringify(exact.body));assert.equal((await h.request('manager','GET','/api/tasks/'+task.id)).status,200);assert.equal((await h.request('agent','GET','/api/tasks/'+task.id)).status,404);assert.ok(!(await h.request('admin','GET','/api/tasks')).body.some((r:any)=>r.id===task.id));
 }
 if(selected==='27'){
  await sql(`WITH inserted AS(INSERT INTO tasks(title,assigned_to,deleted_at) SELECT 'Retained local work '||i,$1,now() FROM generate_series(1,61)i RETURNING id) INSERT INTO crm_work_trash(object_kind,object_id,trashed_by,reason) SELECT 'task',id,$2,'Synthetic retained work' FROM inserted`,[h.email('manager'),h.userId('manager')]);
  let queryCount=0;const original=h.pool.query.bind(h.pool);(h.pool as any).query=(...a:any[])=>{queryCount++;return(original as any)(...a)};
  const first=await h.request('manager','GET','/api/work-trash?limit=20');assert.equal(first.status,200,JSON.stringify(first.body));assert.equal(first.body.items.length,20);assert.ok(first.body.next);assert.ok(queryCount<15,'Trash paging must batch database reads, not issue per-row transactions/queries');const firstPageQueries=queryCount;
  const ids=new Set(first.body.items.map((r:any)=>r.id));let next=first.body.next;
  while(next){const page=await h.request('manager','GET','/api/work-trash?limit=20&after='+encodeURIComponent(next));assert.equal(page.status,200);for(const r of page.body.items){assert.ok(!ids.has(r.id));ids.add(r.id)}next=page.body.next;}assert.equal(ids.size,61);
  assert.equal((await h.request('agent','GET','/api/work-trash?limit=20')).body.items.length,0);
  const coverage=(await h.request('manager','GET','/api/department-reports/coverage')).body.coverageStart;
  const d=(await sql(`INSERT INTO deals(name,owner,stage,pipeline,record_class) VALUES('Long synthetic history',$1,'New Lead','sales','production') RETURNING id`,[h.email('manager')]))[0];
  await sql(`DO $$ BEGIN FOR i IN 1..10050 LOOP UPDATE deals SET stage=CASE WHEN stage='New Lead' THEN 'Review In Progress' ELSE 'New Lead' END WHERE id=${Number(d.id)}; END LOOP; END $$`);
  const opening=new Date().toISOString();await sql(`UPDATE deals SET stage='Closed Won' WHERE id=$1`,[d.id]);
  let maxRows=0,observed=false;const wrapped=new WeakSet();
  h.pool.on('acquire',(client:any)=>{if(wrapped.has(client))return;wrapped.add(client);const query=client.query.bind(client);client.query=(...a:any[])=>{const text=typeof a[0]==='string'?a[0]:a[0]?.text;const result=query(...a);if(text?.includes('crm_deal_movements')&&text?.includes('SELECT m.id')&&result?.then)return result.then((r:any)=>{observed=true;maxRows=Math.max(maxRows,r.rows.length);return r});return result}});
  const narrow=await h.request('manager','GET','/api/department-reports/movement?'+new URLSearchParams({from:opening,to:new Date(Date.now()+1000).toISOString()}));assert.equal(narrow.status,200,JSON.stringify(narrow.body));assert.equal(narrow.body.closing,1);assert.ok(observed,'measure the actual transaction query result');assert.ok(maxRows<=3,'only latest opening state and in-period movements may be returned from PostgreSQL');
  const narrowRowsRead=maxRows;const broad=await h.request('manager','GET','/api/department-reports/movement?'+new URLSearchParams({from:coverage,to:new Date(Date.now()+1000).toISOString()}));assert.equal(broad.status,409);assert.match(broad.body.message,/more than 10,000 .*Choose a shorter period/);
  console.log(JSON.stringify({case:27,trashRows:61,pageSize:20,firstPageQueries,historyRows:10052,narrowRowsRead}));
 }
 if(selected==='38'){
  const company=(await sql(`INSERT INTO companies(legal_name,record_class) VALUES('Harbor View Studio','production') RETURNING id`))[0];
  const c=(await sql(`INSERT INTO contacts(first_name,last_name,company_name,phone,assigned_to,record_class) VALUES('Lee','Morgan','Harbor View Studio','2025550198',$1,'production') RETURNING id`,[h.email('manager')]))[0];await sql('INSERT INTO contact_companies(company_id,contact_id) VALUES($1,$2)',[company.id,c.id]);
  const won=(await sql(`INSERT INTO deals(name,company_id,contact_id,owner,pipeline,stage,record_class,closed_at) VALUES('Harbor View won opportunity',$1,$2,$3,'sales','Closed Won','production',now()) RETURNING id`,[company.id,c.id,h.email('manager')]))[0];
  const directory=await h.request('manager','GET','/api/records/companies?q=Harbor%20View');assert.equal(directory.status,200,JSON.stringify(directory.body));assert.equal(directory.body.items[0].openOpportunities,0);
  const pipeline=await h.request('manager','GET','/api/deals?pipeline=sales&wonLast30Days=true');assert.equal(pipeline.status,200);assert.equal(pipeline.body.data[0].id,won.id);assert.equal(pipeline.body.data[0].stage,'Closed Won');
  await sql(`INSERT INTO deals(name,company_id,contact_id,owner,pipeline,stage,record_class) VALUES('Harbor View open opportunity',$1,$2,$3,'sales','New Lead','production')`,[company.id,c.id,h.email('manager')]);assert.equal((await h.request('manager','GET','/api/records/companies?q=Harbor%20View')).body.items[0].openOpportunities,1);
 }
 if(selected==='E'){
  for(const role of ['agent','other']){
   const c=(await sql(`INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Metric',$1,'2025550196',$2,'production') RETURNING id`,[role,h.email(role)]))[0];
   const d=(await sql(`INSERT INTO deals(name,contact_id,owner,stage,pipeline,record_class) VALUES('Metric opportunity',$1,$2,'New Lead','sales','production') RETURNING id`,[c.id,h.email(role)]))[0];
   await sql(`INSERT INTO tasks(title,contact_id,deal_id,assigned_to,canonical_assignee,due_date) VALUES('Metric owned followup',$1,$2,$3,$3,now()-interval '1 hour')`,[c.id,d.id,h.email(role)]);
  }
  const priorities=await h.request('agent','GET','/api/home/priorities/summary');assert.equal(priorities.status,200);assert.equal(priorities.body.totalOpen,1);assert.equal(priorities.body.metrics.open.filters.taskOwner,'mine');assert.match(priorities.body.metrics.overdue.drilldown,/due=overdue/);assert.equal(priorities.body.metrics.open.timezone,'America/New_York');
  const attention=await h.request('manager','GET','/api/home/attention');assert.equal(attention.status,200);assert.ok(attention.body.queues.every((q:any)=>q.contract?.drilldown===q.href));assert.match(attention.body.queues.find((q:any)=>q.key==='replies').contract.inclusion.join(' '),/sla_deadline/);
  const coverage=(await h.request('manager','GET','/api/department-reports/coverage')).body.coverageStart;
  const definition={from:coverage,to:new Date(Date.now()+1000).toISOString(),timezone:'America/New_York',stage:'',pipeline:'sales',owner:''};
  for(const role of ['admin','manager','agent','other']){
   const headers={'X-Operations-Actor':h.userId(role),'X-Operations-Version':'1'};
   const saved=await h.request(role,'POST','/api/department-reports/requests',{definition,cadence:'once'},true,headers);assert.equal(saved.status,201,JSON.stringify(saved.body));
   const run=await h.request(role,'POST','/api/department-reports/requests/'+saved.body.id+'/run',{},true,headers);assert.equal(run.status,201,JSON.stringify(run.body));
   const read=await h.request(role,'GET',run.body.summaryUrl);assert.equal(read.status,200);const expected=['admin','manager'].includes(role)?2:1;assert.equal(read.body.summary.closing,expected);assert.equal(read.body.summary.recordIds.length,expected);assert.equal(read.body.summary.coverageStart,coverage);
   const csv=await h.originalFetch(h.base+run.body.downloadUrl,{headers:{Cookie:h.sessions.get(role)!.cookie}});assert.equal(csv.status,200);const text=await csv.text();assert.ok(text.includes('The CRM began recording changes on '+formatBusinessDateTime(coverage)+'.'),'the download says when recorded history starts');assert.equal(text.split('\n')[1],'Deal number,Deal,Stage now,Owner now');assert.equal(text.trim().split('\n').slice(2).length,expected);
   const denied=role==='agent'?'other':'merchant';assert.equal((await h.request(denied,'GET',run.body.summaryUrl)).status,denied==='merchant'?403:404);
  }
 }
 if(selected==='29'){
  const org=(await sql(`INSERT INTO partner_organizations(name,slug,status,commission_rate) VALUES('Named synthetic organization','pr17-synthetic','active',7) RETURNING id`))[0];
  const foreign=(await sql(`INSERT INTO partner_organizations(name,slug,status) VALUES('Private foreign organization','pr17-foreign','active') RETURNING id`))[0];
  const person=(await sql(`INSERT INTO partners(contact_name,email,company_name,status) VALUES('Named Partner','partner-pr17@example.test','Named synthetic organization','pending') RETURNING id`))[0];
  await sql(`INSERT INTO crm_partner_workspace_links(org_id,partner_id,portal_visible,linked_by) VALUES($1,$2,false,$3)`,[org.id,person.id,h.userId('manager')]);
  const c=(await sql(`INSERT INTO contacts(first_name,last_name,phone,company_name,partner_org_id,record_class) VALUES('Referred','Merchant','2025550197','Named merchant',$1,'production') RETURNING id`,[org.id]))[0];
  await sql(`INSERT INTO deals(name,contact_id,partner_org_id,record_class,pipeline,stage,opportunity_type) VALUES('Named merchant opportunity',$1,$2,'production','sales','New Lead','merchant'),('Named recruitment opportunity',$1,$2,'production','partner_recruitment','New','partner_recruitment')`,[c.id,org.id]);
  await sql(`INSERT INTO referrals(partner_id,contact_id,referred_name,referred_company,status,commission_amount) VALUES($1,$2,'Named merchant contact','Named merchant','pending','4.50')`,[person.id,c.id]);
  await sql(`INSERT INTO agent_payouts(agent_user_id,partner_org_id,period_month,partner_share,status) VALUES($1,$2,'2026-11','12.30','paid'),($1,$3,'2026-11','999.99','pending')`,[h.userId('agent'),org.id,foreign.id]);
  const staff=await h.request('manager','GET','/api/operations/partners/'+org.id+'/workspace');assert.equal(staff.status,200);assert.equal(staff.body.deals[0].name,'Named merchant opportunity');assert.equal(staff.body.recruitment[0].name,'Named recruitment opportunity');assert.equal(staff.body.referrals[0].merchantName,'Named merchant');assert.equal(staff.body.commission.items[0].amount,'12.30');assert.equal(staff.body.commission.currency,null);assert.equal(staff.body.commission.reconciledEarnings,null);assert.ok(!JSON.stringify(staff.body.commission).includes('999.99'));assert.ok(!JSON.stringify(staff.body.commission).includes(h.userId('agent')));
  assert.equal((await h.request('agent','GET','/api/operations/partners/'+org.id+'/workspace')).status,403);
  await sql(`INSERT INTO partner_org_users(partner_org_id,email,first_name,password_hash,status) VALUES($1,'member-pr17@example.test','Named member',$2,'active')`,[org.id,h.passwordHash]);
  const login=await h.request('partner','POST','/api/partner-org/login',{email:'member-pr17@example.test',password:h.password,slug:'pr17-synthetic'},true);assert.equal(login.status,200,JSON.stringify(login.body));
  const portal=await h.request('partner','GET','/api/partner-org/workspace');assert.equal(portal.status,200);assert.equal(portal.body.org.id,org.id);assert.equal(portal.body.people.length,0);assert.equal(portal.body.referrals.length,0);assert.equal(portal.body.commission.items[0].amount,'12.30');assert.ok(!JSON.stringify(portal.body).includes('999.99'));
  await sql(`UPDATE partner_org_users SET status='disabled' WHERE email='member-pr17@example.test'`);assert.equal((await h.request('partner','GET','/api/partner-org/workspace')).status,401);
 }
 if(selected==='E21'){
  for(const stage of ['Closed Won','Closed Lost'])await sql(`INSERT INTO deals(name,owner,stage,pipeline,record_class) VALUES('Owned closed outcome',$1,$2,'sales','production')`,[h.email('agent'),stage]);
  await sql(`INSERT INTO deals(name,stage,pipeline,record_class) VALUES('Unassigned outcome','Closed Won','sales','production'),('Excluded test outcome','Closed Won','sales','test')`);
  const qa=(await sql(`INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Liberty','QaTest','no-email-1234@no-email.libertybancard.internal','2025550111','production') RETURNING id`))[0];
  await sql(`INSERT INTO deals(name,owner,contact_id,stage,pipeline,record_class) VALUES('Excluded legacy QA outcome',$1,$2,'Closed Won','sales','production')`,[h.email('agent'),qa.id]);
  const native=await h.request('manager','GET','/api/analytics/pipeline');assert.equal(native.status,200);assert.equal(native.body.sales.closedWon+native.body.sales.closedLost,3);
  for(const role of ['admin','manager','agent','other']){
   const raw=await h.originalFetch(h.base+'/api/department-reports/outcomes?limit=1',{headers:{Cookie:h.sessions.get(role)!.cookie}});assert.equal(raw.status,200);const data=await raw.json();const total=['admin','manager'].includes(role)?3:role==='agent'?2:0;assert.equal(data.total,total);assert.equal(data.won+data.lost,total);assert.equal(data.contract.filters.pipeline,'sales');assert.equal(data.contract.filters.outcomes,'Closed Won,Closed Lost');assert.ok(data.items.length<=1);if(total>1)assert.ok(data.next);else assert.equal(data.next,null);
  }
  assert.equal((await h.originalFetch(h.base+'/api/department-reports/outcomes',{headers:{Cookie:h.sessions.get('merchant')!.cookie}})).status,403);
 }
 if(selected==='7-health'){
  const blocker=await h.pool.connect();await blocker.query('BEGIN;LOCK TABLE sunbiz_entities IN ACCESS EXCLUSIVE MODE');
  const released=new Promise<void>((resolve,reject)=>setTimeout(()=>{void blocker.query('COMMIT').then(()=>{blocker.release();resolve()},reject)},2300));
  const start=performance.now();const response=await h.request('manager','GET','/api/lead-ops/health');const elapsedMs=Math.round(performance.now()-start);await released;
  console.log(JSON.stringify({case:'7-health',coldResponseStatus:response.status,coldResponseMs:elapsedMs}));assert.equal(response.status,202,'cold slow health must return a real preparing state instead of holding the request');assert.equal(response.body.snapshotState,'preparing');assert.equal(response.body.asOf,null);assert.ok(elapsedMs<1000);assert.ok(!('queueDepth' in response.body),'a pending snapshot never supplies zero counters');
  let ready:any;for(let n=0;n<30;n++){ready=await h.request('manager','GET','/api/lead-ops/health');if(ready.status===200)break;await new Promise(r=>setTimeout(r,100))}assert.equal(ready.status,200,JSON.stringify(ready.body));assert.ok(ready.body.asOf);assert.equal((await h.request('agent','GET','/api/lead-ops/health')).status,403);
 }
 assert.equal(h.externalCalls(),0);console.log('PASS PR17 Operations case '+selected+'; real sessions/PostgreSQL, providers blocked.');
}finally{await h.close()}
