import {createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {operationsPrincipal,type OperationsTx} from "./operations-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";

const tables={
 contact:["contacts","concat_ws(' ',first_name,last_name)"],deal:["deals","name"],
 company:["companies","legal_name"],location:["businesses","canonical_name"],
 task:["tasks","title"],ticket:["tickets","subject"],rfi:["rfis","subject"],
 campaign:["campaigns","name"],sequence:["follow_up_sequences","name"],
 user:["users","coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email)"]
} as const;
type Kind=keyof typeof tables;
export const target=z.object({kind:z.enum(Object.keys(tables) as [Kind,...Kind[]]),id:z.union([z.number().int().positive(),z.string().min(1).max(128)])}).strict();
export const confirmation=target.extend({typedName:z.string().min(1),reason:z.enum(["duplicate","entered_in_error","approved_request"]),fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const unavailable=()=>new WorkCommandError("This record is unavailable or no longer in Trash.",404);
function overlay(kind:Kind,id:number|string){
 switch(kind){
  case "user":return sql`crm_user_trash WHERE user_id=${id}`;
  case "contact": case "deal":return sql`crm_recovery_state WHERE kind=${kind} AND record_id=${id} AND state='trash'`;
  case "company":case "location":return sql`crm_master_record_retention WHERE kind=${kind} AND record_id=${id} AND state='trashed'`;
  case "campaign":case "sequence":return sql`crm_draft_trash WHERE kind=${kind} AND object_id=${id} AND state='trashed'`;
  default:return sql`crm_work_trash WHERE object_kind=${kind} AND object_id=${id} AND restored_at IS NULL`;
 }
}
// Include non-FK legacy references as well as every incoming FK, even CASCADE and SET NULL.
// Only display approved record labels. Never include note content, messages,
// document payloads or unreviewed free-form metadata in a dependency preview.
function linkedLabels(table:string){
 const label=Object.values(tables).find(([name])=>name===table)?.[1];
 const identifier=sql`'#'||(to_jsonb(r)->>'id')`;
 const example=label?sql`concat_ws(' · ',nullif(trim(${sql.raw(label)}),''),${identifier})`:identifier;
 return sql`(array_agg(${example} ORDER BY to_jsonb(r)->>'id'))[1:1000]`;
}
// Catalog identifiers are quoted, never supplied by the caller.
async function dependencies(tx:OperationsTx,kind:Kind,id:number|string){
 const table=tables[kind][0];
 const refs=(await tx.execute(sql`
  SELECT DISTINCT c.relname AS tbl,a.attname AS col FROM pg_class c
  JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
  WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')
   AND (EXISTS(SELECT 1 FROM pg_constraint f WHERE f.contype='f' AND f.confrelid=to_regclass(${"public."+table}) AND f.conrelid=c.oid AND a.attnum=ANY(f.conkey))
   OR a.attname=${(kind==="location"?"business":kind)+"_id"} OR a.attname=${kind+"_id"})
  ORDER BY 1,2`)).rows as {tbl:string;col:string}[];
 const links:{table:string;column:string;count:number;examples:string[]}[]=[];
 for(const {tbl,col} of refs){
  if(kind==="user"&&tbl==="crm_user_trash"&&col==="user_id")continue;
  const [row]=(await tx.execute(sql`SELECT count(*)::int AS total,
   ${linkedLabels(tbl)} AS examples
   FROM public.${sql.identifier(tbl)} r WHERE ${sql.identifier(col)}::text=${String(id)}`)).rows;
  if(Number(row.total))links.push({table:tbl,column:col,count:Number(row.total),examples:(row.examples as string[]).filter(Boolean)});
 }
 // Generic notes, consent subjects, workflows and other historical associations
 // may reference an object without an FK. Resolve both halves, never a bare ID.
 const typed=(await tx.execute(sql`
   SELECT DISTINCT c.relname AS tbl,a.attname AS col,t.attname AS discriminator
   FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND NOT a.attisdropped
   JOIN pg_attribute t ON t.attrelid=c.oid AND NOT t.attisdropped
   WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')
     AND a.attname ~ '(^|_)(entity|object|subject|target|record|resource)_(record_)?(id|key)$'
     AND t.attname IN (regexp_replace(a.attname,'_(record_)?(id|key)$','_type'),regexp_replace(a.attname,'_(record_)?(id|key)$','_kind'))
     AND c.relname NOT IN ('crm_work_trash','crm_deletion_holds','crm_deletion_audit')
   ORDER BY 1,2,3`)).rows as {tbl:string;col:string;discriminator:string}[];
 const aliases=[kind,table,kind==='deal'?'opportunity':kind==='location'?'business':kind==='sequence'?'follow_up_sequence':kind];
 for(const {tbl,col,discriminator} of typed){
  const [row]=(await tx.execute(sql`SELECT count(*)::int AS total,
   ${linkedLabels(tbl)} AS examples
   FROM public.${sql.identifier(tbl)} r WHERE ${sql.identifier(col)}::text=${String(id)}
    AND lower(trim(${sql.identifier(discriminator)}::text)) IN (${sql.join(aliases.map(a=>sql`${a}`),sql`,`)})`)).rows;
  if(Number(row.total))links.push({table:tbl,column:col,count:Number(row.total),examples:(row.examples as string[]).filter(Boolean)});
 }
 return links;
}
export async function governedDelete(actor:WorkActor,input:z.infer<typeof target>,confirm?:z.infer<typeof confirmation>){
 if(process.env.LIBERTY_PERMANENT_DELETE!=="true")throw unavailable();
 const {kind,id}=input;
 if((kind==="user")!==(typeof id==="string"))throw unavailable();
 return db.transaction(async tx=>{
  await tx.execute(sql`SET LOCAL lock_timeout='2s'`);
  await operationsPrincipal(tx,actor,["admin"]);
  const [table,label]=tables[kind],trash=overlay(kind,id);
  const [row]=(await tx.execute(sql`SELECT ${sql.raw(label)} AS label,to_jsonb(r) AS data FROM ${sql.identifier(table)} r WHERE id=${id} FOR UPDATE`)).rows;
  if(!row)throw unavailable();
  const [state]=(await tx.execute(sql`SELECT * FROM ${trash} FOR UPDATE`)).rows;
  if(!state)throw unavailable();
  const data=row.data as Record<string,any>,name=String(row.label??"").trim();
  const blockers:string[]=[],links=await dependencies(tx,kind,id);
  if(!name)blockers.push("Restore this record and give it a name first.");
  if((await tx.execute(sql`SELECT 1 FROM crm_deletion_holds WHERE kind=${kind} AND record_key=${String(id)}`)).rows.length)blockers.push("This record is on hold.");
  if(kind==="contact"&&(data.consent_sms||data.consent_email||data.opted_out_email||data.opt_out_date||data.opt_out_channel||data.email_opt_in_at||data.consent_audit_trail?.length||data.sms_consent_status!=="not_collected"||data.opt_out_status!=="active"||data.consent_tier!=="cold_no_consent"||data.lead_consent_level!=="unknown"))
   blockers.push("Consent and opt-out history must be retained.");
  if(kind==="deal"&&data.processor_application_id)blockers.push("Processor applications must be retained.");
  if(kind==="ticket"||kind==="rfi")blockers.push("Submitted service and information requests are retained as originals.");
  if(kind==="user"){
   if(actor.id===id||data.account_state!=="deactivated"||!(await tx.execute(sql`SELECT 1 FROM users WHERE id=${state.replacement_id} AND id<>${id} AND account_state='active' FOR SHARE`)).rows.length)
    blockers.push("Complete the handoff to an active replacement first.");
   if(!(await tx.execute(sql`SELECT 1 FROM users WHERE id<>${id} AND role='admin' AND account_state='active' FOR SHARE`)).rows.length)blockers.push("The last active administrator must be retained.");
   if((await tx.execute(sql`SELECT 1 WHERE EXISTS(SELECT FROM contacts WHERE lower(trim(assigned_to))=lower(trim(${data.email}))) OR EXISTS(SELECT FROM deals WHERE lower(trim(owner))=lower(trim(${data.email}))) OR EXISTS(SELECT FROM tasks WHERE assigned_to=${data.email}) OR EXISTS(SELECT FROM tickets WHERE assigned_to=${data.email}) OR EXISTS(SELECT FROM companies WHERE steward_user_id=${id}) OR EXISTS(SELECT FROM inbox_items WHERE owner_id=${id})`)).rows.length)blockers.push("Transfer remaining owned work first.");
  }else if(links.length)blockers.push("Move or resolve the linked records first. Signed applications, original submissions, consent, financial, commission and movement history must stay intact.");
  const fingerprint=createHash("sha256").update(JSON.stringify([actor.id,kind,id,data,state,links,blockers])).digest("hex");
  if(!confirm)return {name,links,blockers,fingerprint,providerEffects:false};
  if(confirm.fingerprint!==fingerprint||confirm.typedName!==name||blockers.length)throw new WorkCommandError("The name, links or eligibility changed. Review again.",409);
  await tx.execute(sql`DELETE FROM ${trash}`);
  if(kind==="user"){
   await tx.execute(sql`UPDATE users SET email=NULL,first_name='Deleted',last_name='user',profile_image_url=NULL,password_hash=NULL,reset_token=NULL,verification_token=NULL,totp_secret=NULL,totp_backup_codes=NULL,trusted_devices=NULL,totp_enabled=false,auth_epoch=auth_epoch+1,account_version=account_version+1 WHERE id=${id}`);
  }else{
   const result=await tx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE id=${id} RETURNING id`);
   if(result.rows.length!==1)throw unavailable();
  }
  await tx.execute(sql`INSERT INTO crm_deletion_audit(kind,record_key,actor_id,reason) VALUES(${kind},${String(id)},${actor.id},${confirm.reason})`);
  return {deleted:true,providerEffects:false};
 });
}

export const userStage=z.object({userId:z.string().min(1),replacementId:z.string().min(1),restore:z.boolean().optional()}).strict();
export async function stageDeletedUser(actor:WorkActor,input:z.infer<typeof userStage>){
 if(process.env.LIBERTY_PERMANENT_DELETE!=="true")throw unavailable();
 const {userId,replacementId}=input;
 return db.transaction(async tx=>{
  await operationsPrincipal(tx,actor,["admin"]);
  const [user]=(await tx.execute(sql`SELECT account_state FROM users WHERE id=${userId} FOR UPDATE`)).rows;
  if(userId===actor.id||(!input.restore&&userId===replacementId)||user?.account_state!=="deactivated")throw new WorkCommandError("Deactivate and transfer this account first.",409);
  if(input.restore){
   await tx.execute(sql`DELETE FROM crm_user_trash WHERE user_id=${userId}`);
   return {trashed:false};
  }
  const [handoff]=(await tx.execute(sql`SELECT receipt->>'replacementId' AS owner FROM crm_operations_receipts
    WHERE receipt->>'userId'=${userId} AND receipt ? 'sessionsInvalidated' ORDER BY created_at DESC LIMIT 1`)).rows;
  if(handoff?.owner!==replacementId||!(await tx.execute(sql`SELECT 1 FROM users WHERE id=${replacementId} AND account_state='active' FOR SHARE`)).rows.length||
   (await tx.execute(sql`SELECT 1 FROM crm_deletion_audit WHERE kind='user' AND record_key=${userId}`)).rows.length)
    throw new WorkCommandError("Choose the active replacement from the latest handoff.",409);
  await tx.execute(sql`INSERT INTO crm_user_trash(user_id,replacement_id,trashed_by) VALUES(${userId},${replacementId},${actor.id}) ON CONFLICT DO NOTHING`);
  return {trashed:true};
 });
}
