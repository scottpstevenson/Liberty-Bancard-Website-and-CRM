import {createHash} from "node:crypto";
import {and,asc,eq,inArray,sql,type SQL} from "drizzle-orm";
import {users,contacts,deals,tasks,tickets,companies,inboxItems} from "@shared/schema";
import {db} from "../db";
import {commandAccount} from "./account-lifecycle";
import {operationsPrincipal,type OperationsTx} from "./operations-authority";
import {commandWorkItems,resolveWorkAssignee,WorkCommandError,type WorkActor} from "./work-item-command";
import {auditChange} from "./audit-change";
import {ownerEmailSql} from "./owner-email";
type HandoffReceipt={userId:string;replacementId:string;sessionsInvalidated:number;ids:{contacts:number[];deals:number[];tasks:number[];tickets:number[];companies:number[];inbox:number[]};providerEffects:boolean;replayed:boolean};
// Legacy ownership fields hold email addresses, while work can also reference
// an exact login ID. Never turn an empty address into an unassigned-row filter.
async function ownerIdentity(tx:OperationsTx,user:{id:string;email:string|null}){
 const email=user.email?.trim()||null;
 if(!user.id.trim()||user.id.trim().toLowerCase()==='unassigned'||(email&&!/^[^\s@]+@[^\s@]+$/.test(email)))
  throw new WorkCommandError("Review this account's owner identity before handing off work.",409);
 // Include inactive accounts. Reusing an old alias must never take over its work.
 const conflicts=await tx.select({id:users.id}).from(users).where(sql`${users.id}<>${user.id} AND (
  lower(btrim(${users.email}))=lower(${email}::text)
  OR lower(btrim(${users.id}))=lower(${email}::text)
  OR lower(btrim(${users.email}))=lower(${user.id}::text))`).limit(1);
 if(conflicts.length)throw new WorkCommandError("This owner identity matches another account. Resolve the duplicate before handing off work.",409);
 const byEmail=(column:SQL)=>sql`lower(nullif(btrim(${column}),''))=lower(${email}::text)`;
 return {byEmail,byWork:(column:SQL)=>sql`(${column}=${user.id} OR ${byEmail(column)})`};
}
async function snapshot(tx:OperationsTx,userId:string){
 const [u]=await tx.select({id:users.id,email:users.email,version:users.accountVersion,state:users.accountState}).from(users).where(eq(users.id,userId)).for("update");
 if(!u)throw new WorkCommandError("User unavailable.",404);
 const owner=await ownerIdentity(tx,u);
 const people=await tx.select({id:contacts.id,version:contacts.lifecycleVersion,recordClass:contacts.recordClass}).from(contacts).where(and(owner.byEmail(sql`${contacts.assignedTo}`),sql`${contacts.archivedAt} IS NULL`)).orderBy(asc(contacts.id)).for("update");
 const opportunities=await tx.select({id:deals.id,updatedAt:deals.updatedAt,recordClass:deals.recordClass,contactId:deals.contactId}).from(deals).where(and(owner.byEmail(sql`${deals.owner}`),sql`${deals.archivedAt} IS NULL`)).orderBy(asc(deals.id)).for("update");
 const work=await tx.select().from(tasks).where(sql`${owner.byWork(sql`coalesce(${tasks.canonicalAssignee},${tasks.assignedTo})`)} AND ${tasks.authorityState} IN ('open','in_progress') AND ${tasks.deletedAt} IS NULL`).orderBy(asc(tasks.id)).for("update");
 const service=await tx.select().from(tickets).where(sql`crm_work_is_active('ticket',${tickets.id}) AND ${owner.byWork(sql`coalesce(${tickets.canonicalAssignee},${tickets.assignedTo})`)} AND ${tickets.authorityState} IN ('open','in_progress')`).orderBy(asc(tickets.id)).for("update");
 const company=await tx.select({id:companies.id}).from(companies).where(eq(companies.stewardUserId,u.id)).orderBy(asc(companies.id)).for("update");
 const inbox=await tx.select({id:inboxItems.id,contactId:inboxItems.contactId,dealId:inboxItems.dealId,version:inboxItems.version}).from(inboxItems).where(eq(inboxItems.ownerId,u.id)).orderBy(asc(inboxItems.id)).for("update");
 const safeWork=work.map(t=>({id:t.id,expectedFence:t.authorityFence,contactId:t.contactId,dealId:t.dealId,ticketId:t.ticketId}));
 const safeService=service.map(t=>({id:t.id,expectedFence:t.authorityFence,contactId:t.contactId}));
 const data={user:u,contacts:people,deals:opportunities,tasks:safeWork,tickets:safeService,companies:company,inbox};
 return {...data,fingerprint:createHash("sha256").update(JSON.stringify(data)).digest("hex")};
}
export async function previewAccountImpact(actor:WorkActor,userId:string){
 return db.transaction(async tx=>{
  await operationsPrincipal(tx,actor,["admin"]);
  const state=await snapshot(tx,userId);
  const replacements=await tx.select({id:users.id,email:users.email,firstName:users.firstName,lastName:users.lastName}).from(users)
   .where(sql`${users.accountState}='active' AND ${users.role} IN ('admin','manager','agent') AND ${users.id}<>${userId} AND nullif(trim(${users.email}),'') IS NOT NULL`).orderBy(asc(users.id));
  const inTrash=process.env.LIBERTY_PERMANENT_DELETE==="true"&&!!(await tx.execute(sql`SELECT 1 FROM crm_user_trash WHERE user_id=${userId}`)).rows.length;
  return {...state,replacements,inTrash,permanentDeletionAllowed:inTrash,policy:"Deactivate login; transfer current owned work to an active replacement. Historical attribution and commissions are retained. Provider originals are unchanged."};
 });
}
/** Everything this login currently owns, by email in any capitals or by login ID. Counts only, so it also answers for a
 * login whose address clashes with another account, which the full handoff refuses. */
