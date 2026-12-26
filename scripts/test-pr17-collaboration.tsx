/** Mounted shared impact controls with synthetic HTTP; real authorities are tested separately. */
import assert from 'node:assert/strict';import React,{act} from 'react';
const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard/contacts',pretendToBeVisual:true});
for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent','requestAnimationFrame','cancelAnimationFrame'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;
(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');const {default:SharedWork}=await import('../client/src/components/crm/Collaboration');
const user={id:'bulk-ui-admin',email:'bulk-ui-admin@example.test',role:'admin',authEpoch:1,accountVersion:1,accountState:'active'};await transitionProtectedActor(user as any);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
const root=createRoot(document.getElementById('root')!),wrap=(content:React.ReactNode)=><QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,35))});let checks=0;const eq=(a:unknown,b:unknown,m:string)=>{assert.deepEqual(a,b,m);checks++},ok=(v:unknown,m:string)=>{assert.ok(v,m);checks++};
const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent===label)!;
async function click(label:string){assert.ok(button(label),'Button '+label);await act(async()=>button(label).click());await flush()}
async function change(selector:string,value:string){await act(async()=>{const e=document.querySelector(selector) as HTMLInputElement;assert.ok(e,selector);const cls=e.tagName==='SELECT'?window.HTMLSelectElement:e.tagName==='TEXTAREA'?window.HTMLTextAreaElement:window.HTMLInputElement;Object.getOwnPropertyDescriptor(cls.prototype,'value')!.set!.call(e,value);e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))});await flush()}

let reads=0,release:(()=>void)|undefined;const now=new Date().toISOString();
(globalThis as any).fetch=async(raw:string,init:any)=>{if(init?.method==='POST')return Response.json({ok:true});reads++;if(reads>1)await new Promise<void>(r=>{release=r});return Response.json({rows:[{id:1,kind:'company',label:'Shared fixture company',owner:'Named Owner',member:'Named Member',grantedAt:now,expiresAt:now,tasks:[{id:2,task:'Retained focused task',createdAt:now,acceptedAt:reads>1?now:null,completedAt:null,declinedAt:null}]}]})};
await act(async()=>root.render(wrap(<SharedWork/>)));await flush();await flush();
const accept=button('Accept task');accept.focus();await click('Accept task');
ok(document.body.textContent?.includes('Retained focused task'),'Shared list remains visible while action refresh is pending');
ok(document.activeElement===accept,'Action focus survives pending refetch');
await act(async()=>{release?.()});await flush();await flush();ok(document.body.textContent?.includes('Complete task'),'Fresh result updates the existing task');
ok(document.activeElement?.textContent?.includes('Complete task'),'Focus returns to the matching task action');
await act(async()=>root.unmount());queryClient.clear();dom.window.close();console.log(`PASS ${checks} collaboration continuity checks`);
