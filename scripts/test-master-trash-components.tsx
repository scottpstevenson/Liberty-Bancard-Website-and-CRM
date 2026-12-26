/** Mounted master Delete to Trash and recovery, with synthetic HTTP only. */
import assert from 'node:assert/strict';import React,{act} from 'react';
const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard/contacts',pretendToBeVisual:true});
for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;
(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');const {RecordChangeActions}=await import('../client/src/components/crm/RecordChangeActions');const {CombinedTrash}=await import('../client/src/components/crm/CombinedTrash');
const user={id:'bulk-ui-admin',email:'bulk-ui-admin@example.test',role:'admin',authEpoch:1,accountVersion:1,accountState:'active'};await transitionProtectedActor(user as any);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
const root=createRoot(document.getElementById('root')!),wrap=(content:React.ReactNode)=><QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,35))});let checks=0;const eq=(a:unknown,b:unknown,m:string)=>{assert.deepEqual(a,b,m);checks++},ok=(v:unknown,m:string)=>{assert.ok(v,m);checks++};
const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent===label)!;
async function click(label:string){assert.ok(button(label),'Button '+label);await act(async()=>button(label).click());await flush()}
const drawerSave=()=>document.querySelector('[data-testid="confirm-record-change"]') as HTMLButtonElement;
async function confirmDrawer(){await act(async()=>drawerSave().click());await flush()}
async function change(selector:string,value:string){await act(async()=>{const e=document.querySelector(selector) as HTMLInputElement;assert.ok(e,selector);const cls=e.tagName==='SELECT'?window.HTMLSelectElement:e.tagName==='TEXTAREA'?window.HTMLTextAreaElement:window.HTMLInputElement;Object.getOwnPropertyDescriptor(cls.prototype,'value')!.set!.call(e,value);e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))});await flush()}

let lost=true,blocked=false,restored=false,unavailable=false;const requests:Array<{url:string;body:any}>=[];
const row=(kind:string,id:string,label:string)=>({kind,id,label,deletedAt:'2026-12-23T12:00:00Z',deletedBy:'Test Manager',fence:1}),rows=[row('company','8','Retained Company Eight'),row('contact','9','Retained Contact Nine')];
(globalThis as any).fetch=async(raw:string,init:any)=>{const url=String(raw),body=init?.body?JSON.parse(init.body):null;requests.push({url,body});
 if(url.endsWith('/local-changes/preview'))return Response.json({fingerprint:'e'.repeat(64),matched:body.ids.length,eligible:blocked?0:body.ids.length,blocked:blocked?body.ids.length:0,policy:'Distinct local Trash. Prior archive state preserved. No provider effects.',results:body.ids.map((id:number)=>({id,label:'Retained master '+id,eligible:!blocked,reason:blocked?'Resolve named queued target first':null,before:{retention:body.patch.retention==='restore'?'trashed':'active'},after:{retention:body.patch.retention==='restore'?(id===8?'archived':'active'):'trashed'},owner:'fixture-manager',dependencies:{outbound_messages:1},dependencyDetails:[{kind:'outbound_messages',id:71,label:'Named scheduled target',status:blocked?'queued':'sent',blocking:blocked}]}))});
 if(url.endsWith('/local-changes/confirm')){if(lost){lost=false;return Response.json({message:'Response lost after local commit'},{status:500})}if(body.patch.retention==='restore')restored=true;return Response.json({changed:body.ids.length,atomic:true})}
 if(url.startsWith('/api/operations/trash?'))return unavailable?Response.json({message:'Unavailable fixture source'},{status:503}):Response.json({rows:restored?rows.slice(1):rows,hasNext:false});
 if(url.startsWith('/api/admin/')||url.includes('permanent'))return Response.json({enabled:false});
 throw Error('Unexpected request '+url);
};
window.confirm=()=>true;
await act(async()=>root.render(wrap(<RecordChangeActions kind="company" ids={[8]}/>)));await flush();
ok(button('Archive'),'Archive stays separate from Trash');await click('Delete to Trash');
await flush();ok(!document.querySelector('#master-retention-reason'),'Trash asks for no typed reason');
eq(requests[0].body.patch,{retention:'trashed'},'Delete submits distinct trashed state');eq(requests[0].body.expectedActorId,user.id,'Master Trash intent binds original actor');ok(document.body.textContent?.includes('stays there until an administrator removes it'),'Trash explains how long the record stays');ok(document.body.textContent?.includes('Named scheduled target'),'Named dependencies shown before confirmation');
await confirmDrawer();ok(document.querySelector('[role=alert]')?.textContent?.includes('could not finish this save'),'Lost Trash confirmation stays reviewable');await confirmDrawer();
const commits=requests.filter(r=>r.url.endsWith('/confirm'));eq(commits[0].body.commandId,commits[1].body.commandId,'Delete response-loss retry retains command identity');
blocked=true;await click('Delete to Trash');await flush();ok(drawerSave().disabled,'Queued dependency blocks explicit Delete confirmation');await click('Cancel');blocked=false;
await act(async()=>root.render(wrap(<CombinedTrash/>)));await flush();await flush();
ok(document.querySelector('section[aria-label="All deleted records"]'),'Trash is one labelled list');for(const text of ['Retained Company Eight','Retained Contact Nine','Deleted by Test Manager'])ok(document.body.textContent?.includes(text),'Trash lists '+text);
ok(!document.querySelector('[role=tab]'),'Trash has no page for each kind of record');
const types=[...document.querySelectorAll('select option')].map(o=>o.textContent);for(const type of ['All types','Contact','Company','Location','Website request','Campaign'])ok(types.includes(type),'Type filter offers '+type);
const restore=[...document.querySelectorAll('li')].find(li=>li.textContent?.includes('Retained Company Eight'))!.querySelectorAll('button')[0];ok(/Restore/.test(restore.textContent??''),'A company row offers Restore');await act(async()=>restore.click());await flush();await flush();
const restoreIntent=requests.filter(r=>r.url.endsWith('/preview')).at(-1)!.body;eq(restoreIntent.ids,[8],'Restore names that one company');eq(restoreIntent.patch,{retention:'restore'},'Restore requests prior-state recovery rather than forcing Active');ok(document.body.textContent?.includes('It returns to where it was before Trash.'),'Restore says the record returns to its earlier state');
await confirmDrawer();await flush();ok(!document.querySelector('ul')?.textContent?.includes('Retained Company Eight'),'Confirmed recovery refreshes the list');
unavailable=true;await change('input[type=search]','Retained');await flush();ok(requests.at(-1)!.url.includes('q=Retained'),'Search is sent to the server');ok(document.body.textContent?.includes('We could not load Trash.'),'Unavailable Trash remains explicit and retryable');
await act(async()=>{const agent={...user,id:'master-private-rep',role:'agent'};await transitionProtectedActor(agent as any);queryClient.setQueryData(['/api/auth/user'],agent)});
await act(async()=>root.render(wrap(<RecordChangeActions kind="location" ids={[8]} masterAction="trash"/>)));await flush();ok(!button('Delete to Trash'),'Private rep cannot render master Delete action');
await act(async()=>root.unmount());queryClient.clear();dom.window.close();console.log(`PASS ${checks} master Trash UI and role checks; no providers`);
