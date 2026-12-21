import { test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { createRequire } from "node:module";
const { JSDOM }: { JSDOM: new (html:string, options:{url:string}) => {window: Window & typeof globalThis} } =
  createRequire(import.meta.url)("jsdom");
import { setMode } from "../../client/src/lib/measurement-mode";
import { usePublicIntake } from "../../client/src/hooks/use-public-intake";
import { sendStatementUpload } from "../../client/src/lib/public-intake";
import { requestEvidence } from "../services/intake-evidence";

test("form fallback renders only when needed and stays separate across requests", async () => {
  const {window} = new JSDOM('<div id="root"></div>', {url:"https://libertybancard.com/about-contact"});
  const {document,sessionStorage,localStorage} = window;
  const requests:RequestInit[]=[];
  Object.assign(globalThis,{React,window,document,sessionStorage,localStorage,IS_REACT_ACT_ENVIRONMENT:true,
    fetch:async (_url:string,init:RequestInit)=>{
      requests.push(init);
      return Response.json({success:true,requestReceipt:"abc-123"});
    }});
  setMode("opt-in");
  let form!:ReturnType<typeof usePublicIntake>;
  function Example(){
    form=usePublicIntake("general_inquiry","/api/public/get-started");
    return form.state.phase==="saved" ? null : form.sourceField;
  }
  const root=createRoot(document.getElementById("root")!);
  await act(async()=>root.render(React.createElement(Example)));
  const select=document.querySelector("select")!;
  assert.equal(select.required,false);
  select.value="Facebook";
  await act(async()=>{await form.submit({mode:"general_inquiry"})});
  assert.equal(requests.length,1);
  const headers=Object.fromEntries(new Headers(requests[0].headers).entries());
  const facts=requestEvidence({headers,socket:{remoteAddress:"127.0.0.1"}} as any).facts;
  assert.equal(facts.reportedSource,"Facebook");
  assert.equal(facts.source,undefined);
  assert.doesNotMatch(JSON.stringify([sessionStorage,localStorage,requests[0].body]),/Facebook/);
  await act(async()=>form.dismiss());
  assert.equal(document.querySelector("select")!.value,"");
  window.history.replaceState(null,"","/?utm_source=google&utm_medium=cpc");
  setMode("opt-out");
  await act(async()=>{window.dispatchEvent(new window.Event("lb:consent-changed"))});
  assert.equal(document.querySelector("select"),null);
  setMode("blocked");
  await act(async()=>{window.dispatchEvent(new window.Event("lb:consent-changed"))});
  assert.equal(document.querySelector("select")!.value,"");
  await act(async()=>root.unmount());
  window.close();
});

test("multipart statement upload sends the separate answer without ad consent",async()=>{
  setMode("blocked");
  const headers=new Headers();
  class FakeUpload extends EventTarget {
    upload=new EventTarget();
    open(){}
    setRequestHeader(k:string,v:string){headers.set(k,v)}
    send(){this.dispatchEvent(new Event("load"))}
  }
  Object.assign(globalThis,{XMLHttpRequest:FakeUpload});
  await sendStatementUpload(new FormData(),"test-key",()=>{},"Google Search");
  assert.equal(headers.get("x-liberty-reported-source"),"Google Search");
  assert.equal(headers.get("x-liberty-visit"),null);
});
