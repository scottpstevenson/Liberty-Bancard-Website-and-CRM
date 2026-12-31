import assert from "node:assert/strict";
import { createFormCheck } from "../server/services/meta-direct-form";
import { permissionReceipt, validReceipt } from "../server/services/meta-form-permission";
import { choicesFixture, formFixture } from "./meta-form-fixture";
import { metaTextAnswer, metaTextCheckboxKey } from "../shared/meta-text-permission";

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

// The combined form keeps the two permissions apart. Neither answer can stand in for, block or change the other.
const both={...reg,key:"share",version:"liberty-meta-choices-v1" as const};
const form2=choicesFixture(reg.form,"2026-12-27T05:00:00+0000","text_me","share");
const [textBox,adsBox]=form2.legal_content.custom_disclaimer.checkboxes;
const verdict=(value:unknown,r:typeof both|typeof reg)=>createFormCheck("fixture",async()=>Response.json(value))(r);
const boxes2=(checkboxes:unknown[])=>({...form2,legal_content:{custom_disclaimer:{...form2.legal_content.custom_disclaimer,checkboxes}}});
assert.equal(await verdict(form2,both),"verified");
assert.equal(await verdict(boxes2([adsBox,textBox]),both),"verified");
assert.equal(metaTextCheckboxKey(form2,reg.form,form2.page_id),"text_me");
for(const [value,r] of [[form2,reg],[good,both],[form2,{...both,key:"text_me"}],[boxes2([textBox]),both],[boxes2([adsBox]),both],
  [boxes2([textBox,adsBox,adsBox]),both],[boxes2([textBox,{...adsBox,key:"text_me"}]),both],[boxes2([adsBox,adsBox]),both],
  [boxes2([{...textBox,is_checked_by_default:true},adsBox]),both],[boxes2([textBox,{...adsBox,is_required:true}]),both],
  [boxes2([{...textBox,text:"Other"},adsBox]),both]] as const) assert.equal(await verdict(value,r),"disclosure");
const lead2=(custom_disclaimer_responses:unknown[])=>({...lead,custom_disclaimer_responses});
const said=(key:string,is_checked:unknown)=>({checkbox_key:key,is_checked});
const want={leadId:target.lead,formId:target.form,key:"text_me",phone:target.phone,received:target.received};
const texts=(data:unknown)=>{const a=metaTextAnswer(data,want);return a==="unclear"?a:a.answer;};
for(const t of ["1",""]) for(const a of ["1",""]) for(const flip of [false,true]) {
  const answers=[said("text_me",t),said("share",a)];
  const data=lead2(flip?answers.reverse():answers);
  assert.equal(texts(data),t?"yes":"no");
  assert.equal(permissionReceipt(target,data,both)?.checked,a==="1");
  assert.equal(permissionReceipt(target,data,both)?.version,"liberty-meta-choices-v1");
}
// A missing or unreadable answer to one question is never a yes, and does not spoil the other.
assert.equal(permissionReceipt(target,lead2([said("text_me","1")]),both),undefined);
assert.equal(texts(lead2([said("share","1")])),"unclear");
assert.equal(permissionReceipt(target,lead2([said("text_me","yes"),said("share","1")]),both)?.checked,true);
assert.equal(texts(lead2([said("text_me","1"),said("share","yes")])),"yes");
for(const bad of [[said("text_me","1"),said("share","yes")],[said("share","1"),said("share","")],
  [said("text_me","1"),said("share","1"),said("x","1")]]) assert.equal(permissionReceipt(target,lead2(bad),both),undefined);
assert.equal(permissionReceipt(target,lead2([said("text_me","1"),said("share","1")]),{...reg,key:"share"}),undefined);
const note="Meta lead "+target.lead+" / form "+target.form;
const proof=permissionReceipt(target,lead2([said("share","1")]),both);
process.env.META_CRM_PERMISSION_FORMS=JSON.stringify([both]);
assert.equal(validReceipt(proof,note,target.received),true);
process.env.META_CRM_PERMISSION_FORMS=JSON.stringify([{...both,version:reg.version}]);
assert.equal(validReceipt(proof,note,target.received),false);
delete process.env.META_CRM_PERMISSION_FORMS;
console.log("PASS separate text and ad reporting answers, order, missing answers and version binding");
console.log("PASS direct GET, owner, creation, disclosure, single answer, cache and failure isolation", invalid.length,"invalid definitions");
