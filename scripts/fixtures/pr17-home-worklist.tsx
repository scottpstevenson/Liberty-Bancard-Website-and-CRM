/** Actual priority component connected to its registered HTTP/PG fixture. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import type {stage3BHttpFixture} from './stage3-b-http';
export async function verifyHomeWorklist(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const user=(await h.request('manager','GET','/api/auth/user')).body;
 const {JSDOM}=await import('jsdom');const dom=new JSDOM('<div id="root"></div>',{url:h.base+'/dashboard?department=Operations',pretendToBeVisual:true});
 for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','HTMLInputElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
 for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
 (globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const original=globalThis.fetch,requests:string[]=[];
 globalThis.fetch=(async(input:any,init:any={})=>{const url=new URL(String(input),h.base);assert.equal(url.origin,h.base);requests.push(url.pathname+url.search);return original(url.href,{...init,headers:{...init.headers,Cookie:h.sessions.get('manager')!.cookie}})}) as typeof fetch;
 const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');
 const {queryClient,transitionProtectedActor}=await import('../../client/src/lib/queryClient');
 const {PriorityWorkspace}=await import('../../client/src/components/crm/DepartmentHome');
 await transitionProtectedActor(user);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
 const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<QueryClientProvider client={queryClient}><PriorityWorkspace role="manager"/></QueryClientProvider>));
  for(let i=0;i<160&&!document.querySelector('[data-testid^="home-priority-task-"]');i++)await act(async()=>{await new Promise(r=>setTimeout(r,25))});
  assert.match(document.body.textContent??'',/My priorities/);assert.match(document.body.textContent??'',/Next action/);
  const links=[...document.querySelectorAll<HTMLAnchorElement>('[data-testid^="home-priority-task-"]')];assert.equal(links.length,5);
  for(const link of links){const u=new URL(link.href);assert.equal(u.pathname,'/dashboard/tasks-appointments');assert.equal(u.searchParams.get('tab'),'tasks');assert.match(u.searchParams.get('taskId')??'',/^[1-9]\d*$/);assert.ok(link.textContent?.includes('Owned next action'));}
  assert.match(document.body.textContent??'',/6 open/);assert.doesNotMatch(document.body.textContent??'',/Priorities unavailable|Priority queues unavailable|Foreign next action/);
  writeFileSync(path.join(process.env.PR17_QA_OUTPUT!,'home-worklist-ui.json'),JSON.stringify({method:'Actual PriorityWorkspace DOM with registered local HTTP/PG, no mocked work responses',items:links.map(a=>({text:a.textContent,href:a.getAttribute('href')})),requests},null,2)+'\n');
  console.log('PASS Home connected worklist: actual five-row priority list, six-row total and exact Work drill-throughs; no unavailable or foreign work');
 }finally{await act(async()=>root.unmount());queryClient.clear();globalThis.fetch=original;dom.window.close();}
}
