import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary} from "../certification-provider-deny";
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import("../../server/routes/crm-operations")).registerCrmOperationsRoutes(app),undefined,{backgroundProfile:"off"});
try{
 const marker="Large"+randomUUID().replaceAll("-","").slice(0,10);
 const rows=await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) SELECT $1,i::text,'555300'||i,$2,'production' FROM generate_series(1,201) i RETURNING id",[marker,h.email("agent")]);
 const base="/api/records/bulk-review/";
 const post=(path:string,b:any,role="admin")=>h.request(role,"POST",base+path,{...b,expectedActorId:h.userId(role),expectedAccountVersion:1});
 const body={kind:"contact",action:"edit",ids:[],allMatching:true,filterSnapshot:{q:marker,owner:h.email("agent")},patch:{notes:"Large selection reviewed"},reason:"Review local selection in synthetic test",commandId:randomUUID()};
 assert.notEqual((await post("preview",body,"agent")).status,200);
 const preview=await post("preview",body);
 assert.equal(preview.status,200,JSON.stringify(preview.body).slice(0,240));
 assert.equal(preview.body.matched,201);
 const {runId,fingerprint}=preview.body;
 const cmd={runId,fingerprint,commandId:randomUUID(),confirmed:true};
 assert.notEqual((await post("confirm",cmd,"manager")).status,200);
 await h.pool.query("UPDATE contacts SET notes='Concurrent change',updated_at=now() WHERE id=$1",[rows.rows[0].id]);
 const job=await post("confirm",cmd);assert.equal(job.body.queued,true,JSON.stringify(job.body).slice(0,160));
 assert.equal((await post("confirm",cmd)).body.queued,true);
 let result;
 for(let i=0;i<120;i++){
  await new Promise(r=>setTimeout(r,500));
  const state=await h.request("admin","GET",base+runId);
  assert.equal(state.status,200);
  if(state.body.execution){result=state.body.execution;break}
 }
 assert.ok(result);assert.equal(result.succeeded,200);assert.equal(result.failed,1);
 const failed=await post("failed",{runId,commandId:randomUUID()});
 assert.equal(failed.body.matched,1);assert.equal(failed.body.results[0].id,rows.rows[0].id);
 console.log("PASS 201 frozen rows, cross-actor refusal, duplicate confirmation, 200 successes, one stale edit and failed-only retry");
}finally{await h.close()}
