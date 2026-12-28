import assert from "node:assert/strict";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary} from "../certification-provider-deny";
import {SCOTT_GMAIL_ADDRESS as owner} from "@shared/scott-gmail";
import {syncHistoryPage,readGmailHistoryPage,gmailEnvelope,privateHistory} from "../../server/services/communications/contact-mail-history";
import {libertyLocation} from "../../server/services/meta-lead-history";
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
  (await import("../../server/routes/contacts")).registerContactsRoutes(app);
},undefined,{backgroundProfile:"off"});
const db=h.pool;
const q=async(sql:string,args:any[]=[]) => (await db.query(sql,args)).rows;
try{
  await q("UPDATE users SET email=$1 WHERE id=$2",[owner,h.userId("admin")]);
  await q("INSERT INTO crm_communication_accounts(source,account_id,direction,state) VALUES ('gmail',$1,'read','active'),('ghl',$2,'read','active') ON CONFLICT DO NOTHING",[owner,libertyLocation]);
  const [c]=await q(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,ghl_contact_id)
    VALUES ('Example','Owner',' Person@example.test ','','production','ghl1'),
    ('Example','A','ambiguous@example.test','','production',null),('Example','B','AMBIGUOUS@example.test','','production',null) RETURNING id`);
  const mail=(id:string,from:string,to:string)=>({id,threadId:"thread-"+id,internalDate:"1760000000000",labelIds:[from===owner?"SENT":"INBOX"],
    payload:{headers:[{name:"From",value:from},{name:"To",value:to},{name:"Subject",value:"Private fixture "+id}],body:{data:"DO_NOT_SAVE"}}});
  const email="person@example.test";
  const messages:any={one:mail("one",owner,email),two:mail("two",email,owner),three:mail("three","ambiguous@example.test",owner),four:mail("four",owner,email)};
  assert(!gmailEnvelope(mail("a",owner,"two@example.test, Contact <person@example.test>"),"a"));
  assert(!gmailEnvelope({...messages.one,labelIds:["DRAFT","SENT"]},"one"));
  assert(!gmailEnvelope({...messages.one,internalDate:undefined},"one"));
  let fail=false,expired=false;
  const users:any={getProfile:async()=>({data:{historyId:"200",emailAddress:owner}}),
    messages:{list:async(p:any)=>({data:p.pageToken?{messages:[{id:"two"}]}:{messages:[{id:"one"},{id:"three"}],nextPageToken:"second"}}),
      get:async(p:any)=>{assert.equal(p.format,"metadata");if(fail)throw Error("provider unavailable");return {data:messages[p.id]};}},
    history:{list:async(p:any)=>{if(expired)throw {code:404};assert.equal(p.startHistoryId,"200");return {data:{historyId:"210",history:[{messagesAdded:[{message:{id:"four"}}]}]}};}}};
  const read=(cursor:any)=>readGmailHistoryPage(db,cursor,users);
  const tick=(apply=true)=>syncHistoryPage(db,"gmail",apply,read);
  const counts=()=>q("SELECT (SELECT count(*) FROM communication_events) events,(SELECT count(*) FROM crm_communication_outbox) outbox,(SELECT count(*) FROM contact_provider_projections) exports");
  const initial=await counts();
  const history=()=>privateHistory(db,c.id,h.userId("admin"),100);
  assert.equal((await tick(false)).matched,1);assert.equal((await history()).length,0);
  assert.equal((await tick()).inserted,1);fail=true;await assert.rejects(tick(),/unavailable/);fail=false;
  assert.equal((await tick()).inserted,1);assert.equal((await tick()).inserted,1);
  assert.equal((await history()).length,3);
  assert.deepEqual(await privateHistory(db,c.id,h.userId("manager"),100),[]);
  const view=await h.request("admin","GET","/api/contacts/"+c.id+"/communication-timeline");
  assert.equal(view.status,200);assert.equal(view.body.events.length,3);
  assert(view.body.events.every((r:any)=>r.visibility==="Restricted" && !r.body));
  const sent=await h.request("admin","GET","/api/contacts/"+c.id+"/delivery-log");
  assert.equal(sent.status,200);assert.equal(sent.body.length,2);
  assert(sent.body.every((row:any)=>row.source==="Gmail" && row.toAddress===email));
  const otherSent=await h.request("manager","GET","/api/contacts/"+c.id+"/delivery-log");
  assert(!JSON.stringify(otherSent.body).includes("Private fixture"));
  const manager=await h.request("manager","GET","/api/contacts/"+c.id+"/communication-timeline");
  assert(!JSON.stringify(manager.body).includes("Private fixture"));
  expired=true;assert.equal((await tick()).hasMore,true);
  assert.equal((await tick()).inserted,0);
  const duplicate={...gmailEnvelope(messages.one,"one")!,id:"ghl-email",aliases:["one"],ghlId:"ghl1",contactId:c.id};
  assert.equal((await syncHistoryPage(db,"ghl",true,async()=>({items:[duplicate],scanned:1,next:{},hasMore:false}))).inserted,0);
  const observe=(row:typeof duplicate)=>syncHistoryPage(db,"ghl",true,async()=>({items:[row],scanned:1,next:{},hasMore:false}));
  const fresh={...duplicate,id:"g-new",aliases:["related-id"],status:"pending",subject:""};
  assert.equal((await observe(fresh)).inserted,1);
  assert.equal((await observe({...fresh,status:"delivered",subject:"Recovered"})).refreshed,1);
  assert.equal((await history()).find(r=>r.externalMessageId==="g-new")?.subject,"Recovered");
  assert.equal((await observe(fresh)).refreshed,0);
  assert.equal((await history()).find(r=>r.externalMessageId==="g-new")?.status,"delivered");
  assert.equal((await observe({...fresh,status:"bounced"})).refreshed,1);
  assert.equal((await observe({...fresh,status:"sent"})).refreshed,0);
  assert.equal((await history()).find(r=>r.externalMessageId==="g-new")?.status,"bounced");
  assert.equal((await observe({...fresh,direction:"inbound"})).conflicts,1);
  const [free]=await q("INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES ('Extra','Example','unlinked@example.test','','production') RETURNING id");
  await q("UPDATE contacts SET ghl_contact_id=' ghl1 ' WHERE id=$1",[free.id]);
  assert.equal((await observe(fresh)).conflicts,1);
  assert.equal((await history()).some(r=>r.externalMessageId==="g-new"),false);
  await q("UPDATE contacts SET ghl_contact_id=NULL WHERE id=$1",[free.id]);
  const candidate={...fresh,id:"new-address",email:"unlinked@example.test",contactId:free.id,ghlId:undefined,observedGhlId:"incoming",aliases:[]};
  const byAddress=()=>syncHistoryPage(db,"ghl-address",true,async()=>({items:[candidate],scanned:1,next:{},hasMore:false}));
  assert.equal((await byAddress()).inserted,1);
  assert.equal((await privateHistory(db,free.id,h.userId("admin"),100)).length,1);
  await q("UPDATE contacts SET ghl_contact_id=' incoming ' WHERE id=$1",[c.id]);
  assert.equal((await byAddress()).conflicts,1);
  assert.equal((await privateHistory(db,free.id,h.userId("admin"),100)).length,0);
  const stale=syncHistoryPage(db,"gmail",true,async()=>{
    await q("UPDATE system_settings SET value=value||'{\"version\":999}'::jsonb WHERE key LIKE 'contact-history:v1:gmail:%'");
    return {items:[],scanned:0,next:{},hasMore:false};
  });
  await assert.rejects(stale,/STALE_HISTORY_PAGE/);
  assert.deepEqual(await counts(),initial);
  assert.equal((await q("SELECT count(*) FROM crm_communication_receipts WHERE payload::text LIKE '%DO_NOT_SAVE%'"))[0].count,"0");
  await q("UPDATE contacts SET email='changed@example.test' WHERE id=$1",[c.id]);assert.equal((await history()).length,0);
  await q("UPDATE crm_communication_accounts SET state='paused' WHERE source='gmail'");await assert.rejects(tick(),/CLOSED/);
  await assert.rejects(readGmailHistoryPage(db,undefined,{getProfile:async()=>({data:{emailAddress:"other@example.test"}})}),/MISMATCH/);
  await q("UPDATE crm_communication_accounts SET state='active' WHERE source='gmail'");
  await q("UPDATE contacts SET email=$1 WHERE id=$2",[email,c.id]);
  await q(`INSERT INTO communication_events(contact_id,direction,channel,provider,subject,status,receipt_key,ghl_message_id,metadata)
    VALUES($1,'outbound','email','ghl','Retained copy','opened','history-fixture','ghl-one',$2)`,
    [c.id,{source:'meta_lead_history',locationId:libertyLocation,metaAliases:['one']}]);
  const deliveries=await h.request("admin","GET","/api/contacts/"+c.id+"/delivery-log");
  assert.equal(deliveries.status,200);
  assert.equal(deliveries.body.filter((r:any)=>r.subject==="Retained copy").length,1);
  assert(!deliveries.body.some((r:any)=>r.subject==="Private fixture one"));
  const outside=await h.request("manager","GET","/api/contacts/"+c.id+"/delivery-log");
  assert(!JSON.stringify(outside.body).includes("Retained copy"));
  await q(`INSERT INTO outbound_send_log(contact_id,idempotency_key,channel,to_address,status,provider_message_id,subject)
    VALUES($1,'fixture-retained-alias','email',$2,'sent','one','Sent ledger original')`,[c.id,email]);
  const merged=await h.request("admin","GET","/api/contacts/"+c.id+"/delivery-log");
  assert.equal(merged.status,200);
  assert.equal(merged.body.filter((r:any)=>r.subject==="Sent ledger original").length,1);
  assert(!merged.body.some((r:any)=>["Retained copy","Private fixture one"].includes(r.subject)));
  console.log("PASS private Gmail sent/received, HTTP authorization, interruption, catch-up, expiry, aliases, ambiguity, no outbox or export");
}finally{await h.close();}
