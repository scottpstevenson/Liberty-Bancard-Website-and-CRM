import assert from "node:assert/strict";
import { assertGraphRead, choicesFixture, formFixture } from "./meta-form-fixture";
import { libertyLocation } from "../server/services/meta-lead-history";

export async function exerciseVerifiedApproval(send:(body:object)=>Promise<Response>, extra:object) {
  assert.equal(process.env.NODE_ENV,"test");
  assert.equal(process.env.TEST_DATABASE_URL,process.env.DATABASE_URL);
  assert.ok(process.env.DATABASE_URL?.startsWith("postgresql:///meta_intake_disposable?host="));
  assert.equal(process.env.GHL_TRANSPORT_FAILFAST,"true");
  const {pool}=await import("../server/db");
  const {metaApprovalStatus,tickVerifiedMetaApproval}=await import("../server/services/verified-meta-approval");
  const ids:string[]=[];
  const people=Array.from({length:18},(_,i)=>({id:"remote"+i,locationId:libertyLocation,
    email:"buyer"+i+"@harbor.example.org",phone:"+13055550"+(200+i),dnd:i===11}));
  const copies=["1729818542126332","1198197553075280","1539659908061209"];
  for(const [i,person] of people.entries()){
    const res=await send({...extra,...(i<3?{form_id:copies[i]}:{}),lead_id:String(800000+i),email:person.email,phone_number:person.phone,
      company_name:"Harbor Bakery",full_name:"Alex Green"});
    assert.equal(res.status,201);
    ids.push((await res.json()).requestReceipt);
  }
  await pool.query("UPDATE contacts SET record_class='production' WHERE id IN (SELECT contact_id FROM inbound_requests WHERE id=ANY($1::uuid[]))",[ids.slice(0,5)]);
  await pool.query("UPDATE tasks SET status='completed',authority_state='completed',completed_at=now() WHERE id=(SELECT task_id FROM inbound_request_work_links WHERE request_id=$1)",[ids[0]]);
  await pool.query("UPDATE deals SET stage='Disqualified' WHERE inbound_request_id=$1",[ids[12]]);
  await pool.query("UPDATE contacts SET do_not_contact=true WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[ids[13]]);
  await pool.query("UPDATE contacts SET opted_out_email=true WHERE id=(SELECT contact_id FROM inbound_requests WHERE id=$1)",[ids[14]]);
  await pool.query(`WITH subject AS (INSERT INTO consent_subjects(subject_type,subject_record_id,canonical_key)
    SELECT 'contact',contact_id,'contact:'||contact_id FROM inbound_requests WHERE id=$1
    ON CONFLICT(subject_type,subject_record_id) DO UPDATE SET updated_at=now() RETURNING id)
    INSERT INTO consent_subject_global_suppressions(subject_id,is_suppressed) SELECT id,true FROM subject`,[ids[15]]);
  await pool.query(`INSERT INTO system_settings(key,value) VALUES ('ghlSyncControl','{"enabled":false,"permissionsEnabled":true,"transitioning":false}') ON CONFLICT(key) DO UPDATE SET value=excluded.value`);
  const snapshot=async()=> (await pool.query(`SELECT t.id,t.title,t.description,t.status,t.due_date,t.completed_at,r.attribution_refs,
      (SELECT count(*) FROM audit_logs WHERE entity_type='meta_crm_authorization') grants,
      (SELECT count(*) FROM meta_crm_feedback) events,
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.effect_key) FROM inbound_request_effects e WHERE e.request_id=r.id AND e.external_side_effect) external
    FROM inbound_requests r JOIN inbound_request_work_links w ON w.request_id=r.id JOIN tasks t ON t.id=w.task_id
    WHERE r.id=ANY($1::uuid[]) ORDER BY t.id`,[ids])).rows;
  const before=await snapshot();
  assert.equal(before.length,18);
  const saved={...process.env},fetch=globalThis.fetch;
  let gets=0,writes=0;
  try {
    Object.assign(process.env,{NODE_ENV:"production",BACKGROUND_JOB_PROFILE:"selective:enrichment",INTAKE_MAINTENANCE_ENABLED:"true",
      VG_PROVIDER_DENY_MODE:"0",META_VERIFIED_INTAKE_ENABLED:"false",META_LEAD_HISTORY_ENABLED:"true",
      GHL_PRIVATE_INTEGRATION_TOKEN:"fixture",GHL_LOCATION_ID:libertyLocation});
    globalThis.fetch=async(input,init)=>{
      const url=new URL(String(input));
      if(init?.method!=="GET" || url.origin!=="https://services.leadconnectorhq.com") { writes++;throw Error("unexpected transport"); }
      gets++;
      if(url.pathname==="/conversations/search") return Response.json({conversations:[]});
      assert.equal(url.pathname,"/contacts/search/duplicate");
      const byNumber=url.searchParams.get("number");
      const person=people.find(p=>p.email===url.searchParams.get("email")||p.phone===byNumber);
      if(!byNumber && person===people[16]) return Response.json({contact:{...person,isDnd:true}});
      if(byNumber && person===people[17]) return Response.json({contact:{...person,dndSettings:{SMS:{status:"active"}}}});
      return Response.json({contact:byNumber && person===people[10]?{...person,id:"conflict"}:person});
    };
    await tickVerifiedMetaApproval();
    assert.equal(gets,0);
    process.env.META_VERIFIED_INTAKE_ENABLED="true";
    assert.ok(metaApprovalStatus().enabled);
    for(let i=0;i<4;i++) {
      await tickVerifiedMetaApproval();
      assert.equal(metaApprovalStatus().last?.errors,0);
    }
    const {rows}=await pool.query(`SELECT r.id,c.record_class cc,d.record_class dc,r.lifecycle_state,r.assigned_to,
        (SELECT count(*)::int FROM inbound_assignment_decisions a WHERE a.request_id=r.id AND a.actor_type='system' AND a.policy_version='verified-meta-v1') decisions,
        (SELECT count(*)::int FROM audit_logs a WHERE a.action='meta_request_auto_approved' AND a.entity_key=r.id::text) audits
      FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id JOIN deals d ON d.id=r.deal_id WHERE r.id=ANY($1::uuid[])
      ORDER BY array_position($1::uuid[],r.id)`,[ids]);
    assert.equal(rows.length,18);
    for(const [i,row] of rows.entries()){
      assert.equal(row.decisions,i<10?1:0);
      assert.equal(row.audits,row.decisions);
      if(i<10){
        assert.equal(row.cc,"production");
        assert.equal(row.dc,"production");
        assert.equal(row.assigned_to,"scott@libertybancard.com");
        assert.ok(["accepted","completed"].includes(row.lifecycle_state));
      }else assert.equal(row.lifecycle_state,"review_required");
    }
    assert.ok(gets>=30);
    assert.equal(writes,0);
    assert.deepEqual(await snapshot(),before);
    console.log("PASS automatic approval for 10 verified leads, 8 exceptions, replay, task and permission preservation, GET only");

    const {review}=await import("../server/services/meta-crm-feedback");
    const {scanPermissions}=await import("../server/services/meta-form-permission");
    const {rows:requests}=await pool.query(`SELECT source_received_at,attribution_refs FROM inbound_requests
      WHERE id=ANY($1::uuid[]) ORDER BY array_position($1::uuid[],id)`,[ids.slice(0,3)]);
    for(const [i,request] of requests.entries()){
      assert.equal(request.attribution_refs.attribution.landingPage,"meta:instant-form/"+copies[i]);
      assert.ok(request.attribution_refs.note.startsWith("Meta Instant Form • "+["PROCESSING","RESTAURANT","AUTO_REPAIR"][i]+"\n"));
      assert.ok(request.attribution_refs.note.includes("Monthly card volume: $100,000 or more"));
      assert.equal((await review(pool,ids[i]))?.automation?.sharing,false);
    }
    // A request to stop sent before the form read wins even over a later affirmative response.
    assert.equal((await review(pool,ids[0],{actor:"meta-reviewer",action:"revoke"}))?.automation?.stopped,true);
    const key="liberty_meta_measurement_v1";
    const from=new Date(+requests[0].source_received_at-60000).toISOString();
    process.env.META_CRM_PERMISSION_FORMS=JSON.stringify(copies.map((form,i)=>({form,key,from,
      version:i===2?"liberty-meta-choices-v1":"liberty-meta-measurement-v1"})));
    process.env.META_CRM_LEADS_READ_TOKEN="fixture";
    const seenForms:string[]=[],seen:number[]=[];
    const read:typeof fetch=async(uri,init)=>{
      const id=assertGraphRead(uri,init,"fixture",copies);
      if(copies.includes(id)){
        seenForms.push(id);
        // The third form also asks about texts. That answer must not affect ad reporting.
        return Response.json(id===copies[2]?choicesFixture(id,from,"text_me",key):formFixture(id,from,key));
      }
      const i=Number(id)-800000;
      assert.ok(seenForms.includes(copies[i]));
      seen.push(i);
      return Response.json({id,form_id:copies[i],created_time:new Date(+requests[i].source_received_at-1000).toISOString(),
        field_data:[{name:"phone_number",values:[people[i].phone]},{name:"email",values:[people[i].email]}],
        custom_disclaimer_responses:[...(i===2?[{checkbox_key:"text_me",is_checked:""}]:[]),{checkbox_key:key,is_checked:i===1?"":"1"}]});
    };
    await scanPermissions(pool,read);
    await scanPermissions(pool,read);
    assert.deepEqual(seenForms.sort(),copies.slice(1).sort());
    assert.deepEqual(seen.sort(),[1,2]);
    const result=await pool.query(`SELECT action FROM audit_logs WHERE entity_type='meta_crm_authorization'
      AND entity_key=ANY($1::text[]) ORDER BY array_position($1::text[],entity_key)`,[ids.slice(0,3)]);
    assert.deepEqual(result.rows.map(r=>r.action),["revoke","decline","grant"]);
    assert.equal((await review(pool,ids[1]))?.automation?.sharing,false);
    assert.equal((await review(pool,ids[2]))?.automation?.sharing,true);
    assert.equal((await snapshot())[0].events,before[0].events);
    console.log("PASS all three restricted quote mappings, preemptive withdrawal, decline, opt-in and replay");
  }finally{
    globalThis.fetch=fetch;
    for(const key of Object.keys(process.env)) if(!(key in saved)) delete process.env[key];
    Object.assign(process.env,saved);
  }
}