async function ownedWorkCounts(tx:OperationsTx,user:{id:string;email:string|null}){
 const byEmail=(column:SQL)=>ownerEmailSql(column,user.email);
 const byWork=(column:SQL)=>sql`(${column}=${user.id} OR ${byEmail(column)})`;
 const row=(await tx.execute(sql`SELECT
  (SELECT count(*)::int FROM contacts WHERE archived_at IS NULL AND ${byEmail(sql`assigned_to`)}) AS contacts,
  (SELECT count(*)::int FROM deals WHERE archived_at IS NULL AND ${byEmail(sql`owner`)}) AS deals,
  (SELECT count(*)::int FROM tasks WHERE deleted_at IS NULL AND authority_state IN ('open','in_progress') AND ${byWork(sql`coalesce(canonical_assignee,assigned_to)`)}) AS tasks,
  (SELECT count(*)::int FROM tickets WHERE authority_state IN ('open','in_progress') AND crm_work_is_active('ticket',tickets.id) AND ${byWork(sql`coalesce(canonical_assignee,assigned_to)`)}) AS tickets,
  (SELECT count(*)::int FROM companies WHERE steward_user_id=${user.id}) AS companies,
  (SELECT count(*)::int FROM inbox_items WHERE owner_id=${user.id}) AS inbox`)).rows[0] as Record<"contacts"|"deals"|"tasks"|"tickets"|"companies"|"inbox",number>;
 return {...row,total:Object.values(row).reduce((sum,n)=>sum+Number(n),0)};
}
/** Turning a login off always answers "who takes over the work". With nothing owned it simply turns off. With owned work it
 * is refused and the caller must hand the work over (transferAndDeactivate). `leaveWork` is the explicit exception for when
 * the handoff itself is refused and access still has to stop now: it is audited with the counts left behind, and the same
 * handoff can be finished later while the login stays off. */
