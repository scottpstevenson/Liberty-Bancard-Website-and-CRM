/** Inspected owner connected DOM/HTTP assertions; independent execution and QA output. */
/** Actual component + real local HTTP/CSRF/DB. DOM events, not mocked service results. */
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {writeFileSync} from 'node:fs';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
export async function exerciseCompanyDirectoryActions(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const {JSDOM}=await import('jsdom');const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:h.base+'/__mounted_trash',pretendToBeVisual:true});
 for(const name of ['window','document','location','history','sessionStorage','navigator','HTMLElement','Element','Node','Event','MouseEvent','MutationObserver','CustomEvent','DocumentFragment','NodeFilter','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','getComputedStyle'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
 for(const key of ['addEventListener','removeEventListener','dispatchEvent'])Object.defineProperty(globalThis,key,{configurable:true,value:(dom.window as any)[key].bind(dom.window)});
 window.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}})) as any;(globalThis as any).ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};
 (globalThis as any).React=React;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 let session=h.sessions.get('admin')!;for(const cookie of session.cookie.split('; '))if(cookie.startsWith('csrf_token='))document.cookie=cookie;
 const user=(await h.request('admin','GET','/api/auth/user')).body;const agentUser=(await h.request('agent','GET','/api/auth/user')).body;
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
 const {default:CompanyDirectory}=await import('../../client/src/pages/dashboard/CompanyDirectory');
 await transitionProtectedActor(user);queryClient.setDefaultOptions({queries:{retry:false,gcTime:0}});queryClient.setQueryData(['/api/auth/user'],user);
 const root=createRoot(document.getElementById('root')!);
 const flush=()=>act(async()=>{await new Promise(r=>setTimeout(r,25))});
 const wait=async(fn:()=>unknown,label:string)=>{for(let i=0;i<160;i++){if(fn())return;await flush()}throw Error(label+': '+document.body.textContent)};
 const text=()=>document.body.textContent??'';
 const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()===label)!;
 const click=async(element:HTMLElement)=>{assert.ok(element);assert.equal((element as HTMLButtonElement).disabled,false);await act(async()=>element.click());await flush();};
 const change=async(element:HTMLInputElement|HTMLSelectElement,value:string)=>{await act(async()=>{const proto=element.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(element,value);element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}));});await flush();};
 const selects=()=>[...document.querySelectorAll('select')];
 const review=async(name:string)=>{await wait(()=>[...document.querySelectorAll('li')].some(li=>li.textContent?.includes(name)),name+' appears');const row=[...document.querySelectorAll('li')].find(li=>li.textContent?.includes(name))!;await click(row.querySelector('button')!);await change(document.querySelector('input:not([type="checkbox"])')!,'Reviewed exact synthetic UI Trash change');await click(button('Review exact impact'));await wait(()=>text().includes('Eligible for this local change.'),'eligible impact');};
 const acknowledge=async()=>{await click(document.querySelector('input[type="checkbox"]')!);};
 const pass=(label:string)=>{checks.push(label);console.log('PASS mounted UI '+label);};
 try{
  const company=(await h.pool.query("INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Mounted row action company','production',$1) RETURNING *",[h.userId('agent')])).rows[0];
  const contact=(await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Row','Member','2025550142',$1,'production') RETURNING id",[h.email('agent')])).rows[0];
  await h.pool.query("INSERT INTO contact_companies(company_id,contact_id,role,is_primary) VALUES($1,$2,'employee',true)",[company.id,contact.id]);
  await act(async()=>root.render(<QueryClientProvider client={queryClient}><CompanyDirectory/></QueryClientProvider>));
  const group=()=>document.querySelector('[data-testid="company-actions-'+company.id+'"]');
  // One row menu: every change, including Delete to Trash, sits inside it.
  // Opening it needs real layout, so scripts/test-crm-trash-browser.ts does that; here the drawer it opens is mounted directly.
  await wait(group,'Exact company active row offers one menu');
  assert.equal(group()!.getAttribute('aria-haspopup'),'menu');
  assert.ok(![...document.querySelectorAll('button')].some(b=>/Delete to Trash|Edit record/.test(b.textContent??'')),'no change button sits on the row');pass('Active Company row exposes one menu and no destructive button');
  const {RecordChangeDrawer}=await import('../../client/src/components/crm/RecordChangeActions');
  const drawer=(open:boolean)=>act(async()=>root.render(<QueryClientProvider client={queryClient}><CompanyDirectory/><RecordChangeDrawer kind="company" ids={[company.id]} masterAction="trash" open={open} onOpenChange={next=>{if(!next)void drawer(false)}}/></QueryClientProvider>));
  window.confirm=()=>true;await drawer(true);await wait(()=>text().includes('Ready:')&&text().includes('Mounted row action company'),'the check runs on its own and names the real company');captures.namedImpact=text();
  // No reason is typed: the drawer shows the exact impact and leaves one confirmation, which this test does not press.
  assert.equal(document.querySelectorAll('[data-testid=record-change-drawer] input,[data-testid=record-change-drawer] textarea').length,0,'no typed reason is asked for');
  assert.equal((document.querySelector('[data-testid=confirm-record-change]') as HTMLButtonElement).textContent,'Delete to Trash');
  assert.ok(requests.some(r=>r.url==='/api/records/local-changes/preview'&&r.status===200));assert.ok(!requests.some(r=>r.url==='/api/records/local-changes/confirm'),'reading the impact changes nothing');
  await click(button('Cancel'));await wait(()=>!document.querySelector('[role="dialog"]'),'trash cancelled');
  assert.equal((await h.pool.query("SELECT count(*)::int n FROM crm_master_record_retention WHERE kind='company' AND record_id=$1",[company.id])).rows[0].n,0);
  assert.deepEqual((await h.pool.query('SELECT * FROM companies WHERE id=$1',[company.id])).rows[0],company);pass('Row Trash uses real named HTTP impact, one unpressed confirmation and cancel leaves exact source/state unchanged');
  await act(async()=>root.render(null));
  session=h.sessions.get('agent')!;await transitionProtectedActor(agentUser);queryClient.setQueryData(['/api/auth/user'],agentUser);
  await act(async()=>root.render(<QueryClientProvider client={queryClient}><CompanyDirectory key="agent"/></QueryClientProvider>));
  await wait(()=>text().includes('Mounted row action company'),'Owning rep can read company');
  const refused=await h.request('agent','POST','/api/records/local-changes/preview',{kind:'company',ids:[company.id],patch:{retention:'trashed'},reason:'Rep must not change this company',expectedActorId:h.userId('agent'),expectedAccountVersion:agentUser.accountVersion});
  assert.ok([403,404].includes(refused.status),'server refuses a rep company change: '+refused.status+' '+JSON.stringify(refused.body));pass('Existing private rep read rights retained without new Edit/Delete grants');
  assert.equal(h.externalCalls(),0);pass('Connected Company row made zero provider calls');
 }finally{await act(async()=>root.unmount());queryClient.clear();globalThis.fetch=original;dom.window.close();writeFileSync('docs/crm-completion/qa/expanded-trash/request-master/company-list-ui.json',JSON.stringify({method:'Independent actual component DOM events and real local HTTP/session/CSRF/database; no mocked results',checks,requests,captures},null,2)+'\n');}
}
