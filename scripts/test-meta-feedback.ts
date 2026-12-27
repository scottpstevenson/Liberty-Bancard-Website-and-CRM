import assert from "node:assert/strict";
import express from "express";
import { registerMetaFeedbackRoutes } from "../server/routes/meta-crm-feedback";
import { dispatchOne } from "../server/services/meta-crm-feedback";

export async function exerciseFeedback(id:string,lead:string) {
  if(process.env.NODE_ENV!=="test" || !process.env.TEST_DATABASE_URL ||
     process.env.DATABASE_URL!==process.env.TEST_DATABASE_URL || !process.env.TEST_DATABASE_URL.includes("/meta_intake_disposable?")) throw Error("Disposable only");
  const {pool}=await import("../server/db");
  const app=express();
  app.use(express.json());
  registerMetaFeedbackRoutes(app,pool,(req,_res,next)=>{Object.assign(req,{user:{id:"meta-reviewer"}});next();},
    (req,res,next)=>req.header("x-role")==="admin"?next():void res.sendStatus(403));
  const server=app.listen(0,"127.0.0.1");
  try {
    await new Promise(resolve=>server.once("listening",resolve));
    const address=server.address();
    assert(address && typeof address!=="string");
    const url="http://127.0.0.1:"+address.port+"/api/admin/meta-feedback/"+id;
    const post=(patch:object={},role="admin")=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":role},
      body:JSON.stringify({stage:"QualifiedLead",cancel:false,verified:true,occurred:new Date().toISOString(),...patch})});
    process.env.META_CRM_REVIEW_ENABLED="false";
    assert.equal((await post()).status,409);
    assert.equal((await post({},"rep")).status,403);
    Object.assign(process.env,{META_CRM_REVIEW_ENABLED:"true",META_CRM_SEND_ENABLED:"false",META_CRM_ACCESS_TOKEN:"fixture",
      META_CRM_APPROVED_STAGES:"QualifiedLead,Contacted,ConvertedLead,Invalid"});
    await pool.query("UPDATE contacts SET record_class='unknown' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    assert.equal((await post()).status,409);
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[id]);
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
      events.push(JSON.parse(String(init?.body)).data[0]);
      return Response.json({events_received:events.length===1?0:1});
    };
    assert.equal(await dispatchOne(pool,transport),false);
    process.env.META_CRM_SEND_ENABLED="true";
    await Promise.all([dispatchOne(pool,transport),dispatchOne(pool,transport)]);
    assert.equal(events.length,1);
    assert.deepEqual(events[0].user_data,{lead_id:lead});
    assert.deepEqual(events[0].custom_data,{event_source:"crm",lead_event_source:"Liberty CRM"});
    assert.deepEqual(Object.keys(events[0]).sort(),["action_source","custom_data","event_id","event_name","event_time","user_data"]);
    await pool.query("UPDATE meta_crm_feedback SET next_attempt=now() WHERE request_id=$1 AND state='retry'",[id]);
    assert(await dispatchOne(pool,transport));
    assert.deepEqual(events[0],events[1]);
    assert.equal(await dispatchOne(pool,transport),false);
    assert.equal((await post({stage:"Contacted"})).status,200);
    assert.equal((await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":"admin"},
      body:JSON.stringify({stage:"Contacted",cancel:true})})).status,200);
    assert.equal((await post({stage:"ConvertedLead"})).status,200);
    await pool.query("UPDATE contacts SET do_not_contact=true WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    assert(await dispatchOne(pool,transport));
    assert.equal(events.length,2);
    assert.deepEqual((await pool.query("SELECT state FROM meta_crm_feedback WHERE request_id=$1 ORDER BY state",[id])).rows.map(r=>r.state),["blocked","cancelled","sent"]);
    console.log("PASS native lead → reviewed CRM outcome → deduplicated mock Meta delivery, cancellation and opt-out");
  } finally {
    process.env.META_CRM_SEND_ENABLED="false";
    server.close();
  }
}
