import assert from 'node:assert/strict';import {build} from 'esbuild';import {createRequire} from 'node:module';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
(globalThis as any).window={location:{search:''}};
(globalThis as any).__companyHeader={actor:{id:'staff',role:'agent'},query:()=>({data:{items:[{id:8,legalName:'Named Company',recordClass:'production',workspaceSteward:'Casey Owner',ownerId:'casey',editVersion:1,mainContact:{id:4,name:'Priya Main',phone:'3055550142',email:null},contactCount:1,openOpportunities:1,lifecycleStage:'New Lead',lastCommunicationAt:'2026-12-23T12:00:00Z',lastDealUpdate:null,nextAction:'Call recorded contact'}],total:1,nextCursor:null,countScope:'Authorized children'},isLoading:false,isError:false,refetch:async()=>{}})};
const mocks:Record<string,string>={
 'wouter':`import React from 'react';export const useLocation=()=>['/dashboard/companies/8',()=>{}];export const useSearch=()=>'';export const useParams=()=>({id:'8'});export const useRoute=()=>[true,{id:'8'}];export const Link=({children,href,...props})=>React.createElement('a',{href,...props},children);`,
 '@tanstack/react-query':`export const useQuery=o=>globalThis.__companyHeader.query(o.queryKey);export const useMutation=()=>({mutate(){},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});`,
 '@/hooks/use-crm-query':`export const useCrmQuery=o=>globalThis.__companyHeader.query(o.queryKey);export const useCrmActorIdentity=()=>'fixture';`,
 '@/hooks/use-auth':`export const useAuth=()=>({user:globalThis.__companyHeader.actor});`,
 '@/hooks/use-owned-toast':`export const useOwnedToast=()=>({toast(){}});`,
 '@/hooks/use-toast':`export const useToast=()=>({toast(){}});export const toast=()=>{};`,
 '@/hooks/use-operations-request':`export const useOperationsScopeReset=()=>{};export const useOperationsRequest=()=>()=>{};`,
 '@/lib/queryClient':`export const apiRequest=()=>{};export const protectedContextToken=()=>'fixture';export const protectedScope=()=>({id:'fixture'});export const queryClient={invalidateQueries:async()=>{}};`,
};
const result=await build({entryPoints:['client/src/pages/dashboard/CompanyDirectory.tsx'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',loader:{'.css':'empty'},logLevel:'error',plugins:[{name:'header-fixture',setup(b){b.onResolve({filter:/.*/},a=>{const path=/\/use-(auth|crm-query|toast|owned-toast|operations-request)$/.test(a.path)?'@/hooks/'+a.path.split('/').at(-1):/\/queryClient$/.test(a.path)?'@/lib/queryClient':a.path;return mocks[path]?{path,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}))}}]});
const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);const Page=(module.exports as any).default;
const html=renderToStaticMarkup(<Page/>);
for(const text of ['Companies (1)','Named Company','Casey Owner','Priya Main','(305) 555-0142','New Lead','Call recorded contact','Dec 23, 2026'])assert.ok(html.includes(text),'Company directory includes '+text);
assert.equal((html.match(/scope="col"/g)??[]).length,7,'Six facts and one actions column render');
assert.ok(!html.includes('Delete to Trash'),'No row shows a delete button; it is inside the row menu');
assert.equal((html.match(/Actions for Named Company/g)??[]).length>0,true,'Each row has one actions menu');
console.log('PASS 11 actual Company directory component assertions; presentation fixture only');
delete (globalThis as any).__companyHeader;
delete (globalThis as any).window;
