/** Actual HTTP/PG corroboration before updating structural reporting checks. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});process.env.APP_URL='https://liberty.example.test';
const h=await stage3BHttpFixture(async app=>{
 (await import('../server/routes/analytics')).registerAnalyticsRoutes(app);
 (await import('../server/routes/operations-service-queue')).registerOperationsServiceQueue(app);
 (await import('../server/routes/merchants')).registerMerchantsRoutes(app);
 (await import('../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
},undefined,{backgroundProfile:'off'});
const one=async(sql:string,args:unknown[]=[]) => (await h.pool.query(sql,args)).rows[0];
const checks:string[]=[];
try{
 const people:any[]=[];
 for(const [classification,owner,archived] of [['production','agent',false],['production','other',false],['production',null,false],['unknown','agent',false],['test','agent',false],['demo','agent',false],['synthetic','agent',false],['production','agent',true]] as const){
  const c=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class,created_at,archived_at) VALUES('Morgan','Hayes',$1,'2025550149',$2,$3,now()-interval '1 hour',CASE WHEN $4 THEN now() ELSE NULL END) RETURNING *",[randomUUID()+'@example.test',owner?h.email(owner):null,classification,archived]);people.push(c);
  await one("INSERT INTO deals(contact_id,owner,record_class,pipeline,stage,created_at,closed_at) VALUES($1,$2,$3,'sales','Closed Won',now()-interval '1 hour',now()-interval '30 minutes') RETURNING id",[c.id,owner?h.email(owner):null,classification]);
  await one("INSERT INTO merchant_applications(contact_id,status) VALUES($1,'submitted') RETURNING id",[c.id]);
 }
 const legacyQa=await one("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class,created_at) VALUES('Liberty','QATest',$1,'2025550149',$2,'production',now()-interval '1 hour') RETURNING id",['no-email-'+randomUUID()+'@no-email.libertybancard.internal',h.email('agent')]);
 for(const stage of ['Closed Won','New Lead'])await one("INSERT INTO deals(contact_id,owner,record_class,pipeline,stage,created_at,closed_at) VALUES($1,$2,'production','sales',$3,now()-interval '1 hour',now()-interval '30 minutes') RETURNING id",[legacyQa.id,h.email('agent'),stage]);
 for(const [role,expected] of [['admin',3],['manager',3],['agent',1],['other',1]] as const){
  const r=await h.request(role,'GET','/api/kpi/comparative');assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal(r.body.newContacts.current,expected,role+' exact production Contact population');assert.equal(r.body.newDeals.current,expected,role+' exact production Deal population');assert.equal(r.body.closedWon.current,expected);assert.equal(r.body.newContacts.previous,0);assert.equal(r.body.newContacts.change,null);
 }
 checks.push('Comparative HTTP uses current production/nonarchived predicates across management and both private reps, hides unknown/test/demo/synthetic/archived roots, and never invents growth from zero baseline');
 for(const role of ['merchant','partner','affiliate'])assert.equal((await h.request(role,'GET','/api/kpi/comparative')).status,403);
 checks.push('Comparative registered handler denies nonstaff roles');
 const pipeline=await h.request('manager','GET','/api/analytics/pipeline');assert.equal(pipeline.status,200,JSON.stringify(pipeline.body));assert.equal(pipeline.body.sales.total,3);assert.equal(pipeline.body.sales.active,0);assert.equal(pipeline.body.sales.closedWon,3);
 checks.push('Active Pipeline and comparative totals both exclude the narrow three-marker legacy QA identity, even when Contact and Deal claim production');
 await one("INSERT INTO merchant_applications(status) VALUES('submitted') RETURNING id");
 for(const role of ['admin','manager']){
  const prod=await h.request(role,'GET','/api/merchant-applications?recordScope=production');assert.equal(prod.status,200,JSON.stringify(prod.body));assert.equal(prod.body.total,3);assert.equal(prod.body.hiddenByRecordClass,6);
  const history=await h.request(role,'GET','/api/merchant-applications?recordScope=all');assert.equal(history.status,200);assert.equal(history.body.total,9);assert.ok(history.body.applications.some((a:any)=>a.contactId===people[3].id),'Unknown retained in explicit history');
 }
 assert.equal((await h.request('agent','GET','/api/merchant-applications?recordScope=all')).status,403);
 checks.push('Applications share People production identity policy; unknown/unlinked originals remain in explicit management history and private reps cannot broaden scope');
 await h.pool.query("INSERT INTO tickets(subject,description,contact_id,status,priority,sla_deadline) SELECT 'Matching breached '||n,'Retained description',$1,'Open','Urgent',now()-interval '1 hour' FROM generate_series(1,105)n",[people[0].id]);
 await one("INSERT INTO tickets(subject,description,contact_id,status,priority,sla_deadline) VALUES('Foreign private','Retained',$1,'Open','Urgent',now()-interval '1 hour') RETURNING id",[people[1].id]);
 await one("INSERT INTO tickets(subject,description,contact_id,status,priority,sla_deadline) VALUES('Unknown class','Retained',$1,'Open','Urgent',now()-interval '1 hour') RETURNING id",[people[3].id]);
 const query='/api/operations/tickets/queue?state=open&sla=breached&q=Matching';
 const first=await h.request('agent','GET',query+'&page=1');const second=await h.request('agent','GET',query+'&page=2');
 assert.equal(first.status,200,JSON.stringify(first.body));assert.equal(second.status,200);assert.equal(first.body.total,105);assert.equal(first.body.data.length,100);assert.equal(second.body.data.length,5);assert.equal(new Set([...first.body.data,...second.body.data].map((r:any)=>r.id)).size,105);assert.equal(first.body.snapshot,'single_statement');
 const none=await h.request('other','GET',query);assert.equal(none.status,200);assert.equal(none.body.total,0);assert.deepEqual(none.body.data,[]);
 const support=await h.request('manager','GET','/api/analytics/support');assert.equal(support.status,200,JSON.stringify(support.body));assert.equal(support.body.total,106);assert.equal(support.body.meta.exact,true);assert.equal(support.body.contract.sampleSize,106);assert.match(support.body.meta.scope,/production/);
 assert.equal((await h.request('agent','GET','/api/analytics/support')).status,403);
 checks.push('Service filters precede full-population paging:105 exact private matches over100+5 with no duplicate or foreign row; management Support total106 excludes unknown roots, retains exact scoped metadata and denies agents');
 // A staff test's contact and deal stay out of every Overview card, and the lead count is the sales requests people sent.
 const cards=async()=>{const get=async(url:string)=>{const r=await h.request('manager','GET',url);assert.equal(r.status,200,url+JSON.stringify(r.body));return r.body;};
  const daily=await get('/api/analytics/daily-leads'),sources=await get('/api/analytics/lead-sources'),funnel=await get('/api/analytics/conversion-funnel'),stats=await get('/api/kpi/pipeline-stats'),kpi=await get('/api/kpi/summary');
  await get('/api/analytics/growth-kpi');await get('/api/analytics/deals-closing-this-month');
  return{contactsToday:daily.todayLeads,dealsToday:daily.todayDeals,sourceLeads:sources.sources.reduce((n:number,s:any)=>n+s.leads,0),funnelLeads:funnel.totalLeads,funnelDeals:funnel.totalDeals,stageDeals:stats.totalDeals,newLeads:kpi.leads.new7d};};
 const addLead=async(tag:string)=>{const c=(await one("INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Card',$1,$2,$3,'production') RETURNING id",[tag,tag+'@fixture.invalid','+1305555'+String(Math.floor(1000+Math.random()*8999))])).id;
  await h.pool.query("INSERT INTO deals(name,stage,pipeline,record_class,contact_id) VALUES($1,'New Lead','sales','production',$2)",[tag,c]);
  await h.pool.query("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id) VALUES($1,$1,repeat('a',64),'website_form','get_started_form','sales_request','fixture','public','fixture',repeat('b',64),$2)",[randomUUID(),c]);return c;};
 const before=await cards();const testContact=await addLead('staff-check');const counted=await cards();
 for(const key of Object.keys(before) as Array<keyof typeof before>)assert.equal(counted[key],before[key]+1,'one new lead adds one to '+key);
 await h.pool.query("INSERT INTO staff_test_records(source_kind,source_id,reason,marked_by) VALUES('contacts',$1,'fixture','fixture')",[String(testContact)]);
 assert.deepEqual(await cards(),before,'marking it a staff test takes it out of every card');
 assert.equal((await h.request('agent','GET','/api/kpi/summary')).body.leads.new7d,null,'a rep is not given the company-wide lead count');
 checks.push('Overview cards count a real lead once each and leave a staff test out of all of them');
 await h.pool.query("INSERT INTO tasks(title,assigned_to,canonical_assignee,source,due_date) SELECT 'Owned next action '||n,$1,$1,'manual',now()+n*interval '1 hour' FROM generate_series(1,6)n",[h.email('manager')]);
 await one("INSERT INTO tasks(title,assigned_to,canonical_assignee,source) VALUES('Foreign next action',$1,$1,'manual') RETURNING id",[h.email('agent')]);
 const priorities=await h.request('manager','GET','/api/home/priorities/summary');assert.equal(priorities.status,200,JSON.stringify(priorities.body));assert.equal(priorities.body.totalOpen,6);assert.equal(priorities.body.items.length,5);assert.ok(priorities.body.items.every((r:any)=>r.title.startsWith('Owned next action')));
 const repPriorities=await h.request('agent','GET','/api/home/priorities/summary');assert.equal(repPriorities.status,200);assert.equal(repPriorities.body.totalOpen,1);assert.equal(repPriorities.body.items[0].title,'Foreign next action');
 await(await import('./fixtures/pr17-home-worklist')).verifyHomeWorklist(h);
 checks.push('Home uses the current bounded private PriorityWorkspace owner, exact five-row drill-through, six-row count and real component HTTP/PG rendering');
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);checks.push('Zero external/provider attempts');
 console.log(checks.map(x=>'PASS '+x).join('\n'));
}finally{writeFileSync(path.join(process.env.PR17_QA_OUTPUT!,'reporting-behavior.json'),JSON.stringify({checks,externalCalls:h.externalCalls()},null,2)+'\n');await h.close();}
// Reached only after all assertions and awaited fixture cleanup; UI GC timers
// must not keep a passing isolated process alive.
process.exit(0);
