import assert from "node:assert/strict";
import type { Pool } from "pg";
import { libertyLocation as locationId } from "../../server/services/meta-lead-history";
import { readGhlAddressPage } from "../../server/services/communications/ghl-contact-history";

const merchant="owner@example.test", alternate="alternate@example.test";
const staff="staff@libertybancard.com";
const original={id:14,email:merchant,eligible:true,ghl_contact_id:null as string|null};
let contacts=[original];
const db={async query(sql:string,[addresses,providers]:string[][]) {
  assert.match(sql,/^SELECT /);
  assert.match(sql,/archived_at IS NULL AND c.record_class='production'\) eligible/);
  assert.match(sql,/OR btrim\(c.ghl_contact_id\)=ANY/);
  return {rows:contacts.filter(c=>addresses.includes(c.email)||providers.includes(c.ghl_contact_id??""))};
}} as unknown as Pool;
const thread={id:"conv",locationId,contactId:"remote",email:merchant,sort:[1720000000000]};
const base={contactId:thread.contactId,locationId,conversationId:thread.id,dateAdded:"2026-01-01T00:00:00Z",
  direction:"outbound",messageType:"TYPE_EMAIL",status:"sent"};
const outbound={...base,id:"outbound",headers:{To:merchant,From:staff}};
const inbound={...base,id:"inbound",direction:"inbound",meta:{email:{headers:[{name:"From",value:merchant}]}}};
const rows=[outbound,inbound,{...base,id:"absent"},{...base,id:"conflict",to:alternate},
  {...base,id:"cc",to:merchant,cc:alternate},{...inbound,id:"mismatch",from:alternate},
  {...inbound,id:"wrong-side",meta:{email:{to:merchant}}},{...base,id:"sms",messageType:"TYPE_SMS"},
  {...base,id:"call",messageType:"TYPE_CALL"}];
