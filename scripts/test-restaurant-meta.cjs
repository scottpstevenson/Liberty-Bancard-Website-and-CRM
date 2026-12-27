const assert = require('node:assert/strict');
const {JSDOM}=require('jsdom');
const build=(contents,platform='browser')=>require('esbuild').buildSync({
 stdin:{contents,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform,jsx:'automatic',
 tsconfig:'tsconfig.json',define:{'import.meta.env':JSON.stringify({VITE_META_CAPI_ENABLED:'true',VITE_FB_PIXEL_ID:'1569730127713593'})}
}).outputFiles[0].text;
const api={};
new Function('module','require',build('export * from "./server/services/meta-capi"; export * from "./scripts/meta-web-fixture"','node'))(api,require);
const {quoteTicket,createMetaEvent,fixtureLedger}=api.exports;
const metaEvent=createMetaEvent(fixtureLedger());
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
 if(p.name==='PageView')assert.deepEqual(pixel.find(a=>a[0]==='trackSingle').slice(0,3),['trackSingle','1569730127713593','PageView']);
 assert.equal(p.name==='PageView'?pixel.find(a=>a[0]==='trackSingle')[4].eventID:pixel.find(a=>a[1]===p.name)[3].eventID,p.id);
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
// The SDK inspects disablePushState as it loads. A second router effect
// for the same URL must not create another copy on either channel.
const nav=new JSDOM('<script></script>',{url:'https://libertybancard.com/payment-processing',runScripts:'outside-only'}).window;
const serverViews=[];
const insert=nav.Node.prototype.insertBefore;
let optOutAtLoad;
nav.Node.prototype.insertBefore=function(child,ref){
 if(child.src?.includes('fbevents.js'))optOutAtLoad=nav.fbq.disablePushState;
 return insert.call(this,child,ref);
};
nav.fetch=async(url,o)=>{if(url==='/api/public/meta-events')serverViews.push(JSON.parse(o.body));return {ok:true}};
nav.eval(code);
nav.t.applyVisitorMode('opt-in');
nav.document.cookie='_fbp=fb.1.1760000000000.123456';
nav.t.saveCookieConsent('custom',{necessary:true,marketing:true,analytics:false,functional:false,metaServer:true});
assert.equal(optOutAtLoad,true);
const route=()=>{nav.t.trackPageView();nav.t.trackPageView()};
route();
nav.history.pushState({},'','/free-smart-terminal');route();
nav.history.replaceState({},'','/estimate');route();
for(const action of ['back','forward']){
 const moved=new Promise(resolve=>nav.addEventListener('popstate',resolve,{once:true}));
 nav.history[action]();await moved;route();
}
for(let n=0;n<30&&serverViews.length<5;n++)await new Promise(r=>setTimeout(r,100));
nav.history.pushState({},'','/dashboard/contacts/123');route();
const browserViews=nav.fbq.queue.filter(a=>a[0]==='trackSingle'||a[0]==='track');
assert.equal(browserViews.length,5);
assert.ok(browserViews.every(a=>a[0]==='trackSingle'&&a[1]==='1569730127713593'&&a[2]==='PageView'));
assert.equal(new Set(browserViews.map(a=>a[4].eventID)).size,5);
assert.deepEqual(serverViews.map(v=>v.id).sort(),Array.from(browserViews,a=>a[4].eventID).sort());
nav.close();
console.log('PASS consent, push, replace, back, forward, repeat and private route with five paired IDs');
// React's initial route effect runs before the asynchronous permission check.
const first=new JSDOM('<script></script>',{url:'https://libertybancard.com/estimate',runScripts:'outside-only'}).window;
first.fbq=()=>{};
first.eval(code);
first.t.applyVisitorMode('opt-in');
first.t.saveCookieConsent('custom',{necessary:true,marketing:true,analytics:false,functional:false,metaServer:true});
first.t.trackConversion('estimate_request',undefined,'retry-me',ticket);
const session=first.sessionStorage.getItem('lb_meta_web_pending');
assert.ok(session.includes(ticket) && !session.includes('retry-me'));
const prefs=first.localStorage.getItem('lb_cookie_prefs');
first.close();
const rest=new JSDOM('<script></script>',{url:'https://libertybancard.com/estimate',runScripts:'outside-only'}).window;
rest.localStorage.setItem('lb_cookie_consent','custom');
rest.localStorage.setItem('lb_cookie_prefs',prefs);
rest.sessionStorage.setItem('lb_meta_web_pending',session);
const retried=[],seen=[];
rest.fbq=(...a)=>seen.push(a);
rest.fetch=async(url,o)=>{
 const body=JSON.parse(o.body);
 if(body.name==='Lead') retried.push(body.id);
 return {ok:body.name!=='Lead'||retried.length>1,status:502};
};
rest.eval(code);
rest.t.trackPageView();
assert.equal(rest.sessionStorage.getItem('lb_meta_web_pending'),session);
rest.t.applyVisitorMode('opt-in');
rest.t.trackConversion('estimate_request',undefined,'held',undefined,true);
rest.document.cookie='_fbp=fb.1.1760000000000.123456';
for (let i=0;i<70 && retried.length<2;i++) await new Promise(r=>setTimeout(r,100));
assert.deepEqual(retried,[ticket.split('.')[0],ticket.split('.')[0]]);
assert.equal(seen.filter(a=>a[1]==='Lead').length,0);
assert.equal(rest.sessionStorage.getItem('lb_meta_web_pending'),null);
rest.close();
console.log('PASS startup restoration, late cookie, HTTP retry, stable ID and held Lead');
console.log('PASS paired events, grant, automatic, legacy, blocked, withdrawal, unsafe query, missing cookie, replay and rejected tickets');
})().catch(e=>{console.error(e);process.exit(1)});
