const assert = require('node:assert/strict');
const {JSDOM}=require('jsdom');
const build=(contents,platform='browser')=>require('esbuild').buildSync({
 stdin:{contents,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform,jsx:'automatic',
 tsconfig:'tsconfig.json',define:{'import.meta.env':JSON.stringify({VITE_META_CAPI_ENABLED:'true',VITE_FB_PIXEL_ID:'1569730127713593'})}
}).outputFiles[0].text;
const api={};
new Function('module','require',build('export * from "./server/services/meta-capi"','node'))(api,require);
const {quoteTicket,metaEvent}=api.exports;
Object.assign(process.env,{META_CAPI_ENABLED:'true',META_CAPI_ACCESS_TOKEN:'fixture',VITE_FB_PIXEL_ID:'1569730127713593'});
const accepted={success:true,status:'accepted'};
const ticket=quoteTicket(accepted).metaLeadTicket;
assert.ok(ticket);
assert.deepEqual(quoteTicket({...accepted,status:'review_required'}),{});
const code=build('import * as t from "./client/src/lib/tracking";window.t=t;');
const events=[];
global.fetch=async(url,o)=>{events.push(JSON.parse(o.body).data[0]);return {ok:true,json:async()=>({events_received:1})}};
async function post(body,extra={}) {
 const headers={origin:'https://libertybancard.com','user-agent':'Fixture',...extra};
 return metaEvent({body,get:k=>headers[k]},{set(){},sendStatus:s=>s});
}
(async()=>{
for(const test of ['grant','automatic','legacy','blocked','withdraw','unsafe','no-cookie']){
 const w=new JSDOM('<script></script>',{url:'https://libertybancard.com/restaurant-payment-review'+(test==='unsafe'?'?token=private':''),runScripts:'outside-only'}).window;
 const pixel=[],posted=[];
 w.fbq=(...args)=>pixel.push(args);
 w.fetch=async(url,o)=>{if(url==='/api/public/meta-events')posted.push(JSON.parse(o.body));return {ok:true}};
 w.eval(code);
 w.t.applyVisitorMode(test==='automatic'?'opt-out':test==='blocked'?'blocked':'opt-in');
 if(test!=='no-cookie')w.document.cookie='_fbp=fb.1.1760000000000.123456';
 if(test!=='automatic')w.t.saveCookieConsent('custom',{necessary:true,marketing:true,analytics:false,functional:false,metaServer:test!=='legacy'});
 if(test==='withdraw') w.t.optOutOfTracking();
 w.t.trackConversion('general_inquiry_submission',undefined,'private-receipt',ticket);
 await new Promise(r=>setTimeout(r,900));
 if(test==='grant'){
 assert.equal(posted.length,2);
 for(const p of posted){
 assert.equal(pixel.find(a=>a[1]===p.name)[3].eventID,p.id);
 assert.equal(await post({...p,consent:false}),403);
 assert.equal(await post(p,{'sec-gpc':'1'}),403);
 assert.equal(await post({...p,path:'/login'}),400);
 if(p.name==='Lead')assert.equal(await post({...p,ticket:'fake'}),403);
 assert.equal(await post(p),204);assert.equal(await post(p),204);
 }
 assert.equal(events.length,2);assert.ok(events.every(e=>e.event_source_url==='https://libertybancard.com/'));assert.ok(!JSON.stringify(events).includes('private-receipt'));
 }else assert.equal(posted.length,0,test);
 w.close();
}
console.log('PASS paired events, grant, automatic, legacy, blocked, withdrawal, unsafe query, missing cookie, replay and rejected tickets');
})().catch(e=>{console.error(e);process.exit(1)});
