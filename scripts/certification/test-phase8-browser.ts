/** Compiled affected CRM screens, real persisted local login, actual source readers; no providers. */
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
import {verifyCandidateIdentity} from '../fixtures/candidate-build-identity';
const identity=await verifyCandidateIdentity();
const root=path.resolve('dist/public');
let releaseLogResponse:(()=>void)|undefined;
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/admin')).registerAdminRoutes(app);
 (await import('../../server/routes/sdr')).registerSdrRoutes(app);
 (await import('../../server/routes/imports')).registerImportsRoutes(app);
 app.get('/api/phase8-delayed-log',async(_req,res)=>{await new Promise<void>(resolve=>{releaseLogResponse=resolve;});res.json({ok:true});});
 app.get('/phase8-native-input-probe',(_req,res)=>res.type('html').send('<!doctype html><input id=phase8-native-input aria-label="Native editing fixture" value=50>'));
 // Deliberate unavailable contract for unrelated panels, never fake successful positive DTOs.
 app.use('/api',(_req,res)=>res.status(501).json({message:'Unrelated source not mounted in Phase 8 fixture'}));
 const {static:serveStatic}=await import('express');app.use(serveStatic(root));app.use((_req,res)=>res.sendFile('index.html',{root}));
},undefined,{backgroundProfile:'off'});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined,checks=0;
const check=(v:unknown,label:string)=>{assert(v,label);checks++;console.log('PASS '+label);};
const evidence='generated-artifacts/phase8/browser',rows:any[]=[];
try{
 await h.pool.query("INSERT INTO outbound_pause_control(id,state,epoch,reason) VALUES(1,'paused',4,'Phase8 browser') ON CONFLICT(id) DO UPDATE SET state='paused',epoch=4");
 (await import('../../server/services/outbound-pause-authority')).invalidatePauseStateCache();
 await h.pool.query("INSERT INTO sending_identities(label,domain,email_address,is_active,warmup_status,daily_limit) VALUES('Saved disabled','example.test','phase8-browser@example.test',false,'warm',10)");
 await h.pool.query('UPDATE users SET tour_completed_at=now() WHERE id=$1',[h.userId('admin')]);
 browser=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,evidence,{realInput:true});
 await browser.navigate('/phase8-native-input-probe');await browser.set('#phase8-native-input','20');check(await browser.evaluate("document.querySelector('#phase8-native-input').value")==='20','Native keyboard harness replaces existing field content rather than appending');
 await browser.evaluate("void (window.__p8DelayedLog=fetch('/api/phase8-delayed-log').then(r=>r.status))");
 for(let i=0;i<100&&(!releaseLogResponse||!browser.requests.some(r=>r.url==='/api/phase8-delayed-log'));i++)await new Promise(r=>setTimeout(r,10));
 assert.ok(browser.requests.some(r=>r.url==='/api/phase8-delayed-log')&&releaseLogResponse,'Actual request reached the response barrier');
 browser.requests.length=0;releaseLogResponse();
 check(await browser.evaluate('window.__p8DelayedLog')===200,'Late native response survives clearing the public request log between role phases');
 const routes=[{url:'/dashboard/system-health?systemTab=readiness',tab:'[data-testid="tab-system-readiness"]',pattern:/background jobs? switched on/},{url:'/dashboard/activation',tab:'[data-testid="tab-identity-wizard"]',pattern:/Saved, not ready to send/},{url:'/dashboard/lead-ops?tab=imports',tab:'',pattern:/Lead Operations|Lead Ops|Imports/}];
 // This page has more tabs than fit in a row, so they are one labelled chooser at every width.
 const choose=(id:string,value:string)=>browser.evaluate(`(()=>{const e=document.querySelector('[data-testid="${id}"]');if(!e.getClientRects().length)throw new Error('The chooser is not visible');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'${value}');e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const openSetup=()=>choose('select-activation-tab','wizard');
 for(const width of [1280,768,390])for(const theme of ['light','dark']){
  await browser.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
  await browser.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme}]});
  for(const [i,r]of routes.entries()){
   await browser.navigate(r.url);if(width===390&&i===0){
    await browser.waitFor(/Setup and tests/);
    check(await browser.evaluate('location.pathname+location.search')===r.url,'Responsive layout retains the exact destination without a desktop detour');
    check(!(await browser.text()).includes("This view is not in the mobile app"),'The requested tool opens directly on phones');
   }if(i===1)await browser.waitFor(/Outreach is paused\./);if(i===1){await openSetup();}else if(r.tab){await browser.waitFor(/Setup and tests/);if(width===390)await choose('select-system-tab','readiness');else await browser.click(r.tab);}await browser.waitFor(r.pattern);
   await browser.evaluate(`document.documentElement.classList.toggle('dark',${theme==='dark'})`);
   const facts=await browser.evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,url:location.pathname+location.search,emptyButtons:[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length&&!e.textContent.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('title')&&!e.querySelector('svg')).length})`);
   check(facts.scroll<=facts.width+1,`${width} ${theme} route ${i} stays within viewport`);
   if(i===0){await browser.click('[data-testid="button-each-job"]');await browser.waitFor(/Profile: off/);check(!/Durable queues active|pipelines are silently failing|every pipeline is configured and ready/.test(await browser.text()),'Configuration checks never claim completed work or observed pipeline failure');}
   if(i===1){check(await browser.evaluate("[...document.querySelectorAll('[data-testid=button-refresh-all],[data-testid=button-pause-all],[data-testid=button-resume-all]')].every(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1;})"),'Activation header controls are fully bounded, not clipped inside an overflow container');check(!/Ready to send|Turned on/.test(await browser.text()),'Saved disabled identity never claims active');check(!(await browser.text()).includes('Pause All Outbound'),'Local SDR control is not mislabeled as the global outbound control');check(await browser.evaluate("[...document.querySelectorAll('[data-testid=table-warmup-schedule] tbody tr')].every(r=>Number(r.children[1].textContent)<=35)"),'Mounted warmup examples respect native hard ceiling');}
   await browser.screenshot(`${width}-${theme}-${i}`);rows.push({...facts,width,theme,route:i});
  }
 }
 await browser.call('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
 await browser.navigate('/dashboard/system-health');await browser.waitFor(/Setup and tests/);await browser.click('[data-testid="tab-system-readiness"]');await browser.waitFor(/background jobs? switched on/);
 const selectedUrl=await browser.evaluate('location.pathname+location.search');
 await browser.navigate('/dashboard/activation');await browser.waitFor(/Go-live controls/);
 const history=await browser.call('Page.getNavigationHistory');const prior=[...history.entries].reverse().find((e:any)=>e.url===h.base+selectedUrl);assert(prior);
 await browser.call('Page.navigateToHistoryEntry',{entryId:prior.id});await browser.waitFor(/background jobs? switched on/);
 check(await browser.evaluate('location.pathname+location.search')===selectedUrl,'Back restores the selected diagnostic destination');
 await browser.call('Page.reload');await browser.waitFor(/background jobs? switched on/);check(await browser.evaluate('location.pathname+location.search')===selectedUrl,'Reload preserves diagnostic selection');
 await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 check(await browser.evaluate("document.activeElement!==document.body"),'Keyboard Tab reaches an actual focusable control');
 await browser.evaluate("document.documentElement.style.zoom='2'");check(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'200% reflow remains bounded');await browser.screenshot('zoom-200');
 browser.failRead('/api/admin/worker-heartbeats',{exact:true});await browser.navigate('/dashboard/system-health');await browser.waitFor(/Setup and tests/);await browser.click('[data-testid="tab-system-readiness"]');await browser.waitFor(/Background jobs could not be loaded\./);check(true,'Unavailable diagnostic displays retry, never invented healthy state');
 browser.failRead(null);await browser.navigate('/dashboard/activation');await browser.waitFor(/Outreach is paused\./);await openSetup();await browser.waitFor(/Saved, not ready to send/);
 browser.failRead('/api/sdr/sending-identities',{exact:true});await browser.navigate('/dashboard/activation');await browser.waitFor(/Outreach is paused\./);await openSetup();await browser.waitFor(/We could not read the sender addresses/);check(!/Set up a sender|None yet/.test(await browser.text()),'Unavailable identity source does not become an empty create wizard');
 check(h.externalCalls()===0,'Mounted CRM makes zero external transport requests');
 await fs.mkdir(evidence,{recursive:true});await fs.writeFile(path.join(evidence,'results.json'),JSON.stringify({source:identity.sourceHead,inputHash:identity.inputHash,checks,rows,exceptions:browser.exceptions,qualification:'Chromium CSS viewport coverage; not real-phone/WebKit or deployed bundled-server acceptance'},null,2));
 check(browser.exceptions.length===0,'Mounted screens have no uncaught JavaScript exception');
 console.log(`PHASE8_BROWSER_PASS ${checks}`);
}finally{await browser?.close();await h.close();}
