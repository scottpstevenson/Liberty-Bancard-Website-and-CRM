import {walkthroughExpression} from './fixtures/walkthrough-state';
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
let vite:import('vite').ViteDevServer|undefined;
let devSocketServer:import('node:http').Server|undefined;
const responsiveOnly=process.argv.includes('--responsive-contract');
const layoutOnly=process.argv.includes('--layout'),coldOnly=process.argv.includes('--cold-audience'),deliveryOnly=process.argv.includes('--delivery'),areasOnly=process.argv.includes('--areas'),detailsOnly=process.argv.includes('--details-only');
const output='generated-artifacts/crm-design-followup'+(responsiveOnly?'-responsive-contract':layoutOnly?'-layout':coldOnly?'-cold-audience':deliveryOnly?'-delivery':areasOnly?'-thirteen-areas'+(detailsOnly?'-details':''):'');
let coldDelay:'normal'|'headers'|'body'='normal';
const coldReadTrace:Array<{mode:string;headersSent:boolean;closedEarly?:boolean;elapsedMs?:number}>=[];
const h=await stage3BHttpFixture(async app=>{
 // Fault the actual registered cold-lead read, including a partially delivered JSON body.
 app.use(deliveryOnly?'/api/outreach/status':'/api/contacts/cold-leads',(req,res,next)=>{
  if(coldDelay==='normal')return next();const mode=coldDelay,started=Date.now(),row={mode,headersSent:false,closedEarly:false,elapsedMs:0};coldReadTrace.push(row);
  let timer:ReturnType<typeof setTimeout>;
  res.once('close',()=>{clearTimeout(timer);row.closedEarly=!res.writableEnded;row.elapsedMs=Date.now()-started});
  if(mode==='headers'){timer=setTimeout(next,12000);return}
  const originalJson=res.json.bind(res);res.json=((body:unknown)=>{if(res.statusCode!==200)return originalJson(body);const payload=JSON.stringify(body);res.type('json');res.write(payload.slice(0,1));row.headersSent=true;timer=setTimeout(()=>res.end(payload.slice(1)),12000);return res}) as typeof res.json;next();
 });
 for(const [file,name] of [['contacts','registerContactsRoutes'],['deals','registerDealsRoutes'],['crm-operations','registerCrmOperationsRoutes'],['search','registerSearchRoutes'],['admin','registerAdminRoutes'],['operations-admin','registerOperationsAdmin'],['tickets-tasks','registerTicketsTasksRoutes'],['notifications','registerNotificationsRoutes'],['lead-ops','registerLeadOpsRoutes'],['canonical-enrichment','registerCanonicalEnrichmentRoutes'],['sent-email','registerSentEmailRoutes'],['analytics','registerAnalyticsRoutes'],['acquisition','registerAcquisitionRoutes'],['department-report','registerDepartmentReports']]){
  const mod=await import('../server/routes/'+file);if(typeof mod[name]!=='function')throw new Error(file+': missing '+name);mod[name](app);
 }
 if(areasOnly||responsiveOnly)for(const [file,name] of [['campaigns','registerCampaignsRoutes'],['prospects','registerProspectsRoutes'],['documents','registerDocumentsRoutes'],['portfolio','registerPortfolioRoutes'],['partners','registerPartnersRoutes'],['training','registerTrainingRoutes'],['templates-settings','registerTemplatesSettingsRoutes'],['merchants','registerMerchantsRoutes'],['residuals','registerResidualsRoutes'],['crm-directory','registerDirectory'],['inbox','registerInboxRoutes']]){const mod=await import('../server/routes/'+file);mod[name](app)}
 // Every area must open on its real reader, not on an unregistered service. The sales mailbox is the shared in-memory, read-only one.
 if(areasOnly){
  for(const [file,name] of [['boarding','registerBoardingRoutes'],['live-chat','registerLiveChatRoutes'],['routes-revenue','registerRevenueRoutes'],['intake-center','registerIntakeCenterRoutes'],['statement-review','registerStatementReviewRoutes'],['workflows','registerWorkflowsRoutes'],['activation','registerActivationRoutes'],['gmail-oauth','registerGmailOAuthRoutes'],['partner-program','registerPartnerProgramRoutes'],['partner-orgs','registerPartnerOrgsRoutes'],['content','registerContentRoutes'],['integrations','registerIntegrationsRoutes'],['outreach-queue','registerOutreachQueueRoutes'],['nba','registerNbaRoutes'],['finance-review','registerFinanceReview']]){const mod=await import('../server/routes/'+file);if(typeof mod[name]!=='function')throw new Error(file+': missing '+name);mod[name](app)}
  await (await import('./qa/communications-mailbox-fixture')).registerCommunicationsMailboxFixture(app);
 }
 // The Home page counts sales appointments. Give it a connected, empty synthetic calendar instead of an unregistered service.
 if(areasOnly)(await import('../server/routes/toolkit')).registerToolkitRoutes(app,{appointments:{config:()=>({locationId:'design-fixture-calendar'}),read:async()=>({events:[]})}} as any);
 if(deliveryOnly||areasOnly)(await import('../server/routes/imports')).registerImportsRoutes(app);
 // Explicit authenticated read-only synthetic campaign fixture, never registered in the application.
 app.get('/api/content-workspace/packages/design-fixture',(req,res)=>{if(!req.isAuthenticated())return res.sendStatus(401);res.json({packageKey:'design-fixture',versionId:'design-fixture-v1',contentHash:'fixture',vertical:'Synthetic browser fixture',campaignId:999991,sequenceId:999991,campaignStatus:'draft',sequenceStatus:'paused',startedJourneys:0,activeEnrollments:0,editable:false,refusals:['Read-only fixture'],steps:[]})});
 app.get('/api/campaigns/999991/audience-preview',(req,res)=>{if(!req.isAuthenticated())return res.sendStatus(401);res.json({status:'done',previewId:1,result:{eligibleCount:2,blockedCount:1,blockReasons:{fixture_exclusion:1},queueable:2,alreadyQueued:0}})});
 app.use('/api',(_req,res)=>res.status(501).json({message:'Unregistered isolated fixture service'}));
 // Vite's default 24678 socket is shared across worktrees even with hmr:false.
 // Own a loopback ephemeral socket rather than attaching to another worker's port.
 devSocketServer=(await import('node:http')).createServer((_req,res)=>res.writeHead(404).end());
 await new Promise<void>(resolve=>devSocketServer!.listen(0,'127.0.0.1',resolve));
 const socketPort=(devSocketServer.address() as import('node:net').AddressInfo).port;
 vite=await (await import('vite')).createServer({configFile:path.resolve('vite.config.ts'),appType:'custom',cacheDir:path.resolve(output,'vite-cache'),server:{middlewareMode:true,host:'127.0.0.1',watch:null,hmr:{server:devSocketServer,host:'127.0.0.1',clientPort:socketPort}},plugins:[{name:'private-design-fixture',resolveId(id){if(id==='/src/design-fixture.tsx')return '\0design-fixture.tsx'},async load(id){if(id!=='\0design-fixture.tsx')return;const source=`
import React from 'react';import {useAuth} from '@/hooks/use-auth';import {createRoot} from 'react-dom/client';import {QueryClientProvider} from '@tanstack/react-query';import {queryClient} from '@/lib/queryClient';import {HelmetProvider} from 'react-helmet-async';import {TooltipProvider} from '@/components/ui/tooltip';import {BusinessesTab} from '@/pages/dashboard/LeadOpsCenter';import Canonical from '@/pages/dashboard/CanonicalEnrichment';import Operations from '@/pages/dashboard/OperationsReport';import {GuidedPackageWorkspace} from '@/components/communications/GuidedPackageWorkspace';import {SentPopulationReport} from '@/components/communications/SentPopulationReport';import {TechnicalDetails} from '@/components/crm/TechnicalDetails';import {WorkflowHelp} from '@/components/crm/WorkflowHelp';import {DataState} from '@/components/ui/data-state';import '@/index.css';
function AuthStamp(){const {user}=useAuth();return <output>Authenticated fixture role: {user?.role??"loading"}</output>}
const kind=location.pathname.split('/').at(-1);const component=kind==='business'?<BusinessesTab userRole="admin"/>:kind==='enrichment'?<Canonical embedded/>:kind==='operations'?<Operations/>:kind==='audience'?<GuidedPackageWorkspace packageKey="design-fixture" families={[]} canPublish={true} onClose={()=>{}}/>:kind==='delivery'?<SentPopulationReport/>:<><WorkflowHelp role="admin" openTour={()=>{}}/><TechnicalDetails text="DIAGNOSTIC_FIXTURE_CODE" testId="fixture-technical"/><DataState query={{data:[1],dataUpdatedAt:Date.now()-600000}} source="Recorded fixture snapshot" scope="Synthetic only" isEmpty={()=>false}><p>Fixture snapshot</p></DataState></>;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><HelmetProvider><TooltipProvider><main className="p-4"><AuthStamp/><button data-testid="fixture-refresh" onClick={()=>queryClient.invalidateQueries()}>Refresh fixture reads</button>{component}</main></TooltipProvider></HelmetProvider></QueryClientProvider>);`;return (await (await import("vite")).transformWithEsbuild(source,"design-fixture.tsx",{loader:"tsx",jsx:"automatic"})).code}}]});
 app.use(vite.middlewares);
 app.get(/.*/,async(req,res,next)=>{try{const html=req.path.startsWith('/__design/')?'<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/src/design-fixture.tsx"></script></html>':await readFile(path.resolve('client/index.html'),'utf8');res.type('html').send(await vite!.transformIndexHtml(req.originalUrl,html))}catch(e){next(e)}});
},undefined,{backgroundProfile:'off'});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const evidence:any[]=[];
try{
 const one=async(q:string,args:unknown[]=[]) =>(await h.pool.query(q,args)).rows[0];
 const company=await one("INSERT INTO companies(legal_name,created_by_user_id,record_class) VALUES('Design Journey Company',$1,'production') RETURNING id",[h.userId('agent')]);
 const contact=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Design','Journey','+15555550999',$1,'production') RETURNING id",[h.email('agent')]);
 await one("INSERT INTO contact_companies(company_id,contact_id,role,is_primary) VALUES($1,$2,'employee',true) RETURNING id",[company.id,contact.id]);
 const deal=await one("INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class) VALUES($1,$2,$3,'sales','New Lead','production') RETURNING id",[contact.id,company.id,h.email('agent')]);
 const longCompany=await one("INSERT INTO companies(legal_name,created_by_user_id,record_class) VALUES($1,$2,'production') RETURNING id",['Design Long Business Identity '.repeat(7),h.userId('agent')]);
 await one("INSERT INTO documents(contact_id,deal_id,type,file_name) VALUES($1,$2,'statement','Synthetic statement metadata.pdf') RETURNING id",[contact.id,deal.id]);
 await one("INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,'SYNTHETIC-DESIGN-999','assigned') RETURNING id",[contact.id,deal.id]);
 const serviceTicket=await one("INSERT INTO tickets(contact_id,subject,description,assigned_to) VALUES($1,'Synthetic service context','Browser fixture only',$2) RETURNING id",[contact.id,h.email('admin')]);
 const sequence=await one("INSERT INTO follow_up_sequences(name,status) VALUES('Synthetic paused sequence','paused') RETURNING id");
 await one("INSERT INTO sequence_enrollments(sequence_id,contact_id,deal_id,status) VALUES($1,$2,$3,'paused') RETURNING id",[sequence.id,contact.id,deal.id]);
 await h.pool.query('UPDATE users SET tour_completed_at=NOW()');
 await h.pool.query("UPDATE users SET account_state='deactivated' WHERE id=$1",[h.userId('other')]);
 const inactiveAgent=await one("INSERT INTO agents(first_name,last_name,email,status) VALUES('Design','Inactive','design-inactive@example.test','inactive') RETURNING id");
 const agent=await one("INSERT INTO agents(first_name,last_name,email,status) VALUES('Design','Profile','design-profile@example.test','active') RETURNING id");
 browser=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,output,{realInput:true});
 await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});

 // Read panels name their source and scope in the tooltip of the read time, not in the visible text.
 const readTime=(source:string)=>browser!.evaluate(`(()=>{const e=document.querySelector('[role=alert] [title^="${source}: "]');return e?e.innerText.trim():null})()`);
 if(responsiveOnly){
  const failures:any[]=[];
  const contrastScript=`(()=>{const parse=c=>{const m=c.match(/[0-9.]+/g).map(Number);return m.slice(0,3).concat(m[3]===undefined?1:m[3])};const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};const bg=el=>{for(let e=el;e;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c[3]>.95)return c}return [255,255,255,1]};const out=[],seen=new Set();for(const t of document.querySelectorAll('main h1,main h2,main label,main button,main p,main td,main th,main span')){if(![...t.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||!t.getClientRects().length)continue;const cs=getComputedStyle(t);if(cs.visibility==='hidden'||cs.opacity==='0'||t.disabled)continue;const fg=parse(cs.color),b=bg(t),ratio=(Math.max(lum(fg),lum(b))+.05)/(Math.min(lum(fg),lum(b))+.05),large=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&parseInt(cs.fontWeight)>=700),key=cs.color+'|'+b.join(',')+'|'+cs.fontSize;if(seen.has(key))continue;seen.add(key);out.push({text:t.textContent.trim().slice(0,50),ratio:Math.round(ratio*100)/100,need:large?3:4.5,pass:ratio>=(large?3:4.5),fg:cs.color,bg:b})}return out})()`;
  for(const width of [320,390,768,1023,1024,1280])for(const theme of ['light','dark']){
   await browser.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await browser.navigate('/dashboard/lead-ops?tab=prospects');await browser.waitFor(/Lead Operations Center/);await browser.waitFor(/Total matching/);
   await browser.evaluate(`document.documentElement.classList.${theme==='dark'?'add':'remove'}('dark')`);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,450))');
   const geometry=await browser.evaluate(`(()=>{const e=[...document.querySelectorAll('header button,header a,header input')].map(n=>({name:n.getAttribute('aria-label')||n.innerText,r:n.getBoundingClientRect().toJSON()})).filter(n=>n.r.width>0&&n.r.height>0);const pairs=[];for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++){const a=e[i].r,b=e[j].r;if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)pairs.push([e[i],e[j]])}return {pairs,overflow:document.documentElement.scrollWidth-innerWidth}})()`);
   const contrast=await browser.evaluate(contrastScript);assert.ok(contrast.length>5, `contrast audit measured text at ${width} ${theme}`);const failed=contrast.filter((r:any)=>!r.pass);
   evidence.push({width,theme,geometry,contrast});if(geometry.pairs.length||geometry.overflow>2||failed.length)failures.push({width,theme,geometry,contrast:failed});console.log('RESPONSIVE',width,theme,'overlaps',geometry.pairs.length,'contrast failures',failed.length);
  }
  await browser.evaluate(`document.querySelector('.liberty-create > summary').click()`);assert.equal(await browser.evaluate(`document.querySelector('.liberty-create').open && [...document.querySelectorAll('.liberty-create > div a')].some(a=>a.getBoundingClientRect().width>0)`),true,'New menu still exposes its links when opened');await browser.evaluate(`document.querySelector('.liberty-create > summary').click();localStorage.removeItem('prefer_desktop')`);
  const wanted='/dashboard/contacts/'+contact.id+'?area=overview&section=overview';await browser.call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await browser.navigate(wanted);await browser.waitFor(/Design Journey/);
  for(const width of [390,1280,320]){await browser.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await browser.evaluate('new Promise(resolve=>setTimeout(resolve,250))');assert.equal(await browser.evaluate('location.pathname+location.search'),wanted);assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=text-contact-name]")'),true);assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=mobile-destination-notice]")'),false)}
  await browser.navigate('/dashboard/contacts/'+contact.id);await browser.waitFor(/Design Journey/);assert.equal(await browser.evaluate('location.pathname'),'/dashboard/contacts/'+contact.id);assert.equal(await browser.evaluate("localStorage.getItem('prefer_desktop')"),null);
  await browser.navigate('/dashboard/reporting?tab=growth&growthView=conversion-funnel');await browser.waitFor(/Conversion Funnel/);assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll('[role="tablist"][aria-label="Sales and growth views"] [role="tab"]')].map(n=>n.textContent.trim())`),['Overview','Opportunity movement','Growth Metrics','Conversion Funnel','Win/Loss']);
  assert.equal(h.externalCalls(),0);assert.deepEqual(failures,[],JSON.stringify(failures));console.log('PASS current source App header geometry, light/dark contrast and responsive employee record continuity');
 }else if(areasOnly){
  const article=await one("INSERT INTO knowledge_base(category,title,content,is_published) VALUES('Getting Started',$1,$2,true) RETURNING id",['Reviewing a long business statement and recording a clear next action','<p>Review <strong>processing</strong> &amp; fees.</p>\n## Next action\n[Read the guide](https://example.invalid/guide)']);
  const nav=(await import('../client/src/lib/liberty-navigation')).libertyNavigation('admin');
  const press=async(key:string,code=key,vk=key==='Tab'?9:key==='Enter'?13:key==='Escape'?27:35)=>{await browser!.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:vk,...(key==='Enter'?{text:'\r'}:{})});await browser!.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk})};
  for(const width of detailsOnly?[]:[1440,375]){
   await browser.call('Emulation.setDeviceMetricsOverride',{width,height:width===375?850:1000,deviceScaleFactor:1,mobile:false});
   for(const area of nav){
    await browser.navigate(area.items[0].href);
    for(let n=0;n<100&&!await browser.evaluate(`document.querySelector('.liberty-area[data-selected=true]')?.innerText.includes(${JSON.stringify(area.name)})`);n++)await new Promise(r=>setTimeout(r,50));
    await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');
    assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true,area.name+' root overflow');
    assert.equal(await browser.evaluate('document.querySelectorAll("h1").length'),1,area.name+' one primary heading');
    assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=error-boundary-fallback]")'),false,area.name+' no render boundary');
    await browser.evaluate('document.querySelector(".liberty-skip").focus()');await press('Enter');assert.equal(await browser.evaluate('document.activeElement.id'),'liberty-main');
    const focusIssues=[];
    for(let n=0;n<12;n++){
     await press('Tab');const state=await browser.evaluate(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),dock=document.querySelector('.liberty-dock'),dr=dock?.getBoundingClientRect(),inMain=!!e.closest('main');return {tag:e.tagName,name:e.getAttribute('aria-label')||e.innerText?.trim().slice(0,80)||e.labels?.[0]?.innerText?.trim(),inMain,visible:!!(r.width&&r.height)&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth,coveredByDock:inMain&&dr?.height>0&&dr.top<innerHeight&&r.top>=dr.top,testId:e.getAttribute('data-testid')}})()`);
     if(!state.visible||state.coveredByDock)focusIssues.push(state);
    }
    assert.deepEqual(focusIssues,[],area.name+' reachable native keyboard focus at '+width);
    const unnamed=await browser.evaluate(`(()=>{const visible=e=>e.checkVisibility()&&e.getBoundingClientRect().width>0;return [...document.querySelectorAll('main button,main input,main select,main textarea')].filter(visible).filter(e=>!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.innerText?.trim()&&!e.labels?.length&&!(e.tagName==='INPUT'&&['hidden','submit','button'].includes(e.type))).map(e=>({tag:e.tagName,type:e.type,testId:e.getAttribute('data-testid'),placeholder:e.getAttribute('placeholder')}))})()`);
    assert.deepEqual(unnamed,[],area.name+" named visible controls");
    evidence.push({area:area.name,width,url:await browser.evaluate('location.pathname+location.search'),onePrimaryHeading:true,rootOverflow:false,nativeFocusSteps:12,focusIssues,unnamedControls:unnamed});
    const readState=await browser.evaluate(walkthroughExpression());assert.deepEqual(readState.errors,[],area.name+' must not be captured with a read error');assert.equal(readState.loading,false,area.name+' must finish loading before capture');
    await browser.screenshot('area-'+width+'-'+area.name);console.log('PASS area review',width,area.name);
   }
  }
  await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await browser.navigate('/dashboard/knowledge-base');await browser.waitFor(/Reviewing a long business statement/);
  assert.equal(await browser.evaluate(`document.querySelectorAll('main nav[aria-label="Related resources"]').length`),0,'no stray resource label above the page title');
  assert.equal(await browser.evaluate(`document.querySelectorAll('main nav a[href="/dashboard/knowledge-base"]').length`),0,'no duplicate Resources destination rail');
  assert.ok(!/[<>]|&amp;|\[Read/.test(await browser.evaluate(`document.querySelector('[data-testid="text-content-${article.id}"]').innerText`)),'plain article excerpt');
  await browser.evaluate(`document.querySelector('[data-testid="button-read-article-${article.id}"]').focus()`);await press('Enter');for(let n=0;n<40&&await browser.evaluate(`document.querySelector('[data-testid="button-read-article-${article.id}"]').getAttribute('aria-expanded')`)!=='true';n++)await new Promise(r=>setTimeout(r,25));assert.equal(await browser.evaluate(`document.querySelector('[data-testid="button-read-article-${article.id}"]').getAttribute('aria-expanded')`),'true');await press('Enter');
  await browser.screenshot('knowledge-keyboard-excerpt');
  await browser.navigate('/dashboard/support-hub?tab=tickets');await browser.waitFor(/Synthetic service context/);await browser.evaluate(`document.querySelector('[data-testid="button-open-ticket-${serviceTicket.id}"]').focus()`);await press('Enter');await browser.waitFor(new RegExp('Ticket #'+serviceTicket.id));assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=dialog-ticket-detail]")'),true);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');await browser.screenshot('service-native-ticket-detail');await press('Escape');

  for(const area of ['Work','Records','Inbox','Sales','Merchants']){
   const dest=nav.find(a=>a.name===area)!;await browser.navigate(dest.items[0].href);await browser.waitFor(new RegExp(area==='Sales'?'Sales Pipeline':area==='Work'?'Tasks':area==='Records'?'Contacts':area==='Inbox'?'This list is not complete yet':'Portfolio'));
   await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'k',code:'KeyK',modifiers:4});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'k',code:'KeyK',modifiers:4});
   // Header help is the same contextual guide component on all employee screens.
   await browser.evaluate('document.querySelector("[data-testid=button-tour-help]").focus()');await press('Enter');await browser.waitFor(/Workflow guides/);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');
   assert.equal(await browser.evaluate(`!![...document.querySelectorAll('[role=dialog] details')].find(d=>d.open&&/Guide owner: \\S.* Updated December 23, 2026/.test(d.innerText)&&d.innerText.includes(${JSON.stringify({Work:'Handle an inquiry',Records:'Work with a company',Inbox:'Send or log a reply',Sales:'Move an opportunity',Merchants:'Onboard a merchant'}[area as 'Work'])}))`),true,area+' contextual reviewed guide');
   await browser.screenshot('guide-'+area);await press('Escape');
  }
  browser.failRead('/api/portfolio');await browser.navigate('/dashboard/portfolio');await browser.waitFor(/Merchants could not be loaded/);assert.ok(!/Total\s+0|Critical \/ High\s+0/.test(await browser.text()));await browser.screenshot('portfolio-unavailable-summary');browser.failRead(null);
  browser.failRead('/api/finance-review');await browser.navigate('/dashboard/reporting?tab=financial&financialTab=revenue');await browser.waitFor(/Reviewed statement lines and where revenue came from/);await browser.click('[data-testid=finance-review-disclosure] > summary');await browser.waitFor(/Reviewed lines could not be loaded\. Try again before using these amounts\./);assert.equal(await browser.evaluate('document.querySelector("[data-testid=finance-review-read-details]").open'),false);await browser.screenshot('finance-permissioned-error');browser.failRead(null);
  for(const [legacy,area] of [['/dashboard/calendar','Work'],['/dashboard/cold-leads','Marketing'],['/dashboard/user-management','Settings'],['/dashboard/contacts','Records'],['/dashboard/knowledge-base','Resources']]){
   await browser.navigate(legacy);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=error-boundary-fallback]")'),false);evidence.push({legacy,area,destination:await browser.evaluate('location.pathname+location.search'),selected:await browser.evaluate('document.querySelector(".liberty-area[data-selected=true]")?.innerText.trim()')});
  }
  assert.equal(h.externalCalls(),0);assert.deepEqual(browser.exceptions,[]);evidence.push({knowledgeExcerptPlain:true,articleNativeEnter:true,contextualGuides:5,departmentApprovalNotClaimed:true,portfolioFailureNotZero:true});console.log('PASS thirteen-area content and keyboard review');
 }else if(layoutOnly){
  await browser.call('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
  await browser.navigate('/dashboard/companies/'+longCompany.id);await browser.waitFor(/Design Long Business Identity/);
  assert.equal(await browser.evaluate(`(()=>{const tabs=[...document.querySelectorAll('[data-testid=company-facets] [role=tab]')];return tabs.every((e,i)=>e.scrollWidth<=e.clientWidth+2&&(!i||e.getBoundingClientRect().left>=tabs[i-1].getBoundingClientRect().right-1))})()`),true,'facet labels neither compress nor overlap');
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true);await browser.screenshot('phone-readable-facets');
  await browser.click('[data-testid=company-facet-service]');await browser.waitFor(/No tickets you can open are linked to this company/);
  await browser.navigate('/dashboard/companies/'+company.id);await browser.waitFor(/Monthly volume/);await browser.click('[data-testid=company-facet-documents]');await browser.waitFor(/1 document/);await browser.click('[data-testid^=company-related-document-]');await browser.waitFor(/Open contact/);
  await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');
  assert.deepEqual(await browser.evaluate('(()=>{const r=document.querySelector("[role=dialog]").getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height)}})()'),{width:430,height:900});await browser.screenshot('phone-full-width-drawer');
  for(let n=0;n<12;n++){await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});assert.equal(await browser.evaluate('!!document.activeElement.closest("[role=dialog]")'),true)}
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');assert.equal(await browser.evaluate('document.activeElement.matches("[data-testid^=company-related-document-]")'),true);
  await browser.navigate('/dashboard/admin-hub?area=users-access&tab=agents');await browser.waitFor(/Active agents/);await browser.click('[data-testid=button-add-agent]');await browser.waitFor(/Commission, territory and contact details/);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');assert.equal(await browser.evaluate('Math.round(document.querySelector("[role=dialog]").getBoundingClientRect().width)'),430);await browser.screenshot('agent-full-width-phone');
  await browser.click('[role=dialog] .crm-detail-footer button[type=button]');await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');assert.equal(await browser.evaluate('document.activeElement.matches("[data-testid=button-add-agent]")'),true);
  await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await browser.navigate('/__design/disclosure');await browser.waitFor(/Authenticated fixture role: admin/);await browser.click('[data-testid=button-tour-help]');await browser.waitFor(/Workflow guides/);await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');await browser.screenshot('workflow-guides-settled');
  assert.equal(await browser.evaluate('document.querySelectorAll("[role=dialog] details").length'),5);await browser.click('[role=dialog] details:nth-child(2) summary');assert.deepEqual(await browser.evaluate(`(()=>{const d=document.querySelector('[role=dialog] details:nth-child(2)');return {open:d.open,title:d.querySelector('summary').innerText.trim(),maintained:/Guide owner: \\S.* Version \\d+ .*Updated December 23, 2026/.test(d.innerText)}})()`),{open:true,title:'Work with a company',maintained:true});await browser.screenshot('workflow-guide-company');
  evidence.push({phoneWidth:430,drawerHeight:900,readableNonoverlappingTabs:true,offscreenFacetReachable:true,nativeTabsContained:12,escapeFocusReturned:true,agentPhoneWidth:430,agentFooterCancelReachable:true,agentFocusReturned:true,guidesVisuallySettled:5});assert.equal(h.externalCalls(),0);assert.deepEqual(browser.exceptions,[]);console.log('PASS focused phone layout: nonoverlapping facet labels, full viewport drawers, native keyboard containment and focus return');
 }else if(coldOnly||deliveryOnly){
  if(coldOnly)await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class,lead_source,created_at) VALUES('Cold','Synthetic audience','+15555550777',$1,'production','manual',NOW()-INTERVAL '90 days')",[h.email('agent')]);
  const target='/dashboard/outbound-center?tab='+(deliveryOnly?'command':'prospects'),readPath=deliveryOnly?'/api/outreach/status':'/api/contacts/cold-leads',source=deliveryOnly?'Delivery pipeline':'Cold-lead audience',ready=deliveryOnly?/Where to manage the pipeline/:/Cold Synthetic audience/;
  await browser.navigate(target);await browser.waitFor(ready);
  for(const mode of ['headers','body'] as const){
   coldDelay=mode;const started=Date.now(),requestStart=browser.requests.length;await browser.navigate(target);await browser.waitFor(/Failed to load data/);
   const elapsed=Date.now()-started;assert.equal(await readTime(source),'Not loaded yet',source+' failure names its own source and claims no successful read');const minimum=deliveryOnly?7500:9000;assert.ok(elapsed>=minimum&&elapsed<16000,`${source} ${mode} navigation-to-failure ${elapsed}ms; minimum ${minimum}ms`);if(coldOnly)assert.equal(await browser.evaluate('document.querySelector("[data-testid=text-cold-leads-total]").innerText'),'Unavailable');else assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=card-total-entities]")'),false);
   const currentRead=()=>browser!.requests.slice(requestStart).find(r=>r.url.startsWith(readPath+'?')||r.url===readPath);
   for(let n=0;n<40&&!currentRead()?.failed;n++)await new Promise(r=>setTimeout(r,25));
   assert.equal(currentRead()?.failed,'net::ERR_ABORTED','native fetch/body read is aborted, not just hidden behind a watchdog');if(mode==='body')assert.equal(currentRead()?.status,200,'headers arrived before the JSON body stalled');assert.equal(coldReadTrace.at(-1)?.headersSent,mode==='body');await browser.screenshot('cold-'+mode+'-timeout');
   coldDelay='normal';await browser.click('[data-testid=datastate-retry]');await browser.waitFor(ready);if(coldOnly)assert.equal(await browser.evaluate('document.querySelector("[data-testid=text-cold-leads-total]").innerText'),'1');
   evidence.push({panel:source,phase:mode,elapsedMs:elapsed,realRegisteredHandler:true,bodyStarted:mode==='body',browserFetchAborted:true,serverCancellationAsserted:false,retryReturnedExactTotal:coldOnly?1:null});
  }
  assert.equal(h.externalCalls(),0);assert.deepEqual(browser.exceptions,[]);assert.ok(browser.requests.every(r=>r.method==='GET'||r.method==='POST'&&r.url==='/api/contacts/confirmation-status/batch'));console.log('PASS actual '+source+': pre-header and partial JSON body timeouts abort the browser read and recover the registered response');
 }else{
 await browser.navigate('/dashboard/contacts-leads?tab=companies&companyQuery=Design');
 await browser.waitFor(/Design Journey Company/);
 await browser.screenshot('directory-desktop');
 const companyLink=`a[href="/dashboard/companies/${company.id}"]`;
 const snapshot=async()=>one("SELECT edit_version,(SELECT count(*)::int FROM audit_logs WHERE entity_type='company' AND entity_id=$1 AND action='company_updated') audits FROM companies WHERE id=$1",[company.id]);
 const journey=async(label:string,origin:string,enter:()=>Promise<unknown>)=>{
  await browser!.navigate(origin);await enter();await browser!.waitFor(/Edit details/);
  assert.equal(await browser!.evaluate('location.pathname'),'/dashboard/companies/'+company.id);
  await browser!.click('[data-testid=company-facet-contacts]');await browser!.waitFor(/1 contact/);
  const before=await snapshot();
  await browser!.click('[data-testid=edit-company-details]');await browser!.waitFor(/Edit company details/);
  await browser!.set('#company-edit-dba','Discarded draft '+label);browser!.acceptDialogs(false);
  await browser!.click('[data-testid=cancel-company-details]');
  assert.equal(await browser!.evaluate('!!document.querySelector("#company-edit-dba")'),true,'declined discard keeps editor');
  browser!.acceptDialogs(true);await browser!.click('[data-testid=cancel-company-details]');
  assert.deepEqual(await snapshot(),before,'Cancel never writes');
  await browser!.click('[data-testid=edit-company-details]');
  await browser!.set('#company-edit-dba','Saved '+label);
  if(label==='directory'){
   await browser!.set('#company-edit-legalName','');await browser!.waitFor(/Legal business name is required/);
   assert.equal(await browser!.evaluate('document.querySelector("#company-edit-legalName").getAttribute("aria-invalid")'),'true');
   await browser!.screenshot('company-validation');
   await browser!.set('#company-edit-legalName','Design Journey Company');
  }
  await browser!.click('[data-testid=save-company-details]');await browser!.waitFor(/Company details saved/);
  const after=await snapshot();assert.equal(after.edit_version,before.edit_version+1);assert.equal(after.audits,before.audits+1);
  assert.match(await browser!.evaluate('document.querySelector("[data-testid=company-save-status]").getAttribute("role")'),/status/);
  await browser!.click('[data-testid=btn-back-company]');
  assert.equal(await browser!.evaluate('location.pathname+location.search'),origin,'filtered source restored after facet navigation');
  evidence.push({label,origin,companyId:company.id,cancelUnchanged:true,versionIncrement:1,auditIncrement:1,restored:true});console.log('PASS journey',label);
 };
 await journey('directory','/dashboard/contacts-leads?tab=companies&companyQuery=Design',async()=>{await browser!.waitFor(/Design Journey Company/);await browser!.click(companyLink)});
 for(const [label,origin] of [['work-search','/dashboard/tasks-appointments?tab=tasks&taskState=open&taskOwner=mine'],['sales-search','/dashboard/pipeline?view=list&pipeline=sales&stage=New+Lead']]){
  await journey(label,origin,async()=>{await browser!.waitFor(/Work|Pipeline/);await browser!.set('[data-testid=input-universal-search]','Design Journey Company');await browser!.waitFor(/Design Journey Company/);await browser!.click(`[data-testid=search-result-company-${company.id}]`)});
 }
 await journey('contact-relationship',`/dashboard/contacts/${contact.id}?area=overview&section=overview`,async()=>{await browser!.waitFor(/Design Journey Company/);await browser!.click('[data-testid^=link-company-detail-]')});
 await journey('opportunity-handoff','/dashboard/pipeline?view=list&pipeline=sales',async()=>{await browser!.waitFor(/Design Journey/);await browser!.click(`[data-testid=list-row-deal-${deal.id}]`);await browser!.waitFor(/Contact and company/);await browser!.waitFor(/Design Journey Company/);await browser!.click('[data-testid=dialog-deal-detail] [data-testid=text-detail-company]')});
 await browser.navigate('/dashboard/companies/'+company.id);
 await browser.waitFor(/Monthly volume/);
 for(const facet of ['activity','contacts','opportunities','marketing','documents','accounts','service']){
  await browser.click('[data-testid=company-facet-'+facet+']');for(let n=0;n<100&&!await browser.evaluate('!!document.querySelector("[data-testid^=company-related-]")');n++)await new Promise(resolve=>setTimeout(resolve,50));
  // Contacts, deals, tickets and merchant accounts open their own page; the rest show what is recorded.
  if(['contacts','opportunities','accounts','service'].includes(facet)){assert.match(String(await browser.evaluate('document.querySelector("[data-testid^=company-related-]").getAttribute("href")')),/^\/dashboard\/(contacts|pipeline|boarding|support-hub)/,facet+' row opens its record');await browser.screenshot('facet-'+facet);continue}
  await browser.click('[data-testid^=company-related-]');for(let n=0;n<100&&!await browser.evaluate('!!document.querySelector("[role=dialog]")');n++)await new Promise(resolve=>setTimeout(resolve,50));assert.equal(await browser.evaluate('document.querySelector("[role=dialog]").getAttribute("aria-modal")'),'true');await browser.evaluate('new Promise(resolve=>setTimeout(resolve,600))');await browser.screenshot('facet-'+facet);await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 }
 evidence.push({companyFacets:8,relatedRecordDrawers:3,relatedRecordLinks:4,metadataOnlyDocumentsAndAccounts:true});await browser.click('[data-testid=company-facet-overview]');
 await browser.click('[data-testid=company-relationship-drawer]');await browser.waitFor(/Only links a person has checked/);
 await browser.screenshot('company-relationship-drawer');
 await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await browser.call('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await browser.click('[data-testid=edit-company-details]');await browser.waitFor(/Edit company details/);
 await browser.set('#company-edit-legalName','A very long legal business name '.repeat(7));
 for(let n=0;n<20;n++){await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});assert.equal(await browser.evaluate('!!document.activeElement.closest("[role=dialog]")'),true)}
 assert.equal(await browser.evaluate('document.querySelector("[role=dialog]").scrollWidth<=document.querySelector("[role=dialog]").clientWidth+2'),true);
 await browser.screenshot('company-long-label-phone');browser.acceptDialogs(true);await browser.click('[data-testid=cancel-company-details]');
 await browser.navigate('/dashboard/companies/'+longCompany.id);await browser.waitFor(/Design Long Business Identity/);assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true);await browser.screenshot('company-long-identity-phone');
 await browser.call('Emulation.setDeviceMetricsOverride',{width:640,height:400,deviceScaleFactor:2,mobile:false});await browser.click('[data-testid=edit-company-details]');await browser.waitFor(/Edit company details/);assert.equal(await browser.evaluate('document.querySelector("[role=dialog]").scrollWidth<=document.querySelector("[role=dialog]").clientWidth+2'),true);await browser.screenshot('company-landscape-editor');await browser.click('[data-testid=cancel-company-details]');
 evidence.push({ac12:'long field content, required field alert, status live region, twenty native Tab events contained at 430px; discard preserves saved data'});
 await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 for(const [name,url,read,source] of [['business','/__design/business','/api/lead-ops/businesses','Business inventory'],['enrichment','/__design/enrichment?view=health','/api/canonical-enrichment/status','Enrichment status'],['audience','/__design/audience?campaignStep=Audience','/api/campaigns/999991/audience-preview','Audience preview'],['delivery','/__design/delivery','/api/inbox/sent-email','Delivery receipts']]){
  browser.failRead(read);await browser.navigate(url);await browser.waitFor(/Failed to load data|Taking longer than expected/);
  assert.equal(await readTime(source),'Not loaded yet',name+' failure names its own source and claims no successful read');assert.ok(!/No businesses match|No businesses yet|No sent receipts|No emails were sent|0 canonical businesses/.test(await browser.text()),'failure never implies zero or empty');
  await browser.screenshot(name+'-unavailable');browser.failRead(null);
  await browser.click('[data-testid=datastate-retry]');
  await browser.waitFor(/Updated \w{3} \d/);
  browser.failRead(read);await browser.click('[data-testid=fixture-refresh]');await browser.waitFor(/Previously loaded .* snapshot exists/);assert.match(String(await readTime(source)),/^Updated .* ET$/,name+' keeps the time of its last good read');await browser.screenshot(name+'-stale');browser.failRead(null);
  const started=Date.now();browser.delayRead(read,12000);await browser.navigate(url);await browser.waitFor(/Taking longer than expected|Failed to load data/);assert.ok(Date.now()-started>=9000&&Date.now()-started<16000,"authorized read must reach its ten-second bound");assert.ok(!/No businesses match|No businesses yet|No sent receipts|No emails were sent/.test(await browser.text()));browser.delayRead(null,0);await browser.screenshot(name+'-timeout');
  evidence.push({boundedReadMilliseconds:Date.now()-started,staleFailureLabeled:true,statePanel:name,actualComponent:true,fault503:true,sourceScopeLastSuccess:true,retry:true});console.log('PASS source states',name);
 }
 {
  // The operations report hides older figures when a refresh fails, because the viewer may have lost access.
  const read='/api/reporting/operations',shown=()=>browser!.evaluate('!!document.querySelector("[data-testid=operations-report]")');
  const until=async(check:()=>Promise<boolean>,limit:number,message:string)=>{const from=Date.now();while(!await check()){assert.ok(Date.now()-from<limit,message);await new Promise(resolve=>setTimeout(resolve,100))}};
  browser.failRead(read);await browser.navigate('/__design/operations');await browser.waitFor(/Operations report unavailable/);assert.match(await browser.text(),/could not be confirmed, so nothing is shown/);assert.equal(await shown(),false,'failure never implies zero or empty');
  await browser.screenshot('operations-unavailable');browser.failRead(null);await browser.click('[data-testid=button-retry-operations]');await until(shown,12000,'retry loads the operations report');
  browser.failRead(read);await browser.click('[data-testid=fixture-refresh]');await browser.waitFor(/Operations report unavailable/);assert.equal(await shown(),false,'a failed refresh leaves no older figures or exports');await browser.screenshot('operations-stale');browser.failRead(null);
  const started=Date.now();browser.delayRead(read,24000);await browser.navigate('/__design/operations');await browser.waitFor(/Loading the operations report/);await until(async()=>/Operations report unavailable/.test(await browser!.text()),28000,'the operations report stops waiting');assert.ok(Date.now()-started>=19000&&Date.now()-started<27000,'this slow report is given its twenty seconds, then says it failed');assert.equal(await shown(),false);browser.delayRead(null,0);await browser.screenshot('operations-timeout');
  evidence.push({boundedReadMilliseconds:Date.now()-started,statePanel:'operations',actualComponent:true,fault503:true,olderFiguresHidden:true,retry:true});console.log('PASS source states operations');
 }
 // Each account view is its own server read, so wait for its rows instead of reading the page at once.
 const appears=async(selector:string)=>{for(let n=0;n<120;n++){if(await browser!.evaluate(`!!document.querySelector(${JSON.stringify(selector)})`))return;await new Promise(resolve=>setTimeout(resolve,100))}assert.fail(selector+' never appeared')};
 await browser.navigate('/dashboard/admin-hub?area=users-access&tab=users');await browser.waitFor(/Active accounts/);
 assert.equal(await browser.evaluate(`document.querySelector('select[aria-label="User account status"]').value`),'active');
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="User account status"]');e.value='test';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await browser.waitFor(/stage3b-/);
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="User account status"]');e.value='retired';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await appears(`[data-testid="row-user-${h.userId('other')}"]`);
 assert.equal(await browser.evaluate(`!!document.querySelector('[data-testid="row-user-${h.userId('agent')}"]')`),false);
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="User account status"]');e.value='test';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await appears(`[data-testid="edit-user-${h.userId('agent')}"]`);await browser.click(`[data-testid="edit-user-${h.userId('agent')}"]`);await browser.waitFor(/Edit account details/);
 await browser.set('[role=dialog] input[name=firstName]','Unsaved synthetic account');browser.acceptDialogs(false);
 await browser.click('[role=dialog] > .crm-dialog-close > button');assert.equal(await browser.evaluate('!!document.querySelector("[role=dialog]")'),true);
 browser.acceptDialogs(true);await browser.click('[role=dialog] > .crm-dialog-close > button');
 await browser.navigate('/dashboard/admin-hub?area=users-access&tab=agents');await browser.waitFor(/Active agents/);
 assert.equal(await browser.evaluate(`document.querySelector('select[aria-label="Agent profile status"]').value`),'active');
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="Agent profile status"]');e.value='test';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await browser.waitFor(/Design Profile/);
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="Agent profile status"]');e.value='archived';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await browser.waitFor(/Design Inactive/);assert.equal(await browser.evaluate(`!!document.querySelector('[data-testid="row-agent-${agent.id}"]')`),false);
 await browser.evaluate(`(()=>{const e=document.querySelector('select[aria-label="Agent profile status"]');e.value='test';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
await browser.call('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:false});
 await browser.click('[data-testid=button-add-agent]');await browser.waitFor(/Commission, territory and contact details/);await browser.set('[data-testid=input-first-name]','Unsaved synthetic profile');
 await browser.screenshot('agent-editor-phone');browser.acceptDialogs(false);await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});assert.equal(await browser.evaluate('!!document.querySelector("[role=dialog]")'),true);browser.acceptDialogs(true);await browser.click('[role=dialog] > .crm-dialog-close > button');
 evidence.push({staff:'User and Agent active default, explicit test view, retained dirty profile/account drawer on declined discard; agent phone drawer',lifecycleWrites:0});console.log('PASS staff drawers');
 await browser.navigate('/__design/disclosure');await browser.waitFor(/Previously loaded information/);await appears('[data-testid=fixture-technical]');assert.equal(await browser.evaluate('document.querySelector("[data-testid=fixture-technical] summary").textContent'),'Details');
 assert.equal(await browser.evaluate('document.querySelector("[data-testid=fixture-technical]").open'),false);assert.equal(await browser.evaluate('document.querySelector("[data-testid=fixture-technical] pre").checkVisibility()'),false);
 await browser.click('[data-testid=fixture-technical] summary');await browser.waitFor(/DIAGNOSTIC_FIXTURE_CODE/);await browser.screenshot('management-disclosure');
 await browser.click('[data-testid=button-tour-help]');await browser.waitFor(/Workflow guides/);
 for(const title of ['Handle an inquiry','Work with a company','Send or log a reply','Move an opportunity','Onboard a merchant'])assert.ok((await browser.text()).includes(title));
 await browser.screenshot('workflow-guides');evidence.push({guides:5,staffApproval:'pending',staffTiming:'not performed',staleSnapshotLabel:true});
 await mkdir(output,{recursive:true});
 await writeFile(output+'/result.json',JSON.stringify({evidence,exceptions:browser.exceptions,externalCalls:h.externalCalls()},null,2));
 await browser.call('Storage.clearCookies');
 for(const entry of h.sessions.get('agent')!.cookie.split('; ')){const i=entry.indexOf('=');await browser.call('Storage.setCookies',{cookies:[{name:entry.slice(0,i),value:entry.slice(i+1),url:h.base}]})}
 await browser.navigate('/__design/disclosure');
 await browser.waitFor(/Authenticated fixture role: agent/);
 assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=fixture-technical]")'),false);evidence.push({technicalDisclosure:'collapsed for management, absent for agent',externalEffects:0});
 // Existing confirmation-status batch is a bounded read expressed as POST (contacts.ts); exclude only that exact read.
 const writes=browser.requests.filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method)&&!(r.method==='POST'&&r.url==='/api/contacts/confirmation-status/batch'));assert.equal(writes.length,5,JSON.stringify(writes));assert.ok(writes.every(r=>r.method==='PUT'&&r.url==='/api/companies/'+company.id));assert.deepEqual(browser.exceptions,[]);
 assert.equal(h.externalCalls(),0);console.log('PASS browser follow-up: five canonical company journeys, five read panels, bounded timeout, staff drawers, guides and role-gated disclosure');

 }
}finally{
 try{await mkdir(output,{recursive:true});await writeFile(output+"/trace.json",JSON.stringify({evidence,coldReadTrace,requests:browser?.requests,exceptions:browser?.exceptions,externalCalls:h.externalCalls()},null,2))}
 finally{await Promise.allSettled([browser?.close(),vite?.close(),new Promise<void>(resolve=>devSocketServer?devSocketServer.close(()=>resolve()):resolve()),h.close()]);await rm(path.resolve(output,"vite-cache"),{recursive:true,force:true})}
}
