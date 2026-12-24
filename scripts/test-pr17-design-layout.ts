/** Focused browser geometry of actual CRM CSS; not normal-work App evidence. No captures. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
const css=await readFile('client/src/styles/crm-theme.css','utf8');
const switchOnly=process.argv.includes('--switch');
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}button{font:14px Arial}.frame{margin-left:276px;padding:24px}.crm-pipeline-header-actions{display:flex;align-items:center;gap:8px}.scope{flex:0 1 500px;width:500px}.h-6{height:24px}.w-11{width:44px}.rounded-full{border-radius:9999px}.h-4{height:16px}.w-4{width:16px}[role=switch]{background:#123;border:2px solid transparent}[role=checkbox]{border:1px solid #123}${css}</style><main class="crm-theme crm-page frame"><div class="crm-pipeline-header-actions"><button aria-label="Workflow help">?</button><button style="white-space:nowrap">Review bulk changes</button><p class="scope">Production records in the current authorized scope. Test and unreviewed records are excluded.</p></div><div style="margin-top:30px"><button role="switch" class="h-6 w-11 rounded-full" aria-checked="false"><span></span></button><button role="checkbox" class="h-4 w-4" aria-checked="false"></button><button aria-label="Icon button">+</button></div></main>`;
const server=createServer((_req,res)=>res.setHeader('Content-Type','text/html').end(html));await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+(server.address() as any).port;let b:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
try{
 b=await privateStage3Browser(base,'',fetch,'.local/pr17-css-layout',{realInput:true});
 for(const width of [768,1024,1366,1440,1920]){
  await b.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});await b.navigate('/');
  if(switchOnly){
   const sizes=await b.evaluate(`(()=>{const s=document.querySelector('[role=switch]'),c=document.querySelector('[role=checkbox]'),i=document.querySelector('[aria-label="Icon button"]'),r=s.getBoundingClientRect();return {switchHeight:r.height,switchWidth:r.width,switchHitInset:getComputedStyle(s,'::after').top,checkbox:c.getBoundingClientRect().width,checkboxBox:getComputedStyle(c,'::before').width,icon:i.getBoundingClientRect().height}})()`);
   assert.equal(sizes.switchHeight,24,'switch visual must be a pill, not a 44px circle');assert.equal(sizes.switchWidth,44);assert.equal(sizes.switchHitInset,'-10px','switch hit region extends to 44px');assert.equal(sizes.checkbox,44);assert.equal(sizes.checkboxBox,'16px');assert.ok(sizes.icon>=44);
  }else{
   assert.equal(await b.evaluate("getComputedStyle(document.querySelector('.crm-pipeline-header-actions')).flexWrap"),'wrap','Pipeline help, bulk action and scope must be allowed to wrap');
   const fit=await b.evaluate(`(()=>{const p=document.querySelector('.crm-pipeline-header-actions'),pr=p.getBoundingClientRect(),r=[...p.children].map(e=>e.getBoundingClientRect());return r.every(x=>x.left>=pr.left-1&&x.right<=pr.right+1)&&r.every((a,i)=>r.every((b,j)=>i===j||Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1))})()`);assert.equal(fit,true,'Pipeline header actions must fit without overlap at '+width);
  }
 }
 console.log('PASS native browser CRM CSS',switchOnly?'switch pill, 44px hit areas, checkbox and icon dimensions':'Pipeline header containment and non-overlap','at 768, 1024, 1366, 1440 and 1920');
}finally{await b?.close();await new Promise<void>(r=>server.close(()=>r()))}