const messages=(list:any[])=>({messages:{messages:list,nextPage:false}});
const search="/conversations/search?locationId="+locationId+"&limit=100";
let requests=0;
async function read(path:string) {
  requests++;
  if(path===search)return {conversations:[thread],total:1};
  assert.equal(path,"/conversations/conv/messages?limit=20");
  return messages(rows);
}
const saved=process.env.GHL_LOCATION_ID;
try{
  process.env.GHL_LOCATION_ID="other";
  await assert.rejects(readGhlAddressPage(db,null,read),/WRONG_LOCATION/);
  process.env.GHL_LOCATION_ID=locationId;
  const first=await readGhlAddressPage(db,null,read);
  assert.equal(first.hasMore,true);
  assert.equal(first.next.phase,"messages");
  assert.deepEqual(first.items,[]);
  const checkpoint=JSON.stringify(first.next);
  assert.ok(!checkpoint.includes("@") && !checkpoint.includes(thread.contactId));
  const result=await readGhlAddressPage(db,JSON.parse(checkpoint),read);
  assert.equal(requests,3);
  assert.equal(result.hasMore,false);
  assert.equal(result.next.phase,"census");
  assert.deepEqual(result.items.map(i=>i.id),["outbound","inbound"]);
  for (const i of result.items) {
    assert.equal(i.contactId,original.id);assert.equal(i.ghlId,undefined);
    assert.equal(i.observedGhlId,thread.contactId);assert.equal(i.channel,"email");assert.equal(i.email,merchant);
  }

  // Eligibility is re-read even after a successful provider census.
  for(const population of [[],[{...original,eligible:false}],[original,{...original,id:16,eligible:false}],
    [original,{...original,id:16}],[{...original,ghl_contact_id:"other"}],
    [original,{...original,id:16,eligible:false,email:alternate,ghl_contact_id:"remote"}]]){
    contacts=population;
    requests=0;
    const held=await readGhlAddressPage(db,first.next,read);
    assert.deepEqual(held.items,[]);
    assert.equal(requests,1);
  }
  contacts=[original];
  for(const changed of [{...thread,email:alternate},{...thread,contactId:"new"},{...thread,id:"replacement"}]){
    const held=await readGhlAddressPage(db,first.next,async path=>{
      assert.equal(path,search);return {conversations:[changed],total:1};
    });
    assert.deepEqual(held.items,[]);
  }
  for(const bad of [{...thread,locationId:"other"},{...thread,id:"bad/path"}])
    await assert.rejects(readGhlAddressPage(db,null,async()=>({conversations:[bad],total:1})),/UNVERIFIED_PAGE/);
  for(const bad of [{...inbound,contactId:"another"},{...outbound,locationId:"another"},{...outbound,conversationId:"another"}]){
    const held=await readGhlAddressPage(db,first.next,async path=>path===search?{conversations:[thread],total:1}:messages([bad]));
    assert.equal(held.next.failed,1);
    assert.deepEqual(held.items,[]);
  }

  // A second address on the same HighLevel identity, or the reverse, on
  // the final page invalidates the initially unique claim before any import.
  const full=[thread,...Array.from({length:99},(_,i)=>({...thread,id:"t"+i,email:"n"+i+"@example.test",
    contactId:"r"+i,sort:[thread.sort[0]-i-1]}))];
  const nextPath=search+"&startAfterDate="+full.at(-1)!.sort[0];
  contacts=[original,{...original,id:15,email:alternate}];
  for(const conflict of [{...thread,contactId:"remote2"},{...thread,email:alternate}]){
    const paths:string[]=[];
    const transport=async (path:string)=>{
      paths.push(path);
      if(path===search)return {conversations:full,total:101};
      assert.equal(path,nextPath);
      return {conversations:[{...conflict,id:"otherThread",sort:[thread.sort[0]-100]}],total:101};
    };
    let cursor:any;
    for(let tick=0;tick<4;tick++){
      const page=await readGhlAddressPage(db,cursor,transport);
      assert.equal(page.hasMore,tick<3);
      assert.deepEqual(page.items,[]);
      cursor=JSON.parse(JSON.stringify(page.next));
    }
    assert.deepEqual(paths,[search,nextPath,search,nextPath]);
  }
  const repeated=await readGhlAddressPage(db,null,async()=>({conversations:full,total:101}));
  const last={...thread,id:"last",contactId:"lastContact",email:alternate,sort:[thread.sort[0]-100]};
  const census=await readGhlAddressPage(db,repeated.next,async()=>({conversations:[last],total:101}));
  assert.equal(census.next.inventory.length,101);
  for (const [start,response] of [
    [null,{conversations:[thread,thread],total:2}], // first-page duplicate
    [repeated.next,{conversations:[thread],total:101}], // duplicate on final page
    [repeated.next,{conversations:[last],total:102}], // arrival in census
    [repeated.next,{conversations:[],total:101}], // incomplete page
    [census.next,{conversations:full,total:102}], // arrival after census
    [census.next,{conversations:[last,...full.slice(1)],total:101}], // replacement, count unchanged
    [census.next,{conversations:[full[1],full[0],...full.slice(2)],total:101}], // changed order
    [{...census.next,inventory:census.next.inventory.slice(1)},{conversations:full,total:101}],
    [{...census.next,inventory:[census.next.inventory[1],...census.next.inventory.slice(1)]},{conversations:full,total:101}],
  ] as const) {
    let reads=0;
    const reset=await readGhlAddressPage(db,start,async()=>{reads++;return response;});
    assert.equal(reads,1);
    assert.deepEqual(reset.items,[]);
    assert.equal(reset.next.phase,"census");
    assert.equal(reset.next.failed,1);
    assert.equal(reset.next.after,undefined);
    assert.equal(reset.next.inventory.length,0);
    assert.equal(reset.hasMore,true);
  }
  await assert.rejects(readGhlAddressPage(db,null,async()=>({conversations:full})),/UNVERIFIED_PAGE/);
  await assert.rejects(readGhlAddressPage(db,null,async()=>({conversations:full,total:10000})),/INVENTORY_LIMIT/);

  // A grouped email spans reads, with only the child envelope establishing a participant.
  const ids=Array.from({length:31},(_,i)=>"child"+i);
  let calls=0;
  const grouped=async(path:string)=>{
    calls++;
    if(path===search)return {conversations:[thread],total:1};
    if(path.startsWith("/conversations/conv/messages"))return messages([{...base,id:"root",meta:{email:{messageIds:ids}}}]);
    const id=path.split("/").pop();
    return {emailMessage:{...base,id,threadId:"root",to:id==="child18"?alternate:merchant}};
  };
  let state:any=first.next;
  const seen:string[]=[];
  for(let tick=0;tick<5;tick++){
    calls=0;
    const out=await readGhlAddressPage(db,state,grouped);
    assert.ok(calls<=16);
    assert.ok(!JSON.stringify(out.next).includes("@"));
    seen.push(...out.items.map(i=>i.id));
    state=JSON.parse(JSON.stringify(out.next));
    if(!out.hasMore)break;
  }
  assert.deepEqual(seen,ids.filter(id=>id!=="child18"));
  assert.equal(state.phase,"census");
  // Same order of magnitude and short final page as the current Liberty inventory.
  const inventory=Array.from({length:1342},(_,i)=>({...thread,id:"thread"+i,contactId:"external"+i,
    email:"merchant"+i+"@example.test",sort:[thread.sort[0]-i]}));
  contacts=inventory.slice(0,20).map((r,i)=>({...original,id:100+i,email:r.email}));
  let checkpointLarge:any,scanned=0;
  const found:string[]=[];
  for(let tick=0;tick<35;tick++){
    let budget=0;
    const step=await readGhlAddressPage(db,checkpointLarge,async path=>{
      budget++;
      if(path.startsWith(search)){
        const after=new URL(path,"https://example.test").searchParams.get("startAfterDate");
        const start=after===null?0:thread.sort[0]-Number(after)+1;
        return {total:1342,conversations:inventory.slice(start,start+100)};
      }
      const row=inventory[Number(/thread([0-9]+)/.exec(path)?.[1])];
      return messages([{...base,id:"email-"+row.id,conversationId:row.id,contactId:row.contactId,to:row.email}]);
    });
    assert.ok(budget<=16);
    scanned+=step.scanned;
    found.push(...step.items.map(item=>item.id));
    checkpointLarge=JSON.parse(JSON.stringify(step.next));
    if(!step.hasMore)break;
  }
  assert.equal(scanned,1342);
  assert.deepEqual(found,inventory.slice(0,20).map(r=>"email-"+r.id));
  assert.equal(checkpointLarge.failed,0);
  assert.equal(checkpointLarge.phase,"census");
  console.log("PASS HighLevel address-only scope, unique identities across pages, headers, cursor replay and GET bounds");
} finally {
  if(saved===undefined)delete process.env.GHL_LOCATION_ID;else process.env.GHL_LOCATION_ID=saved;
}
