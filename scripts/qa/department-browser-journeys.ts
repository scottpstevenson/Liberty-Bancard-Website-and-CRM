import {fixtureOutput} from './fixture-output';
/** Actual source-served application, temporary private Chromium profiles and real staff sessions. */
import assert from 'node:assert/strict';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
type Row={department:string;assertions:string[];gaps:string[];verdict:string;failure?:string};
export async function departmentBrowserJourneys(h:Awaited<ReturnType<typeof stage3BHttpFixture>>,ids:{companyId:number;contactId:number;dealId:number;taskId:number;source:string},trace:Row[]){
 const plans=[
  {name:'Sales',pages:[['/dashboard?department=Sales',/Sales pipeline/],[`/dashboard/companies/${ids.companyId}`,/Journey Market/],[`/dashboard/comms-hub?channel=email&thread=${encodeURIComponent(ids.source)}`,/Journey rate review|Journey Market/],[`/dashboard/pipeline?id=${ids.dealId}`,/Journey Market/],[`/dashboard/tasks-appointments?tab=tasks&taskId=${ids.taskId}`,/Review Journey Market/]]},
  {name:'Marketing',pages:[['/dashboard?department=Marketing',/Campaigns waiting for approval/],['/dashboard/contacts-leads?tab=people',/Journey Market/],['/dashboard/outbound-center?tab=campaigns',/Journey retained draft/],['/dashboard/reporting?tab=outreach-analytics',/Report|Outreach|unavailable/i]]},
  {name:'Operations',pages:[['/dashboard?department=Operations',/Overdue replies: not measured/],['/dashboard/intake?tab=forms&formView=operational',/Journey Market|Statement upload/i],[`/dashboard/companies/${ids.companyId}`,/Journey Market/],['/dashboard/onboarding',/Onboarding/],['/dashboard/support-hub',/Support|Service|RFIs/]]},
  {name:'Finance',pages:[['/dashboard?department=Finance',/Unmatched import lines/],['/dashboard/reporting?tab=financial&financialTab=revenue',/Finance|Revenue|reconcil|unavailable/i]]},
  {name:'Executive',pages:[['/dashboard?department=Executive',/Sales pipeline movement/],['/dashboard/reporting?tab=movement',/Opportunity movement/],[`/dashboard/companies/${ids.companyId}`,/Journey Market/],[`/dashboard/tasks-appointments?tab=tasks&taskId=${ids.taskId}`,/Review Journey Market/]]},
 ];
 for(const plan of plans.filter(p=>!process.env.CRM_QA_BROWSER_DEPARTMENT||p.name===process.env.CRM_QA_BROWSER_DEPARTMENT)){
  const row:Row={department:plan.name+' browser',assertions:[],gaps:[],verdict:'PARTIAL'};
  let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
  try{
   browser=await privateStage3Browser(h.base,h.sessions.get('journey-'+plan.name.toLowerCase())!.cookie,h.originalFetch,fixtureOutput('qa-continued27-browser'),{realInput:true,startupTimeoutMs:30000});
   for(const [url,ready] of plan.pages){
    await browser.navigate(String(url));await browser.waitFor(ready as RegExp);
    assert.ok(!/Page Not Found|Unexpected Application Error/.test(await browser.text()));
    // Home names its department in the picker instead of a page heading.
    if(String(url).startsWith('/dashboard?department='))assert.equal(await browser.evaluate(`document.querySelector('select[aria-label="Department"]').value`),plan.name);
    row.assertions.push('Rendered '+url);
   }
   // Named controls and keyboard validation use the actual shared company editor.
   if(plan.name==='Sales'){
    await browser.navigate(`/dashboard/companies/${ids.companyId}`);await browser.waitFor(/Journey Market/);
    await browser.click('[data-testid="edit-company-details"]');await browser.waitFor(/Edit company details/);
    await browser.set('#company-edit-legalName','');
    assert.ok(await browser.evaluate(`document.querySelector('#company-edit-legalName').validity.valueMissing&&document.querySelector('[data-testid="save-company-details"]').disabled`));
    row.assertions.push('Required legal-name native validation and disabled save prevent invalid commit');
    await browser.set('#company-edit-legalName','Journey Market '+ 'Long local legal label '.repeat(6));
    await h.pool.query('UPDATE companies SET notes=$1,legal_name=$2 WHERE id=$3',['Concurrent synthetic manager update','Journey Market Holdings',ids.companyId]);
    await browser.click('[data-testid="save-company-details"]');
    await browser.waitFor(/Someone else changed a field you are editing/);
    // Only the field edited on both sides is offered, with both values, and nothing is saved until one is chosen.
    const conflict=await browser.evaluate(`(()=>{const e=document.querySelector('[role="dialog"] [role="alert"][data-testid="field-conflicts"]');return {fields:[...e.querySelectorAll('legend')].map(v=>v.textContent),text:e.innerText,draft:document.querySelector('#company-edit-legalName').value,disabled:document.querySelector('[data-testid="save-company-details"]').disabled}})()`);
    assert.deepEqual(conflict.fields,['Legal business name']);assert.match(conflict.text,/Yours: Journey Market Long local legal label/);assert.match(conflict.text,/Saved now: Journey Market Holdings/);
    assert.ok(conflict.draft.startsWith('Journey Market Long local legal label'));assert.equal(conflict.disabled,true);
    assert.deepEqual((await h.pool.query('SELECT legal_name,notes FROM companies WHERE id=$1',[ids.companyId])).rows[0],{legal_name:'Journey Market Holdings',notes:'Concurrent synthetic manager update'});
    row.assertions.push('Actual conflict exposes role=alert, retains long draft and offers explicit diff');
    browser.acceptDialogs(true);
    await browser.click('[data-testid="cancel-company-details"]');
    for(let attempt=0;attempt<40;attempt++){
     if(await browser.evaluate('document.activeElement?.getAttribute("data-testid")==="edit-company-details"'))break;
     await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(await browser.evaluate('document.activeElement?.getAttribute("data-testid")'),'edit-company-details');
    row.assertions.push('Editor cancel returns actual DOM focus');
   }
   if(plan.name==='Finance'){
    await browser.navigate('/dashboard?department=Finance');await browser.waitFor(/November 2026/);
    await browser.click('[data-testid="finance-exception-2026-11"]');await browser.waitFor(/47/);
    const selected=await browser.evaluate(`(()=>{const p=new URLSearchParams(location.search),id=p.get('reviewLine');return {period:p.get('reviewPeriod'),id,focused:document.activeElement?.id}})()`);
    assert.equal(selected.period,'2026-11');assert.ok(selected.id);assert.equal(selected.focused,'finance-line-'+selected.id);
    row.assertions.push('Actual Finance Home exception link preserves period/line and focuses the selected obligation evidence');
   }
   if(plan.name==='Executive'){
    await browser.navigate('/dashboard?department=Executive');await browser.waitFor(/See the changes/);
    await browser.click('[data-testid="home-movement-link"]');await browser.waitFor(/Opportunity movement/);
    assert.ok(await browser.evaluate(`new URLSearchParams(location.search).has('movementFromInstant')&&new URLSearchParams(location.search).has('movementToInstant')`));
    await browser.click('[data-testid="movement-company-'+ids.dealId+'"]');await browser.waitFor(/Journey Market/);
    row.assertions.push('Actual Executive movement card retains exact interval through report and canonical company drilldown');
   }
   await browser.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
   assert.ok(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Narrow journey overflow');
   await browser.screenshot(plan.name.toLowerCase()+'-journey');
   row.gaps.push('Page destinations are rendered, but not every prescribed handoff/action was completed by browser input; see HTTP trace and explicit implementation gaps.');
   // HMR is intentionally disabled by this source-serving fixture. Vite's
   // injected development client can still report its own unopened socket;
   // retain that exact tooling diagnostic separately, never filter app errors.
   const tooling=browser.exceptions.filter(e=>e.includes('WebSocket closed without opened.')&&e.includes('/@vite/client:'));
   (row as Row&{toolingWarnings:string[]}).toolingWarnings=tooling;
   assert.deepEqual(browser.exceptions.filter(e=>!tooling.includes(e)),[]);
  }catch(e){row.verdict='FAIL';row.failure=e instanceof Error?e.stack:String(e);
   if(browser)row.gaps.push('Failure context: '+(await browser.text()).slice(-2500),'Failed fixture reads: '+JSON.stringify(browser.requests.filter(r=>(r.status??0)>=400).slice(-15)));}
  finally{await browser?.close();trace.push(row);console.log(row.verdict,row.department,row.failure??row.assertions.join('; '));}
 }
}
