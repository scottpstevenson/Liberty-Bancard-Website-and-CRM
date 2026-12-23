/** Focused local presentation/navigation checks. Synthetic fetch responses only; no server, DB, build or providers. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {savedColumnIndices,workspaceColumnSlots,requiredViewColumns,sortSavedRows,defaultSavedLayout} from '../shared/saved-view-presentation';
import {normalizeViewLayout} from '../shared/crm-records-contracts';
import {intakeDrawerSelection,retainedSelectionUrl,typedTabUrl,intakeViews} from '../client/src/lib/crm-destination-state';
let checks=0;const eq=(a:unknown,b:unknown,message:string)=>{assert.deepEqual(a,b,message);checks++;};const ok=(v:unknown,message:string)=>{assert.ok(v,message);checks++;};
for(const entity of Object.keys(workspaceColumnSlots)){
 const slots=workspaceColumnSlots[entity],chosen=slots.filter((v):v is string=>!!v).slice(-1),indices=savedColumnIndices(entity,chosen);
 for(const key of requiredViewColumns[entity])ok(indices.includes(slots.indexOf(key)),entity+' identity/action-bearing required column retained');
 for(const [i,key] of slots.entries())if(key===null)ok(indices.includes(i),entity+' fixed selection or actions retained');
 eq(savedColumnIndices(entity,[]),slots.map((_,i)=>i),entity+' empty preferences mean defaults');
}
const rows=[{id:1,title:'Task 10',dueDate:null,priority:'low'},{id:2,title:'Task 2',dueDate:'2026-12-23T16:00:00Z',priority:'urgent'},{id:3,title:'task 2',dueDate:'2026-12-22T16:00:00Z',priority:'normal'}];
eq(sortSavedRows('task',rows,{...defaultSavedLayout,sorts:[{field:'title',direction:'asc'}]}).map(r=>r.id),[2,3,1],'Natural text order and stable ties');
eq(sortSavedRows('task',rows,{...defaultSavedLayout,sorts:[{field:'dueDate',direction:'desc'}]}).map(r=>r.id),[2,3,1],'Chronological date sort with nulls last');
eq(sortSavedRows('task',rows,{...defaultSavedLayout,sorts:[{field:'priority',direction:'desc'}]}).map(r=>r.id),[2,3,1],'Priority sort follows severity, not lexical order');
eq(rows.map(r=>r.id),[1,2,3],'Sorting never mutates fetched cache rows');
 eq(sortSavedRows('contact',[{id:1,firstName:'Zed',lastName:'A'},{id:2,firstName:'Alex',lastName:'B'}],{...defaultSavedLayout,sorts:[{field:'name',direction:'asc'}]}).map(v=>v.id),[2,1],'Contact name sort uses displayed full name');
 eq(sortSavedRows('ticket',[{id:1,commentCount:10},{id:2,commentCount:2}],{...defaultSavedLayout,sorts:[{field:'comments',direction:'asc'}]}).map(v=>v.id),[2,1],'Ticket comments sort numerically');
 eq(sortSavedRows('deal',[{id:1,totalVolume:'100'},{id:2,totalVolume:'9'}],{...defaultSavedLayout,sorts:[{field:'volume',direction:'asc'}]}).map(v=>v.id),[2,1],'Opportunity volume sort uses numeric values');
eq(normalizeViewLayout('task',{...defaultSavedLayout,sorts:[{field:'related',direction:'asc'}],viewType:'board'}).needsReview,true,'Unsupported sorts and board presentation signal review');
const uuid='693aff94-1111-4111-8111-111111111111',source=`tab=forms&formPage=3&ref=693AFF94&reviewKind=forms&reviewId=${uuid}&from=${encodeURIComponent('/dashboard/tasks-appointments?taskId=7141')}`;
for(const tab of ['forms','merchants'] as const){const url=retainedSelectionUrl('/dashboard/intake',source,'#queue','tab',intakeViews,tab);eq(intakeDrawerSelection(url.split('?')[1].split('#')[0]),{kind:'forms',id:uuid},'Drawer source survives retained tab navigation');ok(url.includes('from='),'Work return survives intake navigation');}
eq(intakeDrawerSelection(typedTabUrl('/dashboard/intake',source,'',{tab:'forms'}).split('?')[1]),{kind:'forms',id:uuid},'Typed intake navigation retains exact source');
eq(intakeDrawerSelection(typedTabUrl('/dashboard/intake',source,'',{tab:'forms',ref:'EABECB47'}).split('?')[1]),null,'Explicitly selecting a different reference closes old drawer');
eq(intakeDrawerSelection(`reviewKind=forms&reviewId=${uuid}&reviewId=${uuid}`),null,'Duplicate drawer identities never choose a fallback');
eq(intakeDrawerSelection('reviewKind=merchants&reviewId=2147483648'),null,'Out-of-range source ID rejected');
const {JSDOM}=await import('jsdom');
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard/tasks-appointments',pretendToBeVisual:true});
for(const name of ['window','document','location','history','navigator','HTMLElement','Element','Node','Event','MouseEvent','KeyboardEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;
window.requestAnimationFrame=(fn)=>setTimeout(()=>fn(0),0) as any;window.cancelAnimationFrame=clearTimeout;
(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
const {createRoot}=await import('react-dom/client');
const {QueryClientProvider}=await import('@tanstack/react-query');
const {queryClient,transitionProtectedActor,protectedScope}=await import('../client/src/lib/queryClient');
const {publishSavedViewLayout,useSavedViewLayout}=await import('../client/src/hooks/use-saved-view-layout');
const {SavedViewTable,SavedContactsTable}=await import('../client/src/components/crm/SavedViewPresentation');
const {TableHeader,TableHead,TableBody,TableRow,TableCell}=await import('../client/src/components/ui/table');
const {default:SavedFilterBar}=await import('../client/src/components/SavedFilterBar');
const {IntakeRecordDrawerProvider,IntakeRecordActions}=await import('../client/src/components/intake/IntakeRecordActions');
const user={id:'saved-view-staff',email:'staff@example.test',role:'admin',authEpoch:1,accountVersion:1,accountState:'active'};
await transitionProtectedActor(user as any);queryClient.setQueryData(['/api/auth/user'],user);
const actor=JSON.stringify(protectedScope(user)),root=createRoot(document.getElementById('root')!);
let actions=0;
function NativeHarness({entity}:{entity:string}){const layout=useSavedViewLayout(entity),data=sortSavedRows(entity,rows,layout),slots=workspaceColumnSlots[entity];return <SavedViewTable entity={entity} native><thead><tr>{slots.map((key,i)=><th key={i}>{key??`fixed-${i}`}</th>)}</tr></thead><tbody>{data.map(row=><tr key={row.id} data-row={row.id}>{slots.map((key,i)=><td key={i}>{key?row.title:<button onClick={()=>actions++}>{`fixed-${i}`}</button>}</td>)}</tr>)}<tr><td colSpan={slots.length}>Expanded record</td></tr></tbody></SavedViewTable>;}
const wrap=(content:React.ReactNode)=><QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
const flush=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
(globalThis as any).fetch=async()=>{throw Error('Unexpected network request');};
for(const entity of ['task','ticket','deal']){
 const columns=workspaceColumnSlots[entity].filter((v):v is string=>!!v).slice(-2).reverse();
 await act(async()=>{publishSavedViewLayout(entity,actor,{...defaultSavedLayout,columns,sorts:[{field:entity==='task'?'title':entity==='deal'?'updatedAt':'createdAt',direction:'asc'}]});root.render(wrap(<NativeHarness entity={entity}/>));});
 const expected=savedColumnIndices(entity,columns).map(i=>workspaceColumnSlots[entity][i]??`fixed-${i}`);
 eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),expected,entity+' mounted table applies column order and visibility');
 eq(document.querySelector('tbody tr:last-child td')?.getAttribute('colspan'),String(expected.length),entity+' expanded rows retain full visible width');
 ok(document.querySelector('thead [aria-sort=ascending]'),entity+' primary saved sort is announced on its visible header');
 const button=document.querySelector('tbody button');if(button){await act(async()=>{(button as HTMLElement).click();});ok(actions>0,entity+' fixed action still executes');}
}
await act(async()=>{publishSavedViewLayout('task',actor,{...defaultSavedLayout,columns:['status','title'],sorts:[{field:'title',direction:'asc'}]});root.render(wrap(<SavedViewTable entity="task"><TableHeader><TableRow>{workspaceColumnSlots.task.map((key,i)=><TableHead key={i}>{key??`fixed-${i}`}</TableHead>)}</TableRow></TableHeader><TableBody><React.Fragment><TableRow>{workspaceColumnSlots.task.map((key,i)=><TableCell key={i}>{key??<button onClick={()=>actions++}>Action</button>}</TableCell>)}</TableRow><TableRow><TableCell colSpan={8}>Expanded</TableCell></TableRow></React.Fragment></TableBody></SavedViewTable>));});
eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','status','title','fixed-7'],'Shadcn table components and fragment rows consume saved column order');
eq(document.querySelector('thead [aria-sort=ascending]')?.textContent,'title','Shadcn header exposes active sort');eq(document.querySelector('tbody tr:last-child td')?.getAttribute('colspan'),'4','Shadcn expanded row uses projected width');
await act(async()=>{publishSavedViewLayout('contact',actor,{...defaultSavedLayout,columns:['email','name']});root.render(wrap(<SavedContactsTable rows={[{id:1}]} columns={workspaceColumnSlots.contact.map((key,i)=>({id:String(i),label:key??`fixed-${i}`,render:()=>key??<button>Actions</button>}))}/>));});
eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','email','name','owner','fixed-13'],'Contacts real data table reorders while retaining selection, owner control and actions');
// Real editor mutation -> publication -> mounted table, with synthetic HTTP responses.
let view:any={id:41,userId:user.id,entityType:'task',name:'Follow-up',filters:{filterStatus:'open'},layout:{...defaultSavedLayout,columns:['title','owner','priority']},version:1,pinned:false,editable:true,archivedAt:null};let patch:any;let savedCopy:any=null;const creations:any[]=[];
(globalThis as any).fetch=async(raw:string,options:any={})=>{
 const url=String(raw);if(url.startsWith('/api/records/views?'))return Response.json(savedCopy?[view,savedCopy]:[view]);
 if(url==='/api/records/views'&&options.method==='POST'){const data=JSON.parse(options.body);creations.push(data);savedCopy={...view,...data,id:42,version:1};return Response.json({id:42,version:1});}
 if(url==='/api/records/views/41'&&options.method==='PATCH'){patch=JSON.parse(options.body);view={...view,...patch,version:2};return Response.json(view);}
 if(url.endsWith('/grants')||url.startsWith('/api/records/staff'))return Response.json([]);
 throw Error('Unexpected request '+url);
};
await act(async()=>{window.history.replaceState(null,'','/dashboard/tasks-appointments?savedView=41');root.render(wrap(<><SavedFilterBar entityType="task" currentFilters={{}} onApplyFilter={()=>{}}/><NativeHarness entity="task"/></>));});await flush();await flush();
ok(document.querySelector('thead')?.textContent?.includes('owner'),'Authorized URL saved view applies after async query');
await act(async()=>{(document.querySelector('[aria-label="Edit view Follow-up"]') as HTMLElement).click();});await flush();
await act(async()=>{(document.querySelector('[aria-label="Move Priority earlier"]') as HTMLElement).click();});
const sortSelect=[...document.querySelectorAll('select')].find(n=>n.parentElement?.textContent?.includes('Saved sort preference'))!;
await act(async()=>{sortSelect.value='dueDate';sortSelect.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
await act(async()=>{([...document.querySelectorAll('button')].find(n=>n.textContent==='Save view') as HTMLElement).click();});await flush();await flush();
eq(patch.layout.columns,['title','priority','owner'],'Friendly earlier/later editor persists exact column order');eq(patch.layout.sorts,[{field:'dueDate',direction:'asc'}],'Editor saves a supported sort');
eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','title','priority','owner','fixed-7'],'Saving active view updates visible table immediately');
ok(document.querySelector('[data-testid="saved-sort-scope"]')?.textContent?.includes('Other pages are not included'),'Partial loaded-row sort is disclosed beside view controls');
await act(async()=>{(document.querySelector('[data-testid="button-save-filter"]') as HTMLElement).click();});
const nameInput=document.querySelector('[data-testid="input-filter-name"]') as HTMLInputElement;
await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(nameInput,'Saved presentation copy');nameInput.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
await act(async()=>{(document.querySelector('[data-testid="button-confirm-save-filter"]') as HTMLElement).click();});await flush();await flush();
eq(creations.length,1,'Saving a new view uses one atomic creation request');eq(creations[0].layout.columns,['title','priority','owner'],'New view saves actual active columns and order');eq(creations[0].layout.sorts,[{field:'dueDate',direction:'asc'}],'New view saves actual active sorting');ok(window.location.search.includes('savedView=42'),'Created view becomes active in the URL');
await act(async()=>{window.history.pushState(null,'','/dashboard/tasks-appointments?taskState=open');});await flush();eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','title','priority','owner','fixed-7'],'Changing filters retains custom presentation while leaving saved-view identity');
await act(async()=>{(document.querySelector('[data-testid="button-clear-filter"]') as HTMLElement).click();});await flush();
eq(document.querySelectorAll('thead th').length,8,'Reset restores all workspace columns including actions');eq(document.querySelector('[data-testid="saved-sort-scope"]'),null,'Reset clears saved sorting');
await act(async()=>{window.history.pushState(null,'','/dashboard/tasks-appointments?savedView=41');});await flush();eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','title','priority','owner','fixed-7'],'Returning to saved-view URL restores presentation');
await act(async()=>{root.render(wrap(<NativeHarness entity="task"/>));publishSavedViewLayout('task',actor,{...defaultSavedLayout,columns:['title']});});
await act(async()=>{publishSavedViewLayout('task','another-principal',{...defaultSavedLayout,columns:['status']});});
eq([...document.querySelectorAll('thead th')].map(n=>n.textContent),['fixed-0','title','fixed-7'],'Another principal layout publication cannot replace active principal presentation');
// Mount the real single drawer host with two duplicate list triggers, then navigate away/back.
(globalThis as any).fetch=async(raw:string)=>{
 const url=String(raw);if(url.startsWith('/api/intake-center/records/'))return Response.json({source:{name:'Synthetic booking',email:'requester@example.test',status:'pending',received_at:'2026-12-23T16:00:00Z'},recipientMeaning:'Requester',nextSteps:[],tasks:[],notifications:[],alerts:[],receipts:[],correspondence:[],href:'/dashboard/intake?tab=forms'});
 if(url.includes('/accountability'))return Response.json({accountability:null,clock:{receivedAgeMinutes:5,responseOverdue:false,responseDueAt:null,state:'awaiting_response'},policy:'Synthetic fixture'});
 throw Error('Unexpected intake request '+url);
};
await act(async()=>{window.history.pushState(null,'','/dashboard/intake?'+source);root.render(wrap(<IntakeRecordDrawerProvider><IntakeRecordActions kind="forms" id={uuid}/><IntakeRecordActions kind="forms" id={uuid}/></IntakeRecordDrawerProvider>));});await flush();await flush();
eq(document.querySelectorAll('[data-testid="intake-record-drawer"]').length,1,'Exact deep link opens one drawer despite duplicate list triggers');
await act(async()=>{window.history.pushState(null,'',retainedSelectionUrl('/dashboard/intake',window.location.search,'#queue','tab',intakeViews,'merchants'));});await flush();
eq(document.querySelectorAll('[data-testid="intake-record-drawer"]').length,1,'Intake drawer survives tab navigation independent of list mount');
await act(async()=>{window.history.pushState(null,'','/dashboard/intake?tab=forms');});await flush();eq(document.querySelectorAll('[data-testid="intake-record-drawer"]').length,0,'Removing exact source closes drawer');
await act(async()=>{window.history.back();await new Promise(resolve=>setTimeout(resolve,30));});await flush();eq(document.querySelectorAll('[data-testid="intake-record-drawer"]').length,1,'Browser Back restores same exact source drawer');
await act(async()=>{window.history.forward();await new Promise(resolve=>setTimeout(resolve,30));});await flush();eq(document.querySelectorAll('[data-testid="intake-record-drawer"]').length,0,'Browser Forward restores closed state');
await act(async()=>{root.unmount();});queryClient.clear();dom.window.close();
console.log(`PASS ${checks} focused saved-view and intake-navigation checks; no provider calls`);
