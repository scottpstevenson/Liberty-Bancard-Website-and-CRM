/** Child of run-records-browser-fixture. No product auth bypass, no real identities. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
const directory=process.env.RECORDS_BROWSER_FIXTURE_DIRECTORY??'';
assert.match(directory,/^\/tmp\/crm-records-browser-[A-Za-z0-9_-]+$/);
assert.match(new URL(process.env.DATABASE_URL??'').pathname,/^\/test_records_browser_[a-f0-9]+$/);
assert.equal(process.env.BACKGROUND_JOB_PROFILE,'off');
applyCertificationProviderDenyBoundary({fatal:true});
const password='Fixture-'+randomUUID();
const h=await stage3BHttpFixture(async app=>{
 app.use((req,res,next)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'");
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!/^\/api\/(statement-reviews(?:\/\d+)?|records\/local-changes\/(?:preview|confirm)|records\/bulk-review\/(?:preview|confirm|failed)|records\/intake\/accountability|underwriting\/deals\/\d+\/(?:conditions|approve|reject)|underwriting\/conditions\/\d+)$/.test(req.path)&&!req.path.startsWith('/__fixture/'))return void res.status(403).json({message:'This isolated fixture permits local record edits and analyst review only. Sending, analysis execution and provider effects are disabled.'});
  next();
 });
 (await import('../../server/routes/contacts')).registerContactsRoutes(app);
 (await import('../../server/routes/deals')).registerDealsRoutes(app);
 (await import('../../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 (await import('../../server/routes/records-workspace')).registerRecordsWorkspaceRoutes(app);
 (await import('../../server/routes/intake-center')).registerIntakeCenterRoutes(app);
 (await import('../../server/routes/statement-review')).registerStatementReviewRoutes(app);
 (await import('../../server/routes/documents')).registerDocumentsRoutes(app);
 (await import('../../server/routes/underwriting')).registerUnderwritingRoutes(app);
 (await import('../../server/routes/underwriting-conditions')).registerUnderwritingConditionRoutes(app);
},undefined,{interactivePassword:password,emailPrefix:'records-browser',backgroundProfile:'off'});
let vite:{close:()=>Promise<void>}|undefined;
const one=async(q:string,args:unknown[]=[]) => (await h.pool.query(q,args)).rows[0];
function fixturePdf(){
 const content='BT /F1 16 Tf 60 720 Td (Synthetic local statement fixture - no customer data) Tj ET\n';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let pdf='%PDF-1.4\n';const offsets=[0];for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`}
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(pdf);
}
try{
 const company=await one(`INSERT INTO companies(legal_name,dba,record_class,created_by_user_id) VALUES('Records Browser Fixture LLC','Synthetic Merchant','production',$1) RETURNING id`,[h.userId('admin')]);
 const location=await one(`INSERT INTO businesses(canonical_name,normalized_name,record_class,city,state) VALUES('Synthetic Merchant Location','synthetic merchant location','production','Fixture City','FL') RETURNING id`);
 const contact=await one(`INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,business_id,record_class) VALUES('Morgan','Browser Fixture','morgan-browser@example.test','+15555550128','Synthetic Merchant',$1,$2,'production') RETURNING id`,[h.email('agent'),location.id]);
 await h.pool.query(`INSERT INTO contact_companies(contact_id,company_id,role,is_primary) VALUES($1,$2,'Owner',true)`,[contact.id,company.id]);
 await h.pool.query(`INSERT INTO crm_business_company_links(company_id,business_id,relationship,source_kind,source_id,reason,reviewed_by,command_id) VALUES($1,$2,'location','manual_review','fixture-source','Human reviewed local fixture identity evidence',$3,$4)`,[company.id,location.id,h.userId('admin'),randomUUID()]);
 const deal=await one(`INSERT INTO deals(name,contact_id,company_id,owner,pipeline,stage,record_class) VALUES('Synthetic merchant opportunity',$1,$2,$3,'sales','New Lead','production') RETURNING id`,[contact.id,company.id,h.email('agent')]);
 const requests=[];
 for(const [index,type] of ['general_inquiry','statement_upload','statement_upload'].entries()){
  const receipt=['3a000003-1111-4111-8111-111111111111','3a000018-1111-4111-8111-111111111111','3a000019-1111-4111-8111-111111111111'][index];
  await h.pool.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,contact_id,deal_id,submitted_email,lifecycle_state,attribution_refs) VALUES($1::uuid,$1::text,$1::text,repeat('a',64),'website_form',$2,'sales_request','fixture','system','cro05a-v4',repeat('a',64),$3,$4,'morgan-browser@example.test','accepted',$5)`,[receipt,type,contact.id,deal.id,JSON.stringify({businessName:'Synthetic Merchant',submittedName:'Morgan Browser Fixture',message:'Synthetic local browser acceptance; no external contact',phone:'+15555550128'})]);
  const task=await one(`INSERT INTO tasks(title,description,source,contact_id,deal_id,assigned_to,due_date) VALUES($1,'Recorded relationships only; synthetic local acceptance','inbound_request',$2,$3,$4,now()+interval '1 day') RETURNING id`,[['LB03 recorded inquiry follow-up','LB18 new retained statement','LB18 prepared synthetic analysis'][index],contact.id,deal.id,h.email('agent')]);
  await h.pool.query(`INSERT INTO inbound_request_work_links(request_id,work_type,task_id,command_key) VALUES($1,'task',$2,$3)`,[receipt,task.id,randomUUID()]);
  await h.pool.query(`INSERT INTO intake_operations(source_kind,source_id,request_id,task_id,ready) VALUES('forms',$1::text,$1::uuid,$2,true)`,[receipt,task.id]);
  let documentId:number|null=null,reviewId:number|null=null;
  if(type==='statement_upload'){
   const bytes=fixturePdf();const object=await(await import('../../server/services/protected-object')).putProtectedObject({bytes,mimeType:'application/pdf',fileName:'synthetic-statement-'+index+'.pdf',tenantScope:'contact:'+contact.id});
   const doc=await one(`INSERT INTO documents(contact_id,deal_id,type,category,file_name,file_size,mime_type,storage_key,status) VALUES($1,$2,'statement','Processing Statement',$3,$4,'application/pdf',$5,'approved') RETURNING id`,[contact.id,deal.id,object.fileName,bytes.length,object.objectRef]);documentId=doc.id;
   await h.pool.query(`INSERT INTO statement_upload_commands(request_id,request_fingerprint,operation_scope,owner_scope,document_id,status) VALUES($1,repeat('a',64),'statement_upload','fixture',$2,'succeeded')`,[receipt,documentId]);
   if(index===2){const review=await(await import('../../server/storage/inbox')).createStatementReview({documentId,contactId:contact.id,dealId:deal.id,status:'received',createCommandKey:'fixture-prepared-analysis:'+documentId,aiSummary:{processor:'Synthetic fixture analysis',documentId,monthlyVolume:10000,current:{processor:'Synthetic fixture'},summary:'Synthetic durable fixture evidence; no AI/provider was invoked'}});reviewId=review.id}
  }
  requests.push({requestId:receipt,taskId:task.id,documentId,reviewId,workUrl:h.base+'/dashboard/tasks-appointments?taskId='+task.id,intakeUrl:h.base+'/dashboard/intake?tab=forms&reviewKind=forms&reviewId='+receipt,reviewUrl:documentId?h.base+'/dashboard/statement-review?documentId='+documentId:null});
 }
 const missing=await one(`INSERT INTO tasks(title,source,contact_id,assigned_to) VALUES('LB03 missing source relationship fixture','inbound_request',$1,$2) RETURNING id`,[contact.id,h.email('agent')]);
 const archiveCompany=await one(`INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Quiet Archive Fixture LLC','production',$1) RETURNING id`,[h.userId('admin')]);
 // Explicit synthetic underwriting checkpoints; no statement engine or provider runs.
 if(!(await one('SELECT id FROM underwriting_rules LIMIT 1')))await h.pool.query('INSERT INTO underwriting_rules(auto_approve_enabled) VALUES(false)');
 await h.pool.query('UPDATE underwriting_rules SET auto_approve_enabled=false');
 const decision=await one(`INSERT INTO underwriting_decisions(deal_id,decision,score,reasons,rules_snapshot) VALUES($1,'review',55,$2,$3) RETURNING id`,[deal.id,['Synthetic retained-statement checkpoint; human review required'],JSON.stringify({fixture:true,autoApproveEnabled:false,note:'Synthetic analyst output only'})]);
 const {createCondition}=await import('../../server/services/underwriting-conditions-service');
 const condition=await createCondition(deal.id,{conditionType:'statement_clarification',description:'Review the retained synthetic statement and record evidence disposition',decisionId:decision.id,documentId:requests[2].documentId,merchantVisible:false},{id:h.userId('admin'),role:'admin'});
 const smokeDeal=await one(`INSERT INTO deals(name,contact_id,company_id,owner,pipeline,stage,record_class) VALUES('Underwriting HTTP smoke fixture',$1,$2,$3,'sales','Review In Progress','production') RETURNING id`,[contact.id,company.id,h.email('agent')]);
 const smokeDecision=await one(`INSERT INTO underwriting_decisions(deal_id,decision,score,reasons,rules_snapshot) VALUES($1,'review',50,$2,$3) RETURNING id`,[smokeDeal.id,['Synthetic manual-override HTTP checkpoint'],JSON.stringify({fixture:true,autoApproveEnabled:false})]);
 const underwriting={dealId:deal.id,decisionId:decision.id,conditionId:condition.id,url:h.base+'/dashboard/underwriting',smokeDealId:smokeDeal.id,smokeDecisionId:smokeDecision.id};
 const {requireRole}=await import('../../server/replit_integrations/auth');
 const mid=await one("INSERT INTO merchant_mids(contact_id,deal_id,mid) VALUES($1,$2,'LOCAL-OPS-01') RETURNING id",[contact.id,deal.id]);
 const ticket=await one("INSERT INTO tickets(contact_id,subject,description,producer,issue_key,authority_fence,canonical_assignee) VALUES($1,'Confirm terminal delivery','Local service follow-up','merchant_portal','ops:retained:example',0,$2) RETURNING id",[contact.id,h.email('admin')]);
 const manifest={midId:mid.id,ticketId:ticket.id,base:h.base,source:(await import('node:child_process')).execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),mode:'synthetic local only',loginUrl:h.base+'/login',landingUrl:h.base+'/__fixture',email:h.email('admin'),password,agentEmail:h.email('agent'),companyId:company.id,locationId:location.id,contactId:contact.id,dealId:deal.id,missingSourceTaskId:missing.id,underwriting,archiveCompanyId:archiveCompany.id,requests,expiresAfterMinutes:45,providerEffects:false,workers:'off'};
 await writeFile(directory+'/browser-fixture.json',JSON.stringify(manifest,null,2)+'\n',{mode:0o600});
 h.app.get('/__fixture/state',requireRole('admin','manager'),async(_req,res)=>res.json({requests,reviewRows:(await h.pool.query('SELECT id,document_id,status,version FROM statement_reviews ORDER BY id')).rows,providerCalls:h.externalCalls(),responseLossCount:h.responseLossCount(),underwriting,conditions:(await h.pool.query('SELECT id,deal_id,status,document_id FROM underwriting_conditions ORDER BY id')).rows,stages:(await h.pool.query('SELECT id,stage FROM deals ORDER BY id')).rows,effectReceipts:Number((await h.pool.query('SELECT count(*) AS n FROM deal_stage_effect_receipts')).rows[0].n)}));
 h.app.post('/__fixture/lose-next-review-response',requireRole('admin','manager'),(req,res)=>{const mode=req.body?.mode==='truncate'?'truncate':'socket';h.loseNextSuccessfulResponse('POST','/api/statement-reviews',mode);res.json({armed:true,mode,reason:'The next successful review create commits before its response is lost. Retry must recover the same document review.'})});
 h.app.get('/__fixture',(_req,res)=>res.type('html').send(`<!doctype html><html><body><h1>Isolated records browser fixture</h1><p>Real local login and CSRF; synthetic identities only. Provider effects and workers disabled. Credentials and exact IDs are in the private local manifest.</p><p><a href="/login">Log in</a> · <a href="/dashboard/companies">Companies and local archive</a> · <a href="/dashboard/underwriting">Underwriting fixture</a> · <a href="/__fixture/state">Saved review IDs and provider count</a></p><ol>${requests.map(r=>`<li>Task #${r.taskId} · Document ${r.documentId??'none'} · Request ${r.requestId}: <a href="${r.workUrl}">Work</a> · <a href="${r.intakeUrl}">Exact intake</a>${r.reviewUrl?` · <a href="${r.reviewUrl}">Analyst review</a>`:''}</li>`).join('')}</ol><p>Missing source task #${missing.id}; quiet archive company #${archiveCompany.id}. Underwriting decision #${decision.id}, pending condition #${condition.id}, original deal #${deal.id}.</p><button id="fault">Arm one committed-response loss for new statement review</button><pre id="result"></pre><script>document.getElementById('fault').onclick=async()=>{const c=await(await fetch('/api/csrf-token')).json();const r=await fetch('/__fixture/lose-next-review-response',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':c.token},body:'{}'});document.getElementById('result').textContent=await r.text()}</script></body></html>`));
 h.app.use('/api',(_req,res)=>res.status(503).json({message:'This peripheral API is outside the bounded records fixture; its state is unavailable.'}));
 const {createServer}=await import('vite');const config=(await import('../../vite.config')).default;
 await mkdir(directory+'/empty-env',{recursive:true});
 // Keep normal dependency discovery, without disposable source maps that can
 // exhaust the Air during parallel local QA. Product Vite configuration stays unchanged.
 vite=await createServer({...config,configFile:false,envDir:directory+'/empty-env',cacheDir:directory+'/vite-cache',optimizeDeps:{esbuildOptions:{sourcemap:false}},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
 h.app.use((vite as any).middlewares);
 h.app.use(async(req,res,next)=>{try{const html=await readFile('client/index.html','utf8');res.type('html').send(await (vite as any).transformIndexHtml(req.originalUrl,html))}catch(e){next(e)}});
 for(const request of requests){assert.equal((await h.request('admin','GET','/api/tasks/'+request.taskId+'/evidence')).status,200);assert.equal((await h.request('admin','GET','/api/intake-center/records/forms/'+request.requestId)).status,200)}
 assert.equal((await h.request('other','GET','/api/tasks/'+requests[0].taskId)).status,404);
 assert.equal((await h.request('admin','POST','/api/intake-center/records/forms/'+requests[0].requestId+'/send',{})).status,403);
 const adminUser=(await h.request('admin','GET','/api/auth/user')).body;
 for(const retention of ['archived','trashed','restore','active']){
  const intent={kind:'company',ids:[archiveCompany.id],patch:{retention},reason:'Synthetic browser fixture smoke preserves all master relationships',expectedActorId:adminUser.id,expectedAccountVersion:adminUser.accountVersion};
  const preview=await h.request('admin','POST','/api/records/local-changes/preview',intent);assert.equal(preview.status,200,JSON.stringify(preview.body));assert.equal(preview.body.blocked,0);
  const result=await h.request('admin','POST','/api/records/local-changes/confirm',{...intent,fingerprint:preview.body.fingerprint,commandId:randomUUID(),confirmed:true});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.changed,1);
  if(retention==='trashed'){
   const trash=await h.request('admin','GET','/api/records/master-retention?kind=company&state=trashed');assert.equal(trash.status,200);assert.equal(trash.body.items.find((r:any)=>r.id===archiveCompany.id)?.restoreState,'archived');
   assert.equal((await h.request('other','GET','/api/records/master-retention?kind=company&state=trashed')).status,404);
  }
  if(retention==='restore')assert.equal((await one("SELECT state FROM crm_master_record_retention WHERE kind='company' AND record_id=$1",[archiveCompany.id])).state,'archived');
 }
 const agentUser=(await h.request('agent','GET','/api/auth/user')).body;
 const deniedTrash=await h.request('agent','POST','/api/records/local-changes/preview',{kind:'company',ids:[archiveCompany.id],patch:{retention:'trashed'},reason:'Private rep must not manage master Trash',expectedActorId:agentUser.id,expectedAccountVersion:agentUser.accountVersion});assert.equal(deniedTrash.status,404);
 const bulkIntent={kind:'contact',action:'edit',ids:[],allMatching:true,filterSnapshot:{q:'Morgan',owner:h.email('agent')},patch:{notes:'Synthetic local frozen-metadata HTTP smoke'},reason:'Human reviewed exact synthetic metadata population',commandId:randomUUID(),expectedActorId:adminUser.id,expectedAccountVersion:adminUser.accountVersion};
 const bulk=await h.request('admin','POST','/api/records/bulk-review/preview',bulkIntent);assert.equal(bulk.status,200,JSON.stringify(bulk.body));assert.equal(bulk.body.matched,1);
 const bulkConfirm={runId:bulk.body.runId,fingerprint:bulk.body.fingerprint,commandId:randomUUID(),confirmed:true,expectedActorId:adminUser.id,expectedAccountVersion:adminUser.accountVersion};
 const bulkDone=await h.request('admin','POST','/api/records/bulk-review/confirm',bulkConfirm);assert.equal(bulkDone.status,200,JSON.stringify(bulkDone.body));assert.equal(bulkDone.body.succeeded,1);
 assert.equal((await h.request('admin','POST','/api/records/bulk-review/confirm',bulkConfirm)).body.succeeded,1);
 assert.equal((await h.request('admin','GET','/api/records/bulk-review/'+bulk.body.runId)).body.execution.succeeded,1);
 assert.equal((await h.request('other','GET','/api/records/bulk-review/'+bulk.body.runId)).status,404);
 const queue=await h.request('admin','GET','/api/underwriting/queue');assert.equal(queue.status,200,JSON.stringify(queue.body));const smokeRow=queue.body.rows.find((r:any)=>r.deal_id===smokeDeal.id);assert.ok(smokeRow);
 const approval=await h.request('admin','POST','/api/underwriting/deals/'+smokeDeal.id+'/approve',{expectedDecisionId:smokeRow.id,expectedRevision:smokeRow.decision_revision,reason:'Synthetic human HTTP acceptance; workers remain off',commandId:randomUUID()});assert.equal(approval.status,200,JSON.stringify(approval.body));
 assert.equal((await one('SELECT stage FROM deals WHERE id=$1',[smokeDeal.id])).stage,'Proposal Sent');
 assert.equal((await h.request('admin','GET','/api/underwriting/deals/'+deal.id+'/conditions')).body.conditions.some((r:any)=>r.id===condition.id),true);
 assert.equal((await h.request('admin','POST','/api/underwriting/deals/'+deal.id+'/conditions/chase',{})).status,403);
 assert.equal(Number((await one('SELECT count(*) AS n FROM deal_stage_effect_receipts')).n),0,'No underwriting follow-on provider effects dispatched');
 const page=await h.originalFetch(h.base+'/dashboard/tasks-appointments?taskId='+requests[0].taskId);assert.equal(page.status,200);assert.match(await page.text(),/src\/main\.tsx/);
 for(const source of ['/src/main.tsx','/src/App.tsx']){const transformed=await h.originalFetch(h.base+source,{headers:{Connection:'close'}});assert.equal(transformed.status,200,'Source transform '+source);await transformed.text();}
 await (vite as any).environments.client.depsOptimizer?.scanProcessing;await (vite as any).waitForRequestsIdle();
 assert.equal(h.externalCalls(),0);console.log('READY '+JSON.stringify({base:h.base,manifest:directory+'/browser-fixture.json',taskIds:requests.map(r=>r.taskId),documentIds:requests.map(r=>r.documentId),requestIds:requests.map(r=>r.requestId),underwriting,providerCalls:h.externalCalls()}));
 if(process.env.RECORDS_BROWSER_FIXTURE_MODE==='serve')await new Promise<void>(resolve=>{const timer=setTimeout(resolve,45*60*1000);const stop=()=>{clearTimeout(timer);resolve()};process.once('SIGINT',stop);process.once('SIGTERM',stop)});
 else console.log('PASS real-session records browser fixture HTTP/source smoke; no provider calls');
}finally{console.log('Closing task-owned Vite fixture');await vite?.close();console.log('Closing task-owned HTTP fixture');await h.close();console.log('Closed task-owned browser fixture')}

// Route modules retain private connection/timer handles. All writes, Vite and
// the HTTP fixture have been awaited/closed; only this disposable child exits.
process.exit(process.exitCode??0);
