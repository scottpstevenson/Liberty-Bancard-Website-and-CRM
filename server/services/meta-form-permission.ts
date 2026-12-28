import type { Pool } from "pg";
import { z } from "zod";

const page = "655096924355180";
const version = "liberty-meta-measurement-v1";
const actor = "system:meta-form-permission";
const digits = z.string().regex(/^\d{6,24}$/);
const config = z.array(z.object({
  form:digits, key:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  from:z.string().datetime(), version:z.literal(version),
}).strict()).max(50);
// Meta's Retrieving Leads example uses "1" and "" for custom disclaimer
// answers. Accept only explicit encodings, never JavaScript truthiness.
const checkedAnswer = z.union([z.boolean(), z.literal("1"), z.literal("")])
  .transform(answer => answer === true || answer === "1");
const response = z.object({
  id:digits, form_id:digits, page_id:z.literal(page).optional(), created_time:z.string(),
  custom_disclaimer_responses:z.array(z.object({checkbox_key:z.string(),is_checked:checkedAnswer})),
  field_data:z.array(z.object({name:z.string(),values:z.array(z.string())})),
});
type Registration = z.infer<typeof config>[number];

function forms():Registration[] {
  try {
    const rows=config.parse(JSON.parse(process.env.META_CRM_PERMISSION_FORMS || "[]"));
    if(new Set(rows.map(x=>x.form)).size!==rows.length) return [];
    return rows;
  } catch { return []; }
}

type Target = { lead:string; form:string; received:Date; email:string; phone:string };
const normalizedPhone=(s:string)=>s.replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"");
export function permissionReceipt(target:Target, data:unknown, registration:Registration) {
  const result=response.safeParse(data);
  if(!result.success) return;
  const row=result.data;
  const created=Date.parse(row.created_time);
  if(row.id!==target.lead || row.form_id!==target.form || row.form_id!==registration.form ||
    !Number.isFinite(created) || created<Date.parse(registration.from) ||
    created>+target.received || +target.received-created>86400000) return;
  const field=(name:string)=>{
    const found=row.field_data.filter(x=>x.name===name);
    return found.length===1 && found[0].values.length===1 ? found[0].values[0].trim() : "";
  };
  const phone=normalizedPhone(target.phone);
  if(!target.email || field("email").toLowerCase()!==target.email.trim().toLowerCase() ||
    !/^\d{10}$/.test(phone) || normalizedPhone(field("phone_number"))!==phone) return;
  const answers=row.custom_disclaimer_responses.filter(x=>x.checkbox_key===registration.key);
  if(answers.length!==1) return;
  return {page,form:row.form_id,lead:row.id,version,key:registration.key,
    from:registration.from,submitted:new Date(created).toISOString(),checked:answers[0].is_checked};
}

export function validReceipt(proof:any, note:unknown, received:Date) {
  if(!proof || proof.page!==page || proof.version!==version || proof.checked!==true ||
     typeof note!=="string" || !note.endsWith("Meta lead "+proof.lead+" / form "+proof.form)) return false;
  const at=Date.parse(proof.submitted);
  return forms().some(f=>f.form===proof.form && f.key===proof.key && f.from===proof.from &&
    at>=Date.parse(f.from) && at<=+received && +received-at<=86400000);
}

