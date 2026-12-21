import assert from "node:assert/strict";
import { test } from "node:test";
import { setMode } from "../../client/src/lib/measurement-mode";
import { captureUTMParams, intakeVisitHeaders } from "../../client/src/lib/utm";
import { requestEvidence, capture } from "../services/intake-evidence";

function init(search="", unavailable=false) {
  const values=new Map<string,string>();
  const location = {pathname:"/",search,hostname:"libertybancard.com"};
  Object.assign(globalThis,{window:{location},document:{referrer:"https://example.org/path?private=1"},
    sessionStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{if(unavailable)throw Error();values.set(k,v)},removeItem:(k:string)=>values.delete(k)},
    localStorage:{getItem:()=>null}});
  setMode("opt-out");
  return location;
}
function request(answer?:string) {
  const headers=Object.fromEntries(Object.entries(intakeVisitHeaders(answer)).map(([k,v])=>[k.toLowerCase(),v]));
  return {headers,socket:{remoteAddress:"127.0.0.1"}} as any;
}
test("first and latest campaigns survive an internal untagged contact form",()=>{
  const loc=init("?utm_source=google&utm_medium=cpc&gclid=private");
  captureUTMParams();
  loc.search="?utm_source=meta&utm_medium=paid_social&fbclid=private";
  captureUTMParams();
  loc.pathname="/about-contact";loc.search="?utm_content=only";
  const req=request();
  const f=requestEvidence(req).facts;
  assert.equal(f.source,"google");assert.equal(f.latestSource,"meta");
  assert.equal(f.latestMedium,"paid_social");assert.equal(f.referrer,"example.org");
  assert.equal(f.metaClick,true);assert.doesNotMatch(JSON.stringify(req),/private/);
});
test("unavailable storage keeps allowed page evidence and excludes protected routes",()=>{
  const loc=init("?utm_source=google&gclid=secret",true);
  const f=requestEvidence(request()).facts;
  assert.equal(f.googleClick,true);assert.equal(f.latestSource,"google");
  assert.equal(f.referrer,"example.org");
  loc.pathname="/merchant-application";
  assert.equal(requestEvidence(request()).facts.source,undefined);
  assert.equal(requestEvidence(request()).facts.googleClick,false);
});
test("self-report remains separate through opt-out, validation and receipt storage",async()=>{
  init("?utm_source=meta");setMode("blocked");
  const req=request("Google ad");
  const f=requestEvidence(req).facts;
  assert.equal(f.collection,"Optional tracking off");assert.equal(f.source,undefined);
  assert.equal(f.reportedSource,"Google ad");
  assert.equal(requestEvidence(request("anything else")).facts.reportedSource,undefined);
  req.headers["x-liberty-reported-source"]="bad@example.org";
  assert.equal(requestEvidence(req).facts.reportedSource,undefined);
  const writes:any[]=[];
  const db={query:async(sql:string,args:any[])=>{if(sql.includes("INSERT INTO"))writes.push(args[6]);return {rows:[{email:"merchant@example.org"}]}}};
  for(const id of ["merchant:1","inquiry"])await capture(db as any,request("Instagram"),id);
  assert.equal(writes.length,2);
  for(const row of writes){assert.equal(row.reportedSource,"Instagram");assert.equal(row.source,undefined)}
});
