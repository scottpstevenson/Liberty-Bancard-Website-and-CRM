import assert from "node:assert/strict";
import type { Pool } from "pg";
import { libertyLocation as locationId } from "../../server/services/meta-lead-history";
import { readGhlHistoryPage } from "../../server/services/communications/ghl-contact-history";

const user = (id:number) => ({id,ghl_contact_id:"remote"+id,email:"owner"+id+"@example.test",phone:"+12025550123"});
const contacts=[user(1)];
const db={async query(query:string,args:any[]) {
  assert.match(query,/^SELECT /);
  assert.match(query,/archived_at IS NULL AND c.record_class='production'/);
  assert(query.includes("btrim(other.ghl_contact_id)=btrim(c.ghl_contact_id)"));
  if(Array.isArray(args[0]))return {rows:contacts.filter(c=>args[0].includes(c.ghl_contact_id))};
  assert.match(query,/c.id<\$1::bigint ORDER BY c.id DESC LIMIT 17/);
  return {rows:contacts.filter(c=>c.id<args[0]).sort((a,b)=>b.id-a.id).slice(0,17)};
}} as unknown as Pool;
const thread={id:"conv",locationId,contactId:"remote1"};
const base={...thread,conversationId:"conv",direction:"outbound",dateAdded:"2026-01-01T02:00:00.000Z",status:"pending"};
const email={...base,id:"mail",messageType:"TYPE_EMAIL",to:[user(1).email],subject:"Contract status",body:"never persist me",
  altId:"gmail1",meta:{email:{gmailMessageId:"gmail2"}},headers:{"Message-ID":"<same@example.test>"}};
