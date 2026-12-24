/** Uses real session, CSRF, object fence and registered handlers, not mocked permissions. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
process.env.LIBERTY_MCP_READ_ENABLED='true';
process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED='true';
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const evidenceRoot=process.env.PR17_QA_OUTPUT;
if(!evidenceRoot||!path.isAbsolute(evidenceRoot)||!path.relative(process.cwd(),evidenceRoot).startsWith('..'))throw Error('Independent evidence requires an absolute directory outside the repository');
const h=await stage3BHttpFixture(async app=>{
  (await import('../../server/routes/contacts')).registerContactsRoutes(app);
  (await import('../../server/routes/deals')).registerDealsRoutes(app);
  (await import('../../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
  (await import('../../server/routes/liberty-mcp')).registerLibertyMcp(app);
  (await import('../../server/routes/crm-operations')).registerCrmOperationsRoutes(app);
},undefined,{backgroundProfile:'off'});
const results:Array<{id:string;verdict:string;evidence:string}>=[];
async function check(id:string,fn:()=>Promise<string>){
  try{results.push({id,verdict:'PASS',evidence:await fn()});}
  catch(e){results.push({id,verdict:'FAIL',evidence:String(e)});}
}
const one=async(q:string,v:unknown[]=[]) => (await h.pool.query(q,v)).rows[0];
try{
  const contact=await one("INSERT INTO contacts(first_name,last_name,email,phone,company_name,record_class) VALUES('Morgan','Independent',$1,'+15555550129','Independent Example','production') RETURNING id",[h.prefix+'@example.test']);
  const deal=await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id",[contact.id,h.email('agent')]);
  let grantId:number,taskId:number;
  const change=(role:string,body:object)=>h.request(role,'POST','/api/collaborations',{actorId:h.userId(role),accountVersion:1,commandId:randomUUID(),...body});
  await check('Q01-private-scope',async()=>{
    assert.equal((await h.request('other','GET','/api/deals/'+deal.id)).status,404);
    assert.equal((await h.request('other','GET',`/api/collaborations?kind=deal&recordId=${deal.id}`)).status,404);
    for(const role of ['merchant','partner'])assert.equal((await h.request(role,'GET','/api/collaborations')).status,403);
    return 'Unrelated rep exact deal + share management 404; merchant/partner share collection 403.';
  });
  await check('Q02-share-delegate-revoke',async()=>{
    const assignment='SELECT to_jsonb(d) AS deal,to_jsonb(c) AS contact FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE d.id=$1';
    const before=await one(assignment,[deal.id]);
    const commandId=randomUUID();
    const body={action:'share',kind:'deal',recordId:deal.id,ownerId:h.userId('agent'),memberId:h.userId('other'),days:1,task:'Review this limited handoff',commandId};
    const share=await change('agent',body);assert.equal(share.status,200,JSON.stringify(share.body));
    ({grantId,taskId}=share.body);
    assert.equal((await change('agent',body)).body.replayed,true);
    assert.equal((await h.request('other','GET','/api/collaborations')).body.rows.length,1);
    assert.equal((await h.request('other','GET','/api/deals/'+deal.id)).status,404,'Grant is limited summary, never full deal');
    assert.equal((await change('other',{action:'complete',grantId,taskId})).status,409);
    assert.equal((await change('other',{action:'accept',grantId,taskId})).status,200);
    assert.equal((await change('other',{action:'complete',grantId,taskId})).status,200);
    assert.deepEqual(await one(assignment,[deal.id]),before);
    assert.equal((await change('agent',{action:'revoke',grantId})).status,200);
    assert.equal((await h.request('other','GET','/api/collaborations')).body.rows.length,0);
    assert.equal((await h.request('other','GET','/api/collaborations?grantId='+grantId)).status,404);
    assert.equal((await change('other',{action:'complete',grantId,taskId})).status,404);
    assert.equal(Number((await one("SELECT count(*) n FROM audit_logs WHERE entity_id=$1 AND action LIKE 'collaboration_%'",[deal.id])).n),4);
    return 'Real rep sessions: exact replay; accept before complete; owner/agent unchanged; revoked collection, saved grant and mutation denied; four audit rows.';
  });
  await check('Q03-staff-source-scope',async()=>{
    const task=await one("INSERT INTO tasks(title,status,source) VALUES('Independent staff test','pending','staff_test') RETURNING id");
    assert.equal((await h.request('admin','GET','/api/tasks/'+task.id)).status,404);
    const request=await one("INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash) VALUES($1,$2,$3,'website_form','estimate_form','sales_request',$4,'system','qa',$3) RETURNING id",[randomUUID(),randomUUID(),'a'.repeat(64),'test:'+h.prefix]);
    await one("INSERT INTO intake_operations(source_kind,source_id,task_id,request_id,ready) VALUES('forms',$1::text,$2,$3::uuid,true)",[request.id,task.id,request.id]);
    for(const role of ['admin','manager']){
      assert.equal((await h.request(role,'GET','/api/tasks/'+task.id)).status,200);
      const evidence=await h.request(role,'GET',`/api/tasks/${task.id}/evidence`);
      assert.equal(evidence.status,200);assert.equal(evidence.body.request.requestReceipt,request.id);
    }
    for(const role of ['agent','other','merchant','partner'])assert.ok([403,404].includes((await h.request(role,'GET',`/api/tasks/${task.id}/evidence`)).status));
    return 'Unlinked staff test hidden; ready typed operation resolves exact request for admin/manager; unrelated/restricted roles denied.';
  });
  await check('Q04-department-scope',async()=>{
    for(const department of ['Sales','Marketing','Operations','Finance','Executive']){
      const r=await h.request('manager','GET','/api/home/department-work/'+department);
      assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.department,department);assert.ok(r.body.items.length<=5);
      for(const role of ['agent','merchant','partner'])assert.equal((await h.request(role,'GET','/api/home/department-work/'+department)).status,403);
    }
    return 'Five actual department SQL reads settle; rep/merchant/partner denied. This is not a five-role UI walkthrough.';
  });
  await check('Q05-mcp-capability-boundary',async()=>{
    const headers={origin:process.env.APP_URL!,accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18'};
    const initialized=await h.request('admin','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'crm-independent-qa',version:'1.0.0'}}},true,headers);
    assert.equal(initialized.status,200,JSON.stringify(initialized.body));
    assert.equal(initialized.body.result.protocolVersion,'2025-06-18');
    const sessionId=initialized.headers.get('mcp-session-id');assert.ok(sessionId);
    const r=await h.request('admin','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},true,{...headers,'mcp-session-id':sessionId});
    assert.equal(r.status,200,JSON.stringify(r.body));
    assert.deepEqual(r.body.result.tools.map((t:any)=>t.name),['companies_search','company_members','company_context']);
    return 'SDK-negotiated per-user session exposes only read tools with no unscoped inbox edit. Company writes require separate record/field grants; full UI/MCP acceptance is tested separately.';
  });
  await check('Q07-company-stale-edit',async()=>{
    const company=await h.request('admin','POST','/api/companies',{legalName:'Independent Original',notes:'Original note'});
    assert.equal(company.status,201,JSON.stringify(company.body));
    const url='/api/companies/'+company.body.id;
    for(let n=0;n<6;n++)await one('UPDATE companies SET notes=notes WHERE id=$1',[company.body.id]);
    const tabA=(await h.request('admin','GET',url)).body;
    const tabB=(await h.request('admin','GET',url)).body;
    assert.equal(tabA.editVersion,7);assert.equal(tabB.editVersion,7);
    const notes=['First employee change','Second employee change'];
    const saves=await Promise.all(notes.map(note=>h.request('admin','PUT',url,{notes:note,expectedVersion:7})));
    const after=await h.request('admin','GET',url);
    assert.deepEqual(saves.map(r=>r.status).sort(),[200,409],JSON.stringify(saves.map(r=>r.body)));
    assert.equal(after.body.editVersion,8);assert.equal(after.body.notes,notes[saves.findIndex(r=>r.status===200)]);
    assert.equal(Number((await one("SELECT count(*) n FROM audit_logs WHERE entity_type='company' AND entity_id=$1 AND action='company_updated'",[company.body.id])).n),1);
    return 'Concurrent company 7->8 saves: one 200, one 409, winning value retained and exactly one company-update audit.';
  });
  await check('Q08-ownership-review-handler',async()=>{
    const response=await h.originalFetch(h.base+'/api/records/ownership-reviews',{
      headers:{Cookie:h.sessions.get('manager')!.cookie}});
    assert.equal(response.status,200,'Ownership review UI requires a registered GET handler; actual='+response.status);
    const task=await one("INSERT INTO tasks(title,status,source) VALUES('Independent approval','pending','manual') RETURNING id,authority_fence");
    const payload={taskId:task.id,expectedFence:task.authority_fence,proposedAssignee:h.userId('manager'),reviewerId:h.userId('manager'),reason:'Please route this isolated callback',commandId:randomUUID()};
    const review=await h.request('admin','POST','/api/records/ownership-reviews',payload);
    assert.equal(review.status,200,JSON.stringify(review.body));
    const decision={expectedVersion:review.body.version,decision:'approved',reason:'Approved isolated callback assignment',commandId:randomUUID()};
    const decisionUrl='/api/records/ownership-reviews/'+review.body.id+'/decision';
    assert.equal((await h.request('agent','POST',decisionUrl,decision)).status,404);
    const result=await h.request('manager','POST',decisionUrl,decision);
    assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.state,'resolved');
    assert.deepEqual((await h.request('manager','POST',decisionUrl,decision)).body,result.body);
    assert.equal((await one('SELECT canonical_assignee FROM tasks WHERE id=$1',[task.id])).canonical_assignee,h.email('manager'));
    return 'Registered review list, actual request and fenced approval pass; rep denied; replay does not reassign twice.';
  });
  await check('Q09-event-identity-money',async()=>{
    const {recordCommunicationEvent}=await import('../../server/services/communication-events');
    const event={channel:'email',provider:'gmail',direction:'inbound',externalMessageId:randomUUID(),contactId:contact.id,
      metadata:{providerAccountId:'mailbox-a'}};
    const receipts=await Promise.all([recordCommunicationEvent(event),recordCommunicationEvent(event)]);
    assert.ok(receipts[0]);assert.equal(receipts[0],receipts[1]);
    assert.notEqual(await recordCommunicationEvent({...event,metadata:{providerAccountId:'mailbox-b'}}),receipts[0]);
    assert.notEqual(await recordCommunicationEvent({...event,externalMessageId:randomUUID()}),receipts[0]);
    const {parseCurrencyToMinor,minorToCurrency,applyPercentToMinor}=await import('../../server/services/money');
    assert.equal(minorToCurrency(parseCurrencyToMinor('0.10')+parseCurrencyToMinor('0.20')),'0.30');
    assert.equal(applyPercentToMinor(-1n,'50'),-1n);
    assert.throws(()=>parseCurrencyToMinor('0.001'));
    return 'Concurrent same-account receipt upserts once; different account/native ID remains distinct; exact decimal cents and negative half rounding verified. Not full ingestion or import acceptance.';
  });
  await check('Q10-finance-import-correction',async()=>{
    const mid='qa-'+randomUUID();
    await one('INSERT INTO merchant_mids(mid,contact_id,deal_id) VALUES($1,$2,$3)',[mid,contact.id,deal.id]);
    const headers={'X-Operations-Actor':h.userId('admin'),'X-Operations-Version':'1'};
    const post=(body:object)=>h.request('admin','POST','/api/finance-review/import',body,true,headers);
    const source='Independent '+randomUUID();
    const batch={id:randomUUID(),source,period:'2026-12',currency:'USD',lines:[
      {sourceKey:'one',revision:1,mid,amountCents:'10'}, {sourceKey:'two',revision:1,mid,amountCents:'20'},
      {sourceKey:'unknown',revision:1,mid:'unknown-'+randomUUID(),amountCents:'99'}]};
    const first=await post(batch);assert.equal(first.status,200,JSON.stringify(first.body));
    assert.equal(first.body.results[2].state,'quarantined');
    const replay=await post({...batch,id:randomUUID()});assert.equal(replay.status,200);assert.ok(replay.body.results.every((r:any)=>r.replayed));
    const correction=await post({...batch,id:randomUUID(),lines:[{...batch.lines[0],revision:2,amountCents:'15',replacesId:first.body.results[0].id}]});
    assert.equal(correction.status,200,JSON.stringify(correction.body));
    const report=await h.request('admin','GET','/api/finance-review?period=2026-12');assert.equal(report.status,200);
    assert.deepEqual(report.body.reconciled,[{currency:'USD',amountCents:'35'}]);
    assert.deepEqual(report.body.quarantined,[{currency:'USD',amountCents:'99'}]);assert.equal(report.body.rows.length,4);
    const cad=await post({...batch,id:randomUUID(),currency:'CAD',lines:[{sourceKey:'one',revision:1,mid,amountCents:'-250'}]});
    assert.equal(cad.status,200,JSON.stringify(cad.body));
    const currencies=await h.request('admin','GET','/api/finance-review?period=2026-12');
    assert.deepEqual(currencies.body.reconciled,[{currency:'CAD',amountCents:'-250'},{currency:'USD',amountCents:'35'}]);
    assert.equal((await h.request('agent','GET','/api/finance-review?period=2026-12')).status,403);
    return 'Registered finance HTTP import preserves originals; repeat adds no obligations; USD correction 35 cents; separate CAD -250 cents; unknown MID USD 99 cents quarantined; rep denied.';
  });
  await check('Q11-report-current-scope-revocation',async()=>{
    const coverage=await one('SELECT started_at FROM crm_movement_coverage');
    const definition={from:new Date(coverage.started_at).toISOString(),to:new Date(Date.now()+60000).toISOString(),pipeline:'sales'};
    const query=new URLSearchParams(definition).toString();
    const a=await h.request('agent','GET','/api/department-reports/movement?'+query);
    const b=await h.request('other','GET','/api/department-reports/movement?'+query);
    assert.equal(a.status,200,JSON.stringify(a.body));assert.equal(b.status,200);
    assert.ok(a.body.closingIds.includes(deal.id));assert.ok(!b.body.closingIds.includes(deal.id));assert.equal(a.body.reconciles,true);
    const saved=await h.request('agent','POST','/api/department-reports/requests',{definition,cadence:'weekly'},true,{'X-Operations-Actor':h.userId('agent'),'X-Operations-Version':'1'});
    assert.equal(saved.status,201,JSON.stringify(saved.body));assert.equal(saved.body.schedulerEnabled,true);assert.equal(saved.body.delivery,'in_app');
    const once=await h.request('agent','POST','/api/department-reports/requests',{definition,cadence:'once'},true,{'X-Operations-Actor':h.userId('agent'),'X-Operations-Version':'1'});
    assert.equal(once.status,201,JSON.stringify(once.body));assert.equal(once.body.schedulerEnabled,false);
    await one('UPDATE users SET account_version=account_version+1 WHERE id=$1',[h.userId('agent')]);
    for(const suffix of ['', '/export']){
      const r=await h.originalFetch(h.base+'/api/department-reports/requests/'+saved.body.id+suffix,{headers:{Cookie:h.sessions.get('agent')!.cookie}});
      assert.ok([401,403,404].includes(r.status),'stale report access denied: '+r.status);
    }
    return 'Report authorized IDs differ between reps; movement reconciles; a weekly in-app request is on the report schedule and a one-time request is not; account-version change denies execution/read and download.';
  });
  await check('Q06-provider-effects',async()=>{
    assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
    return 'No attempted external fetch or HTTP(S) calls observed by fixture and certification provider boundary.';
  });
}finally{
  await h.close();
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha,'Source changed during acceptance run; discard evidence and rerun');
  const artifact={sha:sourceSha,fixture:h.prefix,results};
  writeFileSync(path.join(evidenceRoot,'runtime-results.json'),JSON.stringify(artifact,null,2)+'\n');
  for(const r of results)console.log(r.verdict,r.id,r.evidence);
  if(results.some(r=>r.verdict==='FAIL'))process.exitCode=1;
}
