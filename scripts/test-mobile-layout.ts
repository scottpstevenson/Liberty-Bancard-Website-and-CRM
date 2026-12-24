/**
 * Phone and tablet layout, measured in a real browser against the shipped CRM stylesheets and touch-layout code.
 * Guards the defects staff reported: pages that slide sideways, tables cut off at the edge, tabs hidden off screen,
 * and dialogs whose buttons cannot be reached. No database, server or provider.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {privateStage3Browser} from './fixtures/private-stage3-browser';

const read=(path:string)=>readFile(path,'utf8');
const css=await read('client/src/styles/crm-theme.css')+await read('client/src/styles/liberty-mobile.css');
const bundle=await build({stdin:{contents:`import {createElement} from 'react';import {createRoot} from 'react-dom/client';import {useTouchLayout} from './client/src/hooks/use-touch-layout';
 function Host(){useTouchLayout(true);return null}
 createRoot(document.getElementById('host')).render(createElement(Host));`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}});

const heads=['Merchant','Status','Monthly volume','Owner','Last activity','Actions'];
const row=(name:string)=>`<tr><td>${name}</td><td>Waiting for approval</td><td>$42,000</td><td>Jordan Blake</td><td>Dec 22, 2026</td><td><button>Open</button></td></tr>`;
const table=(id:string,cells:string[],body:string)=>`<div class="wrap"><table id="${id}"><thead><tr>${cells.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const fields=Array.from({length:14},(_,i)=>`<label>Field ${i}<input></label>`).join('');
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
 *{box-sizing:border-box}body{margin:0;font:14px Arial}label{display:block;height:70px}th,td{padding:12px 16px;white-space:nowrap;text-align:left}
 .wrap{width:100%;overflow:auto}.flex{display:flex}.grid{display:grid}.fixed{position:fixed}.p-6{padding:24px}.inset-y-0{top:0;bottom:0}.overflow-y-auto{overflow-y:auto}
 [data-workspace]{position:relative;height:100vh}#liberty-main{height:100vh;overflow-y:auto;padding:12px}
</style><style>${css}</style>
<div data-workspace="true" class="crm-theme"><main id="liberty-main" data-page-width="wide">
 <div role="tablist" id="tabs" style="display:flex;overflow-x:auto">${['Integrations','Sending identities','Processor adapters','Enrichment','Workflow history','Delivery'].map((t,i)=>`<button role="tab" style="flex:none;padding:0 16px" aria-selected="${i===4}" data-state="${i===4?'active':'inactive'}">${t}</button>`).join('')}</div>
 ${table('wide',heads,row('Harborview Dental Group of South Florida Holdings LLC')+row('Palm Court Nail Studio'))}
 ${table('small',['Name','Role','Joined'],'<tr><td>Ann</td><td>Rep</td><td>May</td></tr>')}
</main></div>
<div role="dialog" id="dialog" class="crm-portal grid fixed p-6 overflow-y-auto" style="left:16px;right:16px;top:16px;max-height:calc(100dvh - 32px)"><div class="crm-dialog-header"><h2>New record</h2></div><form>${fields}</form><div class="crm-dialog-footer flex"><button id="cancel">Cancel</button><button id="save">Save changes</button></div></div>
<div role="dialog" id="sheet" class="crm-portal crm-sheet fixed inset-y-0" style="right:0;width:100%">${fields}</div>
<div data-radix-popper-content-wrapper style="position:fixed;top:280px;left:8px;--radix-popover-content-available-height:300px"><div role="dialog" id="popover" class="crm-portal" style="width:300px">${fields}</div></div>
<div id="host"></div><script>${bundle.outputFiles[0].text.replace(/<\/script/g,'<\\/script')}</script>`;

const server=createServer((_req,res)=>res.setHeader('Content-Type','text/html').end(html));
await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
try{
 browser=await privateStage3Browser(base,'',fetch,'.local/mobile-layout',{realInput:true});
 for(const [width,height] of [[360,740],[390,844],[768,1024],[1440,900]]){
  await browser.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
  await browser.navigate('/');
  await browser.evaluate('new Promise(done=>setTimeout(done,150))');
  const at=`at ${width}px`;
  const seen=await browser.evaluate(`(()=>{
   const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}};
   const main=document.getElementById('liberty-main'),wide=document.getElementById('wide'),tabs=document.getElementById('tabs'),dialog=document.getElementById('dialog');
   const cells=[...wide.tBodies[0].rows[0].cells];
   const tab=tabs.querySelector('[aria-selected=true]').getBoundingClientRect(),rail=tabs.getBoundingClientRect();
   return {sideways:main.scrollWidth-main.clientWidth,page:document.documentElement.scrollWidth-innerWidth,
    rows:wide.hasAttribute('data-phone-rows'),small:document.getElementById('small').hasAttribute('data-phone-rows'),
    kinds:cells.map(c=>c.dataset.cell),labels:cells.map(c=>c.dataset.label),
    outside:cells.filter(c=>{const r=c.getBoundingClientRect();return r.width===0||r.left<0||r.right>innerWidth}).length,
    tabVisible:tab.left>=rail.left-1&&tab.right<=rail.right+1,
    dialogScroll:dialog.scrollHeight>dialog.clientHeight+100,dialogWide:dialog.scrollWidth-dialog.clientWidth,dialog:box('dialog'),save:box('save'),cancel:box('cancel'),sheet:box('sheet'),popover:box('popover')}})()`) as any;
  assert.ok(seen.page<=0,`the page does not slide sideways ${at}`);
  if(width<1024){
   assert.equal(seen.sideways,0,`the CRM area does not slide sideways ${at}`);
   assert.equal(seen.rows,true,`a table wider than the screen becomes labelled rows ${at}`);
   assert.deepEqual(seen.labels,heads,`every column keeps its heading ${at}`);
   assert.equal(seen.kinds[0],'title');assert.equal(seen.kinds[5],'actions');
   assert.equal(seen.outside,0,`no cell is cut off or hidden ${at}`);
  }else assert.equal(seen.rows,false,'desktop tables stay as tables');
  if(width===768)assert.equal(seen.small,false,'a table that fits is left alone');
  assert.equal(seen.tabVisible,true,`the open tab is in view ${at}`);
  assert.ok(seen.dialogScroll,`the test dialog is taller than the screen ${at}`);
  assert.equal(seen.dialogWide,0,`the dialog does not scroll sideways ${at}`);
  assert.ok(seen.dialog.bottom<=height&&seen.save.bottom<=seen.dialog.bottom,`Save is on screen before any scrolling ${at}`);
  assert.ok(seen.cancel.right<=seen.save.left,`Cancel and Save do not overlap ${at}`);
  assert.equal(Math.round(seen.sheet.height),height,`a side panel uses the full height ${at}`);
  assert.ok(seen.popover.bottom<=580,`a popover stops at the space it has ${at}`);
 }
 // Turning a tablet wide enough for the desktop layout puts the table back.
 await browser.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await browser.navigate('/');await browser.evaluate('new Promise(done=>setTimeout(done,150))');
 await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await browser.evaluate('new Promise(done=>setTimeout(done,300))');
 assert.equal(await browser.evaluate(`document.querySelectorAll('[data-phone-rows],[data-cell]').length`),0,'desktop width restores normal tables');
 // A container can narrow without any change to the markup (a late font, a panel opening), also after a tablet is rotated.
 await browser.call('Emulation.setDeviceMetricsOverride',{width:768,height:1024,deviceScaleFactor:1,mobile:false});await browser.evaluate('new Promise(done=>setTimeout(done,300))');
 const smallRows=`document.getElementById('small').hasAttribute('data-phone-rows')`;
 assert.equal(await browser.evaluate(smallRows),false,'the small table fits at first');
 await browser.evaluate(`document.styleSheets[0].insertRule('.wrap{width:120px!important}',document.styleSheets[0].cssRules.length)`);await browser.evaluate('new Promise(done=>setTimeout(done,300))');
 assert.equal(await browser.evaluate(smallRows),true,'a table that stops fitting is measured again');
 console.log('PASS phone and tablet layout: no sideways slide, labelled tables, open tab in view, dialog buttons on screen at 360, 390, 768 and 1440');
}finally{await browser?.close();await new Promise<void>(done=>server.close(()=>done()))}
