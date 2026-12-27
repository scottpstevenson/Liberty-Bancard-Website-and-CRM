import assert from "node:assert/strict";
import express from "express";
import { spawnSync } from "node:child_process";
import { admitPublishedCrm, crmProtection } from "../server/services/crm-protection";
import { registerMetaFeedbackRoutes } from "../server/routes/meta-crm-feedback";
import { dispatchOne, tickMetaFeedback, metaFeedbackReadiness } from "../server/services/meta-crm-feedback";

export async function exerciseFeedback(id:string,lead:string,secondReviewId:string) {
  if(process.env.NODE_ENV!=="test" || !process.env.TEST_DATABASE_URL ||
     process.env.DATABASE_URL!==process.env.TEST_DATABASE_URL || !process.env.TEST_DATABASE_URL.includes("/meta_intake_disposable?")) throw Error("Disposable only");
  const {pool}=await import("../server/db");
  const saved = new Map(["NODE_ENV","BACKGROUND_JOB_PROFILE","INTAKE_MAINTENANCE_ENABLED","VG_PROVIDER_DENY_MODE",
    "META_CRM_REVIEW_ENABLED","META_CRM_SEND_ENABLED","META_CRM_ACCESS_TOKEN","META_CRM_APPROVED_STAGES",
    "META_CRM_USE_DATASET_TOKEN","META_CAPI_ACCESS_TOKEN","VITE_FB_PIXEL_ID","META_CAPI_ENABLED"]
    .map(key=>[key,process.env[key]] as const));
  const app=express();
  app.use(express.json());
  registerMetaFeedbackRoutes(app,pool,(req,_res,next)=>{Object.assign(req,{user:{id:"meta-reviewer"}});next();},
    (req,res,next)=>req.header("x-role")==="admin"?next():void res.sendStatus(403));
  const server=app.listen(0,"127.0.0.1");
  try {
    await new Promise(resolve=>server.once("listening",resolve));
    const address=server.address();
    assert(address && typeof address!=="string");
    let url="http://127.0.0.1:"+address.port+"/api/admin/meta-feedback/"+id;
    const post=(patch:object={},role="admin")=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":role},
      body:JSON.stringify({stage:"QualifiedLead",cancel:false,verified:true,occurred:new Date().toISOString(),...patch})});
    const snapshot=async()=> (await fetch(url,{headers:{"x-role":"admin"}})).json();
    delete process.env.META_CRM_USE_DATASET_TOKEN;
    process.env.META_CRM_REVIEW_ENABLED="false";
    assert.equal((await snapshot()).blocked,"review_disabled");
    assert.equal((await post()).status,409);
    assert.equal((await post({},"rep")).status,403);
    Object.assign(process.env,{META_CRM_REVIEW_ENABLED:"true",META_CRM_SEND_ENABLED:"false",META_CRM_ACCESS_TOKEN:"fixture",
      META_CRM_APPROVED_STAGES:"QualifiedLead,Contacted,ConvertedLead,Invalid"});
    await pool.query("UPDATE contacts SET record_class='unknown' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    assert.equal((await post()).status,409);
    assert.equal((await snapshot()).blocked,"approval_required");
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    await pool.query("UPDATE deals SET record_class='unknown' WHERE inbound_request_id=$1",[id]);
    assert.equal((await post()).status,409);
    assert.equal((await snapshot()).blocked,"approval_required");
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[id]);
    const eligible = await snapshot();
    assert.deepEqual(eligible.rows,[]);
    assert.equal(eligible.blocked,undefined);
    assert.equal(eligible.deliveryPaused,true);
    assert.deepEqual(eligible.stages,["QualifiedLead","Contacted"]);
    const original=(await pool.query("SELECT attribution_refs FROM inbound_requests WHERE id=$1",[id])).rows[0].attribution_refs;
    await pool.query("UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1",[id,{...original,submittedName:"Internal QA"}]);
    assert.equal((await post()).status,409);
    await pool.query("UPDATE inbound_requests SET attribution_refs=$2 WHERE id=$1",[id,original]);
    assert.equal((await post({verified:false})).status,400);
    assert.equal((await post({stage:"Approved"})).status,409);
    assert.equal((await post({occurred:new Date(0).toISOString()})).status,409);
    assert.equal((await post({volume:"do not send"})).status,400);
    assert.equal((await post()).status,200);
    assert.equal((await post()).status,409);
    const events:any[]=[];
    const transport:typeof fetch=async(_url,init)=>{
      assert.equal(new Headers(init?.headers).get("authorization"),"Bearer dataset-fixture");
      events.push(JSON.parse(String(init?.body)).data[0]);
      return Response.json({events_received:events.length===1?0:1});
    };
    assert.equal(await dispatchOne(pool,transport),false);
    process.env.META_CRM_SEND_ENABLED="true";
    // Only the isolated cluster, synthetic eligibility and a recording transport are used.
    await pool.query("INSERT INTO outbound_pause_control(state) VALUES ('paused') ON CONFLICT DO NOTHING");
    await pool.query("UPDATE outbound_pause_control SET state='unpaused'");
    await tickMetaFeedback(pool,transport); // not production
    assert.equal(await dispatchOne(pool,transport),false);
    Object.assign(process.env,{NODE_ENV:"production",BACKGROUND_JOB_PROFILE:"off",VG_PROVIDER_DENY_MODE:"0",INTAKE_MAINTENANCE_ENABLED:"false"});
    await tickMetaFeedback(pool,transport);
    process.env.BACKGROUND_JOB_PROFILE="selective:enrichment";
    await tickMetaFeedback(pool,transport);
    process.env.INTAKE_MAINTENANCE_ENABLED="true";
    // Even with all send switches on, a separate CLI or a process still starting
    // must not dispatch. Exercise the real admission on this disposable cluster.
    const cli = spawnSync(process.execPath,["--import","tsx","scripts/dispatch-meta-crm.ts"],{
      env:{NODE_ENV:"production",PATH:process.env.PATH},encoding:"utf8",
    });
    assert.equal(cli.status,1);
    assert.match(cli.stderr,/Standalone Meta CRM dispatch is disabled/);
    assert.equal(crmProtection().state,"not_checked");
    assert.equal((await snapshot()).deliveryPaused,true);
    assert.equal(await dispatchOne(pool,transport),false);
    await tickMetaFeedback(pool,transport);
    assert.equal(events.length,0);
    assert.equal((await snapshot()).rows[0].state,"pending");
    const admit = async () => {
      const client = await pool.connect();
      try { assert.equal((await admitPublishedCrm(client)).state,"verified"); }
      finally { client.release(); }
    };
    await admit();
    // A failed recheck after successful startup also holds a queued event.
    const unavailable = {query: async()=>{throw new Error("fixture offline");}};
    assert.equal((await admitPublishedCrm(unavailable as unknown as import("pg").ClientBase)).state,"changes_blocked");
    await tickMetaFeedback(pool,transport);
    assert.equal(await dispatchOne(pool,transport),false);
    assert.equal(events.length,0);
    assert.equal((await snapshot()).rows[0].state,"pending");
    await admit();
    for (const [key,value] of [["BACKGROUND_JOB_PROFILE","off"],["INTAKE_MAINTENANCE_ENABLED","false"],["META_CRM_SEND_ENABLED","false"],["META_CRM_REVIEW_ENABLED","false"],
        ["META_CRM_APPROVED_STAGES","Invalid"],["META_CRM_ACCESS_TOKEN",""],["VG_PROVIDER_DENY_MODE","1"]]) {
      const old=process.env[key];
      process.env[key]=value;
      await tickMetaFeedback(pool,transport);
      assert.equal(await dispatchOne(pool,transport),false);
      process.env[key]=old;
    }
    for (const state of ["paused","activating"]) {
      await pool.query("UPDATE outbound_pause_control SET state=$1",[state]);
      assert.equal((await snapshot()).deliveryPaused,true);
      await tickMetaFeedback(pool,transport);
    }
    assert.equal(events.length,0);
    assert.equal((await snapshot()).rows[0].state,"pending");
    await pool.query("UPDATE outbound_pause_control SET state='unpaused'");
    assert.equal((await snapshot()).deliveryPaused,false);
    delete process.env.META_CRM_ACCESS_TOKEN;
    Object.assign(process.env,{META_CAPI_ACCESS_TOKEN:"dataset-fixture",VITE_FB_PIXEL_ID:"1569730127713593",META_CAPI_ENABLED:"true"});
    assert.equal((await metaFeedbackReadiness(pool)).ready,false);
    process.env.META_CRM_USE_DATASET_TOKEN="true";
    process.env.META_CRM_ACCESS_TOKEN="other-fixture";
    for (const [key,value] of [["VITE_FB_PIXEL_ID","wrong"],["META_CAPI_ENABLED","false"],["META_CAPI_ACCESS_TOKEN"," "]]) {
      const old=process.env[key];
      process.env[key]=value;
      assert.equal((await metaFeedbackReadiness(pool)).ready,false);
      assert.equal(await dispatchOne(pool,transport),false);
      process.env[key]=old;
    }
    assert.deepEqual(await metaFeedbackReadiness(pool),{ready:true,stages:["QualifiedLead","Contacted"]});
    assert.deepEqual((await snapshot()).stages,["QualifiedLead","Contacted"]);
    assert.equal((await post({stage:"ConvertedLead"})).status,409);
    const otherDispatcher = await pool.connect();
    try {
      await otherDispatcher.query("BEGIN");
      await otherDispatcher.query("SELECT pg_advisory_xact_lock(hashtextextended('liberty:meta-crm-dispatch',0))");
      await tickMetaFeedback(pool,transport);
      assert.equal(events.length,0);
    } finally {
      await otherDispatcher.query("ROLLBACK");
      otherDispatcher.release();
    }
    await Promise.all([tickMetaFeedback(pool,transport),tickMetaFeedback(pool,transport),dispatchOne(pool,transport)]);
    assert.equal(events.length,1);
    assert.deepEqual(events[0].user_data,{lead_id:lead});
    assert.deepEqual(events[0].custom_data,{event_source:"crm",lead_event_source:"Liberty CRM"});
    assert.deepEqual(Object.keys(events[0]).sort(),["action_source","custom_data","event_id","event_name","event_time","user_data"]);
    await pool.query("UPDATE meta_crm_feedback SET next_attempt=now() WHERE request_id=$1 AND state='retry'",[id]);
    await tickMetaFeedback(pool,transport);
    assert.equal((await snapshot()).rows[0].state,"sent");
    assert.deepEqual(events[0],events[1]);
    assert.equal(await dispatchOne(pool,transport),false);
    assert.equal((await post({stage:"Contacted"})).status,200);
    await tickMetaFeedback(pool,transport);
    assert.deepEqual(events.map(e=>e.event_name),["QualifiedLead","QualifiedLead","Contacted"]);
    assert.notEqual(events[0].event_id,events[2].event_id);
    // Exercise cancellation and opt-out on a separate disposable lead.
    url=url.replace(id,secondReviewId);
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[secondReviewId]);
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[secondReviewId]);
    assert.equal((await post({stage:"Contacted"})).status,200);
    assert.equal((await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":"admin"},
      body:JSON.stringify({stage:"Contacted",cancel:true})})).status,200);
    assert.equal((await post()).status,200);
    await pool.query("UPDATE contacts SET do_not_contact=true WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[secondReviewId]);
    assert(await dispatchOne(pool,transport));
    assert.equal(events.length,3);
    assert.deepEqual((await pool.query("SELECT state FROM meta_crm_feedback WHERE request_id=$1 ORDER BY state",[secondReviewId])).rows.map(r=>r.state),["blocked","cancelled"]);
    console.log("PASS native lead → reviewed CRM outcome → deduplicated mock Meta delivery, cancellation and opt-out");
  } finally {
    for (const [key,value] of saved) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
    server.close();
  }
}
