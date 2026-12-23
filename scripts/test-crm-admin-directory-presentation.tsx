import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const actor={id:'fixture',role:'admin',email:'staff@fixture.invalid',accountVersion:1,authEpoch:0};
let scenario='ready';
const fixtureUser={id:'staff-1',firstName:'Rendered',lastName:'User',email:'rendered@fixture.invalid',role:'agent',accountState:'active',accountVersion:1,createdAt:'2026-12-01T12:00:00Z',authProvider:'password',emailVerified:null,totpEnabled:false,permissions:[]};
const fixtureAgent={...fixtureUser,id:1,firstName:'Rendered',lastName:'Agent',status:'active',commissionSplitPercent:50,totalDeals:0,totalRevenue:'0',updatedAt:'2026-12-01T12:00:00Z'};
(globalThis as any).__directoryPresentation={actor,query:(key:unknown[])=>{
 const path=String(key[0]);let data:any;
 if(path==='/api/admin/users')data={items:scenario==='empty'?[]:[fixtureUser],total:scenario==='empty'?0:57};
 else if(path==='/api/agents'&&key[1]==='directory')data={items:scenario==='empty'?[]:[fixtureAgent],total:scenario==='empty'?0:57};
 else if(path==='/api/agents')data=[fixtureAgent];
 else if(path==='/api/deals')data={data:[]};
 else if(path.includes('mfa-settings'))data={mfaRequired:false};
 else if(path.includes('rep-metrics'))data=undefined;
 else data=[];
 const governed=path==='/api/admin/users'||(path==='/api/agents'&&key[1]==='directory');
 return {data:governed&&scenario==='error'?undefined:data,isLoading:governed&&scenario==='loading',isError:governed&&scenario==='error',error:governed&&scenario==='error'?new Error('synthetic unavailable'):null,refetch:async()=>{},dataUpdatedAt:Date.now()};
}};
const mocks:Record<string,string>={
 '@tanstack/react-query':`export const useQuery=o=>o.enabled===false?{data:undefined,isLoading:false,isError:false}:globalThis.__directoryPresentation.query(o.queryKey);export const useMutation=()=>({mutate(){},mutateAsync:async()=>{},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});`,
 '@/hooks/use-crm-query':`export const useCrmQuery=o=>o.enabled===false?{data:undefined,isLoading:false,isError:false}:globalThis.__directoryPresentation.query(o.queryKey);export const useCrmActorIdentity=()=>"synthetic-render";`,
 '@/hooks/use-auth':`export const useAuth=()=>({user:globalThis.__directoryPresentation.actor,isLoading:false});`,
 '@/hooks/use-toast':`export const useToast=()=>({toast(){}});export const toast=()=>{};`,
 '@/lib/queryClient':`export const apiRequest=()=>{throw Error('No requests during presentation test')};export const queryClient={invalidateQueries:async()=>{}};export const protectedScope=()=>({id:'fixture'});`,
};
for(const [page,expected] of [['UserManagement',['User account status','Active humans','Test identities','Deactivated logins','Add user / invite rep','Rendered','57 matching records','Visible columns','Density']],['AgentManagement',['Agent profile status','Active humans','Test identities','Inactive / archived profiles','Rendered','57 matching records','Visible columns','Density','Edit']]] as const){
 const result=await build({entryPoints:['client/src/pages/dashboard/'+page+'.tsx'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',logLevel:'error',plugins:[{name:'presentation-context',setup(b){b.onResolve({filter:/.*/},a=>{const path=/\/use-(auth|crm-query|toast)$/.test(a.path)?'@/hooks/'+a.path.split('/').at(-1):a.path;return mocks[path]?{path,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js'}));}}]});
 const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);const Page=(module.exports as any).default;
 scenario='ready';const ready=renderToStaticMarkup(<Page/>);for(const text of expected)assert.ok(ready.includes(text),page+': '+text);
 scenario='error';const error=renderToStaticMarkup(<Page/>);assert.ok(/unavailable|Failed to load/i.test(error));assert.ok(!error.includes('rendered@fixture.invalid'));
 scenario='empty';const empty=renderToStaticMarkup(<Page/>);assert.ok(/0 matching records/.test(empty));assert.ok(!empty.includes('rendered@fixture.invalid'));
 console.log('PASS '+page+' actual component presentation with isolated query/auth fixtures: preserved design filter labels, current row, server count, display controls, error and empty states');
}
delete (globalThis as any).__directoryPresentation;
