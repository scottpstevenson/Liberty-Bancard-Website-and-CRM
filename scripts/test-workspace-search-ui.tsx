/** Mounted UI wiring; backend authorization is exercised separately by the real HTTP fixture. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {setTimeout as delay} from 'node:timers/promises';
const {JSDOM}=await import('jsdom');
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard',pretendToBeVisual:true});
for(const key of ['window','document','navigator','HTMLElement','HTMLInputElement','Element','Node','Event','MouseEvent','KeyboardEvent','MutationObserver','localStorage','sessionStorage','history','location','getComputedStyle'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:typeof (dom.window as any)[key]==='function'&&['getComputedStyle'].includes(key)?(dom.window as any)[key].bind(dom.window):(dom.window as any)[key]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
const {QueryClient,QueryClientProvider}=await import('@tanstack/react-query');
const {transitionProtectedActor}=await import('../client/src/lib/queryClient');
const {default:UniversalSearch}=await import('../client/src/components/UniversalSearch');
const {SearchRecordSelection}=await import('../client/src/components/crm/SearchRecordSelection');
const client=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
const user={id:'search-ui',role:'manager',email:'manager@example.test',accountVersion:1,authEpoch:1,permissions:[]};
await transitionProtectedActor(user);client.setQueryData(['/api/auth/user'],user);
let expire:(()=>void)|undefined,resolveLate:((response:Response)=>void)|undefined,late=false,selectionDenied=false,requests=0;
const originalTimer=dom.window.setTimeout.bind(dom.window);
dom.window.setTimeout=((fn:any,ms?:number,...args:any[])=>{if(ms===10000){expire=fn;return -99}return originalTimer(fn,ms,...args)}) as any;
const rows=[
 {type:'mid',id:1,title:'Masked account one',subtitle:'Owner one',href:'/dashboard/boarding?view=mid-registry&midRecord=1'},
 {type:'location',id:2,title:'Harbor branch',subtitle:'12 Harbor Lane',href:'/dashboard/lead-ops/business/5?locationId=2'},
 {type:'mid',id:3,title:'Masked account three',subtitle:'Owner three',href:'/dashboard/boarding?view=mid-registry&midRecord=3'},
];
globalThis.fetch=async(input:any)=>{
 requests++;const url=String(input);
 if(url.startsWith('/api/search?q='))return late?new Promise(resolve=>{resolveLate=resolve}):Response.json({results:rows});
 if(url.startsWith('/api/search/records/'))return selectionDenied?Response.json({message:'Unavailable'},{status:404}):Response.json({type:'mid',id:101,title:'MID ********0123',subtitle:'Authorized merchant'});
 throw new Error('Unexpected UI test request '+url);
};
const root=createRoot(document.getElementById('root')!);
const mount=async(child:React.ReactNode)=>act(async()=>{root.render(<QueryClientProvider client={client}>{child}</QueryClientProvider>)});
const settle=()=>act(async()=>{await delay(370)});
const type=async(text:string)=>{await act(async()=>{const input=document.querySelector('input')!;Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,text);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await settle()};
const key=async(value:string)=>act(async()=>{document.querySelector('input')!.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:value,bubbles:true}))});
try{
 await mount(<UniversalSearch/>);await type('navigationprobe');
 assert.deepEqual([...document.querySelectorAll('[role="option"]')].map(row=>row.textContent?.includes('three')?'third':row.textContent?.includes('one')?'first':'location'),['first','third','location']);
 await key('ArrowDown');await key('ArrowDown');await key('Enter');
 assert.equal(new URL(window.location.href).searchParams.get('midRecord'),'3','keyboard follows displayed groups, not the input array');
 await type('freshprobe');assert.equal(document.querySelectorAll('[role="option"]').length,3);assert.ok(expire);
 await act(async()=>expire!());assert.equal(document.querySelectorAll('[role="option"]').length,0,'record previews expire');
 await type('focusprobe');await act(async()=>window.dispatchEvent(new dom.window.Event('focus')));
 assert.equal(document.querySelectorAll('[role="option"]').length,0,'focus change clears retained snippets');
 late=true;await type('lateprobe');assert.ok(resolveLate);
 const changed={...user,accountVersion:2};
 await act(async()=>{await transitionProtectedActor(changed);client.setQueryData(['/api/auth/user'],changed)});
 await act(async()=>{resolveLate!(Response.json({results:rows}));await delay(10)});
 assert.equal(document.querySelectorAll('[role="option"]').length,0,'late response cannot restore results across permission generation');
 late=false;
 await act(async()=>{window.history.replaceState({},'', '/dashboard/boarding?view=mid-registry&midRecord=101&midPage=99')});
 await mount(<SearchRecordSelection type="mid"/>);await settle();
 assert.match(document.querySelector('[data-testid="selected-search-mid"]')?.textContent??'',/0123/,'selected MID is independent of the visible registry page');
 selectionDenied=true;await act(async()=>{await client.invalidateQueries({queryKey:['/api/search/records/mid/101']});await delay(10)});
 assert.equal(document.querySelector('[data-testid="selected-search-mid"]'),null,'denied refetch does not render cached selected record');
 const before=requests;await act(async()=>{window.history.replaceState({},'', '/dashboard/boarding?midRecord=101&midRecord=102')});
 await mount(<SearchRecordSelection type="mid"/>);await settle();assert.equal(requests,before,'conflicting exact selection cannot fetch an alternate record');
 console.log('PASS LB-UX-33 mounted UI: grouped keyboard destination, expiry/focus/actor fencing, off-page selection, denied refresh and conflicting selection');
}finally{await act(async()=>root.unmount());client.clear();dom.window.close()}