export async function deactivateLogin(actor:WorkActor,input:{userId:string;expectedVersion:number;leaveWork?:boolean}){
 return db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('liberty-effective-admin-membership',0))`);
  const rows=await tx.select({id:users.id,email:users.email,version:users.accountVersion,state:users.accountState}).from(users)
   .where(inArray(users.id,[...new Set([actor.id,input.userId])])).orderBy(asc(users.id)).for("update");
  await operationsPrincipal(tx,actor,["admin"]);
  const user=rows.find(row=>row.id===input.userId);
  if(!user)throw new WorkCommandError("Account unavailable",404);
  const command={actorId:actor.id,userId:input.userId,expectedVersion:input.expectedVersion,action:"deactivate" as const};
  // Stale versions, your own login, the last administrator and an already inactive login keep their own answers.
  if(user.version!==input.expectedVersion||user.id===actor.id||user.state!=="active")return commandAccount(command,tx);
  const owned=await ownedWorkCounts(tx,user);
  if(owned.total&&!input.leaveWork)throw new WorkCommandError("This person still owns work. Choose who takes it over before turning off the login. Nothing changed.",409);
  const result=await commandAccount(command,tx);
  if(owned.total)await auditChange({userId:actor.id,action:"user_deactivated_work_retained",entityType:"user",entityKey:user.id,details:{owned,providerEffects:false}},tx);
  return {...result,retained:owned};
 });
}
export async function transferAndDeactivate(actor:WorkActor,input:{userId:string;replacementId:string;expectedVersion:number;fingerprint:string;commandId:string}):Promise<HandoffReceipt>{
 return db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('liberty-effective-admin-membership',0))`);
  // Pin all principals before graph locks. Deactivation and ordinary assignment
  // commands share these locks; revoked accounts cannot acquire new work.
  await tx.select({id:users.id}).from(users).where(inArray(users.id,[actor.id,input.userId,input.replacementId])).orderBy(asc(users.id)).for("update");
  const u=await operationsPrincipal(tx,actor,["admin"]);
  if(input.userId===actor.id||input.userId===input.replacementId)throw new WorkCommandError("Choose a different owner and retain your own administrator login.",409);
  const replacement=await resolveWorkAssignee(input.replacementId,tx);
  const prior=(await tx.execute(sql`SELECT fingerprint,receipt FROM crm_operations_receipts WHERE actor_id=${actor.id} AND command_id=${input.commandId}::uuid`)).rows[0];
  const intent=JSON.stringify(input);
  if(prior){if(prior.fingerprint!==intent)throw new WorkCommandError("Command already has a different handoff.",409);return {...prior.receipt as HandoffReceipt,replayed:true};}
  if(replacement.id!==input.replacementId)throw new WorkCommandError("Choose a replacement by current login ID.",409);
  await ownerIdentity(tx,replacement);
  const before=await snapshot(tx,input.userId);
  if(before.fingerprint!==input.fingerprint||before.user.version!==input.expectedVersion)throw new WorkCommandError("Owned work changed. Refresh the impact preview before confirming.",409);
  if(before.contacts.some(c=>c.recordClass!=="production")||before.deals.some(d=>d.recordClass!=="production"))throw new WorkCommandError("Some of this work is on test or unclassified records, which cannot be handed over here. Nothing was changed. Reassign those records first, or turn off the login and leave the work in this name.",409);
  const people=before.contacts.map(c=>c.id),opps=before.deals.map(d=>d.id);
  if(people.length)await tx.update(contacts).set({assignedTo:replacement.email,lifecycleVersion:sql`${contacts.lifecycleVersion}+1`,updatedAt:new Date()}).where(inArray(contacts.id,people));
  if(opps.length)await tx.update(deals).set({owner:replacement.email,updatedAt:new Date()}).where(inArray(deals.id,opps));
  for(const kind of ["task","ticket"] as const){
   const items=kind==="task"?before.tasks:before.tickets;
   if(items.length)await commandWorkItems({actor,kind,commandId:input.commandId,items:items.map(t=>({id:t.id,expectedFence:t.expectedFence})),updates:{assignedTo:replacement.email},recordClass:"production"},tx);
  }
  if(before.companies.length)await tx.update(companies).set({stewardUserId:replacement.id}).where(inArray(companies.id,before.companies.map(c=>c.id)));
  // Inbox assignment cannot independently grant a contact. Validate each target.
  for(const i of before.inbox){
   if((i.contactId&& !people.includes(i.contactId))||(i.dealId&&!opps.includes(i.dealId)))throw new WorkCommandError("An inbox item links to work outside this handoff. Review its company owner first.",409);
  }
  if(before.inbox.length)await tx.update(inboxItems).set({ownerId:replacement.id,ownerName:replacement.email,version:sql`${inboxItems.version}+1`,updatedAt:new Date()}).where(inArray(inboxItems.id,before.inbox.map(i=>i.id)));
  const account=await commandAccount({actorId:actor.id,userId:input.userId,expectedVersion:input.expectedVersion,action:"deactivate"},tx);
  const receipt:HandoffReceipt={replayed:false,userId:input.userId,replacementId:replacement.id,sessionsInvalidated:account.sessionsInvalidated,ids:{contacts:people,deals:opps,tasks:before.tasks.map(t=>t.id),tickets:before.tickets.map(t=>t.id),companies:before.companies.map(c=>c.id),inbox:before.inbox.map(i=>i.id)},providerEffects:false};
  await auditChange({userId:u.id,action:"user_work_handoff",entityType:"user",entityKey:input.userId,details:receipt},tx);
  await tx.execute(sql`INSERT INTO crm_operations_receipts(actor_id,command_id,fingerprint,receipt) VALUES(${actor.id},${input.commandId}::uuid,${intent},${JSON.stringify(receipt)}::jsonb)`);
  return receipt;
 });
}
