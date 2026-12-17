const {JSDOM}=require('jsdom'),assert=require('node:assert/strict');
const dom=new JSDOM('<div id="root"></div>',{url:'https://example.invalid/dashboard/comms-hub?view=sales',pretendToBeVisual:true});
for(const k of ['window','document','HTMLElement','HTMLInputElement','HTMLButtonElement','Node','NodeFilter','MutationObserver','Event','CustomEvent','MouseEvent','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','localStorage','sessionStorage','location','history'])global[k]=dom.window[k];
global.dispatchEvent=window.dispatchEvent.bind(window);global.addEventListener=window.addEventListener.bind(window);global.removeEventListener=window.removeEventListener.bind(window);global.PopStateEvent=window.PopStateEvent;
const sentAt='2026-12-17T02:45:45.000Z', bouncedAt='2026-12-17T02:45:53.000Z';
const item={id:1,source:'seed',recipient:'fixture@example.invalid',sender:'sales@example.invalid',subject:'Test delivery',status:'bounced',rejection:'554 5.7.1 HM08',sentAt,bouncedAt,groupName:'SFP staff test',step:1};
const seen=[];
global.fetch=async(url,init)=>{
  assert.equal(init?.method||'GET','GET');
  const s=String(url);seen.push(s);
  assert(s.startsWith('/api/inbox/sent-email'));
  return new Response(JSON.stringify({items:[item],nextPage:null}),{headers:{'Content-Type':'application/json'}});
};
(async()=>{
const bundle=await require('esbuild').build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import Sales from './client/src/pages/dashboard/SentEmail';import {SfpStaffEmailTest} from './client/src/components/dashboard/SfpStaffEmailTest';
const qc=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnMount:false}}});
qc.setQueryData(['/api/canonical-enrichment/seed-test/status'],{outboundPause:{seedLease:{eligible:false}},receipts:[{idempotencyKey:'fake',occurrenceId:'abc',state:'sent',stepOrder:1,finishedAt:'2026-12-17T02:45:45Z',bouncedAt:'2026-12-17T02:45:53Z',rejection:'554 5.7.1 HM08'}]});
qc.setQueryData(['/api/canonical-enrichment/seed-test/rendering'],{packages:[]});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={qc}><Sales/><SfpStaffEmailTest/></QueryClientProvider>);`,resolveDir:process.cwd(),loader:'tsx'},platform:'node',packages:'external',bundle:true,write:false,jsx:'automatic',plugins:[{name:'fake-user',setup(b){b.onResolve({filter:/\/use-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:"export const useAuth=()=>({user:{id:'fixture',role:'admin'}})"}))}}]});
new Function("require",bundle.outputFiles[0].text)(require);
const wait=async(f)=>{for(let i=0;i<80;i++){let v=f();if(v)return v;await new Promise(r=>setTimeout(r,20))}throw Error(document.body.textContent.slice(-350)+seen.slice(-3))};
await wait(()=>document.querySelector('tbody')?.textContent.includes('554 5.7.1 HM08'));
const card=document.querySelector('[data-testid=sfp-staff-email-test]');
assert(card.textContent.includes('Bounced · 554 5.7.1 HM08'));
assert(!card.textContent.includes('Waiting for reply'));
assert(!document.querySelector('tbody').textContent.includes('Unknown'));
assert(document.querySelector('tbody').querySelector('time').dateTime===sentAt);
assert(document.querySelectorAll('time[datetime="'+bouncedAt+'"]').length>=2);
console.log('PASS staff receipts and Sent Emails desktop/mobile rejection and timestamp');process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
