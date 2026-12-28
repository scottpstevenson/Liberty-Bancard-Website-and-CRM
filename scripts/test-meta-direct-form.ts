import assert from "node:assert/strict";
import { createFormCheck } from "../server/services/meta-direct-form";
import { permissionReceipt } from "../server/services/meta-form-permission";
import { formFixture } from "./meta-form-fixture";

const reg = { form: "1729818542126332", key: "liberty_meta_measurement_v1",
  from: "2026-12-28T00:00:00.000Z", version: "liberty-meta-measurement-v1" as const };
const good = formFixture(reg.form, "2026-12-27T05:00:00+0000", reg.key);
const notice = good.legal_content.custom_disclaimer;
const box = notice.checkboxes[0];
const changeNotice = (patch:object) => ({...good, legal_content:{custom_disclaimer:{...notice,...patch}}});
const invalid = [
  null, {}, {...good, error:{message:"rejected"}}, {...good,id:"123456"}, {...good,page_id:"123456"},
  {...good,page_id:655096924355180}, {...good,page_id:undefined}, {...good,status:"ARCHIVED"},
  ...["", "invalid", "2026-12-27T04:59:59+0000", "2026-12-28T00:00:01Z",
    "2026-12-27T15:00:00"].map(created_time=>({...good,created_time})),
  {...good,legal_content:undefined}, changeNotice({title:"Other"}), changeNotice({body:{text:"Unrelated"}}),
  changeNotice({checkboxes:[]}), changeNotice({checkboxes:[box,box]}),
  ...[{key:"other"},{text:"Changed"},{is_required:true},{is_required:undefined},
    {is_checked_by_default:true},{is_checked_by_default:"false"},{is_checked_by_default:undefined}]
    .map(patch=>changeNotice({checkboxes:[{...box,...patch}]})),
];
for (const value of [good,...invalid]) {
  let reads=0;
  const check=createFormCheck("fixture",async (input,init)=>{
    const url=new URL(String(input));
    assert.equal(url.origin,"https://graph.facebook.com");
    assert.equal(url.pathname,"/v25.0/"+reg.form);
    assert.equal(url.search,"?fields=id,page_id,status,created_time,legal_content");
    assert.equal(init?.redirect,"error");
    assert.equal(init?.method,"GET");
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer fixture");
    reads++;
    return Response.json(value);
  });
  assert.equal((await check(reg))==="verified",value===good);
  assert.equal((await check(reg))==="verified",value===good);
  assert.equal(reads,1);
}
for(const fail of [()=>Response.json(good,{status:403}),()=>new Response("not JSON"),()=>{throw Error("offline")}]) {
  const check=createFormCheck("fixture",async input=>String(input).includes("/123456?")?fail():Response.json(good));
  assert.notEqual(await check({...reg,form:"123456"}),"verified");
  assert.equal(await check(reg),"verified");
}
const target={lead:"123456",form:reg.form,email:"qa@example.invalid",phone:"5551112222",received:new Date(reg.from)};
const answer={checkbox_key:reg.key,is_checked:"1"};
const lead={id:target.lead,form_id:target.form,created_time:reg.from,field_data:[
  {name:"email",values:[target.email]},{name:"phone_number",values:[target.phone]}]};
assert.equal(permissionReceipt(target,{...lead,custom_disclaimer_responses:[answer]},reg)?.checked,true);
assert.equal(permissionReceipt(target,{...lead,custom_disclaimer_responses:[answer,{...answer,checkbox_key:"other"}]},reg),undefined);
console.log("PASS direct GET, owner, creation, disclosure, single answer, cache and failure isolation", invalid.length,"invalid definitions");
