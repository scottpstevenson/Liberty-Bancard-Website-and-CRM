/** Independent staff/read follow-up: actual source, real sessions, private services. */
import assert from 'node:assert/strict';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const out='docs/crm-completion/qa/continued27/design-tail';mkdirSync(out,{recursive:true});
let vite:import('vite').ViteDevServer|undefined,browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const evidence:unknown[]=[];
const h=await stage3BHttpFixture(async app=>{
 for(const [file,name] of [['contacts','registerContactsRoutes'],['admin','registerAdminRoutes'],['operations-admin','registerOperationsAdmin'],['crm-operations','registerCrmOperationsRoutes'],['canonical-enrichment','registerCanonicalEnrichmentRoutes']]){
  (await import('../../server/routes/'+file))[name](app);
 }
 const {createServer}=await import('vite'),react=(await import('@vitejs/plugin-react')).default,tailwind=(await import('@tailwindcss/vite')).default;
 const cache='/tmp/liberty-qa27-owned-source-cache/design-tail';mkdirSync(cache,{recursive:true});
 vite=await createServer({configFile:false,root:path.resolve('client'),envDir:cache,cacheDir:path.join(cache,'cache'),
  plugins:[tailwind(),react()],resolve:{dedupe:['@radix-ui/react-focus-scope'],alias:{'@':path.resolve('client/src'),'@shared':path.resolve('shared'),'@assets':path.resolve('attached_assets')}},
  server:{middlewareMode:true,hmr:false},appType:'spa',define:{__RELEASE_SHA__:JSON.stringify(sha)}});
 app.use('/api',(_req,res)=>res.status(501).json({message:'Unregistered independent fixture service'}));app.use(vite.middlewares);
},undefined,{backgroundProfile:'off'});
try{
 await h.pool.query('UPDATE users SET tour_completed_at=now()');
 await h.pool.query("UPDATE users SET account_state='deactivated' WHERE id=$1",[h.userId('other')]);
 await h.pool.query("INSERT INTO agents(first_name,last_name,email,status) VALUES('Independent','Active','independent-active@example.test','active'),('Independent','Inactive','independent-inactive@example.test','inactive')");
 browser=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,'/tmp/liberty-qa27-owned-source-cache/design-tail/captures',{realInput:true});
 const wait=async(expression:string)=>{
  for(let i=0;i<100;i++){if(await browser!.evaluate(expression))return;await new Promise(r=>setTimeout(r,50));}
  assert.fail('Condition did not become true: '+expression);
 };
 const choose=async(label:string,value:string)=>browser!.evaluate(`(()=>{const e=document.querySelector('select[aria-label="${label}"]');e.value='${value}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await browser.navigate('/dashboard/admin-hub?area=users-access&tab=users');await browser.waitFor(/Active humans/);
 assert.equal(await browser.evaluate(`document.querySelector('select[aria-label="User account status"]').value`),'active');
 await choose('User account status','retired');
 await wait(`!!document.querySelector('[data-testid="row-user-${h.userId('other')}"]')`);
 assert.equal(await browser.evaluate(`!!document.querySelector('[data-testid="row-user-${h.userId('agent')}"]')`),false);
 await choose('User account status','test');await wait(`!!document.querySelector('[data-testid="edit-user-${h.userId('agent')}"]')`);
 await browser.click(`[data-testid="edit-user-${h.userId('agent')}"]`);await browser.waitFor(/Edit user account/);
 await browser.set('[role=dialog] input[name=firstName]','Unsaved independent name');browser.acceptDialogs(false);await browser.click('[role=dialog] > button');
 assert.equal(await browser.evaluate('!!document.querySelector("[role=dialog]")'),true);
 browser.acceptDialogs(true);await browser.click('[role=dialog] > button');await wait('!document.querySelector("[role=dialog]")');
 evidence.push({id:'LB-UX-46',userStatusFilters:true,retiredRowVisibleAfterSettledRead:true,dirtyDiscardRefusalRetains:true});
 await browser.navigate('/dashboard/admin-hub?area=users-access&tab=agents');await browser.waitFor(/Active humans/);
 assert.equal(await browser.evaluate(`document.querySelector('select[aria-label="Agent profile status"]').value`),'active');
 await choose('Agent profile status','archived');await browser.waitFor(/Independent Inactive/);
 assert.equal(await browser.evaluate('!!document.querySelector("[data-testid^=row-agent-]")'),true);
 await choose('Agent profile status','test');await browser.waitFor(/Independent Active/);
 await browser.call('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await browser.click('[data-testid=button-add-agent]');await browser.waitFor(/Add New Agent/);await browser.set('[data-testid=input-first-name]','Unsaved independent profile');
 browser.acceptDialogs(false);await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 assert.equal(await browser.evaluate('!!document.querySelector("[role=dialog]")'),true);await browser.screenshot('agent-dirty-phone');
 browser.acceptDialogs(true);await browser.click('[role=dialog] > button');await wait('!document.querySelector("[role=dialog]")');
 evidence.push({id:'LB-UX-46',agentActiveDefault:true,testArchivedFilters:true,phoneDirtyEscapeRetains:true,lifecycleWrites:0});
 await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 // Observe the actual legacy screen beyond the default global twenty-second budget.
 await browser.navigate('/dashboard/outbound-center?tab=prospects');await browser.waitFor(/Cold Lead Re-engagement/);
 browser.delayRead('/api/contacts/cold-leads',60000);await browser.click('[data-testid=button-refresh-cold-leads]');
 await new Promise(resolve=>setTimeout(resolve,22000));
 const cold=await browser.evaluate(`({hasFailureState:/Taking longer than expected|Failed to load data/.test(document.body.innerText),total:document.querySelector('[data-testid=text-cold-leads-total]')?.innerText,text:document.body.innerText.slice(-1600)})`);
 assert.equal(cold.hasFailureState,true);assert.equal(cold.total,'Unavailable');
 evidence.push({id:'LB-UX-06',probe:'cold-leads-delayed-22s',observation:cold,requests:browser.requests.filter(r=>r.url.startsWith('/api/contacts/cold-leads'))});await browser.screenshot('cold-leads-delayed');browser.delayRead(null,0);
 browser.failRead('/api/canonical-enrichment/status');await browser.navigate('/dashboard/canonical-enrichment?view=health');
 await browser.waitFor(/Status could not be loaded/);
 await browser.evaluate('new Promise(resolve=>setTimeout(resolve,1500))');
 evidence.push({id:'LB-UX-23',probe:'enrichment-failed-read',visibleText:(await browser.text()).slice(-2200)});await browser.screenshot('enrichment-failed-read');browser.failRead(null);
 browser.failRead('/api/outreach/status');await browser.navigate('/dashboard/outbound-center?tab=command');await browser.waitFor(/Pipeline counts could not be loaded/);
 evidence.push({id:'LB-UX-23',probe:'outreach-failed-read',visibleText:(await browser.text()).slice(-2200)});await browser.screenshot('outreach-failed-read');browser.failRead(null);
 assert.equal(h.externalCalls(),0);
 const writes=browser.requests.filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method));assert.deepEqual(writes,[]);
 const tooling=browser.exceptions.filter(e=>e.includes('WebSocket closed without opened.')&&e.includes('/@vite/client:'));
 assert.deepEqual(browser.exceptions.filter(e=>!tooling.includes(e)),[]);
 console.log('PASS settled staff filtering, dirty discard, read-gap observations and zero writes/external effects');
}finally{
 writeFileSync(out+'/result.json',JSON.stringify({sha,evidence,requests:browser?.requests,exceptions:browser?.exceptions,externalCalls:h.externalCalls()},null,2)+'\n');
 await browser?.close();await vite?.close();await h.close();assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha);
}
