import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import React from 'react';
import {Router} from 'wouter';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const actor={id:'fixture',role:'admin',email:'staff@fixture.invalid',accountVersion:1,authEpoch:0};
let scenario='ready';
const fixtureUser={id:'staff-1',firstName:'Rendered',lastName:'User',email:'rendered@fixture.invalid',role:'agent',accountState:'active',accountVersion:1,createdAt:'2026-12-01T12:00:00Z',authProvider:'password',emailVerified:null,totpEnabled:false,permissions:[]};
const fixtureAgent={...fixtureUser,id:1,firstName:'Rendered',lastName:'Agent',status:'active',commissionSplitPercent:50,totalDeals:0,totalRevenue:'0',updatedAt:'2026-12-01T12:00:00Z'};
(globalThis as any).__directoryPresentation={actor,query:(key:unknown[])=>{
 const path=String(key[0]);let data:any;
 if(path==='/api/tickets')data={data:scenario==='empty'?[]:[{id:1,subject:'Rendered service ticket',description:'Local fixture',status:'New Ticket',priority:'Normal',category:'Other',createdAt:'2026-12-01T12:00:00Z',authorityFence:0,assignedTo:'staff@fixture.invalid',canonicalAssignee:'staff@fixture.invalid'}],total:scenario==='empty'?0:207,next:scenario==='empty'?null:2};
 else if(path==='/api/admin/users')data={items:scenario==='empty'?[]:[fixtureUser],total:scenario==='empty'?0:57,twoFactor:{staff:1,without:1,people:['Rendered User']}};
 else if(path==='/api/agents'&&key[1]==='directory')data={items:scenario==='empty'?[]:[fixtureAgent],total:scenario==='empty'?0:57};
 else if(path==='/api/agents')data=[fixtureAgent];
 else if(path==='/api/deals')data={data:[]};
 else if(path.includes('mfa-settings'))data={mfaRequired:false};
 else if(path.includes('rep-metrics'))data=undefined;
 else data=[];
 const governed=path==='/api/tickets'||path==='/api/admin/users'||(path==='/api/agents'&&key[1]==='directory');
 return {data:governed&&scenario==='error'?undefined:data,isLoading:governed&&scenario==='loading',isError:governed&&scenario==='error',error:governed&&scenario==='error'?new Error('synthetic unavailable'):null,refetch:async()=>{},dataUpdatedAt:Date.now()};
}};
const mocks:Record<string,string>={
 'wouter':`import React from 'react';export const useLocation=()=>['/dashboard/service',()=>{}];export const useSearch=()=>'';export const useParams=()=>({});export const useRoute=()=>[true,{}];export const Link=({children,href,...props})=>React.createElement('a',{href,...props},children);`,
 '@tanstack/react-query':`export const useQuery=o=>o.enabled===false?{data:undefined,isLoading:false,isError:false}:globalThis.__directoryPresentation.query(o.queryKey);export const useMutation=()=>({mutate(){},mutateAsync:async()=>{},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});`,
 '@/hooks/use-crm-query':`export const useCrmQuery=o=>o.enabled===false?{data:undefined,isLoading:false,isError:false}:globalThis.__directoryPresentation.query(o.queryKey);export const useCrmActorIdentity=()=>"synthetic-render";`,
 '@/hooks/use-auth':`export const useAuth=()=>({user:globalThis.__directoryPresentation.actor,isLoading:false});`,
 '@/hooks/use-toast':`export const useToast=()=>({toast(){}});export const toast=()=>{};`,
 '@/lib/queryClient':`export const apiRequest=()=>{throw Error('No requests during presentation test')};export const queryClient={invalidateQueries:async()=>{}};export const protectedScope=()=>({id:'fixture'});export const protectedContextToken=()=>'fixture';export const parseApiRequestError=()=>({reason:undefined});`,
 '@/hooks/use-operations-request':`export const useOperationsRequest=()=>async()=>{throw Error('No requests during presentation test')};export const useOperationsScopeReset=()=>{};`,
};
for(const [page,expected] of [['UserManagement',['User account status','Active accounts','Test accounts','Logins turned off','Invite sales rep','Rendered User','57 matching records','Filters','Two-factor','1 of 1 staff member','Copy reminder']],['Tickets',['Service queue','207 matching tickets','Sort applies to all matches','Select all tickets on this page','Assigned to']],['AgentManagement',['Agent profile status','Active agents','Test agents','Archived and pending','Rendered Agent','57 matching records','Filters','Actions']]] as const){
 const result=await build({entryPoints:['client/src/pages/dashboard/'+page+'.tsx'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',logLevel:'error',plugins:[{name:'presentation-context',setup(b){b.onResolve({filter:/.*/},a=>{const path=/\/use-(auth|crm-query|toast|operations-request)$/.test(a.path)?'@/hooks/'+a.path.split('/').at(-1):a.path;return mocks[path]?{path,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
 const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);const Page=(module.exports as any).default;
 scenario='ready';const ready=renderToStaticMarkup(<Router ssrPath="/dashboard/service" ssrSearch=""><Page/></Router>);for(const text of expected)assert.ok(ready.includes(text),page+': '+text);
 scenario='error';const error=renderToStaticMarkup(<Router ssrPath="/dashboard/service" ssrSearch=""><Page/></Router>);assert.ok(/could not be loaded|is unavailable right now/i.test(error),page+': a failed read says so');assert.ok(!/0 matching|No accounts match|No agents/.test(error),page+': a failed read is never shown as an empty list');assert.ok(!error.includes('rendered@fixture.invalid'));
 scenario='empty';const empty=renderToStaticMarkup(<Router ssrPath="/dashboard/service" ssrSearch=""><Page/></Router>);assert.ok(/0 matching (records|tickets)/.test(empty));assert.ok(!empty.includes('rendered@fixture.invalid'));
 console.log('PASS '+page+' actual component presentation with isolated query/auth fixtures: preserved filter labels, server population count, table controls, error and empty states');
}
delete (globalThis as any).__directoryPresentation;
