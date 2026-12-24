import {fixtureOutput} from './fixture-output';
/** Operate only the manifest of this task's private synthetic Records fixture. */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
const manifestPath=process.argv[2]??'';
assert.match(manifestPath,/^\/tmp\/crm-records-browser-[A-Za-z0-9_-]+\/browser-fixture.json$/);
const fixture=JSON.parse(await readFile(manifestPath,'utf8'));
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(fixture.source,sha);
const base=new URL(fixture.base);assert.equal(base.hostname,'127.0.0.1');assert.equal(base.protocol,'http:');
assert.equal(fixture.providerEffects,false);assert.equal(fixture.workers,'off');
const out='docs/crm-completion/qa/continued27/records-browser';await mkdir(out,{recursive:true});
const jar=new Map<string,string>();let csrf='';
async function request(method:string,path:string,body?:unknown){
 assert.ok(path.startsWith('/')&&!path.startsWith('//'));
 const response=await fetch(base.origin+path,{method,headers:{'Content-Type':'application/json',Cookie:[...jar.values()].join('; '),...(csrf?{'X-CSRF-Token':csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 for(const value of response.headers.getSetCookie()){const entry=value.split(';')[0];jar.set(entry.split('=')[0],entry);}
 assert.ok(response.ok,`${method} ${path}: HTTP ${response.status}`);return response.json();
}
await request('POST','/api/auth/login',{email:fixture.email,password:fixture.password});
csrf=(await request('GET','/api/csrf-token')).token;
await request('PATCH','/api/auth/tour-complete',{});
const browser=await privateStage3Browser(base.origin,[...jar.values()].join('; '),fetch,fixtureOutput('records-browser'),{realInput:true});
const evidence:unknown[]=[];
const wait=async(expression:string)=>{for(let i=0;i<160;i++){if(await browser.evaluate(expression))return;await new Promise(r=>setTimeout(r,50));}assert.fail('Unsettled condition: '+expression)};
const pathOnly=(url:string)=>{const u=new URL(url);assert.equal(u.origin,base.origin);return u.pathname+u.search};
async function dismissTour(){
 if(await browser.evaluate('!!document.querySelector("[data-testid=button-tour-skip]")')){
  await browser.click('[data-testid=button-tour-skip]');await wait('!document.querySelector("[data-testid=button-tour-skip]")');
 }
}
async function textButton(text:string){
 await wait(`!![...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled)`);
 await browser.evaluate(`(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled);e.dataset.qaIndependent='target'})()`);
 await browser.click('[data-qa-independent=target]');
 await browser.evaluate('document.querySelector("[data-qa-independent=target]")?.removeAttribute("data-qa-independent")');
}
const readReview=async(documentId:number)=>(await request('GET','/api/statement-reviews')).find((r:any)=>r.documentId===documentId);
async function savedReview(documentId:number,predicate:(row:any)=>boolean){for(let n=0;n<100;n++){const row=await readReview(documentId);if(predicate(row))return row;await new Promise(r=>setTimeout(r,50));}assert.fail('Expected persisted analyst state was not observed');}
try{
 const incoming=fixture.requests.find((r:any)=>r.documentId&&!r.reviewId),analyzed=fixture.requests.find((r:any)=>r.reviewId);
 assert.ok(incoming&&analyzed);
 await browser.navigate(pathOnly(incoming.workUrl));await browser.waitFor(/File:/);await dismissTour();
 assert.equal(await browser.evaluate(`new URLSearchParams(location.search).get('taskId')`),String(incoming.taskId));
 if(!process.argv.includes('--resume')){
  await request('POST','/__fixture/lose-next-review-response',{mode:'truncate'});
  await textButton('Add to review queue');await browser.waitFor(/Review could not be confirmed/);
  await textButton('Add to review queue');
 }
 await wait('!!document.querySelector("[data-testid=task-evidence-action-review]")');
 const afterRetry=await request('GET','/__fixture/state');
 assert.equal(afterRetry.responseLossCount,1);
 assert.equal(afterRetry.reviewRows.filter((r:any)=>r.document_id===incoming.documentId).length,1);
 evidence.push({phase:'committed-response-loss-and-UI-retry',documentId:incoming.documentId,responseLossCount:afterRetry.responseLossCount,reviewCount:1,resumed:process.argv.includes('--resume')});
 await browser.click('[data-testid=task-evidence-action-review]');await browser.waitFor(/Analyst notes/);await dismissTour();
 assert.equal(await browser.evaluate('new URLSearchParams(location.search).get("documentId")'),String(incoming.documentId));
 await wait('!!document.querySelector("[data-testid=link-review-website-request]")');
 await browser.screenshot('committed-response-loss-review');
 evidence.push({journey:'Work -> retained file -> analyst queue -> committed response loss -> actual UI retry -> exact analyst review',taskId:incoming.taskId,documentId:incoming.documentId,reviewCount:1,originalRequestLinked:true});
 // This second document includes explicit retained synthetic analysis evidence.
 // No analysis endpoint or provider is invoked by this browser.
 await browser.navigate(pathOnly(analyzed.reviewUrl));await browser.waitFor(/Analyst notes/);await dismissTour();
 if((await readReview(analyzed.documentId)).status==='received'){
  await browser.click('[data-testid=button-advance-status]');await wait(`document.querySelector('[data-testid=button-advance-status]')?.textContent.trim()==='Mark as analyzed'`);
 }
 if((await readReview(analyzed.documentId)).status==='in_review'){
  await browser.click('[data-testid=button-advance-status]');await wait(`document.querySelector('[data-testid=button-advance-status]')?.textContent.trim()==='Mark as reviewed'`);
 }
 assert.equal((await readReview(analyzed.documentId)).status,'ai_analyzed');
 await browser.set('[data-testid=textarea-analyst-notes]','Independent synthetic analyst review; retained fixture evidence only.');
 await browser.set('[data-testid=input-savings-override]','1200.00');await browser.click('[data-testid=button-save-analyst-notes]');
 const saved=await savedReview(analyzed.documentId,r=>r.savingsEvidence?.amount==='1200.00');assert.equal(saved.savingsEvidence.documentId,analyzed.documentId);
 await wait(`!!document.querySelector('[data-testid=button-advance-status]')&&!document.querySelector('[data-testid=button-advance-status]').disabled`);
 await browser.click('[data-testid=button-advance-status]');await wait(`document.querySelector('[data-testid=button-advance-status]')?.textContent.trim()==='Mark as complete'`);
 await browser.click('[data-testid=button-advance-status]');await wait('!document.querySelector("[data-testid=button-advance-status]")');
 assert.equal((await readReview(analyzed.documentId)).status,'complete');await browser.screenshot('reviewed-savings-complete');
 await browser.navigate(pathOnly(analyzed.workUrl));await browser.waitFor(/Statement: Ready for a proposal/);await dismissTour();
 evidence.push({journey:'Retained synthetic analysis -> actual browser claim/status/notes/annual savings -> reviewed -> complete -> Work proposal-ready',documentId:analyzed.documentId,analysisProviderInvoked:false});
 for(const state of ['archived','active']){
  await browser.navigate('/dashboard/companies/'+fixture.archiveCompanyId);await browser.waitFor(/Quiet Archive Fixture/);await dismissTour();
  const label=state==='archived'?'Archive':'Restore';
  await browser.evaluate(`(()=>{const e=document.querySelector('[data-testid=company-more-actions]');e.focus();e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()`);
  await wait(`[...document.querySelectorAll('[role=menuitem]')].some(e=>e.textContent==='${label}')`);
  await browser.evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent==='${label}').click()`);
  await browser.waitFor(/Ready:/);
  assert.equal(await browser.evaluate(`document.querySelectorAll('[data-testid=record-change-drawer] input,[data-testid=record-change-drawer] textarea').length`),0,'no typed reason is asked for');await browser.screenshot('master-'+state+'-impact');
  await browser.evaluate(`[...document.querySelectorAll('[data-testid=record-change-drawer] button[type=submit]')][0].click()`);await wait('!document.querySelector("[data-testid=record-change-drawer]")');
  evidence.push({journey:'Actual shared company retention impact/confirm',companyId:fixture.archiveCompanyId,state});
 }
 const final=await request('GET','/__fixture/state');assert.equal(final.providerCalls,0);
 const unauthorized=browser.requests.filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method)&&!/^\/api\/(statement-reviews(?:\/\d+)?|records\/local-changes\/(preview|confirm)|users\/tour)/.test(r.url));
 // The shell may express a read-only contact-confirmation lookup as POST.
 assert.ok(unauthorized.every(r=>r.method==='POST'&&r.url==='/api/contacts/confirmation-status/batch'));
 assert.deepEqual(browser.exceptions,[]);
 console.log('PASS independent source browser: exact Work/file/review retry, analyst progression/savings, master archive/restore; no provider effects');
}finally{
 const lastScreen={url:await browser.evaluate('location.pathname+location.search'),text:await browser.text()};await browser.screenshot('last-observed-screen');
 await writeFile(out+'/result.json',JSON.stringify({sha,evidence,lastScreen,requests:browser.requests,exceptions:browser.exceptions},null,2)+'\n');
 await browser.close();assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha);
}
