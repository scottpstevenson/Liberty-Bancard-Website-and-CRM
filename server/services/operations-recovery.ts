import {createHash,randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import {db} from "../db";
import {syntheticQaIdentitySql} from "@shared/synthetic-qa-identity";
import {operationsPrincipal,type OperationsTx} from "./operations-authority";
import {commandContactLifecycle} from "./contact-lifecycle-command";
import {changeLocalDeals} from "./local-deal-changes";
import {auditChange} from "./audit-change";
import {WorkCommandError,type WorkActor} from "./work-item-command";
import { ownerEmailSql } from "./owner-email";
type Kind="contact"|"deal";type Operation="archive"|"trash"|"restore";
type RecoveryReceipt={ids:number[];operation:Operation;kind:Kind;changed:number;providerEffects:boolean;outreachResumed:boolean;replayed:boolean};
type GraphRecord={id:number;label:string;owner:string|null;ownerName?:string|null;recordClass:string;version?:number;archivedAt:string|null;email?:string|null;updatedAt?:string|null;linkedContactArchived?:string|null;ownerAccountState?:string|null;duplicateContactIds?:number[]|null;state:string};
function stable(v:any):any {if(v instanceof Date)return v.toISOString();if(Array.isArray(v))return v.map(stable);if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
const fingerprint=(v:unknown)=>createHash("sha256").update(JSON.stringify(stable(v))).digest("hex");
async function graph(tx:OperationsTx,kind:Kind,ids:number[]){
 const list=sql.join(ids.map(id=>sql`${id}`),sql`,`);
 await tx.execute(sql`SELECT id FROM users WHERE email IN (${kind==="contact"?sql`SELECT assigned_to FROM contacts WHERE id IN (${list})`:sql`SELECT owner FROM deals WHERE id IN (${list})`}) ORDER BY id FOR SHARE`);
 const rows=kind==="contact"?(await tx.execute(sql`SELECT c.id,coalesce(nullif(concat_ws(', ',nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),nullif(trim(c.company_name),'')),''),'Unnamed contact') AS label,c.assigned_to AS owner,(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',first_name,last_name)),'')) END FROM users WHERE lower(trim(email))=lower(trim(c.assigned_to)) OR id=c.assigned_to) AS "ownerName",c.record_class AS "recordClass",c.lifecycle_version AS version,c.archived_at AS "archivedAt",c.email,
  (SELECT jsonb_agg(other.id ORDER BY other.id) FROM contacts other WHERE other.id<>c.id AND other.archived_at IS NULL AND nullif(trim(c.email),'') IS NOT NULL AND lower(other.email)=lower(c.email)) AS "duplicateContactIds",
  (SELECT account_state FROM users WHERE email=c.assigned_to) AS "ownerAccountState",(SELECT account_version FROM users WHERE email=c.assigned_to) AS "ownerAccountVersion",
  (SELECT jsonb_agg(jsonb_build_array(id,updated_at,archived_at) ORDER BY id) FROM deals WHERE contact_id=c.id) AS deals,
  (SELECT jsonb_agg(jsonb_build_array(id,authority_fence) ORDER BY id) FROM tasks WHERE contact_id=c.id AND deleted_at IS NULL) AS tasks,
  (SELECT jsonb_agg(jsonb_build_array(id,status) ORDER BY id) FROM sequence_enrollments WHERE contact_id=c.id) AS enrollments,
  (SELECT jsonb_agg(id ORDER BY id) FROM documents WHERE contact_id=c.id) AS documents
  FROM contacts c WHERE c.id IN (${list}) AND c.record_class='production' AND NOT ${sql.raw(syntheticQaIdentitySql('c'))} ORDER BY c.id FOR UPDATE`)).rows:
 (await tx.execute(sql`SELECT d.id,coalesce(d.name,'Deal #'||d.id) AS label,d.owner,(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',first_name,last_name)),'')) END FROM users WHERE lower(trim(email))=lower(trim(d.owner)) OR id=d.owner) AS "ownerName",d.record_class AS "recordClass",d.updated_at AS "updatedAt",d.archived_at AS "archivedAt",d.contact_id AS "contactId",
  (SELECT account_state FROM users WHERE email=d.owner) AS "ownerAccountState",(SELECT account_version FROM users WHERE email=d.owner) AS "ownerAccountVersion",
  (SELECT jsonb_agg(jsonb_build_array(id,authority_fence) ORDER BY id) FROM tasks WHERE deal_id=d.id AND deleted_at IS NULL) AS tasks,
  (SELECT archived_at FROM contacts WHERE id=d.contact_id) AS "linkedContactArchived",
  (SELECT jsonb_agg(jsonb_build_array(id,status) ORDER BY id) FROM sequence_enrollments WHERE deal_id=d.id) AS enrollments,
  (SELECT jsonb_agg(id ORDER BY id) FROM documents WHERE deal_id=d.id) AS documents
  FROM deals d WHERE d.id IN (${list}) AND d.record_class='production' AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=d.contact_id AND (c.record_class<>'production' OR ${sql.raw(syntheticQaIdentitySql('c'))})) ORDER BY d.id FOR UPDATE`)).rows;
 const state=(await tx.execute(sql`SELECT record_id,state FROM crm_recovery_state WHERE kind=${kind} AND record_id IN (${list}) ORDER BY record_id FOR UPDATE`)).rows;
 return rows.map(row=>({...row,state:row.archivedAt?(state.find(s=>s.record_id===row.id)?.state??"archive"):"active"})) as GraphRecord[];
}
export async function freezeRecoverySelection(actor:WorkActor,b:{kind:Kind;operation:Operation;ids:number[];allMatching?:boolean;filterSnapshot:Record<string,string>}){
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor,["admin","manager"]);
  let requested=b.ids;
  if(b.allMatching){
   if(b.ids.length||Object.keys(b.filterSnapshot).some(k=>!["q","owner"].includes(k)))throw new WorkCommandError("All matching supports record search and exact owner only. Use selected rows for other filters.",400);
   const q=b.filterSnapshot.q??"",owner=b.filterSnapshot.owner??"";
   const archived=b.operation==="restore";
   const matched=b.kind==="contact"?await tx.execute(sql`SELECT c.id FROM contacts c WHERE c.record_class='production' AND NOT ${sql.raw(syntheticQaIdentitySql('c'))}
    AND (c.archived_at IS NOT NULL)=${archived} AND (${owner}='' OR ${ownerEmailSql(sql`c.assigned_to`,owner)})
    AND strpos(lower(concat_ws(' ',c.id,c.first_name,c.last_name,c.company_name)),lower(${q}))>0 ORDER BY c.id LIMIT 501 FOR UPDATE`):
    await tx.execute(sql`SELECT d.id FROM deals d WHERE d.record_class='production' AND (d.archived_at IS NOT NULL)=${archived}
     AND (${owner}='' OR ${ownerEmailSql(sql`d.owner`,owner)}) AND strpos(lower(concat_ws(' ',d.id,d.name,d.stage)),lower(${q}))>0
     AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=d.contact_id AND (c.record_class<>'production' OR ${sql.raw(syntheticQaIdentitySql('c'))})) ORDER BY d.id LIMIT 501 FOR UPDATE`);
   if(matched.rows.length>500)throw new WorkCommandError("More than 500 records match. Narrow the filter before freezing the selection.",409);
   requested=matched.rows.map(r=>Number(r.id));
  }
  const ids=[...new Set(requested)].sort((a,b)=>a-b);
  if(!ids.length)throw new WorkCommandError("No records match this selection.",409);
  if(ids.length!==requested.length)throw new WorkCommandError("Select each record once.",400);
  const rows=await graph(tx,b.kind,ids);
  const results=ids.map(id=>{
   const r=rows.find(r=>r.id===id);let reason=!r?"This record is not available, or it is a test record.":null;
   if(r){
    if(b.operation==="restore"&&r.state==="active")reason="It is already in the working lists.";
    if(b.operation!=="restore"&&r.state!=="active")reason="It is already archived or in Trash. Restore it first.";
    if(b.operation==="restore"&&r.owner&&r.ownerAccountState!=="active")reason="Its owner no longer has a login. Give it a new owner first.";
    if(b.operation==="restore"&&r.duplicateContactIds?.length)reason="Another contact already uses this email. Sort out the duplicate first.";
    if(b.operation==="restore"&&r.linkedContactArchived)reason="Its contact is archived. Restore the contact first.";
   }
   return {id,label:r?.label??"Unavailable record",eligible:!reason,reason,record:r??null};
  });
  const id=randomUUID();
  await tx.execute(sql`INSERT INTO crm_frozen_selections(id,actor_id,account_version,kind,operation,filter_snapshot,selection) VALUES(${id}::uuid,${u.id},${u.accountVersion},${b.kind},${b.operation},${JSON.stringify(b.filterSnapshot)}::jsonb,${JSON.stringify(results)}::jsonb)`);
  return {id,kind:b.kind,operation:b.operation,results,matched:ids.length,eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length,fingerprint:fingerprint(results),providerEffects:false,policy:"Local recovery has no automatic expiry. Permanent deletion is disabled. Restore preserves history and does not resume outreach."};
 });
}
export async function commitRecoverySelection(actor:WorkActor,b:{selectionId:string;fingerprint:string;commandId:string;confirmed:boolean}):Promise<RecoveryReceipt>{
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor,["admin","manager"]);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+":"+b.commandId},0))`);
  const prior=(await tx.execute(sql`SELECT fingerprint,receipt FROM crm_operations_receipts WHERE actor_id=${u.id} AND command_id=${b.commandId}::uuid`)).rows[0];
  const intent=JSON.stringify(b);
  if(prior){if(prior.fingerprint!==intent)throw new WorkCommandError("Command already belongs to a different selection.",409);return {...prior.receipt as RecoveryReceipt,replayed:true};}
  const selected=(await tx.execute(sql`SELECT * FROM crm_frozen_selections WHERE id=${b.selectionId}::uuid AND actor_id=${u.id} AND account_version=${u.accountVersion} AND expires_at>now() FOR UPDATE`)).rows[0];
  if(!selected||!b.confirmed)throw new WorkCommandError("Selection expired or confirmation is missing. Review it again.",409);
  const results=selected.selection as any[],kind=selected.kind as Kind,operation=selected.operation as Operation;
  if(fingerprint(results)!==b.fingerprint||results.some(r=>!r.eligible))throw new WorkCommandError("Blocked records must be removed and previewed again. Nothing changed.",409);
  const ids=results.map(r=>r.id),current=await graph(tx,kind,ids);
  if(current.length!==results.length||current.some((r,i)=>fingerprint(r)!==fingerprint(results[i].record)))throw new WorkCommandError("A record or linked dependency changed. Recalculate the impact preview; nothing changed.",409);
  // Duplicate/owner/dependency facts were recalculated by graph above. The
  // frozen eligible result and exact graph equality are the same authority
  // used in the preview; do not introduce a second, divergent restore query.
  if(kind==="contact"){
   await commandContactLifecycle(actor,operation==="restore"?"restore":"archive",{expectedActorId:u.id,expectedAccountVersion:u.accountVersion,commandId:b.commandId,items:current.map(r=>({id:Number(r.id),expectedVersion:Number(r.version),expectedOwner:r.owner as string|null,expectedRecordClass:String(r.recordClass)}))},tx);
   if(operation!=="restore")await tx.execute(sql`UPDATE sequence_enrollments SET status='paused',paused_at=now(),updated_at=now() WHERE contact_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) AND status='active'`);
  }else {
   await changeLocalDeals(actor,operation==="restore"?"restore":"archive",{expectedActorId:u.id,expectedAccountVersion:u.accountVersion,commandId:b.commandId,items:current.map(r=>({id:Number(r.id),updatedAt:r.updatedAt?new Date(r.updatedAt as string).toISOString():null}))},tx);
   if(operation!=="restore")await tx.execute(sql`UPDATE sequence_enrollments SET status='paused',paused_at=now(),updated_at=now() WHERE deal_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) AND status='active'`);
  }
  for(const id of ids){
   if(operation==="restore")await tx.execute(sql`DELETE FROM crm_recovery_state WHERE kind=${kind} AND record_id=${id}`);
   else await tx.execute(sql`INSERT INTO crm_recovery_state(kind,record_id,state,changed_by) VALUES(${kind},${id},${operation},${u.id}) ON CONFLICT(kind,record_id) DO UPDATE SET state=excluded.state,changed_by=excluded.changed_by,changed_at=now()`);
  }
  const receipt:RecoveryReceipt={ids,operation,kind,changed:ids.length,providerEffects:false,outreachResumed:false,replayed:false};
  await auditChange({userId:u.id,action:"recovery_"+operation,entityType:kind,details:{...receipt,selectionId:b.selectionId}},tx);
  await tx.execute(sql`INSERT INTO crm_operations_receipts(actor_id,command_id,fingerprint,receipt) VALUES(${u.id},${b.commandId}::uuid,${intent},${JSON.stringify(receipt)}::jsonb)`);
  return receipt;
 });
}

/** Bounded, read-only state labels for retained records. Same management scope as recovery commands. */
export async function readRecoveryStates(actor:WorkActor,kind:Kind,ids:number[]){
 return db.transaction(async tx=>{
  await operationsPrincipal(tx,actor,["admin","manager"]);
  const list=sql.join([...new Set(ids)].map(id=>sql`${id}`),sql`,`);
  const rows=(await tx.execute(kind==="contact"?sql`SELECT c.id,CASE WHEN c.archived_at IS NULL THEN 'active' ELSE coalesce(r.state,'archive') END state FROM contacts c LEFT JOIN crm_recovery_state r ON r.kind='contact' AND r.record_id=c.id WHERE c.id IN (${list}) AND c.record_class='production' AND NOT ${sql.raw(syntheticQaIdentitySql('c'))}`:sql`SELECT d.id,CASE WHEN d.archived_at IS NULL THEN 'active' ELSE coalesce(r.state,'archive') END state FROM deals d LEFT JOIN crm_recovery_state r ON r.kind='deal' AND r.record_id=d.id WHERE d.id IN (${list}) AND d.record_class='production' AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=d.contact_id AND (c.record_class<>'production' OR ${sql.raw(syntheticQaIdentitySql('c'))}))`)).rows;
  return {states:Object.fromEntries(rows.map(r=>[String(r.id),r.state]))};
 });
}
