/**
 * Behavioral Meta intake test. Never run against a shared database:
 * scripts/run-meta-native.ts provisions this database and
 * disables provider transports before invoking this test.
 */
import assert from "node:assert/strict";
import express from "express";


async function main() {
  if (process.env.NODE_ENV !== "test" || !process.env.TEST_DATABASE_URL
    || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL
    || process.env.GHL_TRANSPORT_FAILFAST !== "true") {
    throw new Error("META_INTAKE_REQUIRES_DISPOSABLE_DATABASE_AND_FAILFAST_TRANSPORT");
  }
  const { pool } = await import("../server/db");

  const { registerPublicRoutes } = await import("../server/routes/public");
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  registerPublicRoutes(app);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("TEST_SERVER_PORT_MISSING");
    const base = `http://127.0.0.1:${address.port}`;
    const key=crypto.randomUUID();
    const send=(body:object, token:string=key)=>fetch(base+"/api/webhooks/liberty-meta-intake",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body)});
    const sample={page_id:"655096924355180",form_id:"100001",lead_id:"200001",full_name:"Staff Fixture",company_name:"Test Shop",phone_number:"+13055550142",email:"staff@example.invalid",business_type:"Retail store",payment_channel:"In person",quote_interest:"Compare processing costs"};
    assert.equal((await send(sample)).status,503);
    Object.assign(process.env,{LIBERTY_META_INTAKE_KEY:key,LIBERTY_META_FORM_PROCESSING:"100001",LIBERTY_META_FORM_RESTAURANT:"100002",LIBERTY_META_FORM_AUTO_REPAIR:"100003"});
    assert.equal((await send(sample,"wrong")).status,401);
    assert.equal((await send({...sample,form_id:"900000"})).status,403);
    assert.equal((await send({...sample,pewcConsent:true})).status,400);
    const v2=["29673961418924563","1507617477964722","1854277899155289"];
    process.env.LIBERTY_META_FORM_PROCESSING=v2[0];
    assert.equal((await send(sample)).status,403); // replaced legacy ID is no longer allowed
    assert.equal((await send({...sample,form_id:v2[0]})).status,400); // volume still required
    process.env.LIBERTY_META_FORM_PROCESSING="100002";
    assert.equal((await send(sample)).status,503); // duplicate legacy IDs remain invalid
    process.env.LIBERTY_META_FORM_PROCESSING="100001";
    const codes=["under_10k","50k_to_100k","unsure"];
    const labels=["Under $10,000","$50,000 to under $100,000","I’m not sure"];
    for(const monthly_card_volume of [undefined,"garbage"]) {
      assert.equal((await send({...sample,form_id:v2[0],monthly_card_volume})).status,400);
    }
    await pool.query("INSERT INTO users(id,email,role,account_state) VALUES('meta-reviewer','scott@libertybancard.com','admin','active')");
    let secondReviewId = "",autoId="", revokeId="";
    for(let i=1;i<=6;i++){
      const body={...sample,quote_interest:i===4?"Choose a terminal or POS":sample.quote_interest,form_id:v2[i-4]??String(100000+i),monthly_card_volume:codes[i-4],lead_id:String(200000+i),email:"staff"+i+"@example.invalid",business_type:["Retail store","Restaurant or café","Auto repair or service"][(i-1)%3]};
      // Existing location overrides may already point at a current volume form.
      if(i===4) process.env.LIBERTY_META_FORM_PROCESSING=v2[0];
      const r=await send(body);
      if(i===4) process.env.LIBERTY_META_FORM_PROCESSING="100001";
      const receipt=await r.json();
      assert.equal(r.status,201,JSON.stringify(receipt));
      const replay=await send(body);assert.equal((await replay.json()).requestReceipt,receipt.requestReceipt);
      const location_id = "BbcWy2xmyg4izLjlFfLQ";
      const envelope = {location:{id:location_id},full_name:body.full_name,email:body.email,phone:body.phone_number,
        customData:{...body,monthly_card_volume:labels[i-4]??"unsure",location_id,ad_id:"",campaign_id:""},pewcConsent:true};
      const highLevel = await send(envelope);
      assert.equal((await highLevel.json()).requestReceipt,receipt.requestReceipt);
      assert.equal((await send({...envelope,location:{id:"wrong"}})).status,400);
      assert.equal((await send({...envelope,customData:{...envelope.customData,lead_id:""}})).status,400);
      const rows=(await pool.query("select d.lead_source, r.lifecycle_state, r.attribution_refs, t.id from inbound_requests r join deals d on d.inbound_request_id=r.id join inbound_request_work_links l on l.request_id=r.id join tasks t on t.id=l.task_id where r.id=$1",[receipt.requestReceipt])).rows;
      assert.equal(rows.length,1);assert.equal(rows[0].lead_source,"utm:meta");
      assert.equal(rows[0].lifecycle_state,"review_required");
      const refs=rows[0].attribution_refs;
      assert.equal(refs.smsPermissionRequested,false);
      const {rows:[profile]}=await pool.query(`SELECT c.monthly_volume,c.need_terminal,c.assigned_to,d.owner,r.caller_scope,
        r.submitted_email,r.lifecycle_state,t.status FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
        JOIN deals d ON d.id=r.deal_id JOIN inbound_request_work_links w ON w.request_id=r.id JOIN tasks t ON t.id=w.task_id WHERE r.id=$1`,[receipt.requestReceipt]);
      assert.equal(profile.assigned_to,"scott@libertybancard.com",JSON.stringify({profile,refs}));
      assert.equal(profile.owner,profile.assigned_to);
      assert.equal(profile.need_terminal,i===4);
      assert.equal(profile.monthly_volume,i>3?labels[i-4]:null);
      assert.equal(profile.status,"pending");
      if(i===1)revokeId=receipt.requestReceipt;
      if(i===2)autoId=receipt.requestReceipt;
      if(i===3)secondReviewId=receipt.requestReceipt;
      if(i===5)await (await import("./test-meta-feedback")).exerciseFeedback(receipt.requestReceipt,body.lead_id,secondReviewId,autoId,revokeId);
      if(i===1)await (await import("./test-meta-history")).exerciseScheduledHistory(receipt.requestReceipt);
      if(i===4)await (await import("./test-meta-history")).exerciseHistory(receipt.requestReceipt);
      if(i>3)assert.ok(refs.note.includes("Monthly card volume: "+labels[i-4]));
      else assert.ok(!refs.note.includes("Monthly card volume:"));
      for(const value of [body.business_type,body.payment_channel,body.quote_interest,body.lead_id,body.form_id])assert.ok(refs.note.includes(value));
      assert.equal((await send({...body,company_name:"Conflicting payload"})).status,409);
      console.log("PASS",body.business_type,"Meta source, answers, no SMS consent, review task",rows[0].id,"replay and conflict");
    }
    process.env.LIBERTY_META_EXTRA_FORMS = JSON.stringify([{id:"100001",family:"FREE_TERMINAL"}]);
    assert.equal((await send(sample)).status,503);
    process.env.LIBERTY_META_EXTRA_FORMS = JSON.stringify([{id:"900000",family:"FREE_TERMINAL"}]);
    const extra={...sample,lead_id:"900001",form_id:"900000",campaign_id:"900002",ad_id:"900003",email:"terminal@example.invalid",
      quote_interest:"Choose a terminal",monthly_card_volume:"100k_plus"};
    const accepted=await send(extra);
    assert.equal(accepted.status,201);
    const {requestReceipt}=await accepted.json();
    const refs=(await pool.query("SELECT attribution_refs FROM inbound_requests WHERE id=$1",[requestReceipt])).rows[0].attribution_refs;
    assert.equal(refs.attribution.utmContent,extra.ad_id);
    assert.equal(refs.attribution.utmCampaign,extra.campaign_id);
    assert.equal((await import("../shared/meta-lead-note")).readMetaLeadNote(refs)?.volume,"$100,000 or more");
    assert.equal((await (await send(extra)).json()).requestReceipt,requestReceipt);
    for(const table of ["contacts","deals","inbound_requests","inbound_request_work_links"])assert.equal((await pool.query("select count(*)::int n from "+table)).rows[0].n,7);
    await (await import("./test-verified-meta-approval")).exerciseVerifiedApproval(send,extra);
    // Text permission: only the exact yes, and only from a form registered as asking for it.
    const texts=async(leadId:string,text_permission:string|undefined)=>{
      const {requestReceipt:id}=await (await send({...extra,lead_id:leadId,email:"text"+leadId+"@example.invalid",text_permission})).json();
      return (await pool.query("SELECT consented,channel,consented_phone,source,details FROM consent_audit_logs WHERE event_key=$1",["meta_text:"+id])).rows;
    };
    const yes="Yes, text me at the number I provide";
    delete process.env.LIBERTY_META_TEXT_FORMS;
    assert.equal((await texts("910001",yes)).length,0,"a form not registered as asking is ignored");
    process.env.LIBERTY_META_TEXT_FORMS="123456, 900000";
    assert.equal((await texts("910002",undefined)).length,0,"no answer is not permission");
    assert.equal((await texts("910003","No, phone or email only")).length,0,"no is not permission");
    const [granted,...more]=await texts("910004",yes);
    assert.equal(more.length,0);
    assert.deepEqual([granted.consented,granted.channel,granted.source,String(granted.consented_phone).replace(/\D/g,"").slice(-10)],[true,"sms","meta_instant_form","3055550142"]);
    assert.equal((await texts("910004",yes)).length,1,"a replay adds nothing");
    console.log("PASS Meta text permission");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });