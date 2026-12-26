/** Native interaction check only. Actual components; synthetic read/auth modules; no DB, providers or writes. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import express from 'express';
import {mkdir,writeFile} from 'node:fs/promises';
import {privateStage3Browser} from './fixtures/private-stage3-browser';
const output='generated-artifacts/crm-thirteen-review-2026-12-23/controls';
const fixture={id:1,title:'Reviewing statements and recording a safe next action',category:'Getting Started',content:'<p>Review <strong>processing</strong> &amp; fees.</p>\n## Next action\n[Read the guide](https://example.invalid/guide)',tags:[],viewCount:0,helpfulCount:0};
const mocks:Record<string,string>={
 '@/hooks/use-auth':`export const useAuth=()=>({user:{id:'synthetic',role:'admin'},isLoading:false});`,
 '@tanstack/react-query':`export const useQuery=()=>({data:[${JSON.stringify(fixture)}],isLoading:false,isPending:false,isError:false,dataUpdatedAt:Date.now(),refetch:async()=>{}});export const useMutation=()=>({mutate(){throw Error('Read-only fixture')},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});`,
 '@/hooks/use-crm-query':`export {useQuery as useCrmQuery} from '@tanstack/react-query';export const useCrmActorIdentity=()=>"synthetic";`,
 '@/hooks/use-toast':`export const useToast=()=>({toast(){}});`,
 '@/lib/queryClient':`export const apiRequest=()=>{throw Error('No writes allowed')};export const queryClient={invalidateQueries:async()=>{}};export const protectedScope=()=>({id:'synthetic'});export const parseApiRequestError=m=>({message:String(m),code:undefined});`,
};
const result=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import KB from '@/pages/dashboard/KnowledgeBase';import{WorkflowHelp}from'@/components/crm/WorkflowHelp';import{HeaderUtilities}from'@/components/crm/HeaderUtilities';import{ThemeProvider}from'@/components/ThemeProvider';function Guides(){const [open,setOpen]=React.useState(false);return <ThemeProvider><HeaderUtilities onHelp={()=>setOpen(true)}/><WorkflowHelp role="admin" openTour={()=>{}} open={open} onOpenChange={setOpen}/></ThemeProvider>}import{EmployeeCrmProvider}from'@/components/crm/employee-crm-context';import{TooltipProvider}from'@/components/ui/tooltip';createRoot(document.getElementById('root')).render(<EmployeeCrmProvider enabled><TooltipProvider>{location.pathname==='/dashboard/knowledge-base'?<KB/>:<Guides/>}</TooltipProvider></EmployeeCrmProvider>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'esm',jsx:'automatic',logLevel:'error',alias:{'@':process.cwd()+'/client/src','@shared':process.cwd()+'/shared'},plugins:[{name:'explicit-read-only-fixtures',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
const app=express();app.get('/fixture.js',(_req,res)=>res.type('js').send(result.outputFiles[0].text));app.get(/.*/,(_req,res)=>res.send('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;padding:16px}button{padding:12px}button:focus-visible{outline:3px solid blue} [role=dialog]{position:fixed;inset:3%;background:white;border:1px solid;padding:20px;overflow:auto}details{margin:16px}button{cursor:pointer}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>'));
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+(server.address() as any).port;
let b:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const evidence:any[]=[];
try{
 b=await privateStage3Browser(base,'',fetch,output,{realInput:true});
 const enter=async()=>{await b!.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await b!.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})};
 await b.navigate('/dashboard/knowledge-base');await b.waitFor(/Reviewing statements/);
 assert.ok(!/[<>]|&amp;|\[Read/.test(await b.evaluate('document.querySelector("[data-testid=text-content-1]").innerText')));
 await b.evaluate('document.querySelector("[data-testid=button-read-article-1]").focus()');await enter();
 for(let n=0;n<40&&await b.evaluate('document.querySelector("[data-testid=button-read-article-1]").getAttribute("aria-expanded")')!=='true';n++)await new Promise(r=>setTimeout(r,25));
 assert.equal(await b.evaluate('document.querySelector("[data-testid=button-read-article-1]").getAttribute("aria-expanded")'),'true');
 evidence.push({actualKnowledgeComponent:true,plainExcerpt:true,nativeEnterExpands:true,authAndReadModules:'synthetic isolated component fixtures; no authority claim'});
 for(const [area,url] of [['Work','/dashboard/tasks-appointments?tab=tasks'],['Records','/dashboard/contacts-leads?tab=people'],['Inbox','/dashboard/comms-hub'],['Sales','/dashboard/pipeline'],['Merchants','/dashboard/portfolio']]){
  await b.navigate(url);for(let n=0;n<80&&!await b.evaluate('!!document.querySelector("[data-testid=button-header-more]")');n++)await new Promise(r=>setTimeout(r,25));await b.evaluate('document.querySelector("[data-testid=button-header-more]").focus()');await enter();for(let n=0;n<80&&!await b.evaluate('!!document.querySelector("[data-testid=button-tour-help]")');n++)await new Promise(r=>setTimeout(r,25));assert.ok(await b.evaluate('!!document.querySelector("[data-testid=button-tour-help]")'));
  await b.evaluate('document.querySelector("[data-testid=button-tour-help]").focus()');await enter();await b.waitFor(/Workflow guides/);
  assert.equal(await b.evaluate(`!![...document.querySelectorAll('[role=dialog] details')].find(d=>d.open&&/Guide owner: \\S.* Updated December 25, 2026/.test(d.innerText)&&d.innerText.includes(${JSON.stringify({Work:'Handle an inquiry',Records:'Work with a company',Inbox:'Send or log a reply',Sales:'Move an opportunity',Merchants:'Onboard a merchant'}[area])}))`),true);
  const links=await b.evaluate(`(()=>{const d=[...document.querySelectorAll('[role=dialog] details')].find(d=>d.open);return [...d.querySelectorAll('a')].map(a=>a.getAttribute('href'))})()`);assert.ok(links.length>=3);assert.ok(links.every((href:string)=>href.startsWith('/dashboard/')));
  evidence.push({area,nativeEnterOpensContextualGuide:true,contentVersion:3,links,departmentApproval:'not claimed'});
 }
 assert.deepEqual(b.exceptions,[]);assert.equal(b.requests.length,0);console.log('PASS actual KnowledgeBase native Enter and five contextual guide components; no DB/API/provider requests');
}finally{await mkdir(output,{recursive:true});await writeFile(output+'/evidence.json',JSON.stringify({scope:'Actual component interaction only; synthetic auth/query fixtures; lightweight styles are not product visual evidence',evidence,exceptions:b?.exceptions},null,2));await b?.close();await new Promise<void>(resolve=>server.close(()=>resolve()))}