const sms={...base,id:"sms",messageType:"TYPE_SMS",direction:"inbound",from:"2025550123",status:"received"};
const call={...base,id:"call",messageType:"TYPE_CALL",meta:{call:{to:user(1).phone,status:"no-answer"}}};
const search={conversations:[thread],total:1};
const envelope=(messages:any[],more=false)=>({messages:{messages,nextPage:more,...(more?{lastMessageId:"older"}:{})}});
const read=(page:any)=>async(path:string)=>path.startsWith("/conversations/search?")?search:page;
const saved=process.env.GHL_LOCATION_ID;
try {
  process.env.GHL_LOCATION_ID="other";
  await assert.rejects(readGhlHistoryPage(db,null,read(null)),/WRONG_LOCATION/);
  process.env.GHL_LOCATION_ID=locationId;
  const complete=await readGhlHistoryPage(db,null,read(envelope([
    email,sms,call,{...sms,id:"bad",from:"2025555555"},{...email,id:"draft",status:"draft"},
    {...email,id:"cc",cc:["other@example.test"]},{...email,id:"wrong",to:"someone@example.test"},
    {...email,id:"shared",to:[user(1).email,"other@example.test"]},{...email,id:"future",dateAdded:"2099-01-01T00:00:00Z"},
    {...email,id:"appointment",messageType:"TYPE_ACTIVITY_APPOINTMENT"}
  ])));
  assert.deepEqual(complete.items.map(x=>[x.id,x.direction,x.status]),[
    ["mail","outbound","pending"],["sms","inbound","received"],["call","outbound","no-answer"]]);
  assert.deepEqual(complete.items[0].aliases,["gmail1","gmail2","<same@example.test>"]);
  assert.equal(complete.items[0].subject,email.subject);
  assert.equal(complete.items[0].at,email.dateAdded);
  assert.equal(complete.hasMore,false);
  assert.ok(!JSON.stringify(complete).includes(email.body));

  const merchant=user(1).email, staff="staff@libertybancard.com", other="someone@example.test";
  const inbound={...base,id:"reply",direction:"inbound",messageType:"TYPE_EMAIL",from:merchant,to:staff};
  for (const invalid of [
    {...email,headers:{To:other}},
    {...email,To:merchant},
    {...email,meta:{email:{headers:{name:"To",value:other}}}},
    {...inbound,headers:[{name:"From",value:other}]},
    {...email,meta:{email:{headers:[{name:"TO",value:other}]}}},
    {...inbound,meta:{email:{headers:{from:other}}}},
    {...email,headers:[{name:"To",value:merchant},{name:"to",value:merchant}]},
    {...inbound,headers:{From:merchant,from:merchant}},
    {...email,headers:{To:[merchant,merchant]}},
    {...email,headers:{to:[merchant,other]}},
    {...inbound,headers:{TO:[staff,other]}},
    {...inbound,headers:{To:other}},
    {...email,from:staff,headers:[{name:"From",value:other}]},
    {...email,headers:{to:merchant},meta:{email:{headers:{to:other}}}},
    {...email,headers:[{name:"cc",value:other}]},
    {...inbound,meta:{email:{headers:{Bcc:[other]}}}},
    {...email,meta:{email:{headers:[{name:"CC",value:{address:other}}]}}},
    {...inbound,headers:{bcc:{email:other}}},
    {...email,to:{address:other,email:merchant}},
    {...inbound,meta:{email:{fromEmail:other}}},
    {...email,headers:{To:merchant+", "+other}},
    {...email,headers:{To:merchant},from:merchant},
    {...inbound,headers:[{name:"From"}]},
    {...inbound,headers:{From:{address:merchant,email:other}}},
  ]) {
    const step=await readGhlHistoryPage(db,null,read(envelope([invalid])));
    assert.equal(step.items.length,0,"ambiguous envelope "+JSON.stringify(invalid));
  }
  for (const valid of [
    {...inbound,headers:[{name:"From",value:"Merchant <"+merchant+">"},{name:"TO",value:staff}]},
    {...email,headers:{To:merchant.toUpperCase(),From:staff},meta:{email:{headers:[{name:"to",value:merchant}]}}},
    {...email,to:undefined,headers:{To:[{address:merchant}]},cc:[],bcc:""},
  ]) {
    const step=await readGhlHistoryPage(db,null,read(envelope([valid])));
    assert.equal(step.items.length,1,"verified single-party envelope");
  }

  for(const broken of [envelope([email,{...sms,locationId:"other"}]),envelope([{...sms,contactId:"wrong"}]),
    envelope([{...call,conversationId:"wrong"}]),envelope([email,email]),{messages:{messages:[email]}},
    {messages:{messages:[sms],nextPage:true,lastMessageId:"../invalid"}}]){
    const result=await readGhlHistoryPage(db,null,read(broken));
    assert.equal(result.next.failed,1);
    assert.deepEqual(result.items,[]);
  }
  for(const invalid of [{...search,total:2},{...search,conversations:[{...thread,locationId:"wrong"}]},
    {...search,conversations:[{...thread,contactId:"other"}]}]){
    const result=await readGhlHistoryPage(db,null,async()=>invalid);
    assert.equal(result.next.failed,1);
    assert.deepEqual(result.items,[]);
  }
  const ambiguous=await readGhlHistoryPage(db,null,read(envelope([email,{...email,id:"mail2"},call])));
  assert.deepEqual(ambiguous.items.map(x=>x.id),["call"]);
  assert.equal(ambiguous.next.failed,2);
  const loop=await readGhlHistoryPage(db,null,read(envelope([sms],true)));
  assert.equal(loop.next.failed,1);
  assert.equal(loop.items.length,1);
  await assert.rejects(readGhlHistoryPage(db,null,async()=>{throw Error("GHL API error 401: secret")}),
    e=>e instanceof Error && e.message==="GHL_HISTORY_READ_UNAVAILABLE");

  const isolated=await readGhlHistoryPage(db,null,async path=>{
    if(path.startsWith("/conversations/search"))return search;
    if(path.startsWith("/conversations/conv/messages"))return envelope([{...email,id:"parent",meta:{email:{messageIds:["missing","wrong","verified"]}}}]);
    if(path.endsWith("/missing"))throw Error("GHL API error 404");
    return {emailMessage:{...base,id:path.split("/").pop(),threadId:path.endsWith("/wrong")?"other":"parent"}};
  });
  assert.equal(isolated.next.failed,2);
  assert.deepEqual(isolated.items.map(i=>i.id),["verified"]);

  const ids=Array.from({length:21},(_,i)=>"individual"+i);
  let reads=0;
  const grouped=async(path:string)=>{
    reads++;
    const url=new URL(path,"https://invalid.test");
    if(url.pathname==="/conversations/search"){
      assert.equal(url.searchParams.get("locationId"),locationId);
      return url.searchParams.get("contactId")==="remote1"?search:{conversations:[]};
    }
    if(url.pathname==="/conversations/conv/messages"){
      if(url.searchParams.get("lastMessageId")==="older")return envelope([call]);
      return envelope([{...email,id:"wrapper",meta:{email:{messageIds:ids}}}],true);
    }
    assert.match(url.pathname,/^\/conversations\/messages\/email\/individual\d+$/);
    return {emailMessage:{...base,id:url.pathname.split("/").pop(),threadId:"wrapper",from:user(1).email,direction:"inbound",status:"received"}};
  };
  const first=await readGhlHistoryPage(db,null,grouped);
  assert.ok(first.hasMore && first.items.length>0 && first.items.length<ids.length);
  assert.equal(reads,16);
  const checkpoint=JSON.stringify(first.next);
  assert.ok(!checkpoint.includes(user(1).email));
  contacts.push(user(2));
  reads=0;
  const second=await readGhlHistoryPage(db,JSON.parse(checkpoint),grouped);
  assert.equal(second.hasMore,false);
  assert.deepEqual([...first.items,...second.items].map(x=>x.id),[...ids,"call"]);
  assert.equal(second.scanned,1);
  assert.ok(reads<=16);
  const third=await readGhlHistoryPage(db,second.next,grouped);
  assert.equal(third.scanned,1); // New link processed before returning to the long conversation.
  contacts.splice(0,1); // Archived between pages.
  const stale=await readGhlHistoryPage(db,third.next,async()=>{throw Error("should not read");});
  assert.equal(stale.hasMore,false);
  assert.equal(stale.next.failed,0);
  assert.equal(stale.items.length,0);

  contacts.splice(0,contacts.length,...Array.from({length:90},(_,i)=>user(i+1)));
  const visited = new Set<string>();
  let cursor:any,refresh=0;
  for(let tick=0;tick<9;tick++){
    reads=0;
    const step=await readGhlHistoryPage(db,cursor,async path=>{
      reads++;
      const url=new URL(path,"https://invalid.test");
      if(url.pathname==="/conversations/conv/messages")return envelope([sms]);
      const target=url.searchParams.get("contactId");
      if(!target){refresh++;return search;}
      visited.add(target);
      if(target==="remote88")throw Error("contact no longer readable");
      return {conversations:[]};
    });
    assert.ok(reads<=16);
    if(refresh && tick===4)assert.equal(step.items[0]?.id,"sms");
    cursor=step.next;
    if(!step.hasMore)break;
  }
  assert.equal(refresh,1);
  assert.equal(visited.size,90);
  assert.equal(cursor.failed,1);
  console.log("PASS HighLevel contact history scope, aliases, states, cursors, archive, failure isolation and catch-up");
} finally {
  if(saved===undefined)delete process.env.GHL_LOCATION_ID;else process.env.GHL_LOCATION_ID=saved;
}