// This reader is separate from the dataset write credential. No HighLevel
// contact field or browser request can supply permission. Only new approved
// claims are examined, never at the expense of a successful quote.
let cursor="";
const deferred=new Map<string,number>();
let lastRead:string|null=null;
export const permissionStatus=()=>({
  configured:!!process.env.META_CRM_LEADS_READ_TOKEN?.trim() && forms().length>0,
  registered:forms().length,lastRead,
});
const eligibleForm = z.object({id:digits,created_time:z.string(),status:z.literal("ACTIVE")});
const membership = z.object({data:z.array(z.unknown())});
export async function scanPermissions(pool:Pool, read:typeof fetch=fetch) {
  const token=process.env.META_CRM_LEADS_READ_TOKEN?.trim();
  const registry=forms();
  if(!token || !registry.length) return;
  const {eligibleMetaSource, verifiedMetaSource}=await import("./meta-crm-feedback");
  const {rows}=await pool.query(`SELECT r.id FROM inbound_requests r
    WHERE r.caller_scope='provider:liberty-meta' AND r.lifecycle_state IN ('accepted','completed')
    AND r.source_received_at >= now()-interval '24 hours' AND r.id::text>$1
    AND r.attribution_refs->'attribution'->>'landingPage'=ANY($2::text[])
    AND NOT EXISTS(SELECT FROM audit_logs a WHERE a.entity_type='meta_crm_authorization'
      AND a.entity_key=r.id::text AND a.action IN ('grant','revoke','decline'))
    ORDER BY r.id::text LIMIT 5`,[cursor,registry.map(f=>"meta:instant-form/"+f.form)]);
  const lookup=eligibleMetaSource+`$1 AND r.lifecycle_state IN ('accepted','completed')
    AND r.source_received_at>=now()-interval '24 hours'
    AND NOT EXISTS(SELECT FROM audit_logs a WHERE a.entity_type='meta_crm_authorization'
      AND a.entity_key=r.id::text AND a.action IN ('grant','revoke','decline'))`;
  const now=Date.now();
  for(const [id,until] of deferred) if(now>=until) deferred.delete(id);
  let owned:Set<string>|undefined;
  const options={method:"GET",headers:{Authorization:"Bearer "+token},redirect:"error" as const};
  for(const {id} of rows) {
    cursor=id;
    if(deferred.has(id)) continue;
    const {rows:[row]}=await pool.query(lookup,[id]);
    const source=verifiedMetaSource(row);
    if(!source || !row.refs.submittedPhone) continue;
    const registration=registry.find(f=>row.refs.attribution.landingPage==="meta:instant-form/"+f.form);
    if(!registration || +source.received<Date.parse(registration.from)) continue;
    deferred.set(id,now+30*60*1000);
    if(!owned) {
      const list=await read("https://graph.facebook.com/v25.0/"+page+"/leadgen_forms?fields=id,status,created_time&limit=100",
        {...options,signal:AbortSignal.timeout(3500)});
      if(!list.ok) throw Error("Meta page verification failed");
      const data=membership.parse(await list.json()).data;
      owned=new Set(data.flatMap(item=>{
        const form=eligibleForm.safeParse(item);
        if(!form.success) return [];
        const created=Date.parse(form.data.created_time);
        const entry=registry.find(f=>f.form===form.data.id);
        return entry && created>=Date.parse("2026-12-27T05:00:00Z") && created<=Date.parse(entry.from) ? [form.data.id] : [];
      }));
    }
    if(!owned.has(registration.form)) continue;
    const res=await read("https://graph.facebook.com/v25.0/"+source.lead+
      "?fields=id,form_id,created_time,custom_disclaimer_responses,field_data",{
        ...options,signal:AbortSignal.timeout(3500)});
    if(!res.ok) throw Error("Meta lead permission read failed");
    const proof=permissionReceipt({...source,form:registration.form,email:row.email,phone:row.refs.submittedPhone},
      await res.json(),registration);
    lastRead=new Date().toISOString();
    if(!proof) continue;
    const db=await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query("SET LOCAL lock_timeout='1500ms'");
      await db.query("SELECT id FROM inbound_requests WHERE id=$1 FOR UPDATE",[id]);
      const {rows:[locked]}=await db.query(lookup+" FOR SHARE OF r,c,d",[id]);
      if(locked && JSON.stringify(locked)===JSON.stringify(row)) {
        await db.query(`INSERT INTO audit_logs
          (entity_type,entity_id,entity_key,action,actor_type,actor_id,details,created_at)
          SELECT 'meta_crm_authorization',r.deal_id,r.id::text,$2,'system',$3,
            jsonb_build_object('contact',r.contact_id,'claim',r.idempotency_key,'receipt',$4::jsonb),
            clock_timestamp() AT TIME ZONE 'UTC' FROM inbound_requests r WHERE r.id=$1`,
          [id,proof.checked?"grant":"decline",actor,JSON.stringify(proof)]);
      }
      await db.query("COMMIT");
    } catch(e) { await db.query("ROLLBACK"); throw e; }
    finally { db.release(); }
  }
  if(rows.length<5) cursor="";
}
