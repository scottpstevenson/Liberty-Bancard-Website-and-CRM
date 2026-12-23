/** Normal-work captures from the real built App only. Run inside the disposable Design runner. */
import assert from 'node:assert/strict';
import path from 'node:path';
import {access,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
import {walkthroughState} from './fixtures/walkthrough-state';
import {libertyNavigation} from '../client/src/lib/liberty-navigation';
applyCertificationProviderDenyBoundary({fatal:true});
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(process.env.PR17_DESIGN_BUILD_SHA,sha,'Provide the verified source SHA of the central build; do not reuse an unidentified bundle');
const built=path.resolve(process.env.PR17_DESIGN_BUILD_DIR??'dist/public'),output='.local/pr17-design-walkthrough';await access(path.join(built,'index.html'));
const h=await stage3BHttpFixture(async app=>{
 for(const [file,name] of [['tickets-tasks','registerTicketsTasksRoutes'],['templates-settings','registerTemplatesSettingsRoutes'],['admin','registerAdminRoutes'],['contacts','registerContactsRoutes'],['merchants','registerMerchantsRoutes'],['portfolio','registerPortfolioRoutes'],['documents','registerDocumentsRoutes'],['crm-directory','registerDirectory'],['campaigns','registerCampaignsRoutes'],['search','registerSearchRoutes'],['routes-revenue','registerRevenueRoutes'],['deals','registerDealsRoutes'],['analytics','registerAnalyticsRoutes'],['partners','registerPartnersRoutes'],['intake-center','registerIntakeCenterRoutes'],['notifications','registerNotificationsRoutes'],['training','registerTrainingRoutes'],['inbox','registerInboxRoutes'],['residuals','registerResidualsRoutes'],['statement-review','registerStatementReviewRoutes'],['toolkit','registerToolkitRoutes'],['workflows','registerWorkflowsRoutes'],['prospects','registerProspectsRoutes'],['lead-ops','registerLeadOpsRoutes'],['crm-operations','registerCrmOperationsRoutes'],['operations-admin','registerOperationsAdmin']]){(await import('../server/routes/'+file))[name](app)}
 app.use('/api',(_req,res)=>res.status(501).json({message:'Unregistered isolated walkthrough reader'}));
 app.use((await import('express')).static(built));app.get(/.*/,(_req,res)=>res.sendFile('index.html',{root:built}));
},undefined,{backgroundProfile:'off'});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;const captures:any[]=[];
try{
 await h.pool.query('UPDATE users SET tour_completed_at=now()');
 await h.pool.query("INSERT INTO knowledge_base(category,title,content,is_published) VALUES('Getting Started','Synthetic staff guide','Local built-app walkthrough content.',true)");
 for(const url of ['/api/portfolio?limit=25&offset=0','/api/knowledge-base']){const r=await h.request('admin','GET',url);assert.equal(r.status,200,url+': '+JSON.stringify(r.body))}
 browser=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,output,{realInput:true});
 const nav=libertyNavigation('admin').filter(a=>process.argv.includes('--all-areas')||['Merchants','Resources'].includes(a.name));
 for(const width of [375,768,1024,1366,1440,1920]){
  await browser.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
  await browser.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  for(const area of nav){
   await browser.navigate(area.items[0].href);
   let state:{errors:string[];loading:boolean}|undefined;
   for(let n=0;n<100;n++){state=await browser.evaluate(`(${walkthroughState.toString()})(document)`);if(await browser.evaluate('!!document.querySelector("main h1")')&&!state.loading)break;await new Promise(r=>setTimeout(r,100))}
   await browser.evaluate('document.fonts.ready');await new Promise(r=>setTimeout(r,600));
   state=await browser.evaluate(`(${walkthroughState.toString()})(document)`);assert.deepEqual(state.errors,[],area.name+' '+width);assert.equal(state.loading,false,area.name+' still loading');
   assert.equal(await browser.evaluate('document.querySelectorAll("main h1").length'),1);assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true);
   await browser.screenshot('area-'+width+'-'+area.name);captures.push({area:area.name,width,path:area.items[0].href,errorFree:true});
  }
 }
 assert.deepEqual(browser.exceptions,[]);assert.equal(h.externalCalls(),0);console.log('PASS built App normal-work captures',captures.length,'zero read errors or provider calls');
}finally{try{await mkdir(output,{recursive:true});await writeFile(output+'/summary.json',JSON.stringify({sha,captures,exceptions:browser?.exceptions,externalCalls:h.externalCalls()},null,2))}finally{await browser?.close();await h.close()}}
