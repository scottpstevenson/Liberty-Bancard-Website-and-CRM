/** Task-owned source mount of the actual no-props component and registered DB owners. */
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
export async function serveDraftTrashFixture(h:Awaited<ReturnType<typeof stage3BHttpFixture>>){
 const directory=mkdtempSync(path.join(tmpdir(),'crm-draft-trash-browser-'));
 const output='artifacts/communications/draft-trash';
 await h.pool.query("INSERT INTO campaigns(name,status,created_by,approved_revision) VALUES('Browser removable campaign','draft',$1,1)",[h.userId('admin')]);
 await h.pool.query("INSERT INTO follow_up_sequences(name,status,trigger_type,created_by) VALUES('Browser removable sequence','paused','manual',$1)",[h.userId('admin')]);
 const editable=(await h.pool.query("INSERT INTO campaigns(name,status,created_by) VALUES('Browser step undo campaign','draft',$1) RETURNING id",[h.userId('admin')])).rows[0];
 const step=(await h.pool.query("INSERT INTO campaign_steps(campaign_id,step_order,step_type,subject,body_template) VALUES($1,1,'initial_outreach','Browser original step','Retained browser body') RETURNING id",[editable.id])).rows[0];
 // Exercise the ordinary existing editable-step route; it now retains undo.
 const deleted=await h.request('admin','DELETE','/api/campaign-steps/'+step.id);if(deleted.status!==200)throw Error('Fixture step setup refused');
 const manifest={base:h.base,email:h.email('admin'),password:h.password,directory,stepId:step.id};
 writeFileSync(path.join(directory,'manifest.json'),JSON.stringify(manifest),{mode:0o600});writeFileSync(path.join(output,'browser-location.txt'),directory+'\n');
 h.app.get('/__draft_fixture',(_req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self';script-src 'self' 'unsafe-inline' 'unsafe-eval';style-src 'self' 'unsafe-inline';img-src 'self' data:;font-src 'self' data:;connect-src 'self'");res.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__draft_fixture.tsx"></script></body></html>`)});
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import{QueryClientProvider}from'@tanstack/react-query';import{DraftTrashPanel}from'/src/components/crm/DraftTrashPanel';import{queryClient,transitionProtectedActor}from'/src/lib/queryClient';import'/src/index.css';
 const auth=await fetch('/api/auth/user');if(!auth.ok){document.getElementById('root').innerHTML='<form id="login"><label>Email<input id="email" name="email"></label><label>Password<input id="password" name="password" type="password"></label><button>Sign in to local fixture</button><p id="error"></p></form>';document.getElementById('login').onsubmit=async e=>{e.preventDefault();const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value,password:document.getElementById('password').value})});if(r.ok)location.reload();else document.getElementById('error').textContent='Login refused';};}else{const user=await auth.json();await transitionProtectedActor(user);createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><main className="mx-auto max-w-5xl p-6"><p>Isolated local fixture · real component and DB handlers · no providers</p><DraftTrashPanel/></main></QueryClientProvider>);}`;
 const cache=path.join(directory,'source');mkdirSync(cache,{recursive:true});
 const {createServer}=await import('vite'),react=(await import('@vitejs/plugin-react')).default,tailwind=(await import('@tailwindcss/vite')).default;
 const vite=await createServer({configFile:false,root:path.resolve('client'),envDir:cache,cacheDir:path.join(cache,'cache'),optimizeDeps:{entries:[],include:['react','react-dom/client','@tanstack/react-query'],esbuildOptions:{sourcemap:false}},plugins:[tailwind(),react()],resolve:{alias:{'@':path.resolve('client/src'),'@shared':path.resolve('shared')}},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
 h.app.get('/__draft_fixture.tsx',async(_req,res)=>{try{const result=await vite.pluginContainer.transform(entry,path.resolve('client/__draft_fixture.tsx'));res.type('application/javascript').send(result?.code??entry)}catch(e){res.status(500).send(String(e));}});
 h.app.use(vite.middlewares);
 console.log('READY '+h.base+'/__draft_fixture');
 try{await new Promise<void>(resolve=>{const timer=setTimeout(resolve,30*60*1000);process.once('SIGTERM',()=>{clearTimeout(timer);resolve()});process.once('SIGINT',()=>{clearTimeout(timer);resolve()})});
 writeFileSync(path.join(output,'browser-final-db.json'),JSON.stringify({campaigns:(await h.pool.query('SELECT id,name,status,approved_revision,content_revision FROM campaigns ORDER BY id')).rows,sequences:(await h.pool.query('SELECT id,name,status,version FROM follow_up_sequences ORDER BY id')).rows,trash:(await h.pool.query('SELECT kind,object_id,state,version FROM crm_draft_trash ORDER BY kind,object_id')).rows,steps:(await h.pool.query('SELECT id,subject,body_template FROM campaign_steps ORDER BY id')).rows,removedSteps:(await h.pool.query('SELECT step_id,state,version FROM crm_campaign_step_trash ORDER BY step_id')).rows,providerCalls:h.externalCalls()},null,2)+'\n');
 }finally{await vite.close();rmSync(directory,{recursive:true,force:true});}
}
