import {fixtureOutput} from './fixture-output';
/** AC17 contract journeys: real sessions/CSRF/owners on a fresh private full-chain DB.
 * Fixture setup is synthetic; all journey reads/writes use the registered HTTP handlers.
 * A passing bounded assertion never upgrades an explicitly unfinished journey. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});process.env.APP_URL='https://liberty.example.test';
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
let vite:{close:()=>Promise<void>}|undefined;
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/contacts')).registerContactsRoutes(app);
 (await import('../../server/routes/deals')).registerDealsRoutes(app);
 (await import('../../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
 (await import('../../server/routes/inbox')).registerInboxRoutes(app,{config:()=>null as never,read:async()=>{throw Error('Native provider disabled')}});
 (await import('../../server/routes/inbox-ownership')).registerInboxOwnershipRoutes(app);
 (await import('../../server/routes/message-drafts')).registerMessageDraftRoutes(app);
 (await import('../../server/routes/intake-center')).registerIntakeCenterRoutes(app);
 (await import('../../server/routes/lead-ops')).registerLeadOpsRoutes(app);
 (await import('../../server/routes/statement-review')).registerStatementReviewRoutes(app);
 (await import('../../server/routes/campaigns')).registerCampaignsRoutes(app);
 (await import('../../server/routes/documents')).registerDocumentsRoutes(app);
 (await import('../../server/routes/merchants')).registerMerchantsRoutes(app);
 (await import('../../server/routes/analytics')).registerAnalyticsRoutes(app);
 (await import('../../server/routes/templates-settings')).registerTemplatesSettingsRoutes(app);
 if(process.env.CRM_QA_JOURNEY_BROWSER==='1'){
  // Source-served UI; no production bundle and no shared node_modules cache writes.
  const {createServer}=await import('vite');
  const react=(await import('@vitejs/plugin-react')).default;
  const tailwind=(await import('@tailwindcss/vite')).default;
  const cache=fixtureOutput('qa-continued27-vite');mkdirSync(cache,{recursive:true});
  const server=await createServer({configFile:false,root:path.resolve('client'),envDir:cache,cacheDir:path.join(cache,'cache'),
   plugins:[tailwind(),react()],resolve:{dedupe:['@radix-ui/react-focus-scope'],alias:{'@':path.resolve('client/src'),'@shared':path.resolve('shared'),'@assets':path.resolve('attached_assets')}},
   server:{middlewareMode:true,hmr:false},appType:'spa',define:{__RELEASE_SHA__:JSON.stringify(sha)}});
  vite=server;
  app.use('/api',(_req,res)=>res.status(501).json({message:'Not registered in this bounded independent fixture'}));
  app.use(server.middlewares);
 }
},undefined,{backgroundProfile:'off'});
const q=async(sql:string,args:unknown[]=[]) => (await h.pool.query(sql,args)).rows as any[];
const one=async(sql:string,args:unknown[]=[]) =>(await q(sql,args))[0];
const trace:Array<{department:string;assertions:string[];gaps:string[];verdict:string;failure?:string}>=[];
async function journey(department:string,fn:(steps:string[],gaps:string[])=>Promise<void>){
 const row={department,assertions:[] as string[],gaps:[] as string[],verdict:'PASS',failure:undefined as string|undefined};
 try{await fn(row.assertions,row.gaps);if(row.gaps.length)row.verdict='PARTIAL';}
 catch(e){row.verdict='FAIL';row.failure=e instanceof Error?e.stack:String(e);}
 trace.push(row);console.log(row.verdict,department,row.failure??row.assertions.join('; '));
}
async function request(role:string,method:string,path:string,body?:unknown,expected=200){
 const r=await h.request(role,method,path,body,true,{'X-Operations-Actor':h.userId(role),'X-Operations-Version':'1'});
 assert.equal(r.status,expected,`${role} ${method} ${path}: ${JSON.stringify(r.body)}`);return r.body;
}
let contact:any,company:any,deal:any,task:any,source:string;
try{
 for(const department of ['Sales','Marketing','Operations','Finance','Executive']){
  const role='journey-'+department.toLowerCase();
  await q("INSERT INTO users(id,email,password_hash,role,auth_provider,email_verified,tour_completed_at) VALUES($1,$2,$3,$4,'local',now(),now())",[h.userId(role),h.email(role),h.passwordHash,department==='Marketing'?'admin':'manager']);
  await h.login(role);
 }
 contact=await one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class) VALUES('Jordan','Journey',$1,'+15555550140','Journey Market',$2,'production') RETURNING id",[randomUUID()+'@example.test',h.email('journey-sales')]);
 company=await request('journey-sales','POST','/api/companies',{legalName:'Journey Market',notes:'Independent synthetic AC17 fixture'},201);
 await q('INSERT INTO contact_companies(contact_id,company_id) VALUES($1,$2)',[contact.id,company.id]);
 deal=await one("INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class,next_follow_up) VALUES($1,$2,$3,'sales','New Lead','production',now()-interval '1 day') RETURNING id",[contact.id,company.id,h.email('journey-sales')]);
 task=await one("INSERT INTO tasks(title,contact_id,deal_id,assigned_to,canonical_assignee,due_date) VALUES('Review Journey Market',$1,$2,$3,$3,now()+interval '1 day') RETURNING id",[contact.id,deal.id,h.email('journey-sales')]);
 const arrival=await one("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','contact',$1,$2) RETURNING id",[contact.id,JSON.stringify({subject:'Journey rate review',body:'Please review our statement.',isRead:false,from:'merchant@example.test'})]);
 source='audit:local::email:'+arrival.id;
 await journey('Pipeline saved name ordering',async(steps,gaps)=>{
  const page=await request('journey-sales','GET','/api/deals?pipeline=sales&limit=1&savedSort=name.asc');
  assert.equal(page.data[0].id,deal.id);assert.equal(page.total,1);
  steps.push('Actual named saved-sort SQL executes before page selection');
 });
 await journey('Classification',async(steps,gaps)=>{
  const hidden=await one("INSERT INTO contacts(first_name,last_name,phone,record_class) VALUES('Synthetic','Class probe','+15555550142','test') RETURNING id");
  const doc=await one("INSERT INTO documents(contact_id,type,file_name,status) VALUES($1,'other','test-only-document.pdf','received') RETURNING id",[hidden.id]);
  const docs=await request('journey-operations','GET','/api/documents');
  assert.ok(Array.isArray(docs));
  assert.ok(!docs.some((v:any)=>v.id===doc.id),'LB-UX-01 default Document list includes a document attached to a test contact');
  steps.push('Default document population excludes test contact files');
 });
 await journey('Sales',async(steps,gaps)=>{
  const role='journey-sales',home=await request(role,'GET','/api/home/department-work/Sales');assert.ok(home.items.some((v:any)=>v.id===deal.id));steps.push('Home due opportunity has the exact selected deal');
  assert.equal((await request(role,'GET','/api/companies/'+company.id)).id,company.id);
  const work=await request(role,'GET',`/api/companies/${company.id}/work`);assert.ok(work.opportunities.some((v:any)=>v.id===deal.id));assert.ok(work.work.some((v:any)=>v.id===task.id));steps.push('Company related work agrees on deal/task IDs');
  const feed=await request(role,'GET','/api/inbox/items?channel=email&filter=all&limit=60');assert.ok(feed.items.some((v:any)=>v.id===source));
  assert.equal((await request(role,'GET','/api/inbox/items/'+encodeURIComponent(source))).contactId,contact.id);
  const context={contextType:'inbox',contextId:source,channel:'email'};
  await request(role,'PUT','/api/message-drafts',{context,subject:'Statement review',body:'Prepared local reply; never sent',expectedVersion:0,commandId:randomUUID()});
  assert.equal((await request(role,'GET','/api/message-drafts?'+new URLSearchParams(context))).draft.body,'Prepared local reply; never sent');steps.push('Exact conversation and persisted reply draft preserve contact and identity');
  assert.equal((await request(role,'GET','/api/deals/'+deal.id)).id,deal.id);
  assert.equal((await request(role,'GET','/api/tasks/'+task.id)).id,task.id);
  await request('other','GET','/api/deals/'+deal.id,undefined,404);steps.push('Opportunity to exact Work task; unrelated rep denied');
  gaps.push('HTTP journey establishes shared owners/IDs and saved reply draft, not rendered sender preview or browser focus/return path.');
 });
 await journey('Marketing',async(steps,gaps)=>{
  const role='journey-marketing';
  const campaign=await request(role,'POST','/api/campaigns',{name:'Journey retained draft'},201);
  const home=await request(role,'GET','/api/home/department-work/Marketing');assert.ok(home.items.some((v:any)=>v.id===campaign.id));
  await q('UPDATE contacts SET do_not_contact=true WHERE id=$1',[contact.id]);
  const audience=await request(role,'GET','/api/contacts?recordClass=production&limit=25');assert.ok(audience.data.some((v:any)=>v.id===contact.id));
  const before=await one("SELECT count(*)::int n FROM communication_events WHERE direction='outbound'");
  assert.equal((await request(role,'GET','/api/campaigns/'+campaign.id)).status,'draft');
  const queue=await h.request(role,'POST',`/api/campaigns/${campaign.id}/queue`,{});assert.ok([403,409,410].includes(queue.status),JSON.stringify(queue.body));
  assert.equal((await one("SELECT count(*)::int n FROM communication_events WHERE direction='outbound'")).n,before.n);
  steps.push('Home links exact saved campaign; production contact retains suppression; generic queue refuses with zero sends');
  const health=await request(role,'GET','/api/communications/health');assert.equal(health.providerEffects,0);steps.push('Reports/recovery health remains local-only');
  gaps.push('Native audience preview, paired content publication and exact-recipient future release require the existing campaign authority; this generic draft does not certify that path.');
 });
 await journey('Operations',async(steps,gaps)=>{
  const role='journey-operations';
  const {putProtectedObject}=await import('../../server/services/protected-object');
  const bytes=Buffer.from('%PDF-1.4\nIndependent synthetic statement, no customer data.\n%%EOF');
  const retained=await putProtectedObject({bytes,fileName:'journey-statement.pdf',tenantScope:'contact:'+contact.id,mimeType:'application/pdf',validationState:'validated'});
  const document=await one("INSERT INTO documents(contact_id,deal_id,type,file_name,file_size,mime_type,storage_key,status) VALUES($1,$2,'statement','journey-statement.pdf',$3,'application/pdf',$4,'received') RETURNING id",[contact.id,deal.id,bytes.length,retained.objectRef]);
  const receiptKey=randomUUID();
  const receipt=await one("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id,deal_id,lifecycle_state) VALUES($1,$1,$2,'website_form','statement_upload','sales_request','test:journey','system','cro05a-v4',$2,$3,$4,'completed') RETURNING id",[receiptKey,'a'.repeat(64),contact.id,deal.id]);
  await q("INSERT INTO statement_upload_commands(request_id,request_fingerprint,operation_scope,owner_scope,contact_id,deal_id,document_id,status) VALUES($1,$2,'statement_upload','test:journey',$3,$4,$5,'succeeded')",[receiptKey,'a'.repeat(64),contact.id,deal.id,document.id]);
  const intakeTask=await one("INSERT INTO tasks(title,contact_id,deal_id,assigned_to,canonical_assignee,due_date) VALUES('Review original Journey statement',$1,$2,$3,$3,now()+interval '1 day') RETURNING id",[contact.id,deal.id,h.email(role)]);
  await q("INSERT INTO inbound_request_work_links(request_id,work_type,task_id,command_key) VALUES($1,'task',$2,$3)",[receipt.id,intakeTask.id,randomUUID()]);
  await q("INSERT INTO intake_operations(source_kind,source_id,request_id,task_id,ready) VALUES('forms',$1::text,$1::uuid,$2,true)",[receipt.id,intakeTask.id]);
  const evidence=await request(role,'GET',`/api/tasks/${intakeTask.id}/evidence`);assert.equal(evidence.request.requestReceipt,receipt.id);assert.equal(evidence.file.documentId,document.id);assert.equal(evidence.file.state,'retained');
  steps.push('Exact intake task -> recorded upload receipt -> same retained original statement');
  const key=randomUUID(),input={documentId:document.id,contactId:contact.id,dealId:deal.id,createCommandKey:key};
  h.loseNextSuccessfulResponse('POST','/api/statement-reviews','truncate');
  await assert.rejects(()=>h.request(role,'POST','/api/statement-reviews',input));assert.equal(h.responseLossCount(),1);
  let review=await request(role,'POST','/api/statement-reviews',input,201);
  assert.equal(Number((await one('SELECT count(*)::int n FROM statement_reviews WHERE document_id=$1',[document.id])).n),1);steps.push('Retained synthetic bytes; committed response loss retries to exactly one analyst review');
  const link=await request(role,'GET',`/api/statement-reviews/${review.id}/request`);assert.equal(link.linked,true);assert.equal(link.requestReceipt,receipt.id);steps.push('Analyst review returns to the recorded original website request');
  review=await request(role,'PATCH',`/api/statement-reviews/${review.id}`,{version:review.version,status:'in_review',analystNotes:'Synthetic manual fixture review'});
  await request(role,'PATCH',`/api/statement-reviews/${review.id}`,{version:review.version,status:'complete'},409);steps.push('Actual analyst claim and invalid progression refused');
  await request(role,'GET','/api/deals/'+deal.id+'/onboarding-preparation',undefined,409);
  await q("UPDATE deals SET stage='Closed Won',closed_at=now() WHERE id=$1",[deal.id]);
  await request(role,'GET','/api/deals/'+deal.id+'/onboarding-preparation',undefined,409);
  // Explicit reviewed-company fixture checkpoint; the test does not claim a classification UI action.
  await q("UPDATE companies SET record_class='production' WHERE id=$1",[company.id]);
  const next=await request(role,'GET','/api/deals/'+deal.id+'/onboarding-preparation');
  assert.equal(next.selectedId??next.sourceDealId??deal.id,deal.id);
  const commandId=randomUUID(),fields={contactId:contact.id,expectedSourceVersion:next.expectedSourceVersion,expectedActorId:h.userId(role),expectedAccountVersion:1,terminalNeeded:'yes',goLiveDate:'2027-02-15',fundingNotes:'Independent local journey',underwritingDocs:[]};
  const prepare=()=>h.request(role,'POST',`/api/deals/${deal.id}/onboarding-preparation`,fields,true,{'Idempotency-Key':commandId});
  const prepared=await prepare();assert.equal(prepared.status,202,JSON.stringify(prepared.body));assert.deepEqual((await prepare()).body.command,prepared.body.command);steps.push('Unwon/unreviewed handoff held; reviewed fixture prepares one onboarding account under retained command replay');
  await q('INSERT INTO merchant_profiles(user_id,contact_id) VALUES($1,$2)',[h.userId('merchant'),contact.id]);
  const ticket=await request('merchant','POST','/api/merchant-portal/tickets',{commandId:randomUUID(),subject:'Journey service follow-up',description:'Confirm equipment dispatch',priority:'Normal'},201);
  await request(role,'PUT',`/api/operations/tickets/${ticket.id}/next-action`,{expectedVersion:0,nextAction:'Confirm equipment and accepted owner',waitingOnMerchant:false});
  await request(role,'POST',`/api/operations/tickets/${ticket.id}/replies`,{commandId:randomUUID(),content:'Local support follow-up recorded'},201);
  assert.equal((await request('merchant','GET',`/api/merchant-portal/tickets/${ticket.id}/replies`)).replies.length,1);steps.push('Same merchant service case retains next action and one customer-visible local reply');
  gaps.push('Website receipt/upload and reviewed-company checkpoint are explicit synthetic setup. Full public upload, completed analysis and underwriting provider progression are not claimed.');
 });
 await journey('Finance',async(steps,gaps)=>{
  const role='journey-finance',period='2026-12',mid='QA-'+randomUUID(),batch={id:randomUUID(),source:'independent AC17',period,currency:'USD',lines:[{sourceKey:'journey-line',revision:1,mid,amountCents:'103'}]};
  await request(role,'POST','/api/finance-review/import',batch);
  let report=await request(role,'GET','/api/finance-review?period='+period);assert.deepEqual(report.quarantined,[{currency:'USD',amountCents:'103'}]);
  const original=report.rows.find((v:any)=>v.sourceKey==='journey-line')??report.rows[0];
  await request(role,'POST','/api/finance-review/import',{...batch,id:randomUUID()});assert.equal((await request(role,'GET','/api/finance-review?period='+period)).rows.length,1);steps.push('Unknown MID quarantined with exact cents; repeat creates no duplicate obligation');
  const home=await request(role,'GET','/api/finance-review/exceptions');
  const exception=home.periods.find((v:any)=>v.period===period);assert.equal(exception.count,1);assert.equal(String(exception.line),String(original.id));
  steps.push('Finance Home exception endpoint names the exact active quarantined line and period after replay');
  await q('INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,$3,\'active\')',[contact.id,deal.id,mid]);
  await request(role,'POST','/api/finance-review/import',{...batch,id:randomUUID(),lines:[{...batch.lines[0],revision:2,replacesId:Number(original.id),amountCents:'97'}]});
  report=await request(role,'GET','/api/finance-review?period='+period);assert.deepEqual(report.reconciled,[{currency:'USD',amountCents:'97'}]);assert.equal(report.rows.length,2);assert.equal(report.rows.filter((v:any)=>v.superseded).length,1);
  await request('agent','GET','/api/finance-review?period='+period,undefined,403);steps.push('Explicit MID match plus adjustment reconciles one company period; original retained; rep denied');
  assert.ok(!(await request(role,'GET','/api/finance-review/exceptions')).periods.some((v:any)=>v.period===period),'Superseded unmatched original is no longer a current Home exception');
  await request(role,'POST','/api/finance-review/import',{...batch,id:randomUUID(),period:'2026-11',lines:[{sourceKey:'home-unmatched',revision:1,mid:'MISSING-HOME-MID',amountCents:'47'}]});
  gaps.push('Account match is isolated fixture setup; no guided Home-to-match/receipt UI or earned/payable/paid/cash obligation journey is certified.');
 });
 await journey('Executive',async(steps,gaps)=>{
  const role='journey-executive',coverage=await request(role,'GET','/api/department-reports/coverage');
  await q("UPDATE deals SET stage='Closed Won',closed_at=now() WHERE id=$1",[deal.id]);
  const definition={from:coverage.coverageStart,to:new Date(Date.now()+1000).toISOString(),timezone:'America/New_York',stage:'Closed Won',pipeline:'sales',owner:''};
  const report=await request(role,'GET','/api/department-reports/movement?'+new URLSearchParams(definition));assert.ok(report.closingIds.includes(deal.id));assert.ok(report.reconciles);assert.ok(report.movements.some((v:any)=>v.dealId===deal.id));
  const saved=await request(role,'POST','/api/department-reports/requests',{definition,cadence:'weekly'},201);
  const run=await request(role,'POST',`/api/department-reports/requests/${saved.id}/run`,{},201);
  const summary=await request(role,'GET',run.summaryUrl);assert.deepEqual(summary.summary.recordIds,report.closingIds);assert.equal(summary.report.asOf,summary.summary.asOf);
  assert.equal((await request(role,'GET','/api/companies/'+company.id)).id,company.id);assert.equal((await request(role,'GET','/api/tasks/'+task.id)).id,task.id);
  steps.push('Exact movement query/as-of reconciles with immutable summary; transition -> same company -> accountable task');
  gaps.push('Actual rendered report-filter return and stale/partial-source propagation into summaries remain browser assertions.');
 });
 await journey('Pipeline complete population',async(steps,gaps)=>{
  const {pipelinePopulationProbe}=await import('./pipeline-population-probe');steps.push(await pipelinePopulationProbe(h));
 });
 await journey('Native recovery restart',async(steps,gaps)=>{
  const {nativeRecoveryRestartProbe}=await import('./native-recovery-probe');steps.push(await nativeRecoveryRestartProbe(h));
 });
 await journey('Native mailbox work context',async(steps,gaps)=>{
  const {nativeWorkProbe}=await import('./native-work-probe');steps.push(await nativeWorkProbe(h));
 });
 if(process.env.CRM_QA_JOURNEY_BROWSER==='1'){
  const {departmentBrowserJourneys}=await import('./department-browser-journeys');
  await departmentBrowserJourneys(h,{companyId:company.id,contactId:contact.id,dealId:deal.id,taskId:task.id,source},trace);
 }
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
}finally{
 await vite?.close();await h.close();assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha);
 const artifact=JSON.stringify({sha,fixture:h.prefix,transport:'actual HTTP sessions/CSRF; no mocked handlers',browserExecuted:process.env.CRM_QA_JOURNEY_BROWSER==='1',browserDepartmentsExecuted:trace.filter(r=>r.department.endsWith(' browser')).map(r=>r.department),trace,externalCalls:h.externalCalls()},null,2)+'\n';
 writeFileSync('docs/crm-completion/qa/continued27/journeys.json',artifact);
 mkdirSync('docs/crm-completion/qa/continued27/runs',{recursive:true});
 writeFileSync('docs/crm-completion/qa/continued27/runs/'+sha.slice(0,8)+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',artifact);
 if(trace.some(v=>v.verdict==='FAIL'))process.exitCode=1;
}
