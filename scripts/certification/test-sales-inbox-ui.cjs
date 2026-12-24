const {JSDOM}=require('jsdom'),assert=require('node:assert/strict');
const dom=new JSDOM('<div id="root"></div>',{url:'https://example.invalid/dashboard/comms-hub?view=sales',pretendToBeVisual:true});
for(const k of ['window','document','HTMLElement','HTMLInputElement','HTMLButtonElement','DocumentFragment','Element','SVGElement','Node','NodeFilter','MutationObserver','Event','CustomEvent','MouseEvent','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','localStorage','sessionStorage','location','history'])global[k]=dom.window[k];
global.dispatchEvent=window.dispatchEvent.bind(window);global.addEventListener=window.addEventListener.bind(window);global.removeEventListener=window.removeEventListener.bind(window);global.PopStateEvent=window.PopStateEvent;window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const msg={id:"1:1",from:"sample@example.invalid",kind:"prospect",subject:"Example inquiry",body:"Can I get a quote?",account:"sales@example.invalid",replyTo:"sample@example.invalid"};
const seen=[];
global.fetch=async(url,init)=>{
 const s=String(url);seen.push(s);assert.equal(init?.method||'GET','GET');
 const data=s.endsWith('conversation')?{messages:[{...msg,id:'sent-1',body:'Original outreach'},msg]}:s.endsWith('/status')?{state:'current'}:s.includes('?')?{account:msg.account,items:[msg],nextPage:null}:msg;
 return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}})
};
(async()=>{
const bundle=await require('esbuild').build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import Sales from './client/src/pages/dashboard/SalesInbox';
const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={qc}><Sales/></QueryClientProvider>);`,resolveDir:process.cwd(),loader:'tsx'},platform:'node',packages:'external',bundle:true,write:false,jsx:'automatic',plugins:[{name:'fake-user',setup(b){b.onResolve({filter:/\/use-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:"export const useAuth=()=>({user:{id:'fixture',role:'admin'}})"}))}}]});
new Function("require",bundle.outputFiles[0].text)(require);
const wait=async(f)=>{for(let i=0;i<80;i++){let v=f();if(v)return v;await new Promise(r=>setTimeout(r,20))}throw Error(document.body.textContent.slice(-350)+seen.slice(-3))};
for(const [title,category] of [['Warm-up','warmup'],['Bounces','bounce'],['Auto-replies','auto_reply'],['Prospect replies','prospect'],['Example inquiry',''],['Full conversation','']]){
 (await wait(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(title)))).click();
 if(category)await wait(()=>seen.some(s=>s.includes('category='+category)));
}
await wait(()=>document.querySelector('[role=dialog]')?.textContent.includes('Original outreach'));
assert(document.querySelector('[role=dialog]').textContent.includes(msg.body));
document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
await wait(()=>!document.querySelector('[role=dialog]'));
assert(seen.some(s=>s.includes('category=inbox'))&&!seen.some(s=>s.includes('category=all')),'The mailbox opens without warm-up mail');
console.log('PASS filters, fullscreen, sent and received bodies, Escape');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
