import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {privateStage3Browser} from '../fixtures/private-stage3-browser';
import {populatedDealOpenSelector,populatedDealVisibleExpression} from '../fixtures/populated-journey-selectors';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{app.get('/__populated_pointer',(_req,res)=>res.type('html').send(`<!doctype html><style>button{padding:16px}.phone{display:none}@media(max-width:767px){.board{display:none}.phone{display:block}}#cover{display:none;position:fixed;inset:0;background:white;z-index:99}</style><div class="board"><div data-testid="card-deal-1"><button data-testid="button-open-deal-1" onclick="document.body.dataset.opened='1'">Open deal</button></div></div><button class="phone" data-testid="mobile-open-deal-1" onclick="document.body.dataset.opened='1'">Open mobile deal</button><div id="cover">Blocking overlay</div>`));},undefined,{backgroundProfile:'off'});
let b:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
try{
 b=await privateStage3Browser(h.base,h.sessions.get('agent')!.cookie,h.originalFetch,await mkdtemp(path.join(tmpdir(),'crm-populated-pointer-')),{realInput:true});
 for(const width of [1280,768,454,390,320]){
  await b.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await b.navigate('/__populated_pointer');
  if(width===454){assert.equal(await b.evaluate(`document.querySelector('[data-testid="card-deal-1"]').getBoundingClientRect().height`),0,'The obsolete card target exists but has no pointer geometry');await assert.rejects(()=>b!.click('[data-testid="card-deal-1"]'),/real pointer target unavailable/);}
  assert.equal(await b.evaluate(populatedDealVisibleExpression(1)),true);await b.click(populatedDealOpenSelector(1));assert.equal(await b.evaluate('document.body.dataset.opened'),'1');
 }
 await b.evaluate("delete document.body.dataset.opened;document.querySelector('#cover').style.display='block'");
 await assert.rejects(()=>b!.click(populatedDealOpenSelector(1)),/real pointer target unavailable/);assert.equal(await b.evaluate('document.body.dataset.opened'),undefined);
 assert.equal(h.externalCalls(),0);console.log('PASS private Chromium selector fixture: responsive real-pointer controls work at 1280/768/454/390/320; hidden board card at 454 reproduces old failure and an overlay still blocks clicking. This is not the full built Pipeline.');
}finally{await b?.close();await h.close();}
