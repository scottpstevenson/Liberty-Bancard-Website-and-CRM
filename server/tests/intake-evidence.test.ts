import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import express from "express";
import pg from "pg";
import { requestEvidence, capture, visitor, device, traffic, token, businessDomain } from "../services/intake-evidence";
import { maintain, reviewQueue, setReview } from "../services/intake-review";
import { setMode } from "../../client/src/lib/measurement-mode";
import { captureUTMParams, intakeVisitHeaders } from "../../client/src/lib/utm";
import { assertDisposableTestInfrastructure } from "../../scripts/test-infrastructure-guard";

process.env.INTAKE_EVIDENCE_SECRET=randomUUID();
process.env.INTAKE_PROXY_PATH="127.0.0.1/32;35.191.0.0/16";
const request=(xff:string,peer="127.0.0.1")=>({socket:{remoteAddress:peer},headers:{"x-forwarded-for":xff}} as any);
test("only the trusted suffix establishes the client",()=>{
  assert.equal(visitor(request("1.1.1.1, 8.8.8.8, 35.191.4.1")).address,"8.8.8.8");
  for(const x of ["8.8.8.8","8.8.8.8, 1.1.1.1","10.1.1.1,35.191.1.2","35.191.5.6,35.191.1.2","bad,35.191.1.2"])
    assert.equal(visitor(request(x)).address,null);
  assert.equal(visitor(request("8.8.8.8,35.191.0.2","1.1.1.1")).address,null);
  assert.equal(visitor(request("8.8.8.8,35.191.0.2"),"").address,null);
  assert.equal(visitor(request("2606:4700:4700::1111,35.191.1.2")).address,"2606:4700:4700::1111");
  assert.equal(businessDomain("a@gmail.com"),null);
  assert.equal(device("Mozilla Android Chrome/126 Mobile").category,"Mobile");
  assert.deepEqual(traffic("bad%"),{});
});
test("consented first touch survives navigation, strips queries and clears on withdrawal",()=>{
  const map=new Map<string,string>();
  Object.assign(globalThis,{sessionStorage:{getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)},
    localStorage:{getItem:(k:string)=>k==="lb_cookie_consent"?"custom":JSON.stringify({analytics:true,marketing:true,adsWebsiteMeasurement:true})},
    document:{referrer:"https://www.google.com/search?q=secret"},window:{location:{pathname:"/",search:"?utm_source=google&utm_medium=cpc&gclid=private"}}});
  captureUTMParams();
  window.location.pathname="/about-contact";window.location.search="?utm_source=second";
  const header=intakeVisitHeaders()["X-Liberty-Visit"];
  const f=traffic(header);
  assert.equal(f.source,"google");assert.equal(f.googleClick,true);assert.equal(f.referrer,"google.com");assert.equal(f.landing,"/");assert.ok(f.session);
  assert.doesNotMatch(header,/private|secret/);
  assert.doesNotMatch(JSON.stringify([...map]),/private/);
  map.clear();
  window.location.pathname="/payment-processing";window.location.search="?utm_source=ig&utm_medium=paid_social&fbclid=private";
  captureUTMParams();
  window.location.pathname="/upload-statement";window.location.search="";
  const meta=traffic(intakeVisitHeaders()["X-Liberty-Visit"]);
  assert.equal(meta.metaClick,true);assert.equal(meta.source,"ig");
  assert.doesNotMatch(JSON.stringify([...map]),/private/);
  const snapshot=[...map];
  localStorage.getItem=()=>null;
  assert.deepEqual(intakeVisitHeaders(),{"X-Liberty-Visit-State":"off"});
  assert.deepEqual([...map],snapshot);
  setMode("opt-out");
  assert.equal(traffic(intakeVisitHeaders()["X-Liberty-Visit"]).source,"ig");
  setMode("opt-in");
  assert.deepEqual(intakeVisitHeaders(),{"X-Liberty-Visit-State":"off"});assert.equal(map.size,0);
});
test("loopback HTTP to isolated PostgreSQL, matches, review, backfill and expiry",async()=>{
  await assertDisposableTestInfrastructure({operation:"intake evidence"});
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:1});
  const q=(s:string,p:any[]=[])=>pool.query(s,p);
  const app=express();
  app.post("/:id",async(req,res)=>{await capture(pool,req,req.params.id);res.sendStatus(204)});
  const server=app.listen(0,"127.0.0.1");
  try {
    await q("BEGIN");
    await q(`CREATE TEMP TABLE inbound_requests(id uuid,contact_id int,source_category text,source_type text,source_class text,caller_scope text,submitted_email text,source_received_at timestamptz,attribution_refs jsonb);
      CREATE TEMP TABLE contacts(id int,company_name text,record_class text,archived_at timestamp);
      CREATE TEMP TABLE merchant_applications(id int,contact_id int,legal_business_name text,business_email text,owner_email text,website text,submitted_at timestamptz);
      CREATE TEMP TABLE staff_test_records(source_kind text,source_id text);
      CREATE TEMP TABLE inbound_request_work_links(request_id uuid,task_id int);
      CREATE TEMP TABLE tasks(id int,source text);`);
    const migration=readFileSync("migrations/0408_intake_evidence.sql","utf8").replace("CREATE TABLE","CREATE TEMP TABLE");
    await q(migration);await q(migration);
    const ids=[randomUUID(),randomUUID(),randomUUID()];
    const session=randomUUID();
    for(const [i,id] of ids.entries()){
      await q("INSERT INTO inbound_requests VALUES($1,$2,'website_form','general_inquiry','sales','public:35.191.0.1',$3,now()-interval '12 days',$4)",[id,i+1,"a@brand"+i+".com",{note:"A unique request with more than forty eight characters for matching.",attribution:{utmSource:"google",gclidPresent:true}}]);
    }
    await q("INSERT INTO merchant_applications VALUES(8,8,'Shop','a@gmail.com',null,'https://shopdemo.com',now())");
    const post=async(id:string,ip="8.8.8.8")=>{
      const res=await fetch("http://127.0.0.1:"+(server.address() as any).port+"/"+id,{method:"POST",headers:{"X-Forwarded-For":ip+",35.191.1.1","User-Agent":"iPhone Version/17.0 Mobile Safari","X-Liberty-Visit":encodeURIComponent(JSON.stringify({consent:true,session,source:"google",medium:"cpc"}))}});
      assert.equal(res.status,204);
    };
    await post(ids[0]);await post(ids[0],"1.1.1.1");await post(ids[1]);await post("merchant:8");
    const stored=(await q("SELECT * FROM intake_evidence WHERE receipt=$1",[ids[0]])).rows[0];
    assert.equal(stored.network_token,token("network","8.8.8.8"));assert.equal(stored.facts.os,"iOS");assert.equal(stored.facts.source,"google");
    assert.doesNotMatch(JSON.stringify(stored),/8\.8\.8\.8|iPhone|unique request/);
    await maintain(pool,async()=>["9.9.9.9","127.0.0.1"]);
    const rows=await reviewQueue(pool);
    assert.equal(rows.length,4);
    const first=rows.find(r=>r.receipt===ids[0])!;
    assert.equal(first.matches.length,4);assert.deepEqual(first.hosts,["9.9.9.9"]);
    assert.equal(rows.find(r=>r.receipt===ids[2])?.facts.via,"historical · IP unknown");
    assert.ok(!JSON.stringify(rows).includes(stored.network_token));
    await setReview(pool,ids[0],"manager",true);
    assert.equal((await reviewQueue(pool)).find(r=>r.receipt===ids[0])?.reviewed,true);
    await setReview(pool,ids[0],"manager",false);
    await q("INSERT INTO staff_test_records VALUES('forms',$1)",[ids[1]]);
    assert.equal((await reviewQueue(pool)).length,3);
    await q("UPDATE intake_evidence SET received_at=now()-interval '91 days' WHERE receipt='merchant:8'");
    await maintain(pool,async()=>[]);
    assert.equal((await reviewQueue(pool)).length,2);
  } finally {server.close();await q("ROLLBACK");await pool.end();}
});

