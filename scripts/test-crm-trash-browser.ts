import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {stage3BHttpFixture} from './fixtures/stage3-b-http';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
import {applyCertificationProviderDenyBoundary} from './certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
let vite:import('vite').ViteDevServer|undefined;
let devSocketServer:import('node:http').Server|undefined;
const httpOnly=process.argv.includes('--http-only');
const output='generated-artifacts/crm-trash-'+(httpOnly?'http':'browser');
const h=await stage3BHttpFixture(async app=>{
 for(const [file,name] of [['admin','registerAdminRoutes'],['notifications','registerNotificationsRoutes'],['merchants','registerMerchantsRoutes'],['outreach-queue','registerOutreachQueueRoutes'],['rate-review','registerRateReviewRoutes'],['tickets-tasks','registerTicketsTasksRoutes'],['inbox','registerInboxRoutes'],['live-chat','registerLiveChatRoutes'],['nba','registerNbaRoutes'],['contacts','registerContactsRoutes'],['deals','registerDealsRoutes'],['crm-operations','registerCrmOperationsRoutes'],['operations-admin','registerOperationsAdmin']]){const mod=await import('../server/routes/'+file);mod[name](app)}
 app.use('/api',(_req,res)=>res.status(501).json({message:'Unregistered isolated fixture service'}));
 if(httpOnly)return;
 if(process.argv.includes('--built')){
  const root=path.resolve('dist/public');
  app.use((await import('express')).default.static(root));
  app.get(/.*/,(_req,res)=>res.sendFile('index.html',{root}));
  return;
 }
 // Vite's default 24678 socket is shared across worktrees even with hmr:false.
 // Own a loopback ephemeral socket rather than attaching to another worker's port.
 devSocketServer=(await import('node:http')).createServer((_req,res)=>res.writeHead(404).end());
 await new Promise<void>(resolve=>devSocketServer!.listen(0,'127.0.0.1',resolve));
 const socketPort=(devSocketServer.address() as import('node:net').AddressInfo).port;
 vite=await (await import('vite')).createServer({configFile:path.resolve('vite.config.ts'),appType:'custom',cacheDir:path.resolve(output,'vite-cache'),server:{middlewareMode:true,host:'127.0.0.1',watch:null,hmr:{server:devSocketServer,host:'127.0.0.1',clientPort:socketPort}},plugins:[]});
 app.use(vite.middlewares);
 app.get(/.*/,async(req,res,next)=>{try{const html=await readFile(path.resolve('client/index.html'),'utf8');res.type('html').send(await vite!.transformIndexHtml(req.originalUrl,html))}catch(e){next(e)}});
},undefined,{backgroundProfile:'off'});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const evidence:any[]=[];
try{
 if(process.argv.includes('--review-deletion')){
  const target=new URL(process.env.DATABASE_URL!);
  assert.equal(process.env.NODE_ENV,'test');assert.match(target.pathname,/^\/test_crm_[a-z0-9_]+$/);
  assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
  process.env.LIBERTY_PERMANENT_DELETE='true';
 }
 const one=async(q:string,args:unknown[]=[]) =>(await h.pool.query(q,args)).rows[0];
 const company=await one("INSERT INTO companies(legal_name,created_by_user_id,record_class) VALUES('Design Journey Company',$1,'production') RETURNING id",[h.userId('agent')]);
 const contact=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Design','Journey','+15555550999',$1,'production') RETURNING id",[h.email('agent')]);
 await one("INSERT INTO contact_companies(company_id,contact_id,role,is_primary) VALUES($1,$2,'employee',true) RETURNING id",[company.id,contact.id]);
 const deal=await one("INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class) VALUES($1,$2,$3,'sales','New Lead','production') RETURNING id",[contact.id,company.id,h.email('agent')]);
 await one("INSERT INTO documents(contact_id,deal_id,type,file_name) VALUES($1,$2,'statement','Synthetic statement metadata.pdf') RETURNING id",[contact.id,deal.id]);
 await one("INSERT INTO merchant_mids(contact_id,deal_id,mid,status) VALUES($1,$2,'SYNTHETIC-DESIGN-999','assigned') RETURNING id",[contact.id,deal.id]);
 const serviceTicket=await one("INSERT INTO tickets(contact_id,subject,description,assigned_to) VALUES($1,'Synthetic service context','Browser fixture only',$2) RETURNING id",[contact.id,h.email('admin')]);
 const sequence=await one("INSERT INTO follow_up_sequences(name,status) VALUES('Synthetic paused sequence','paused') RETURNING id");
 await one("INSERT INTO sequence_enrollments(sequence_id,contact_id,deal_id,status) VALUES($1,$2,$3,'paused') RETURNING id",[sequence.id,contact.id,deal.id]);
 await h.pool.query('UPDATE users SET tour_completed_at=NOW()');
 if(!httpOnly)browser=await privateStage3Browser(h.base,h.sessions.get('admin')!.cookie,h.originalFetch,output,{reviewCapture:true,realInput:true});
 if(browser)await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});

 const headers={'X-Operations-Actor':h.userId('admin'),'X-Operations-Version':'1'};
 const request=async(method:string,path:string,body?:unknown)=>{const r=await h.request('admin',method,path,body,true,headers);assert.equal(r.status,200,JSON.stringify(r.body));return r.body};
 const preview=async(kind:string,operation:string,ids:number[])=>request('POST','/api/operations/recovery/preview',{kind,operation,ids,filterSnapshot:{}});
 const commit=async(p:any,commandId=crypto.randomUUID())=>request('POST','/api/operations/recovery/confirm',{selectionId:p.id,fingerprint:p.fingerprint,commandId,confirmed:true});
 const state=async(kind:string,id:number)=>(await request('GET',`/api/operations/recovery/states?kind=${kind}&ids=${id}`)).states[id];
 const c2=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Trash','Second','+15555550888',$1,'production') RETURNING id",[h.email('agent')]);
 const bulk=await preview('contact','trash',[contact.id,c2.id]);assert.equal(bulk.matched,2);assert.equal(bulk.blocked,0);
 assert.equal((await one('SELECT archived_at FROM contacts WHERE id=$1',[contact.id])).archived_at,null,'preview/cancel has no lifecycle effect');
 await one("INSERT INTO tasks(contact_id,title,assigned_to) VALUES($1,'Retained linked task',$2) RETURNING id",[contact.id,h.email('agent')]);
 const stale=await h.request('admin','POST','/api/operations/recovery/confirm',{selectionId:bulk.id,fingerprint:bulk.fingerprint,commandId:crypto.randomUUID(),confirmed:true},true,headers);assert.equal(stale.status,409);
 assert.equal((await one('SELECT archived_at FROM contacts WHERE id=$1',[c2.id])).archived_at,null,'stale bulk is atomic');
 await h.pool.query("UPDATE sequence_enrollments SET status='active' WHERE contact_id=$1",[contact.id]);
 const fresh=await preview('contact','trash',[contact.id,c2.id]);const command=crypto.randomUUID();assert.equal((await commit(fresh,command)).changed,2);assert.equal((await commit(fresh,command)).replayed,true);
 assert.equal(await state('contact',contact.id),'trash');assert.equal((await one('SELECT status FROM sequence_enrollments WHERE contact_id=$1',[contact.id])).status,'paused');
 assert.equal(Number((await one('SELECT count(*) n FROM deals WHERE id=$1 AND archived_at IS NULL',[deal.id])).n),1,'no contact-to-deal cascade');
 assert.equal(Number((await one('SELECT count(*) n FROM contact_companies WHERE contact_id=$1',[contact.id])).n),1);
 assert.equal(Number((await one('SELECT count(*) n FROM documents WHERE contact_id=$1',[contact.id])).n),1);
 for(const role of ['agent','merchant','partner'])assert.equal((await h.request(role,'GET',`/api/operations/recovery/states?kind=contact&ids=${contact.id}`)).status,403);
 for(const role of ['agent','merchant','partner'])assert.equal((await h.request(role,'POST','/api/operations/recovery/preview',{kind:'contact',operation:'trash',ids:[contact.id]},true,{'X-Operations-Actor':h.userId(role),'X-Operations-Version':'1'})).status,403);
 const invalid=await h.request('admin','GET','/api/operations/recovery/states?kind=contact&ids=1,0');assert.equal(invalid.status,400);
 const retainedDetail=await request('GET',`/api/contacts/${contact.id}/detail?section=overview`);assert.ok(retainedDetail.contact.archivedAt,'detail retains restore classification');
 await commit(await preview('contact','restore',[contact.id,c2.id]));assert.equal(await state('contact',contact.id),'active');assert.equal((await one('SELECT status FROM sequence_enrollments WHERE contact_id=$1',[contact.id])).status,'paused');
 const archived=await preview('contact','archive',[c2.id]);await commit(archived);assert.equal(await state('contact',c2.id),'archive');await commit(await preview('contact','restore',[c2.id]));
 const dealTrash=await preview('deal','trash',[deal.id]);assert.equal(dealTrash.blocked,0);await commit(dealTrash);assert.equal(await state('deal',deal.id),'trash');
 await commit(await preview('contact','trash',[contact.id]));const blockedDealRestore=await preview('deal','restore',[deal.id]);assert.equal(blockedDealRestore.blocked,1,'retained contact blocks opportunity restore');
 await commit(await preview('contact','restore',[contact.id]));await commit(await preview('deal','restore',[deal.id]));assert.equal(await state('deal',deal.id),'active');
 assert.equal(h.externalCalls(),0);
 evidence.push({http:'real authenticated routes + CSRF',bulk:2,staleDependencyAtomic:true,replay:true,retainedLinks:true,restoreSameIds:true,noResume:true,roleDenials:3,externalEffects:0});console.log('PASS HTTP Trash authority, atomic bulk, replay, retained graph, state distinction and restore');
 if(browser){
 const press=async(key:string)=>{const vk=key==='Enter'?13:key==='Escape'?27:9;await browser!.call('Input.dispatchKeyEvent',{type:'keyDown',key,windowsVirtualKeyCode:vk,...(key==='Enter'?{text:'\r'}:{})});await browser!.call('Input.dispatchKeyEvent',{type:'keyUp',key,windowsVirtualKeyCode:vk})};
 const activate=async(selector:string)=>{assert.equal(await browser!.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.scrollIntoView({block:'center'});e.focus();return document.activeElement===e})()`),true,'focus '+selector);await press('Enter')};
 /** Opens a row or record menu with the keyboard and picks one item by its words. */
 const choose=async(trigger:string,item:string)=>{await activate(trigger);await wait(`[...document.querySelectorAll('[role=menuitem]')].some(e=>e.textContent.trim()===${JSON.stringify(item)})`);await browser!.evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()===${JSON.stringify(item)}).focus()`);await press('Enter')};
 const wait=async(expression:string)=>{for(let n=0;n<160;n++){if(await browser!.evaluate(expression))return;await new Promise(r=>setTimeout(r,50))}throw new Error('Timed out '+expression+'\n'+(await browser!.text()).slice(-4000))};
 for(const width of [1440,375]){
  await browser.call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  if(process.argv.includes('--review-deletion')){
   const name="Review welcome packet "+width;
   const {id}=await one("INSERT INTO tasks(title) VALUES($1) RETURNING id",[name]);
   await one("INSERT INTO crm_work_trash(object_kind,object_id,trashed_by,reason) VALUES('task',$1,$2,'Duplicate entry')",[id,h.userId('admin')]);
   await browser.navigate('/dashboard/trash?section=all');
   await browser.waitFor(new RegExp(name));
   const button=await browser.evaluate(`(()=>{const item=[...document.querySelectorAll("li")].find(e=>e.querySelector('h3')?.textContent===${JSON.stringify(name)});
    const b=[...item.querySelectorAll('button')].find(e=>e.textContent==='Delete permanently');if(!b)return false;b.id='synthetic-delete';return true})()`);
   assert.ok(button);await browser.click('#synthetic-delete');await browser.waitFor(/Type .* to confirm/);
   const confirm='[role="dialog"] button.bg-destructive';
   await wait(`!!document.querySelector('${confirm}')?.disabled`);
   assert.ok(await browser.evaluate(`(()=>{const modal=document.querySelector('[role="dialog"]');
    const title=modal.querySelector('h2').getBoundingClientRect(),close=modal.querySelector('button.absolute').getBoundingClientRect();
    return title.right<=close.left-4||title.top>=close.bottom+4})()`),'Record name must clear the close button');
   await browser.screenshot('permanent-review-'+width);
   await browser.set('[role="dialog"] input',name);
   await browser.evaluate(`(()=>{const el=document.querySelector('[role="dialog"] select');el.value='duplicate';el.dispatchEvent(new Event('change',{bubbles:true}))})()`);
   await wait(`document.querySelector('${confirm}')?.disabled===false`);
   await browser.click(confirm);
   await wait(`!document.querySelector('[role="dialog"]')`);
   assert.equal(await one('SELECT id FROM tasks WHERE id=$1',[id]),undefined);
   assert.ok(await one("SELECT 1 FROM crm_deletion_audit WHERE kind='task' AND record_key=$1 AND actor_id=$2",[String(id),h.userId('admin')]));
   console.log("PASS exact-name permanent deletion in built staff Trash",width);
  }
  await browser.navigate('/dashboard/contacts-leads?tab=companies&companyQuery=Design%20Journey');
  const actions=`[data-testid="company-actions-${company.id}"]`;
  await wait(`!!document.querySelector('${actions}')`);
  assert.equal(await browser.evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Delete to Trash')`),false,'the list shows no delete button outside the row menu');
  await choose(actions,'Delete to Trash');
  // Trash can be undone, so the drawer checks the record as soon as it opens and never asks for a typed reason.
  await wait(`document.querySelector('[data-testid="record-change-drawer"]')?.innerText.includes('1 of 1 cannot change, so nothing will be saved.')`);
  // This company still has open work, so the check names it and refuses the confirmation.
  assert.equal(await browser.evaluate(`document.querySelector('[data-testid="record-change-drawer"]').innerText.includes('Finish or cancel these first')&&document.querySelector('[data-testid="confirm-record-change"]').disabled`),true,'open linked work blocks company Trash');
  assert.equal(await browser.evaluate(`document.querySelectorAll('[data-testid="record-change-drawer"] input,[data-testid="record-change-drawer"] textarea').length`),0,'company Trash asks for no typed reason');
  assert.equal(await browser.evaluate(`document.querySelector('[data-testid="record-change-drawer"]').innerText.includes('Design Journey Company')`),true,'the review names the exact company');
  await wait(`(()=>{const box=document.querySelector('[role="dialog"]')?.getBoundingClientRect();return !!box&&box.x>=0&&box.right<=innerWidth+1&&box.y>=0&&box.bottom<=innerHeight+1})()`);
  await new Promise(resolve=>setTimeout(resolve,350));
  await browser.screenshot('company-trash-preview-'+width);
  await activate('[data-testid="cancel-record-change"]');
  await wait(`!document.querySelector('[data-testid="record-change-drawer"]')`);
  assert.equal(await one("SELECT 1 FROM crm_master_record_retention WHERE kind='company' AND record_id=$1",[company.id]),undefined,'opening and cancelling the company review changes nothing');
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true);
  console.log('PASS company row menu, Delete to Trash and cancel',width);
  const more='[data-testid="contact-more-actions"]';
  await browser.navigate('/dashboard/contacts/'+contact.id);await wait(`!!document.querySelector('${more}')`);
  await choose(more,'Delete to Trash');await wait(`document.querySelector('[data-testid="recovery-impact-dialog"]')?.innerText.includes('Design Journey')`);
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true);
  for(let n=0;n<5;n++){await press('Tab');assert.equal(await browser.evaluate(`!!document.activeElement.closest('[role="dialog"]')`),true,'dialog contains keyboard focus')}
  await browser.screenshot('contact-trash-preview-'+width);await activate('[data-testid="cancel-local-change"]');assert.equal(await state('contact',contact.id),'active');
  await choose(more,'Delete to Trash');await wait(`document.querySelector('[data-testid="confirm-local-change"]')?.disabled===false`);await activate('[data-testid="confirm-local-change"]');await wait(`!!document.querySelector('[data-testid="restore-contact-${contact.id}"]')`);assert.equal(await state('contact',contact.id),'trash');await wait(`document.body.innerText.includes('In Trash')`);
  assert.equal(await browser.evaluate(`!!document.querySelector('[data-testid="retained-contact-summary"]') && !document.body.innerText.match(/Edit contact|Log Call|New Task|Company links could not be read/i)`),true,'Trashed contact is read only and avoids the active-company lookup');
  await wait(`document.getAnimations().every(a=>a.playState!=='running'||a.effect?.getTiming().iterations===Infinity)`);
  await browser.screenshot('contact-in-trash-'+width);
  await activate(`[data-testid="restore-contact-${contact.id}"]`);await browser.waitFor(/Restore .*Design Journey.*\?/);await wait(`document.querySelector('[data-testid="confirm-local-change"]')?.disabled===false`);await activate('[data-testid="confirm-local-change"]');await wait(`!!document.querySelector('${more}')`);assert.equal(await state('contact',contact.id),'active');
  await browser.navigate('/dashboard/pipeline?view=list');await wait(`!!document.querySelector('${width===375?`.crm-pipeline-mobile-record `:'tbody '}[data-testid="button-deal-actions-${deal.id}"]')`);
  await activate(`${width===375?`.crm-pipeline-mobile-record `:'tbody '}[data-testid="button-deal-actions-${deal.id}"]`);await wait(`!!document.querySelector('[role="menu"] [data-testid="${width===375?'mobile':'list'}-trash-deal-${deal.id}"]')`);
  await activate(`[data-testid="${width===375?'mobile':'list'}-trash-deal-${deal.id}"]`);await wait(`document.querySelector('[data-testid="confirm-local-change"]')?.disabled===false`);await browser.screenshot('opportunity-trash-preview-'+width);await activate('[data-testid="confirm-local-change"]');await wait(`!document.querySelector('[data-testid="recovery-impact-dialog"]')`);assert.equal(await state('deal',deal.id),'trash');
  await commit(await preview('deal','restore',[deal.id]));assert.equal(await state('deal',deal.id),'active');
  evidence.push({width,contactDetail:'native keyboard Trash/cancel/confirm/restore',opportunityList:'native keyboard named Trash review',focusContained:true,rootOverflow:false});console.log('PASS keyboard Trash journeys',width);
 }
 assert.deepEqual(browser.exceptions,[]);assert.equal(h.externalCalls(),0);
 }
}finally{
 try{await mkdir(output,{recursive:true});await writeFile(output+"/trace.json",JSON.stringify({evidence,requests:browser?.requests,exceptions:browser?.exceptions,externalCalls:h.externalCalls()},null,2))}
 finally{await Promise.allSettled([browser?.close(),vite?.close(),new Promise<void>(resolve=>devSocketServer?devSocketServer.close(()=>resolve()):resolve()),h.close()]);await rm(path.resolve(output,"vite-cache"),{recursive:true,force:true})}
}
