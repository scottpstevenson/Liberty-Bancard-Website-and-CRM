import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const pending={id:'request',oldPercent:50,proposedPercent:34,requestedBy:'first-admin',requestedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),consumedAt:null,expectedUpdatedAt:'2026-12-23T12:00:00.000Z'};
(globalThis as any).__splitRequests={items:[pending]};
const mocks:Record<string,string>={
 '@/hooks/use-crm-query':`export const useCrmQuery=()=>({data:globalThis.__splitRequests,refetch(){}});`,
 '@tanstack/react-query':`export const useMutation=()=>({mutate(){},isPending:false});`,
 '@/lib/queryClient':`export const apiRequest=()=>{throw Error('No writes in render fixture')};export const queryClient={invalidateQueries(){}};export const parseApiRequestError=()=>({reason:undefined});`,
};
const result=await build({entryPoints:['client/src/components/crm/AgentSplitApproval.tsx'],bundle:true,write:false,packages:'external',platform:'node',format:'cjs',jsx:'automatic',logLevel:'error',plugins:[{name:'split-fixture',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js'}));}}]});
const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
const Component=(module.exports as any).AgentSplitApproval;
const render=(actorId:string,isAdmin=true)=>renderToStaticMarkup(<Component agentId={1} currentPercent={50} updatedAt={pending.expectedUpdatedAt} actorId={actorId} isAdmin={isAdmin}/>);
assert.ok(render('first-admin').includes('A different administrator must approve your request.'));
assert.ok(!render('first-admin').includes('approve-split-request'));
assert.ok(render('second-admin').includes('approve-split-request'));
assert.ok(render('second-admin').includes('Recorded residuals and payouts stay unchanged.'));
assert.ok(!render('manager',false).includes('approve-split-request'));
assert.ok(!render('manager',false).includes('request-split-approval'));
(globalThis as any).__splitRequests={items:[{...pending,expectedUpdatedAt:null}]};
assert.ok(render('second-admin').includes('Stale'));
assert.ok(!render('second-admin').includes('approve-split-request'));
(globalThis as any).__splitRequests={items:[{...pending,expiresAt:'2000-01-01T00:00:00Z'}]};
assert.ok(render('second-admin').includes('Expired'));
assert.ok(!render('second-admin').includes('approve-split-request'));
(globalThis as any).__splitRequests={items:[{...pending,consumedAt:new Date().toISOString()}]};
assert.ok(render('second-admin').includes('Approved and applied'));
assert.ok(!render('second-admin').includes('approve-split-request'));
delete (globalThis as any).__splitRequests;
console.log('PASS actual split approval component: distinct admins, manager read-only, stale, expired and applied states.');