test("deployed intake trusts only the observed chain and respects privacy",()=>{
  const env={...process.env};
  try {
    delete process.env.INTAKE_PROXY_PATH;
    process.env.REPLIT_DEPLOYMENT="1";
    const chain="8.8.8.8,34.111.179.208,35.191.1.2";
    const req=request(chain);
    assert.equal(requestEvidence(req).networkToken,token("network","8.8.8.8"));
    assert.equal(requestEvidence(request("1.1.1.1,"+chain)).networkToken,null);
    assert.equal(requestEvidence(req).facts.collection,"Visit header missing");
    req.headers["x-liberty-visit"]=encodeURIComponent(JSON.stringify({consent:true,source:"google"}));
    req.headers.dnt="1";
    assert.equal(requestEvidence(req).facts.source,undefined);
    assert.equal(requestEvidence(req).facts.collection,"Privacy signal");
    delete req.headers.dnt;
    req.headers["x-liberty-visit-state"]="off";
    assert.equal(requestEvidence(req).facts.collection,"Optional tracking off");
  } finally {
    process.env.INTAKE_PROXY_PATH=env.INTAKE_PROXY_PATH;
    if(env.REPLIT_DEPLOYMENT===undefined) delete process.env.REPLIT_DEPLOYMENT;
    else process.env.REPLIT_DEPLOYMENT=env.REPLIT_DEPLOYMENT;
  }
});
