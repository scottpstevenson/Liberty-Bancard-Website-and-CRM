/** Real local HTTP; provider fetch is an explicit in-process fake. No DB. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {createMetaEvent} from '../server/services/meta-capi';
import { fixtureLedger } from "./meta-web-fixture";
const metaEvent = createMetaEvent(fixtureLedger());
const keys=['META_CAPI_ENABLED','VITE_FB_PIXEL_ID','META_CAPI_ACCESS_TOKEN','META_CAPI_TEST_EVENT_CODE'];
const saved=keys.map(k=>process.env[k]);const original=globalThis.fetch;
const app=express();app.use(express.json());app.post('/api/public/meta-events',metaEvent);
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
const base='http://127.0.0.1:'+((server.address() as import('node:net').AddressInfo).port);
const sent:any[]=[];
globalThis.fetch=(async(input:any,init:any)=>{
 assert.equal(String(input),'https://graph.facebook.com/v25.0/1569730127713593/events','Only the explicit fake measurement target is allowed');
 sent.push(JSON.parse(String(init.body)));return new Response(JSON.stringify({events_received:1}),{status:200});
}) as typeof fetch;
const event={name:'PageView',id:randomUUID(),path:'/payment-processing',consent:true,fbp:'fb.1.1700000000000.123'};
const post=(body:unknown=event,extra:Record<string,string>={})=>original(base+'/api/public/meta-events',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://libertybancard.com','User-Agent':'Synthetic boundary client',...extra},body:JSON.stringify(body)});
try{
 Object.assign(process.env,{META_CAPI_ENABLED:'false',VITE_FB_PIXEL_ID:'1569730127713593',META_CAPI_ACCESS_TOKEN:'synthetic-measurement-key'});delete process.env.META_CAPI_TEST_EVENT_CODE;
 assert.equal((await post()).status,503);assert.equal(sent.length,0);
 process.env.META_CAPI_ENABLED='true';
 assert.equal((await post(event,{'sec-gpc':'1'})).status,403);
 assert.equal((await post(event,{dnt:'1'})).status,403);
 assert.equal((await post({...event,consent:false})).status,403);
 assert.equal((await post(event,{Origin:'https://wrong.invalid'})).status,403);
 assert.equal((await post({...event,name:'Lead'})).status,403,'Lead requires a separate signed prior-intake receipt');
 assert.equal((await post({...event,path:'/unapproved'})).status,400);assert.equal(sent.length,0);
 assert.equal((await post({...event,email:'never-forward@example.test',phone:'never-forward'})).status,204);
 assert.equal((await post()).status,204);assert.equal(sent.length,1,'Replay does not create a second event');
 assert.equal(sent[0].data[0].event_name,'PageView');assert.equal(sent[0].data[0].user_data.email,undefined);assert.equal(sent[0].data[0].user_data.phone,undefined);
 console.log('PASS measurement-only public HTTP: disabled by default, opt-in/origin/privacy/path gates, signed-intake requirement for Lead, bounded replay and zero real providers');
}finally{
 globalThis.fetch=original;for(let i=0;i<keys.length;i++){if(saved[i]===undefined)delete process.env[keys[i]];else process.env[keys[i]]=saved[i];}
 await new Promise<void>(resolve=>server.close(()=>resolve()));
}
