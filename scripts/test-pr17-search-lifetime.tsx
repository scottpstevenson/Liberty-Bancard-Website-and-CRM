import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<div id="root"></div><button id="outside">Outside</button>',{url:'http://localhost/dashboard',pretendToBeVisual:true});
for(const name of ['location','history','window','document','navigator','HTMLElement','HTMLInputElement','Element','Node','Event','MouseEvent','KeyboardEvent','MutationObserver','localStorage'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
Object.assign(globalThis,{addEventListener:dom.window.addEventListener.bind(dom.window),removeEventListener:dom.window.removeEventListener.bind(dom.window),React,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=await import('react-dom/client');
const {QueryClientProvider}=await import('@tanstack/react-query');
const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');
const {default:UniversalSearch}=await import('../client/src/components/UniversalSearch');
const actor={id:'search-fixture',role:'admin',email:'search@example.test',accountVersion:1,authEpoch:0};
queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});await transitionProtectedActor(actor as any);queryClient.setQueryData(['/api/auth/user'],actor);
let reads=0;const original=globalThis.fetch;globalThis.fetch=async input=>{assert.match(String(input),/^\/api\/search\?/);reads++;return Response.json({results:[{type:'contact',id:1,title:'Search fixture '+reads,subtitle:'Synthetic contact',href:'/dashboard/contacts/1'}]})};
const expiryCallbacks:Array<()=>void>=[];const windowTimer=window.setTimeout.bind(window);window.setTimeout=((fn:()=>void,ms:number,...args:unknown[])=>{if(ms===10000){expiryCallbacks.push(fn);return 1}return windowTimer(fn,ms,...args)}) as typeof window.setTimeout;
const root=createRoot(document.getElementById('root')!);const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,380))});
try{
 await act(async()=>root.render(<QueryClientProvider client={queryClient}><UniversalSearch/></QueryClientProvider>));
 const input=document.querySelector('input')!;
 await act(async()=>{input.focus();Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,'fixture');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await flush();
 assert.equal(reads,1);assert.ok(document.querySelector('[role="listbox"]'));
 await act(async()=>expiryCallbacks.forEach(fn=>fn()));assert.ok(document.querySelector('[role="listbox"]'),'ten seconds must not dismiss the search');
 await act(async()=>window.dispatchEvent(new dom.window.Event('focus')));assert.ok(document.querySelector('[role="listbox"]'),'window focus must not close the search');
 await act(async()=>{document.getElementById('outside')!.dispatchEvent(new dom.window.MouseEvent('mousedown',{bubbles:true}));(document.getElementById('outside') as HTMLElement).focus()});assert.equal(document.querySelector('[role="listbox"]'),null);
 await act(async()=>input.focus());await flush();assert.equal(reads,2,'reopening fetches current authority and results');assert.match(document.body.textContent??'',/Search fixture 2/);
 console.log('PASS search remains open on window focus, explicit outside dismisses, and reopen refetches current results');
}finally{await act(async()=>root.unmount());queryClient.clear();globalThis.fetch=original;dom.window.close()}
