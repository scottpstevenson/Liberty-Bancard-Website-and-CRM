import assert from "node:assert/strict";
import { assertGraphRead, formFixture } from "./meta-form-fixture";
import express from "express";
import { scanPermissions, permissionReceipt } from "../server/services/meta-form-permission";
import { spawnSync } from "node:child_process";
import { admitPublishedCrm, crmProtection } from "../server/services/crm-protection";
import { registerMetaFeedbackRoutes } from "../server/routes/meta-crm-feedback";
import { collectOutcomes, dispatchOne, tickMetaFeedback, metaFeedbackReadiness } from "../server/services/meta-crm-feedback";

export async function exerciseFeedback(id:string,lead:string,secondReviewId:string,autoId:string,revokeId:string) {
  if(process.env.NODE_ENV!=="test" || !process.env.TEST_DATABASE_URL ||
     process.env.DATABASE_URL!==process.env.TEST_DATABASE_URL || !process.env.TEST_DATABASE_URL.includes("/meta_intake_disposable?")) throw Error("Disposable only");
  const {pool}=await import("../server/db");
  const saved = new Map(["META_CRM_PERMISSION_FORMS","META_CRM_LEADS_READ_TOKEN","META_CRM_AUTOMATION_ENABLED","NODE_ENV","BACKGROUND_JOB_PROFILE","INTAKE_MAINTENANCE_ENABLED","VG_PROVIDER_DENY_MODE",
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
    delete process.env.META_CRM_LEADS_READ_TOKEN;
    delete process.env.META_CRM_PERMISSION_FORMS;
    const action=(action:string,role="admin")=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":role},body:JSON.stringify({action})});
    const {saveCall}=await import("../server/services/call-log-command");
    const actor={id:"meta-reviewer",authEpoch:0,accountVersion:1,email:"scott@libertybancard.com"};
    const fixtureGrant=async (target:string,checked=true)=>{
      const {rows:[r]}=await pool.query("SELECT * FROM inbound_requests WHERE id=$1",[target]);
      const [,lead,form]=/Meta lead (\d+) \/ form (\d+)$/.exec(r.attribution_refs.note)!;
      const reg={form,key:"optional_1",from:new Date(+r.source_received_at-60000).toISOString(),version:"liberty-meta-measurement-v1" as const};
      const raw={id:lead,form_id:form,created_time:new Date(+r.source_received_at-1000).toISOString(),
        field_data:[{name:"email",values:[r.submitted_email]},{name:"phone_number",values:[r.attribution_refs.submittedPhone]}],
        custom_disclaimer_responses:[{checkbox_key:reg.key,is_checked:checked}]};
      const who={lead,form,received:r.source_received_at,email:r.submitted_email,phone:r.attribution_refs.submittedPhone};
      assert.equal(permissionReceipt(who,raw,reg)?.checked,checked);
      assert.equal(permissionReceipt(who,{...raw,custom_disclaimer_responses:[{checkbox_key:reg.key,is_checked:false}]},reg)?.checked,false);
      for(const [answer,expected] of [["1",true],["",false],[" 1",undefined],["0",undefined],
          ["false",undefined],[1,undefined],[0,undefined],[null,undefined],[undefined,undefined]] as const) {
        const data={...raw,custom_disclaimer_responses:[{checkbox_key:reg.key,is_checked:answer}]};
        assert.equal(permissionReceipt(who,data,reg)?.checked,expected);
      }
      for(const patch of [{page_id:"666666"},{id:"999999"},{form_id:"999999"},{created_time:"2000-01-01"},{field_data:[]},
          {custom_disclaimer_responses:[]},{custom_disclaimer_responses:[...raw.custom_disclaimer_responses,...raw.custom_disclaimer_responses]},
          {custom_disclaimer_responses:[{checkbox_key:"other",is_checked:true}]},
          {custom_disclaimer_responses:[{checkbox_key:reg.key,is_checked:"true"}]}])
        assert.equal(permissionReceipt(who,{...raw,...patch},reg),undefined);
      const regs=JSON.parse(process.env.META_CRM_PERMISSION_FORMS || "[]");
      process.env.META_CRM_PERMISSION_FORMS=JSON.stringify([...regs,reg]);
      process.env.META_CRM_LEADS_READ_TOKEN="fixture-read";
      await pool.query("UPDATE inbound_requests SET lifecycle_state='accepted' WHERE id=$1",[target]);
      const scan=async()=>{
        const seen:string[]=[];
        await scanPermissions(pool,async(uri,init)=>{
          const id=assertGraphRead(uri,init,"fixture-read",[form]);
          seen.push(id);
          if(id===form) return Response.json(formFixture(form,reg.from,reg.key));
          assert.equal(id,lead);
          return Response.json(raw);
        });
        // A concurrent scan may skip the claim once the other has claimed it.
        if(seen.length) assert.deepEqual(seen,[form,lead]);
      };
      await Promise.all([scan(),scan()]);
      delete process.env.META_CRM_LEADS_READ_TOKEN;
      const receipts=await pool.query("SELECT action FROM audit_logs WHERE entity_type='meta_crm_authorization' AND entity_key=$1 AND action IN ('grant','decline')",[target]);
      assert.deepEqual(receipts.rows,[{action:checked?"grant":"decline"}]);
    };
    const post=(patch:object={},role="admin")=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":role},
      body:JSON.stringify({stage:"QualifiedLead",cancel:false,verified:true,occurred:new Date().toISOString(),...patch})});
    const snapshot=async()=> (await fetch(url,{headers:{"x-role":"admin"}})).json();
    delete process.env.META_CRM_USE_DATASET_TOKEN;
    process.env.META_CRM_REVIEW_ENABLED="false";
    assert.equal((await snapshot()).blocked,"review_disabled");
    assert.equal((await post()).status,400);
    assert.equal((await action("qualify","rep")).status,403);
    Object.assign(process.env,{META_CRM_REVIEW_ENABLED:"true",META_CRM_SEND_ENABLED:"false",META_CRM_ACCESS_TOKEN:"fixture",
      META_CRM_APPROVED_STAGES:"QualifiedLead,Contacted,ConvertedLead,Invalid",META_CRM_AUTOMATION_ENABLED:"true"});
    await pool.query("UPDATE contacts SET record_class='unknown' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    assert.equal((await action("qualify")).status,409);
    assert.equal((await snapshot()).blocked,"approval_required");
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[id]);
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[id]);
    assert.equal((await action("grant")).status,400);
    assert.equal((await post({volume:"do not send"})).status,400);
    assert.equal((await action("disqualify")).status,200);
    assert.equal((await snapshot()).automation.quality,"disqualify");
    assert.equal((await action("working")).status,200);
    assert.equal((await snapshot()).automation.quality,"working");
    assert.equal((await snapshot()).automation.sharing,false);
    await fixtureGrant(id);
    assert.equal((await snapshot()).automation.sharing,true);
    assert.equal((await action("qualify")).status,200);
    const ref=await pool.query("SELECT id FROM audit_logs WHERE entity_type='meta_crm_authorization' AND entity_key=$1 AND action='qualify'",[id]);
    assert.equal(ref.rowCount,1);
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
    assert.equal((await snapshot()).rows.length,0);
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
    assert.equal((await snapshot()).rows.length,0);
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
    assert.equal((await metaFeedbackReadiness(pool)).ready,true);
    assert.deepEqual((await snapshot()).stages,["QualifiedLead","Contacted"]);
    assert.equal((await post({stage:"ConvertedLead"})).status,400);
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
    const linkedCall=async(request:string)=>{
      const {rows:[row]}=await pool.query("SELECT contact_id,deal_id FROM inbound_requests WHERE id=$1",[request]);
      await saveCall({actor,log:{contactId:row.contact_id,dealId:row.deal_id,outcome:"Connected"}});
    };
    await linkedCall(id);
    await tickMetaFeedback(pool,transport);
    assert.deepEqual(events.map(e=>e.event_name),["QualifiedLead","QualifiedLead","Contacted"]);
    assert.notEqual(events[0].event_id,events[2].event_id);
    // Exercise cancellation and opt-out on a separate disposable lead.
    url=url.replace(id,secondReviewId);
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[secondReviewId]);
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[secondReviewId]);
    await fixtureGrant(secondReviewId);
    await linkedCall(secondReviewId);
    assert.equal((await action("qualify")).status,200);
    await collectOutcomes(pool);
    assert.equal((await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","x-role":"admin"},
      body:JSON.stringify({stage:"Contacted",cancel:true})})).status,200);
    await pool.query("UPDATE contacts SET do_not_contact=true WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[secondReviewId]);
    assert(await dispatchOne(pool,transport));
    assert.equal(events.length,3);
    assert.deepEqual((await pool.query("SELECT state FROM meta_crm_feedback WHERE request_id=$1 ORDER BY state",[secondReviewId])).rows.map(r=>r.state),["blocked","cancelled"]);
    process.env.META_CRM_AUTOMATION_ENABLED="true";
    const {approveNewRequest,previewNewRequests}=await import("../server/services/new-request-review");
    url=url.replace(secondReviewId,autoId);
    assert.equal((await action("grant")).status,400);
    const preview=await previewNewRequests(actor,[autoId]);
    const row=preview.items[0].row!;
    assert(!("canShareMeta" in row));
    const call=(outcome:string)=>saveCall({actor,log:{contactId:row.contactId,outcome}});
    await call("Connected");
    const command={ownerEmail:actor.email,idempotencyKey:crypto.randomUUID()};
    await approveNewRequest(actor,autoId,command);
    await approveNewRequest(actor,autoId,command);
    assert.equal((await snapshot()).automation.sharing,false);
    await fixtureGrant(autoId);
    const {readOriginalRequests}=await import("../server/services/original-request");
    assert((await readOriginalRequests(actor,{dealId:row.dealId!})).data[0].metaFeedback);
    assert.equal((await snapshot()).automation.sharing,true);
    await call("Left VM");
    await call("Connected bogus");
    await tickMetaFeedback(pool,transport);
    assert.equal(events.length,3);
    assert.equal((await action("qualify","rep")).status,403);
    await call("Connected - Interested");
    assert.equal((await action("qualify")).status,200);
    assert.equal((await action("qualify")).status,409);
    await Promise.all([collectOutcomes(pool),collectOutcomes(pool)]);
    assert.equal((await snapshot()).rows.length,2);
    // A disabled worker must leave both automatic jobs alone.
    process.env.META_CRM_AUTOMATION_ENABLED="false";
    assert.equal(await dispatchOne(pool,transport),false);
    process.env.META_CRM_AUTOMATION_ENABLED="true";
    await tickMetaFeedback(pool,transport);
    await tickMetaFeedback(pool,transport);
    assert.deepEqual(events.slice(3).map(e=>e.event_name).sort(),["Contacted","QualifiedLead"]);
    assert.equal(events.length,5);
    for(const e of events.slice(3)) assert.deepEqual(e.user_data,{lead_id:"200002"});
    url=url.replace(autoId,revokeId);
    await approveNewRequest(actor,revokeId,{ownerEmail:actor.email,idempotencyKey:crypto.randomUUID()});
    assert.equal((await action("qualify")).status,200);
    await tickMetaFeedback(pool,transport);
    assert.equal((await snapshot()).rows.length,0);
    await fixtureGrant(revokeId);
    await tickMetaFeedback(pool,transport);
    assert.equal((await snapshot()).rows.length,0);
    assert.equal((await action("unqualify")).status,200);
    assert.equal((await action("qualify")).status,200);
    await collectOutcomes(pool);
    assert.equal((await snapshot()).rows.length,1);
    assert.equal((await action("disqualify")).status,200);
    await tickMetaFeedback(pool,transport);
    assert.equal(events.length,5);
    assert.equal((await snapshot()).rows[0].state,"blocked");
    const {readMetaHistory,libertyLocation}=await import("../server/services/meta-lead-history");
    const {reconcileMetaLead}=await import("../server/services/meta-lead-reconciliation");
    assert.equal((await action("working")).status,200);
    const remote="scheduledContact";
    await pool.query("UPDATE contacts SET ghl_contact_id=$1 WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$2)",[remote,revokeId]);
    const sentAt=new Date();
    await new Promise(r=>setTimeout(r,20));
    const replyAt=new Date();
    const outcome=await reconcileMetaLead(revokeId,true,identity=>readMetaHistory(identity,async path=>{
      const thread={contactId:remote,locationId:libertyLocation,conversationId:"thread"};
      if(path.startsWith("/contacts/"))return {contact:{id:remote,locationId:libertyLocation,email:identity.email,phone:identity.phone}};
      if(path.startsWith("/conversations/search"))return {conversations:[{...thread,id:"thread"}]};
      assert(path.startsWith("/conversations/thread/messages?"));
      return {messages:{nextPage:false,messages:[
        {...thread,messageType:"TYPE_SMS",direction:"inbound",from:identity.phone,to:"3055551234",body:"Yes, please call me",dateAdded:replyAt.toISOString(),id:"realReply",status:"received",source:"sms"},
        {...thread,messageType:"TYPE_SMS",direction:"outbound",to:identity.phone,from:"3055551234",source:"app",userId:"staff",dateAdded:sentAt.toISOString(),id:"staffOut",status:"delivered"}
      ]}};
    }));
    assert.equal(outcome.imported,1,JSON.stringify(outcome));
    await collectOutcomes(pool);
    assert.equal((await snapshot()).rows.length,2);
    process.env.META_CRM_AUTOMATION_ENABLED="false";
    assert.equal(await dispatchOne(pool,transport),false);
    assert.equal(events.length,5);
    process.env.META_CRM_AUTOMATION_ENABLED="true";
    await tickMetaFeedback(pool,transport);
    assert.equal(events.length,6);
    assert.equal(events[5].event_name,"Contacted");
    assert.equal(events[5].event_time,Math.floor(+replyAt/1000));
    assert.equal((await action("revoke")).status,200);
    assert.equal((await action("grant")).status,400);
    assert.equal((await snapshot()).automation.sharing,false);
    const other=(await pool.query("SELECT id FROM inbound_requests WHERE caller_scope='provider:liberty-meta' AND attribution_refs->>'note' LIKE '%Meta lead 200004 / form %'")).rows[0];
    await pool.query("UPDATE contacts SET record_class='production' WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[other.id]);
    await pool.query("UPDATE deals SET record_class='production' WHERE inbound_request_id=$1",[other.id]);
    url=url.replace(revokeId,other.id);
    // The legacy history test intentionally removed this synthetic phone.
    await pool.query("UPDATE inbound_requests SET attribution_refs=attribution_refs || jsonb_build_object('submittedPhone','+13055550142') WHERE id=$1",[other.id]);
    await fixtureGrant(other.id);
    const {rows:[linked]}=await pool.query("SELECT contact_id,deal_id FROM inbound_requests WHERE id=$1",[other.id]);
    await pool.query("UPDATE contacts SET ghl_contact_id='holdContact' WHERE id=$1",[linked.contact_id]);
    await saveCall({actor,log:{contactId:linked.contact_id,dealId:linked.deal_id,outcome:"Connected"}});
    await collectOutcomes(pool);
    assert((await snapshot()).rows.some((r:any)=>r.state==="pending"));
    await reconcileMetaLead(other.id,true,async identity=>readMetaHistory(identity,async path=>{
      if(path.startsWith("/contacts/"))return {contact:{id:"holdContact",locationId:libertyLocation,email:identity.email,phone:identity.phone,dnd:true}};
      return {conversations:[]};
    }));
    assert.equal((await snapshot()).blocked,"ineligible");
    assert.equal((await action("disqualify")).status,200);
    assert.equal((await snapshot()).automation.quality,"disqualify");
    await tickMetaFeedback(pool,transport);
    assert.equal(events.length,6);
    assert((await snapshot()).rows.some((r:any)=>r.state==="blocked"));
    // A withdrawal stays reachable even during a hold, before any receipt,
    // and with the review switch disabled. It cannot release a pending job.
    process.env.META_CRM_REVIEW_ENABLED="false";
    assert.equal((await action("revoke")).status,200);
    assert.equal((await snapshot()).automation.stopped,true);
    assert.equal((await action("revoke")).status,409);
    url=url.replace(other.id,secondReviewId);
    assert.equal((await action("revoke")).status,200);
    assert.equal((await snapshot()).automation.sharing,false);
    console.log("PASS late HighLevel DND stops pending conversion");
    console.log("PASS verified reply through HighLevel reader, reconciliation, queue and dispatch");
    console.log("PASS approval, We spoke, qualification, permission receipts, no historical replay, deduplication, disqualification and revocation");
    console.log("PASS native lead → reviewed CRM outcome → deduplicated mock Meta delivery, cancellation and opt-out");
  } finally {
    for (const [key,value] of saved) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
    server.close();
  }
}
