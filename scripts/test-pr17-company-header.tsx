import assert from 'node:assert/strict';import {build} from 'esbuild';import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
(globalThis as any).__companyHeader={actor:{id:'staff',role:'admin',email:'staff@example.test',accountVersion:1},query:(key:unknown[])=>{
 const path=String(key[0]);const company={id:8,legalName:'Named Company',managementType:'owner_operated',editVersion:1,localState:'active',stewardName:'Casey Owner',mainContact:{id:4,name:'Priya Main',phone:'3055550142',email:'priya@example.test'},monthlyVolume:{value:'25000',source:'company'}};
 const facets=Object.fromEntries(['activity','contacts','opportunities','marketing','documents','accounts','service'].map(k=>[k,{items:[],total:0,restricted:false}]));
 const data=path.startsWith('/api/crm/original-request')?{data:[],canOpen:false}:path.endsWith('/partner-referrals')?{items:[],hasMore:false}:path==='/api/companies/8'?company:path.endsWith('/work')?{opportunities:[{id:3,stage:'New Lead',pipeline:'sales'}],work:[{id:7,title:'Call the recorded contact',status:'open'}],service:[]}:path.endsWith('/facets')?{steward:'Casey Owner',scope:'Recorded company',facets}:[];
 return {data,isLoading:false,isError:false,error:null,refetch:async()=>{}};
}};
const mocks:Record<string,string>={
 'wouter':`import React from 'react';export const useLocation=()=>['/dashboard/companies/8',()=>{}];export const useSearch=()=>'';export const useParams=()=>({id:'8'});export const useRoute=()=>[true,{id:'8'}];export const Link=({children,href,...props})=>React.createElement('a',{href,...props},children);`,
 '@tanstack/react-query':`export const useQuery=o=>globalThis.__companyHeader.query(o.queryKey);export const useMutation=()=>({mutate(){},isPending:false});export const useQueryClient=()=>({invalidateQueries:async()=>{}});`,
 '@/hooks/use-crm-query':`export const useCrmQuery=o=>globalThis.__companyHeader.query(o.queryKey);export const useCrmActorIdentity=()=>'fixture';`,
 '@/hooks/use-auth':`export const useAuth=()=>({user:globalThis.__companyHeader.actor});`,
 '@/hooks/use-owned-toast':`export const useOwnedToast=()=>({toast(){}});`,
 '@/hooks/use-toast':`export const useToast=()=>({toast(){}});export const toast=()=>{};`,
 '@/hooks/use-operations-request':`export const useOperationsScopeReset=()=>{};export const useOperationsRequest=()=>()=>{};`,
 '@/lib/queryClient':`export const apiRequest=()=>{};export const protectedContextToken=()=>'fixture';export const protectedScope=()=>({id:'fixture'});export const queryClient={invalidateQueries:async()=>{}};export const parseApiRequestError=()=>null;`,
};
const result=await build({entryPoints:['client/src/pages/dashboard/CompanyDetail.tsx'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',loader:{'.css':'empty'},logLevel:'error',plugins:[{name:'header-fixture',setup(b){b.onResolve({filter:/.*/},a=>{const path=/\/use-(auth|crm-query|toast|owned-toast|operations-request)$/.test(a.path)?'@/hooks/'+a.path.split('/').at(-1):/\/queryClient$/.test(a.path)?'@/lib/queryClient':a.path;return mocks[path]?{path,namespace:'fixture'}:undefined});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}))}}]});
const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);const Page=(module.exports as any).default;
const html=renderToStaticMarkup(<Page/>);
assert.equal((html.match(/>Edit (?:record|details)</g)??[]).length,1,'Company page has one field-edit entry');
for(const text of ['Casey Owner','Deals','New Lead','Next steps','Call the recorded contact','Main contact','href="tel:3055550142"','href="mailto:priya@example.test"','Priya Main','(305) 555-0142','priya@example.test','Monthly volume','$25,000'])assert.ok(html.includes(text),'Company page includes '+text);
assert.ok(html.indexOf('Who to contact')<html.indexOf('Next steps')&&html.indexOf('Next steps')<html.indexOf('data-testid="company-deals"')&&html.indexOf('data-testid="company-deals"')<html.indexOf('Company details'),'Who to contact, next steps and deals come before the details');
assert.ok(!html.includes('Workspace steward'),'One Owner line, not an owner and a steward');
assert.ok(html.indexOf('btn-back-company')<html.indexOf('Named Company')&&html.indexOf('Named Company')<html.indexOf('Edit details'),'Header order is Back, name, actions');
const page=readFileSync('client/src/pages/dashboard/CompanyDetail.tsx','utf8'),menu=page.slice(page.indexOf('company-more-actions'),page.indexOf('</RowMenu>'));
assert.ok(menu.includes('Archive')&&menu.includes('Delete to Trash')&&!html.includes('Delete to Trash'),'Archive and Trash sit only inside the actions menu');
console.log('PASS 18 actual Company component header assertions; presentation fixture only');
delete (globalThis as any).__companyHeader;
