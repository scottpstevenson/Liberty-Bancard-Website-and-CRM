import assert from 'node:assert/strict';import React,{act} from 'react';import {JSDOM} from 'jsdom';
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/dashboard'});for(const n of ['window','document','navigator','HTMLElement','Element','Node','Event','MutationObserver'])Object.defineProperty(globalThis,n,{configurable:true,value:n==='window'?dom.window:(dom.window as any)[n]});Object.assign(globalThis,{React,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=await import('react-dom/client');const {QueryClientProvider}=await import('@tanstack/react-query');const {queryClient,transitionProtectedActor}=await import('../client/src/lib/queryClient');const {default:DashboardErrorState}=await import('../client/src/components/DashboardErrorState');const {TechnicalDetails}=await import('../client/src/components/crm/TechnicalDetails');
const root=createRoot(document.getElementById('root')!);queryClient.setDefaultOptions({queries:{enabled:false,retry:false,gcTime:0}});let retries=0;
try{
 for(const role of ['agent','manager','admin']){const user={id:'copy-'+role,role,email:role+'@example.test',accountVersion:1};await act(async()=>{await transitionProtectedActor(user as any);queryClient.setQueryData(['/api/auth/user'],user)});
 await act(async()=>root.render(<QueryClientProvider client={queryClient}><DashboardErrorState message="Unexpected end of JSON input" onRetry={()=>retries++}/><TechnicalDetails text="TRANSPORT OUTCOME UNKNOWN" testId="diagnostic"/></QueryClientProvider>));
 assert.ok(!document.querySelector('[data-testid="text-error-message"]')?.textContent?.includes('JSON'),'staff error message must be readable');assert.equal(document.querySelectorAll('[data-testid="button-retry"]').length,1);await act(async()=>{(document.querySelector('[data-testid="button-retry"]') as HTMLElement).click()});
 assert.equal(!!document.querySelector('[data-testid="diagnostic"]'),role==='admin','raw diagnostics are admin-only and collapsed');assert.equal(document.querySelector('details')?.hasAttribute('open')??false,false);
 }
 const {workflowGuides}=await import('../client/src/components/crm/WorkflowHelp');assert.ok(workflowGuides.every(g=>g.owner.trim().length>0),'every guide has a named maintainer');
 assert.equal(retries,3);console.log('PASS raw parse/transport failures have plain messages, one functioning retry and collapsed admin-only diagnostics');
}finally{await act(async()=>root.unmount());queryClient.clear();dom.window.close()}
