/** Mounted local UI checks with synthetic request responses only. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'http://localhost/dashboard/contacts',pretendToBeVisual:true});
for(const name of ['window','document','location','history','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
(globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;
window.requestAnimationFrame=(fn)=>setTimeout(()=>fn(0),0) as any;window.cancelAnimationFrame=clearTimeout;
(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');
const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');
const {RecordChangeActions}=await import('../client/src/components/crm/RecordChangeActions');
const {TaskRecordedRelationships,TaskSourceReviewQueue}=await import('../client/src/components/work/TaskRecordedRelationships');
const {IntakeStatementReview}=await import('../client/src/components/intake/IntakeStatementReview');
const user={id:'change-fixture',email:'fixture@example.test',role:'admin',authEpoch:1,accountVersion:1,accountState:'active'};
await transitionProtectedActor(user as any);queryClient.setQueryData(['/api/auth/user'],user);queryClient.setDefaultOptions({queries:{retry:false}});
const root=createRoot(document.getElementById('root')!),wrap=(content:React.ReactNode)=><QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
const flush=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,35));});
let checks=0;function ok(v:unknown,label:string){assert.ok(v,label);checks++}function eq(a:unknown,b:unknown,label:string){assert.deepEqual(a,b,label);checks++}
const button=(text:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent===text)!;
const click=async(text:string)=>{assert.ok(button(text),'Missing button '+text);await act(async()=>button(text).click());await flush()};
const change=async(selector:string,value:string)=>{await act(async()=>{const element=document.querySelector(selector) as HTMLInputElement;const type=element.tagName==='SELECT'?window.HTMLSelectElement:element.tagName==='TEXTAREA'?window.HTMLTextAreaElement:window.HTMLInputElement;Object.getOwnPropertyDescriptor(type.prototype,'value')!.set!.call(element,value);element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}))});await flush()};
const requests:Array<{url:string;body:any}>=[];let lost=true,blocked=false,statementLost=true;
const result={fingerprint:'a'.repeat(64),matched:2,eligible:2,blocked:0,policy:'All-or-nothing. Exact selected records only.',results:[1,2].map(id=>({id,label:'Fixture person '+id,eligible:true,reason:null,before:{companyName:'Old name'},after:{companyName:'Reviewed company'},owner:'Owner retained',dependencies:{tasks:1}}))};
(globalThis as any).fetch=async(raw:string,init:any)=>{const url=String(raw),body=init?.body?JSON.parse(init.body):null;requests.push({url,body});
 if(url.endsWith('/local-changes/preview')&&body.kind==='company')return Response.json({fingerprint:'c'.repeat(64),matched:1,eligible:0,blocked:1,policy:'Local CRM archive retains relationships. Resolve scheduled targets first.',results:[{id:8,label:'Quiet Fixture LLC',eligible:false,reason:'Scheduled targets require review',before:{retention:'active'},after:{retention:'archived'},owner:'fixture',dependencies:{tasks:1,documents:1},dependencyDetails:[{kind:'tasks',id:22,label:'Named scheduled work fixture',status:'open',blocking:true},{kind:'documents',id:23,label:'retained-original.pdf',status:'approved',blocking:false}]}]});
 if(url.endsWith('/local-changes/preview'))return Response.json(blocked?{...result,eligible:1,blocked:1,results:[result.results[0],{...result.results[1],eligible:false,reason:'Owner scope changed'}]}:result);
 if(url.endsWith('/local-changes/confirm')){if(lost){lost=false;return Response.json({message:'Synthetic response lost; retry same command'},{status:500})}return Response.json({changed:2,atomic:true,results:[{id:1,status:'changed'},{id:2,status:'changed'}]})}
 if(url==='/api/statement-reviews'){if(statementLost){statementLost=false;return Response.json({message:'Synthetic statement response lost'},{status:500})}return Response.json({id:8,documentId:9})}
 if(url==='/api/records/tasks/71/relationships')return Response.json({source:'inbound_request',companies:[{id:41,name:'Recorded Company'}],policy:'Recorded IDs only'});
 if(url.startsWith('/api/records/task-source-review'))return Response.json({items:[{id:72,title:'Missing source fixture',reason:'no_work_link'}],nextCursor:null,policy:'Manual source verification required'});
 throw Error('Unexpected network request '+url);
};
window.confirm=()=>true;const text=()=>document.body.textContent??'';
const tick=async(field:string)=>{await act(async()=>(document.querySelector(`[data-change-field="${field}"]`) as HTMLInputElement).click());await flush()};
await act(async()=>root.render(wrap(<RecordChangeActions kind="document" ids={[1,2]}/>)));await flush();await click('Edit fields');
const {recordChangeFields}=await import('@shared/record-change-fields');const names=Object.keys(recordChangeFields.document).filter(key=>key!=='retention');
await tick(names[0]);{const field=document.querySelector(`[data-change-value="${names[0]}"]`) as HTMLInputElement|HTMLSelectElement;await change(`[data-change-value="${names[0]}"]`,field.tagName==='SELECT'?(field as HTMLSelectElement).options[1].value:'Reviewed value')}
await click('Review');ok(text().includes('2 documents will change.'),'Number of rows that will change is stated');ok(text().includes('Old name → Reviewed company'),'Each row shows the value before and after');
await click('Save 2 documents');ok(document.querySelector('[role=alert]')?.textContent?.includes('could not finish this save'),'Failed confirmation keeps an actionable error');await click('Save 2 documents');
const commits=requests.filter(r=>r.url.endsWith('/confirm'));eq(commits.length,2,'User can retry confirmation');eq(commits[0].body.commandId,commits[1].body.commandId,'Response-loss retry preserves command identity');eq(commits[0].body.expectedActorId,user.id,'Change body binds original actor');ok(!document.querySelector('[role=dialog]'),'A confirmed save closes the drawer');
blocked=true;await click('Edit fields');await tick(names[0]);{const field=document.querySelector(`[data-change-value="${names[0]}"]`) as HTMLInputElement|HTMLSelectElement;await change(`[data-change-value="${names[0]}"]`,field.tagName==='SELECT'?(field as HTMLSelectElement).options[1].value:'Reviewed value')}await click('Review');ok(button('Save 2 documents').disabled,'Blocked selection cannot be saved');ok(text().includes('1 of 2 cannot change, so nothing will be saved.'),'Blocked selection says nothing is saved');ok(text().includes('Owner scope changed'),'Per-row reason visible');await click('Cancel');
await act(async()=>root.render(wrap(<TaskRecordedRelationships taskId={71}/>)));await flush();await flush();eq(document.querySelector('a')?.getAttribute('href'),'/dashboard/companies/41','Recorded company opens exact ID');
eq(document.querySelector('summary'),null,'One task does not carry the whole manager review list');await act(async()=>root.render(wrap(<TaskSourceReviewQueue/>)));await flush();
const summary=document.querySelector('summary')!;await act(async()=>summary.click());await flush();await flush();ok(document.body.textContent?.includes('Missing source fixture'),'Explicit manual source queue reachable');eq([...document.querySelectorAll('a')].find(a=>a.textContent?.includes('Missing source'))?.getAttribute('href'),'/dashboard/tasks-appointments?taskId=72','Source review opens exact Work task');
await act(async()=>root.render(wrap(<RecordChangeActions kind="company" ids={[8]}/>)));await flush();await click('Archive');
await flush();ok(!document.querySelector('#master-retention-reason'),'Company archive asks for no typed reason');
ok(text().includes('Finish or cancel these first')&&text().includes('Named scheduled work fixture'),'Blocked review names the work to finish first');ok(text().includes('Linked records that stay (1)')&&text().includes('retained-original.pdf'),'Review names the file that stays');ok([...document.querySelectorAll('[data-testid="confirm-record-change"]')].every(b=>(b as HTMLButtonElement).disabled),'A company with scheduled work cannot be archived');
const master=requests.filter(r=>r.body?.kind==='company')[0].body;eq(master.reason,'No reason given','The record says plainly that no reason was given');eq(master.patch,{retention:'archived'},'Archive submits only the archive state');await click('Cancel');
await act(async()=>{const agent={...user,id:'change-private-agent',email:'private@example.test',role:'agent'};await transitionProtectedActor(agent as any);queryClient.setQueryData(['/api/auth/user'],agent);root.render(wrap(<RecordChangeActions kind="contact" ids={[1,2]}/>))});await flush();ok(!document.querySelector('[role=dialog]'),'Account change clears privileged retained preview');
const evidence:any={taskId:71,state:'linked',request:{sourceType:'statement_upload',requestReceipt:'693aff94-1111-4111-8111-111111111111'},file:{state:'retained',documentId:9,fileName:'retained.pdf',fileSize:12,review:{state:'present',reviewId:8,status:'reviewed',analystName:'Assigned Analyst',proposalReady:true}}};
await act(async()=>root.render(wrap(<IntakeStatementReview evidence={evidence} onCreated={()=>{}}/>)));ok(document.body.textContent?.includes('Ready for a proposal'),'Intake shows server-derived proposal readiness');ok(document.body.textContent?.includes('Assigned Analyst'),'Intake shows saved analyst');eq(document.querySelector('a')?.getAttribute('href'),'/dashboard/statement-review?documentId=9','Retained statement opens exact existing review document');
let created=0;const unreviewed={...evidence,file:{...evidence.file,review:{state:'none',reviewId:null,status:null}}};
await act(async()=>root.render(wrap(<IntakeStatementReview evidence={unreviewed} onCreated={()=>{created++}}/>)));await click('Add to review queue');ok(document.body.textContent?.includes('Review not confirmed'),'Statement create response-loss error stays visible');await click('Add to review queue');
const statementCalls=requests.filter(r=>r.url==='/api/statement-reviews');eq(statementCalls.length,2,'Statement review create can be retried from the intake UI');eq(statementCalls[0].body.createCommandKey,statementCalls[1].body.createCommandKey,'Statement UI retry preserves exact request/document command key');eq(created,1,'Statement UI accepts only the successful creation receipt');
await act(async()=>root.unmount());queryClient.clear();dom.window.close();console.log(`PASS ${checks} focused change/task/statement component checks; no provider calls`);

process.exit(0); // react-query keeps a mutation timer alive
