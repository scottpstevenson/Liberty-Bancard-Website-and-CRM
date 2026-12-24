/** Mounted shared impact controls with synthetic HTTP; real authorities are tested separately. */
import assert from 'node:assert/strict';import React,{act} from 'react';
const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard/contacts',pretendToBeVisual:true});
for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;
(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');const {AgentStatusDialog}=await import('../client/src/components/crm/AgentProfileDeactivation');
const user={id:'bulk-ui-admin',email:'bulk-ui-admin@example.test',role:'admin',authEpoch:1,accountVersion:1,accountState:'active'};await transitionProtectedActor(user as any);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
const root=createRoot(document.getElementById('root')!),wrap=(content:React.ReactNode)=><QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,35))});let checks=0;const eq=(a:unknown,b:unknown,m:string)=>{assert.deepEqual(a,b,m);checks++},ok=(v:unknown,m:string)=>{assert.ok(v,m);checks++};
const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent===label)!;
async function click(label:string){assert.ok(button(label),'Button '+label);await act(async()=>button(label).click());await flush()}
async function change(selector:string,value:string){await act(async()=>{const e=document.querySelector(selector) as HTMLInputElement;assert.ok(e,selector);const cls=e.tagName==='SELECT'?window.HTMLSelectElement:e.tagName==='TEXTAREA'?window.HTMLTextAreaElement:window.HTMLInputElement;Object.getOwnPropertyDescriptor(cls.prototype,'value')!.set!.call(e,value);e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))});await flush()}

const requests:any[]=[],impact={name:'Named Rep',login:{name:'Named Login',email:'named@example.test',active:true},manager:'Named Manager',contacts:3,deals:1,tasks:0,merchants:2,unpaid_payouts:0,reason:''};
(globalThis as any).fetch=async(raw:string,init:any)=>{if(!init?.method||init.method==='GET')return Response.json(impact);requests.push({url:String(raw),method:init.method,body:JSON.parse(init.body)});return requests.length===1?Response.json({message:'Another user changed this agent. Reload and review the latest values.'},{status:409}):Response.json({status:'inactive'})};
const done:string[]=[],version='2026-12-23T12:00:00.000Z';
const show=(status:string)=>act(async()=>root.render(wrap(<AgentStatusDialog key={status} id={8} name="Named Rep" status={status} expectedUpdatedAt={version} onClose={()=>done.push('closed')} onDone={message=>done.push(message)}/>)));
await show('active');await flush();const text=()=>document.body.textContent??'';
ok(text().includes('Archive Named Rep?'),'Review names exact rep');ok(text().includes('Archiving does not turn off their login or move their work'),'Profile and login distinction explicit');
ok(text().includes('Named Login (on)')&&text().includes('Named Manager')&&text().includes('3 contacts, 1 opportunity'),'Impact shows people by name and what they hold');
eq(done,[],'Opening the review does not close it');
await click('Archive agent');eq(requests[0].method,'PATCH','Archiving uses retained profile authority');eq(requests[0].body,{status:'inactive',expectedUpdatedAt:version},'Archiving retains expected version and changes only status');
ok(text().includes('Another user changed this agent'),'A refused change stays open with the reason');eq(done,[],'A refused change is not reported as done');
await click('Archive agent');eq(done,['Named Rep was archived'],'The confirmed change is reported once');
await show('inactive');await flush();ok(text().includes('Restore Named Rep?'),'An archived rep is offered Restore');await click('Restore agent');eq(requests[2].body,{status:'active',expectedUpdatedAt:version},'Restore changes only status');
await act(async()=>root.unmount());queryClient.clear();dom.window.close();console.log(`PASS ${checks} rep archive and restore UI checks`);
