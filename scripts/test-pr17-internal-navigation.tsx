import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/dashboard/intake',pretendToBeVisual:true});
for(const name of ['window','document','location','history','navigator','HTMLElement','Element','Node','Event','MouseEvent','CustomEvent'])Object.defineProperty(globalThis,name,{configurable:true,value:name==='window'?dom.window:(dom.window as any)[name]});
Object.assign(globalThis,{React,IS_REACT_ACT_ENVIRONMENT:true,addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window),dispatchEvent:window.dispatchEvent.bind(window)});
const {createRoot}=await import('react-dom/client');const {QueryClient,QueryClientProvider}=await import('@tanstack/react-query');const {IntakeStatementReview}=await import('../client/src/components/intake/IntakeStatementReview');
const query=new QueryClient({defaultOptions:{queries:{gcTime:0}}});const root=createRoot(document.getElementById('root')!);
const evidence:any={taskId:1,state:'linked',request:{sourceType:'statement_upload',requestReceipt:'synthetic-review'},file:{state:'retained',documentId:9,fileName:'Synthetic.pdf',review:{state:'present',reviewId:8,status:'reviewed'}}};
try{
 await act(async()=>root.render(<QueryClientProvider client={query}><IntakeStatementReview evidence={evidence} onCreated={()=>{}}/></QueryClientProvider>));
 const link=document.querySelector('a')!;const click=new dom.window.MouseEvent('click',{bubbles:true,cancelable:true,button:0});await act(async()=>link.dispatchEvent(click));
 assert.equal(click.defaultPrevented,true,'internal navigation must use the client router, preserving the mounted application');assert.equal(location.pathname+location.search,'/dashboard/statement-review?documentId=9');
 const modified=new dom.window.MouseEvent('click',{bubbles:true,cancelable:true,button:0,ctrlKey:true});await act(async()=>link.dispatchEvent(modified));assert.equal(modified.defaultPrevented,false,'modified clicks retain browser semantics');
 console.log('PASS internal record link uses client navigation, preserves exact identity/query, and retains modified-click semantics');
}finally{await act(async()=>root.unmount());query.clear();dom.window.close()}
