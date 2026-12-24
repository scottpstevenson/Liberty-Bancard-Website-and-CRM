/** Inspected owner connected DOM/HTTP assertions; independent execution and QA output. */
/** Actual component + real local HTTP/CSRF/DB. DOM events, not mocked service results. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {writeFileSync} from 'node:fs';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
export async function exerciseDraftTrashPanel(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:h.base+'/__mounted_trash',pretendToBeVisual:true});
 for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
 for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
 (globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 const session=h.sessions.get('admin')!;for(const cookie of session.cookie.split('; '))if(cookie.startsWith('csrf_token='))document.cookie=cookie;
 const user=(await h.request('admin','GET','/api/auth/user')).body;
 const requests:Array<{method:string;url:string;body?:any;status?:number}>=[],captures:Record<string,string>={},checks:string[]=[];
 const original=globalThis.fetch;
 globalThis.fetch=(async(input:any,init:any={})=>{
  const url=new URL(String(input),h.base);assert.equal(url.origin,h.base,'UI test cannot make external requests');
  const headers=new Headers(init.headers);headers.set('Cookie',session.cookie);
  const row={method:init.method??'GET',url:url.pathname+url.search,body:init.body?JSON.parse(init.body):undefined,status:undefined as number|undefined};requests.push(row);
  const response=await original(url.href,{...init,headers});row.status=response.status;return response;
 }) as typeof fetch;
 const {createRoot}=await import('react-dom/client'),{QueryClientProvider}=await import('@tanstack/react-query');
 const {queryClient,transitionProtectedActor}=await import('../../client/src/lib/queryClient');
 const {DraftTrashPanel}=await import('../../client/src/components/crm/DraftTrashPanel');
 await transitionProtectedActor(user);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
 const root=createRoot(document.getElementById('root')!);
 const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,25))});
 const wait=async(fn:()=>unknown,label:string)=>{for(let i=0;i<160;i++){if(fn())return;await flush()}throw Error(label+': '+document.body.textContent)};
 const text=()=>document.body.textContent??'';
 const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()===label)!;
 const click=async(element:HTMLElement)=>{assert.ok(element);assert.equal((element as HTMLButtonElement).disabled,false);await act(async()=>element.click());await flush();};
 const change=async(element:HTMLInputElement|HTMLSelectElement,value:string)=>{await act(async()=>{const proto=element.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(element,value);element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}));});await flush();};
 const selects=()=>[...document.querySelectorAll('select')];
 const commits=()=>requests.filter(r=>r.url.endsWith('/draft-trash/confirm')).length;
 // Choosing a draft runs the check on its own. No reason is typed and no box is ticked; one confirmation is left, and nothing changes before it.
 const review=async(name:string)=>{const before=commits();await wait(()=>[...document.querySelectorAll('li')].some(li=>li.textContent?.includes(name)),name+' appears');const row=[...document.querySelectorAll('li')].find(li=>li.textContent?.includes(name))!;await click(row.querySelector('button')!);await wait(()=>text().includes('This draft can be changed.'),'eligible impact');assert.ok(document.querySelector('[aria-label="Draft Trash impact review"] h3')!.textContent!.endsWith(': '+name),'the review names the exact draft');assert.equal(document.querySelectorAll('input,textarea').length,0,'no typed reason or tick box is asked for');assert.equal(commits(),before,'reading the impact changes nothing');};
 const pass=(label:string)=>{checks.push(label);console.log('PASS mounted UI '+label);};
 try{
  const campaign=(await h.pool.query("INSERT INTO campaigns(name,status,created_by,approved_revision) VALUES('UI isolated campaign','draft',$1,1) RETURNING id",[h.userId('admin')])).rows[0];
  const seq=(await h.pool.query("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('UI isolated sequence','paused','manual',$1) RETURNING id",[h.userId('admin')])).rows[0];
  await act(async()=>root.render(<QueryClientProvider client={queryClient}><DraftTrashPanel/></QueryClientProvider>));await wait(()=>!text().includes('Loading drafts'),'initial load');
  assert.equal(selects()[1].value,'trashed');pass('No-props mount defaults to Trash');
  await change(selects()[1],'available');await review('UI isolated campaign');
  assert.equal(button('Delete to Trash').disabled,false);assert.equal((await h.pool.query('SELECT status FROM campaigns WHERE id=$1',[campaign.id])).rows[0].status,'draft','the campaign stays a draft until it is confirmed');captures.impact=text();
  h.loseNextSuccessfulResponse('POST','/api/communications/draft-trash/confirm','truncate');await click(button('Delete to Trash'));await wait(()=>document.querySelector('[role="alert"]'),'retained response-loss error');captures.responseLoss=text();await click(button('Delete to Trash'));await wait(()=>text().includes('Moved to Trash.'),'Trash receipt');
  const commands=requests.filter(r=>r.url.endsWith('/draft-trash/confirm'));assert.equal(commands.length,2);assert.equal(commands[0].body.commandId,commands[1].body.commandId);assert.equal((await h.pool.query('SELECT status FROM campaigns WHERE id=$1',[campaign.id])).rows[0].status,'trashed');
  captures.trashed=text();pass('Real impact, one explicit confirmation, committed response loss and same-command retry move campaign once');
  await change(selects()[1],'trashed');await review('UI isolated campaign');await click(button('Restore for review'));await wait(()=>text().includes('Restored for review.'),'restore receipt');
  const restored=(await h.pool.query('SELECT status,approved_revision FROM campaigns WHERE id=$1',[campaign.id])).rows[0];assert.equal(restored.status,'draft');assert.equal(restored.approved_revision,null);captures.restored=text();pass('Actual restore control returns unapproved draft and discloses no resumed work');
  await change(selects()[0],'sequence');await change(selects()[1],'available');await review('UI isolated sequence');await click(button('Delete to Trash'));await wait(()=>text().includes('Moved to Trash.'),'sequence trash');await change(selects()[1],'trashed');await review('UI isolated sequence');await click(button('Restore for review'));await wait(()=>text().includes('Restored for review.'),'sequence restore');assert.equal((await h.pool.query('SELECT status FROM follow_up_sequences WHERE id=$1',[seq.id])).rows[0].status,'paused');pass('Sequence Delete to Trash and restore remain paused through actual UI/HTTP owners');
  const step=(await h.pool.query("INSERT INTO campaign_steps(campaign_id,step_order,step_type,subject,body_template) VALUES($1,1,'initial_outreach','UI removed original step','UI full retained step body') RETURNING id",[campaign.id])).rows[0];assert.equal((await h.request('admin','DELETE','/api/campaign-steps/'+step.id)).status,200);
  await change(selects()[0],'campaign_step');assert.equal(selects()[1].disabled,true);await review('UI removed original step');await click(button('Restore for review'));await wait(()=>text().includes('Restored for review.'),'step UI undo');assert.equal((await h.pool.query('SELECT body_template FROM campaign_steps WHERE id=$1',[step.id])).rows[0].body_template,'UI full retained step body');captures.stepUndo=text();pass('Removed editable step is discoverable in Trash and restored with original body and ID');
  assert.equal(h.externalCalls(),0);pass('Connected UI made zero provider requests');
 }finally{await act(async()=>root.unmount());queryClient.clear();globalThis.fetch=original;dom.window.close();writeFileSync('docs/crm-completion/qa/expanded-trash/drafts/mounted-ui.json',JSON.stringify({method:'Actual mounted component, DOM events, real registered HTTP/session/CSRF/database; no mocked results',checks,requests,captures},null,2)+'\n');}
}
