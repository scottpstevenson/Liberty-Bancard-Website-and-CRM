import assert from "node:assert/strict";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {build} from "esbuild";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const saved="2026-12-24T12:00:00Z";
const inventory={saved,items:[],contacts:'10',active:'8',reviewable:'5',priority:'2',affiliated:'3',confirmed_location:'2',parent_only:'1',affiliation_uncertain:'4',unmatched:'1',historical_direct:'2'};
let state="current";
(globalThis as any).__directoryView=()=>({data:{...inventory,ready:true,groups:[],freshness:{state,savedAt:saved,lastFailureAt:saved}},isError:false,isLoading:false,refetch:async()=>{}});
const mocks:Record<string,string>={
  '@/hooks/use-auth':`export const useAuth=()=>({user:{id:'fixture',role:'admin'},isLoading:false});`,
  '@/hooks/use-owner-names':`export const useOwnerNames=()=>(owner)=>owner;`,
  '@tanstack/react-query':`export const keepPreviousData=(d)=>d;export const useQuery=({queryKey})=>queryKey[0].endsWith('/email-coverage')?{data:{total:101,missing:1,unvalidated:93,stale:3,unusable:4,other:0,current:0,screening:{total:90,domains:81,checkedAt:'2026-12-25T12:00:00Z',ok:70,a_only:10,dead_domain:9,dns_indeterminate:1}}}:globalThis.__directoryView();export const useMutation=()=>({mutate(){},isPending:false,isError:false});`,
  '@/lib/queryClient':`export const queryClient={invalidateQueries(){}};export const apiRequest=()=>{throw new Error('No requests in presentation checks')};`,
  'wouter':`import React from 'react';export const useLocation=()=>['/',()=>{}];export const Link=({children,href,...props})=>React.createElement('a',{href,...props},children);`,
};
try {
  for(const [path,symbol] of [['client/src/components/crm/Directory.tsx','DirectoryPanel'],['client/src/pages/dashboard/MerchantOpportunities.tsx','default'],['client/src/pages/dashboard/LeadOps/EmailCoveragePanel.tsx','EmailCoveragePanel']]) {
    const result=await build({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',logLevel:'error',plugins:[{name:'local-directory-fixtures',setup(b){
      b.onResolve({filter:/.*/},a=>{const path=/\/use-auth$/.test(a.path)?'@/hooks/use-auth':a.path;return mocks[path]?{path,namespace:'fixture'}:undefined;});
      b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));
    }}]});
    const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
    const Page=(module.exports as any)[symbol];
    state='current';const current=renderToStaticMarkup(<Page/>);assert(!current.includes('Inventory refresh failed'));
    if(symbol==='DirectoryPanel')for(const text of ['Confirmed location','Parent company only','Uncertain affiliation','Stored direct business links','these totals overlap'])assert(current.includes(text),text);
    if(symbol==='EmailCoveragePanel'){for(const text of ['101 contacts are ready by phone alone','No email','Unvalidated','Validation expired','90 contacts across 81 domains','Mail server listed','DNS inconclusive'])assert(current.includes(text),text);console.log('PASS '+symbol);continue;}
    if(symbol==='default')assert(!current.includes('ready by phone alone'),'email coverage moved to Data health');
    state='failed';const failed=renderToStaticMarkup(<Page/>);assert(failed.includes('role="alert"'));assert(failed.includes('previous complete inventory'));assert(failed.includes('Automatic refresh is held'));
    state='incomplete';assert(renderToStaticMarkup(<Page/>).includes('Some saved inventory is missing'));
    state='stale';assert(renderToStaticMarkup(<Page/>).includes('Saved inventory needs a refresh'));
    console.log('PASS '+symbol+' actual component: affiliation labels, overlapping counts and saved/failed/incomplete/stale presentation');
  }
} finally {delete (globalThis as any).__directoryView;}
