/** Mount the actual draft hook against the real fixture HTTP handlers. No mocked draft response. */
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClientProvider} from '@tanstack/react-query';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';

export async function draftFocusProbe(h:Awaited<ReturnType<typeof stage3BHttpFixture>>,source:string){
 const {JSDOM}=await import('jsdom');
 const dom=new JSDOM('<!doctype html><html><body><div id="draft-probe"></div></body></html>',{url:h.base,pretendToBeVisual:true});
 for(const name of ['window','document','navigator','HTMLElement','Element','Node','Event','MouseEvent','KeyboardEvent','MutationObserver','sessionStorage'])
  Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
 (globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const previousFetch=globalThis.fetch,session=h.sessions.get('agent')!;
 const context={contextType:'inbox' as const,contextId:source,channel:'email' as const};
 let outgoing=0;
 globalThis.fetch=(async(input:any,init?:RequestInit)=>{
  const url=new URL(String(input),h.base);
  assert.equal(url.origin,h.base);assert.ok(['/api/message-drafts','/api/auth/user'].includes(url.pathname),'Unexpected mounted request '+url.pathname);
  const headers=new Headers(init?.headers);headers.set('Cookie',session.cookie);headers.set('X-CSRF-Token',session.token);
  if((init?.method??'GET')!=='GET')outgoing++;
  return h.originalFetch(url.href,{...init,headers});
 }) as typeof fetch;
 const {queryClient,transitionProtectedActor}=await import('../../client/src/lib/queryClient');
 const {useMessageDraft}=await import('../../client/src/hooks/use-message-draft');
 const user=(await h.request('agent','GET','/api/auth/user')).body;
 await transitionProtectedActor(user);queryClient.setQueryData(['/api/auth/user'],user);
 let draft:any,edit:(s:string)=>void=()=>{};
 function Probe({generation}:{generation:number}){
  const [text,setText]=useState('');edit=setText;
  draft=useMessageDraft(context,true,row=>setText(row.body));
  return React.createElement('div',{'data-generation':generation},React.createElement('textarea',{'aria-label':'Connected reply draft',value:text,onChange:(e:any)=>setText(e.target.value)}));
 }
 const root=createRoot(document.getElementById('draft-probe')!);
 const render=async(generation:number)=>act(async()=>{root.render(React.createElement(QueryClientProvider,{client:queryClient},React.createElement(Probe,{generation})))});
 const until=async(test:()=>boolean)=>{for(let i=0;i<100;i++){if(test())return;await act(async()=>{await new Promise(r=>setTimeout(r,20))})}assert.fail('Mounted draft state did not settle')};
 try{
  await render(0);await until(()=>draft?.ready);
  await act(async()=>{edit('Unsaved first-tab draft remains here')});
  const field=document.querySelector('textarea')!;field.focus();
  const second=await h.request('agent','PUT','/api/message-drafts',{context,subject:'Second tab',body:'Second tab saved independently',expectedVersion:draft.version,commandId:crypto.randomUUID()});
  assert.equal(second.status,200);
  await render(1);assert.equal(field.value,'Unsaved first-tab draft remains here');assert.equal(document.activeElement,field);
  await act(async()=>{draft.save.mutate({subject:'First tab',body:field.value})});
  await until(()=>!!draft.error);
  assert.match(draft.error,/409/);assert.equal(field.value,'Unsaved first-tab draft remains here');assert.equal(document.activeElement,field);
  assert.equal(outgoing,2,'Exactly the other-tab save and explicit failed hook save occurred; no automatic mutation');
  return 'Actual mounted draft hook retains unsaved text and DOM focus across a background rerender/other-tab save and real 409; no automatic reload or send.';
 }finally{await act(async()=>root.unmount());queryClient.clear();globalThis.fetch=previousFetch;dom.window.close()}
}
