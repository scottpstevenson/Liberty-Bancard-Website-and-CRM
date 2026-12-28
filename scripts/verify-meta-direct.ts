// Explicit operator check only. Never writes, grants, or prints lead or credential values.
import { createFormCheck } from "../server/services/meta-direct-form";

async function verify() {
  const token=process.env.META_CRM_LEADS_READ_TOKEN?.trim();
  if (!token) throw Error();
  const check=createFormCheck(token);
  const copies=[
    ["Processing","1729818542126332"],
    ["Restaurant","1198197553075280"],
    ["Auto repair","1539659908061209"],
  ] as const;
  const key="liberty_meta_measurement_v1";
  const get=async(path:string)=>{
    const res=await fetch("https://graph.facebook.com/v25.0/"+path,{
      method:"GET",headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(6500),
    });
    if(!res.ok) throw Error();
    const data=await res.json();
    if(data?.error) throw Error();
    return data;
  };
  let passed=true;
  for(const [name,form] of copies) {
    // Probe time is only a ceiling for creation time. It never registers a form.
    const result=await check({form,key,from:new Date().toISOString(),version:"liberty-meta-measurement-v1"});
    console.log("Liberty Meta",name,"form and disclosure",result);
    if(result!=="verified") {passed=false;continue;}
    const sample=await get(form+"/leads?fields=custom_disclaimer_responses&limit=5");
    if(!Array.isArray(sample?.data)) throw Error();
    const receipts=sample.data.filter((row:any)=>{
      const answers=row?.custom_disclaimer_responses;
      return Array.isArray(answers) && answers.length===1 && answers[0]?.checkbox_key===key &&
        [true,false,"1",""].includes(answers[0].is_checked);
    });
    console.log("Liberty Meta",name,"sample size",sample.data.length,"matching answers",receipts.length);
  }
  const existing="29673961418924563";
  const list=await get(existing+"/leads?fields=id,form_id&limit=1");
  const lead=list.data?.[0];
  if(lead?.form_id!==existing || typeof lead.id!=="string" || !/^\d{6,24}$/.test(lead.id)) throw Error();
  const row=await get(lead.id+"?fields=id,form_id,created_time,custom_disclaimer_responses,field_data");
  if(row.id!==lead.id || row.form_id!==existing || !Array.isArray(row.field_data) ||
    !["email","phone_number"].every(name=>row.field_data.some((field:any)=>
      field.name===name && Array.isArray(field.values) && field.values.length===1 &&
      typeof field.values[0]==="string" && field.values[0].trim()))) throw Error();
  console.log("Liberty Meta existing lead ID, form ID and contact fields verified");
  if(!passed) throw Error();
  console.log("Liberty Meta direct verification passed");
}

verify().catch(()=>{
  console.error("Liberty Meta direct verification incomplete");
  process.exitCode=1;
});
