/** Private PostgreSQL/Redis parent only. Actual sessions, CSRF, handlers and source components; no Vite. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {build} from 'esbuild';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const root=process.cwd(),output=path.join(root,'generated-artifacts/crm-finance-journey');await mkdir(output,{recursive:true});
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClientProvider} from '@tanstack/react-query';import {useLocation,useSearch} from 'wouter';
import {queryClient} from '@/lib/queryClient';import {useAuth} from '@/hooks/use-auth';import {DepartmentHome,PriorityWorkspace} from '@/components/crm/DepartmentHome';import {FinanceReviewPanel} from '@/components/crm/FinanceReviewPanel';import {PayoutsTab} from '@/pages/dashboard/ResidualRevenue';import {Tabs} from '@/components/ui/tabs';
function Surface(){const {user,isLoading}=useAuth(),[location]=useLocation(),search=useSearch();if(isLoading)return <p>Loading actual session…</p>;if(!user)return <p>Sign in required</p>;if(!['admin','manager'].includes(user.role))return <p>Staff finance access required</p>;return <main>{location==='/dashboard/home'?<><DepartmentHome role={user.role}/><PriorityWorkspace role={user.role}/></>:new URLSearchParams(search).get('revenueView')==='payouts'?<Tabs value="payouts"><PayoutsTab/></Tabs>:<FinanceReviewPanel/>}</main>}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><Surface/></QueryClientProvider>);`;
const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:root,sourcefile:'isolated-finance-journey.tsx'},bundle:true,write:false,platform:'browser',format:'esm',jsx:'automatic',target:'es2022',define:{'process.env.NODE_ENV':'"test"','import.meta.env':JSON.stringify({DEV:false,MODE:'test',BASE_URL:'/'})},alias:{'@':path.join(root,'client/src'),'@shared':path.join(root,'shared'),'@assets':path.join(root,'attached_assets')},logLevel:'error'});
const h=await stage3BHttpFixture(async app=>{
 (await import('../server/routes/crm-operations-extension')).registerCrmOperationsExtension(app);
 (await import('../server/routes/residuals')).registerResidualsRoutes(app);
 (await import('../server/routes/analytics')).registerAnalyticsRoutes(app);
 (await import('../server/routes/tickets-tasks')).registerTicketsTasksRoutes(app);
 app.get('/finance-journey.js',(_req,res)=>res.type('js').send(bundle.outputFiles[0].text));
 app.use('/api',(_req,res)=>res.status(501).json({message:'Outside this bounded Finance fixture'}));
 app.get(/.*/,(_req,res)=>res.type('html').send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private Finance journey</title><style>body{font:16px system-ui;background:#f6f8fa;color:#172b4d;margin:0}main{max-width:1200px;margin:auto;padding:24px}section,header,nav{margin:16px 0}button,a{padding:10px;margin:4px;display:inline-block}button{cursor:pointer;background:#eef2fa;border:1px solid #bdc7d6;border-radius:5px}input:not([type=checkbox]),select{padding:10px}td,th{padding:8px;border-bottom:1px solid #ccc}table{width:100%}details{padding:10px}label{display:block}h2,h3{margin-top:20px}</style><div id="root"></div><script type="module" src="/finance-journey.js"></script>'));
},{authMail:{sendAuthEmail:async()=>{throw Error('MAIL_DENIED')},isGhlConfigured:()=>false,sendGhlEmail:async()=>{throw Error('PROVIDER_DENIED')}}},{backgroundProfile:'off'});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const proof:any={sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),base:'88cf8014cc5eb6f2fd805212c4880bebca2c2b95',scope:'Actual guarded private synthetic Finance journey; bounded source component host, not a full application build',steps:[]};
const sql=async(q:string,p:unknown[]=[]) =>(await h.pool.query(q,p)).rows;
const actorHeaders=(role:string)=>({'X-Operations-Actor':h.userId(role),'X-Operations-Version':'1'});
try{
 const period='2026-11';
 const company=(await sql(`INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Finance Journey Company','production',$1) RETURNING id`,[h.userId('manager')]))[0];
 const contact=(await sql(`INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES('Finance','Journey','2025550132','production',$1) RETURNING id`,[h.email('agent')]))[0];
 const deal=(await sql(`INSERT INTO deals(name,contact_id,company_id,owner,record_class) VALUES('Finance Journey Account',$1,$2,$3,'production') RETURNING id`,[contact.id,company.id,h.email('agent')]))[0];
 const agent=(await sql(`INSERT INTO agents(user_id,first_name,last_name,email) VALUES($1,'Finance','Payee',$2) RETURNING id`,[h.userId('agent'),h.email('agent')]))[0];
 await sql(`INSERT INTO agent_merchants(agent_id,deal_id,mid) VALUES($1,$2,'FINANCE-JOURNEY-MID')`,[agent.id,deal.id]);
 const batch={id:randomUUID(),source:'Synthetic statement source',period,currency:'USD',lines:[{sourceKey:'journey-line',revision:1,mid:'FINANCE-JOURNEY-MID',amountCents:'125'}]};
 const imported=await h.request('manager','POST','/api/finance-review/import',batch,true,actorHeaders('manager'));assert.equal(imported.status,200,JSON.stringify(imported.body));assert.equal(imported.body.results[0].state,'quarantined');const lineId=imported.body.results[0].id;
 assert.equal((await h.request('manager','POST','/api/finance-review/import',batch,false,actorHeaders('manager'))).status,403,'CSRF is enforced');
 assert.equal((await h.request('manager','POST','/api/finance-review/import',batch,true,{...actorHeaders('manager'),'X-Operations-Version':'2'})).status,409,'stale actor version is denied');
 const journeyPath=`/api/finance-review/lines/${lineId}/journey?period=${period}`;
 const unknown=await h.request('manager','GET',journeyPath);assert.equal(unknown.status,200);assert.equal(unknown.body.match.state,'unknown');assert.equal(unknown.body.receipt,null);assert.equal(unknown.body.obligations.state,'relationship_unknown');
 for(const role of ['agent','other','merchant','partner']){
  assert.equal((await h.request(role,'GET',journeyPath)).status,403);
  assert.equal((await h.request(role,'POST','/api/finance-review/import',batch,true,actorHeaders(role))).status,403);
 }
 assert.equal((await h.request('manager','GET',journeyPath.replace(period,'2026-10'))).status,404);
 try{const actor=(await sql(`SELECT auth_epoch AS epoch,account_version AS version FROM users WHERE id=$1`,[h.userId('manager')]))[0];await(await import('../server/services/home-priorities')).readHomeAttention({id:h.userId('manager'),authEpoch:actor.epoch,accountVersion:actor.version});proof.homeAttention={state:'observed'};}catch(error:any){const cause=error?.cause??error;proof.homeAttention={state:'unavailable_in_bounded_fixture',code:cause.code??null,missingRelation:String(cause.message??'').match(/relation "([^"]+)" does not exist/)?.[1]??null};}
 const home=(await h.request('manager','GET','/api/finance-review/exceptions')).body;assert.equal(home.periods.find((p:any)=>p.period===period).line,String(lineId));
 browser=await privateStage3Browser(h.base,h.sessions.get('manager')!.cookie,h.originalFetch,output,{realInput:true});
 async function capture(step:string){proof.steps.push({step,url:await browser!.evaluate('location.pathname+location.search'),text:(await browser!.text()).slice(0,18000),at:new Date().toISOString()});await browser!.screenshot(step)}
 await browser.navigate('/dashboard/home?department=Finance');await browser.waitFor(/Unmatched import lines/);await browser.click(`[data-testid="finance-exception-${period}"]`);await browser.waitFor(/Statement line journey-line/);await browser.waitFor(/No match found/);await capture('home-to-unmatched-source');
 // Explicit synthetic account-registration checkpoint; Finance never creates or changes that authority.
 const registry=(await sql(`INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,'FINANCE-JOURNEY-MID','active') RETURNING id`,[contact.id,deal.id]))[0];
 const stale=await h.request('manager','POST','/api/finance-review/import',{...batch,lines:[{...batch.lines[0],matchFingerprint:unknown.body.match.fingerprint}]},true,actorHeaders('manager'));assert.equal(stale.status,409);assert.equal((await sql(`SELECT * FROM crm_finance_reviews WHERE line_id=$1`,[lineId])).length,0);
 await browser.click('[data-testid="finance-refresh-match"]');await browser.waitFor(/Record existing account match/);await browser.click('[data-testid="finance-confirm-match"]');await browser.click('[data-testid="finance-match-record"]');await browser.waitFor(new RegExp('finance-review:'+lineId));await capture('matched-import-receipt');
 const matched=(await h.request('manager','GET',journeyPath)).body;assert.equal(matched.receipt.companyId,company.id);assert.equal(matched.receipt.dealId,deal.id);assert.equal(matched.receipt.paymentReceipt,'not_observed');
 assert.equal((await sql(`SELECT * FROM crm_finance_reviews WHERE line_id=$1`,[lineId])).length,1);
 const replay=await h.request('manager','POST','/api/finance-review/import',{...batch,lines:[{...batch.lines[0],matchFingerprint:matched.match.fingerprint}]},true,actorHeaders('manager'));assert.equal(replay.status,200);assert.equal(replay.body.results[0].replayed,true);assert.equal((await sql(`SELECT * FROM crm_finance_reviews WHERE line_id=$1`,[lineId])).length,1);assert.equal((await sql(`SELECT * FROM crm_finance_lines WHERE source_key='journey-line'`)).length,1);
 await browser.click('[data-testid="finance-open-company-period"]');await browser.waitFor(/Finance Journey Company/);assert.equal(await browser.evaluate(`document.querySelector('[data-testid="finance-period-total-USD"]')?.textContent`),'$1.25 USD');await capture('reconciled-company-period');
 await browser.click('[data-testid="finance-open-obligations"]');await browser.waitFor(/not recorded for this month/);assert.match(await browser.text(),/Nothing recorded does not mean nothing is owed/);await capture('no-obligation-evidence');
 const payout=(await sql(`INSERT INTO agent_payouts(agent_user_id,period_month,gross_residual,agent_share,partner_share,status) VALUES($1,$2,'1.25','0.50','0','pending') RETURNING id`,[h.userId('agent'),period]))[0];
 await sql(`INSERT INTO agent_payouts(agent_user_id,period_month,gross_residual,agent_share,status) VALUES($1,'2026-10','9.99','4.99','paid')`,[h.userId('agent')]);
 await browser.click('[data-testid="finance-refresh-evidence"]');await browser.waitFor(/Payouts recorded for the linked agents/);await capture('existing-period-obligation-evidence');
 const observed=(await h.request('manager','GET',journeyPath)).body;assert.equal(observed.obligations.rows.length,1);assert.equal(observed.obligations.rows[0].id,payout.id);assert.equal(observed.obligations.currency,'unknown');assert.equal(observed.obligations.cash,'not_observed');assert.equal(observed.obligations.payable,'not_verified');assert.equal(observed.obligations.earned,'not_verified');
 assert.equal((await sql(`SELECT status FROM agent_payouts WHERE id=$1`,[payout.id]))[0].status,'pending');
 // Synthetic native-ledger observation checkpoint, not an application payment/approval command.
 await sql(`UPDATE agent_payouts SET status='paid',paid_at='2026-11-30 12:00:00' WHERE id=$1`,[payout.id]);
 await browser.click('[data-testid="finance-refresh-evidence"]');await browser.waitFor(/Marked paid/);assert.match(await browser.text(),/not proof of a bank transfer/);await capture('local-paid-status-without-cash-evidence');
 const locallyPaid=(await h.request('manager','GET',journeyPath)).body;assert.equal(locallyPaid.obligations.rows[0].status,'paid');assert.equal(locallyPaid.obligations.cash,'not_observed');
 await browser.click('[data-testid="finance-native-ledger-link"]');await browser.waitFor(/Payout ledger/);assert.equal(await browser.evaluate(`new URLSearchParams(location.search).get('payoutMonth')`),period);await capture('native-period-ledger');
 const correction=await h.request('manager','POST','/api/finance-review/import',{...batch,id:randomUUID(),lines:[{...batch.lines[0],revision:2,replacesId:lineId,amountCents:'102'}]},true,actorHeaders('manager'));assert.equal(correction.status,200,JSON.stringify(correction.body));
 const corrected=(await h.request('manager','GET',journeyPath)).body;assert.equal(corrected.match.state,'superseded');assert.equal(corrected.receipt.id,'finance-review:'+lineId);assert.equal(corrected.companyPeriod.lines.length,1);assert.deepEqual(corrected.companyPeriod.amounts,[{currency:'USD',amountCents:'102'}]);assert.equal(corrected.companyPeriod.lines[0].replacesId,lineId);assert.equal(corrected.obligations.rows.length,1);
 await browser.navigate(`/dashboard/reporting?tab=financial&financialTab=revenue&reviewPeriod=${period}&reviewLine=${lineId}&financeStep=company-period`);await browser.waitFor(/Original kept for the record/);assert.equal(await browser.evaluate(`document.querySelector('[data-testid="finance-period-total-USD"]')?.textContent`),'$1.02 USD');await capture('correction-original-retained');
 const report=await h.request('manager','GET','/api/finance-review?period='+period);assert.deepEqual(report.body.reconciled,[{currency:'USD',amountCents:'102'}]);assert.equal(report.body.contract.timezone,'not_recorded');assert.equal(report.body.contract.filters.period,period);assert.equal(report.body.contract.sampleSize,1);
 const serviceReport=await h.request('manager','GET','/api/analytics/support'),serviceQueue=await h.request('manager','GET','/api/tickets?scope=production&limit=100');
 assert.equal(serviceReport.status,200,JSON.stringify(serviceReport.body));assert.equal(serviceQueue.status,200);assert.equal(serviceReport.body.total,serviceQueue.body.total);assert.equal(serviceReport.body.avgResolutionHours,null);assert.equal(serviceReport.body.avgResolutionBasis.available,false);assert.equal(serviceReport.body.avgResolutionBasis.sampleSize,0);assert.equal(serviceReport.body.contract.timezone,'UTC');assert.equal(serviceReport.body.contract.snapshot,'single_statement');assert.ok(serviceReport.body.contract.inclusion.length&&serviceReport.body.contract.exclusion.length);
 const payoutAfter=(await sql(`SELECT status,paid_at FROM agent_payouts WHERE id=$1`,[payout.id]))[0];assert.equal(payoutAfter.status,'paid');assert.equal(payoutAfter.paid_at.toISOString(),'2026-11-30T12:00:00.000Z');assert.ok(!browser.requests.some(r=>r.url.startsWith('/api/payouts')&&r.method!=='GET'),'the guide never invokes a payout write');
 await sql(`UPDATE users SET account_state='deactivated',account_version=account_version+1,auth_epoch=auth_epoch+1 WHERE id=$1`,[h.userId('manager')]);
 const revoked=await h.request('manager','GET',journeyPath);assert.ok([401,403,404].includes(revoked.status),'current disabled actor is denied');
 proof.fixture={companyId:company.id,contactId:contact.id,dealId:deal.id,lineId,registryId:registry.id,payoutId:payout.id,period};proof.metric={serviceContract:serviceReport.body.contract,serviceTotal:serviceReport.body.total,serviceListTotal:serviceQueue.body.total,resolutionBasis:serviceReport.body.avgResolutionBasis,contract:report.body.contract,reconciled:report.body.reconciled,companyPeriod:corrected.companyPeriod,obligationCurrency:corrected.obligations.currency,cash:corrected.obligations.cash};proof.flags={backgroundJobs:'off',providerBoundary:'deny',vite:false,sourceComponents:true};proof.owner='codex/crm-operations';proof.schema='Production Drizzle column/default baseline plus scoped migrations 0411 and 0430–0439; not a full migration-chain certificate';proof.guards={actualSession:true,csrf:true,roleDenials:true,staleAccountPreview409:true,staleActor409:true,revokedActorDenied:true,syntheticPaidObservationNotCash:true,duplicateLineAndReviewCount:1,wrongPeriod404:true,correctionRetainsOriginal:true,noApprovalOrPaymentWrite:true};proof.requests=browser.requests;proof.applicationExceptions=browser.exceptions;assert.equal(browser.exceptions.length,0,JSON.stringify(browser.exceptions));assert.equal(h.externalCalls(),0);proof.externalCalls=h.externalCalls();
 await writeFile(path.join(output,'evidence.json'),JSON.stringify(proof,null,2));
 console.log('PASS AC17 actual-session bounded source UI: Finance Home → unmatched source/account match → immutable import receipt → exact company period → native period obligation evidence, no-obligation/unknown currency/cash states, original/correction lineage, same-observation replay, role/CSRF/stale denial; zero provider calls and no allocation/payment write');
}finally{await browser?.close();await h.close()}
