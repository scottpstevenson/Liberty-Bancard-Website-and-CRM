import {activeMasterSql,masterStateSql,assertActiveMaster} from './master-retention-state';
import {revenuePredicateSql} from "./revenue-read-authority";
import {taskReadPredicate} from "./task-read-authority";
import {and,asc,desc,eq,inArray,sql,getTableColumns,type SQL} from "drizzle-orm";
import {db} from "../db";
import {users,contacts,deals,tasks,tickets,companies,contactCompanies} from "@shared/schema";
import type {InsertCompany} from "@shared/schema";
import {canAccessOwner} from "./crm-object-access";
import {workPrincipalFields,WorkCommandError,type WorkActor} from "./work-item-command";
import {auditChange} from "./audit-change";
import {communicationVisibilityPredicate} from "./communications/message-visibility";
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
const unavailable=()=>new WorkCommandError("Company context unavailable",404);
export async function pinActor(tx:Tx,actor:WorkActor) {
  const [user]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for("share");
  if(!user || user.accountState!=="active" || user.authEpoch!==actor.authEpoch ||
    user.accountVersion!==actor.accountVersion || !["admin","manager","agent"].includes(user.role ?? "")) throw unavailable();
  return {...user,role:user.role ?? undefined};
}
type Principal=Awaited<ReturnType<typeof pinActor>>;
/** Actual companies-table policy, NOT businesses-table identity.
 * Privileged managers retain global scope. Agents see session-created companies
 * or companies related to a contact/deal allowed by the exact assignment
 * policy. Legacy unlinked companies remain management review, not guessed owners.
 * A visible shared company never grants access to its other memberships.
 */
export function companyPredicate(actor:Principal):SQL {
  if(actor.role!=="agent") return sql`TRUE`;
  if(!actor.email) return sql`FALSE`;
  return sql`((${companies.recordClass}='unknown' AND ${companies.stewardUserId}=${actor.id}) OR
    (${companies.recordClass}='production' AND (${companies.stewardUserId}=${actor.id} OR
    EXISTS(SELECT 1 FROM contact_companies cc JOIN contacts ON contacts.id=cc.contact_id
      WHERE cc.company_id=${companies.id} AND ${revenuePredicateSql(actor,"contact",{recordClass:"production"})}) OR
    EXISTS(SELECT 1 FROM deals WHERE deals.company_id=${companies.id} AND ${revenuePredicateSql(actor,"deal")}))))`;
}
async function pinContact(tx:Tx,actor:Principal,id:number) {
  const [contact]=await tx.select({id:contacts.id,owner:contacts.assignedTo,archivedAt:contacts.archivedAt})
    .from(contacts).where(eq(contacts.id,id)).for("share");
  if(!contact || contact.archivedAt || !canAccessOwner(actor,contact.owner,true)) throw unavailable();
  return contact;
}
export async function pinCompany(tx:Tx,actor:Principal,id:number) {
  const [company]=await tx.select().from(companies).where(and(eq(companies.id,id),companyPredicate(actor))).for("update");
  if(!company) throw unavailable();
  return company;
}
export async function readCompanies(actor:WorkActor,id?:number) {
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);
    const rows=await tx.select({...getTableColumns(companies),editVersion:sql<number>`edit_version`,stewardName:sql<string|null>`(SELECT coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email) FROM users WHERE id=${companies.stewardUserId})`,localState:masterStateSql('company',sql`${companies.id}`)}).from(companies).where(and(companyPredicate(principal),id===undefined?activeMasterSql('company',sql`${companies.id}`):eq(companies.id,id)))
      .orderBy(asc(companies.id));
    if(id===undefined) return rows;
    if(!rows.length) throw unavailable();
    return {...rows[0],...await companyHeaderFacts(tx,principal,rows[0])};
  });
}
/** The person to call: the primary linked contact, else the earliest linked one this account may see. */
export const mainContactSql=(actor:Principal)=>sql`(SELECT jsonb_build_object('id',contacts.id,'name',nullif(trim(concat_ws(' ',contacts.first_name,contacts.last_name)),''),
    'phone',nullif(trim(contacts.phone),''),'email',CASE WHEN contacts.email LIKE 'no-email-%@no-email.libertybancard.internal' THEN NULL ELSE nullif(trim(contacts.email),'') END,
    'monthlyVolume',nullif(trim(contacts.monthly_volume),''),'doNotContact',contacts.do_not_contact,'optOutStatus',contacts.opt_out_status,'optOutChannel',contacts.opt_out_channel)
  FROM contact_companies mc JOIN contacts ON contacts.id=mc.contact_id
  WHERE mc.company_id=companies.id AND ${revenuePredicateSql(actor,"contact",{recordClass:"production"})}
  ORDER BY coalesce(mc.is_primary,false) DESC,mc.id LIMIT 1)`;
/** Volume is stated in three places. Report one recorded value and where it came from; never add them up. */
async function companyHeaderFacts(tx:Tx,actor:Principal,company:{id:number;volumeRange:string|null}) {
  const row=(await tx.execute(sql`SELECT ${mainContactSql(actor)} AS contact,
    (SELECT nullif(trim(deals.total_volume),'') FROM deals WHERE deals.company_id=companies.id AND nullif(trim(deals.total_volume),'') IS NOT NULL
      AND ${revenuePredicateSql(actor,"deal")} ORDER BY deals.updated_at DESC NULLS LAST,deals.id DESC LIMIT 1) AS "dealVolume"
    FROM companies WHERE companies.id=${company.id}`)).rows[0] as {contact:{id:number;name:string|null;phone:string|null;email:string|null;monthlyVolume:string|null}|null;dealVolume:string|null};
  const monthlyVolume=row.dealVolume?{value:row.dealVolume,source:"opportunity" as const}
    :company.volumeRange?.trim()?{value:company.volumeRange.trim(),source:"company" as const}
    :row.contact?.monthlyVolume?{value:row.contact.monthlyVolume,source:"contact" as const}:null;
  // The stops shared/contact-reach.ts reads, for the one person this account was just allowed to see, so the page never offers a call or an email they refused.
  const [stops]=row.contact?await tx.select({title:contacts.title,doNotContact:contacts.doNotContact,dncReason:contacts.dncReason,optOutStatus:contacts.optOutStatus,optOutChannel:contacts.optOutChannel,
    optedOutEmail:contacts.optedOutEmail,unsubscribeStatus:contacts.unsubscribeStatus,emailStatus:contacts.emailStatus,complaintStatus:contacts.complaintStatus,bounceStatus:contacts.bounceStatus,
    smsStatus:contacts.smsStatus,smsConsentStatus:contacts.smsConsentStatus,suppressionReason:contacts.suppressionReason})
    .from(contacts).where(and(eq(contacts.id,row.contact.id),revenuePredicateSql(actor,"contact",{recordClass:"production"}))):[];
  return {mainContact:row.contact&&stops?{id:row.contact.id,name:row.contact.name,phone:row.contact.phone,email:row.contact.email,...stops}:null,monthlyVolume};
}
/** Explicit relationships only. A company membership cannot expand object access. */
export async function readCompanyWork(actor:WorkActor,id:number){
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);
    await pinCompany(tx,principal,id);
    const linkedPeople=sql`SELECT contacts.id FROM contacts JOIN contact_companies cc ON cc.contact_id=contacts.id
      WHERE cc.company_id=${id} AND ${revenuePredicateSql(principal,"contact",{recordClass:"production"})}`;
    const linkedDeals=and(revenuePredicateSql(principal,"deal"),
      sql`(deals.company_id=${id} OR (deals.company_id IS NULL AND deals.contact_id IN (${linkedPeople})))`);
    // Open deals first, so five recently closed ones never hide the one still being worked.
    const opportunities=await tx.select({id:deals.id,stage:deals.stage,pipeline:deals.pipeline,name:deals.name,nextFollowUp:deals.nextFollowUp,totalVolume:deals.totalVolume})
      .from(deals).where(linkedDeals).orderBy(sql`(coalesce(${deals.stage},'') IN ('Closed Won','Closed Lost'))`,sql`${deals.updatedAt} DESC NULLS LAST`,desc(deals.id)).limit(5);
    const work=await tx.select({id:tasks.id,title:tasks.title,status:tasks.status,dueDate:tasks.dueDate}).from(tasks)
      .where(and(taskReadPredicate({actor:principal,asOf:new Date(),timezone:"UTC",states:["open","in_progress"]}),
        sql`(${tasks.dealId} IN (SELECT deals.id FROM deals WHERE ${linkedDeals}) OR
          (${tasks.dealId} IS NULL AND ${tasks.contactId} IN (${linkedPeople})))`))
      .orderBy(asc(tasks.dueDate),desc(tasks.id)).limit(50);
    const service=principal.role==="agent"?null:await tx.select({id:tickets.id,title:tickets.subject,status:tickets.status})
      .from(tickets).where(sql`crm_work_is_active('ticket',${tickets.id}) AND ${tickets.contactId} IN (${linkedPeople})`).orderBy(desc(tickets.id)).limit(5);
    // Same people, deals and statuses as "last communication" in the directory. Who, when and how only: never the message itself.
    const conversations=(await tx.execute(sql`SELECT e.id,e.channel,e.direction,e.created_at AT TIME ZONE 'UTC' AS "occurredAt",c.id AS "contactId",nullif(trim(concat_ws(' ',c.first_name,c.last_name)),'') AS "contactName"
      FROM communication_events e LEFT JOIN contacts c ON c.id=e.contact_id AND c.id IN (${linkedPeople})
      WHERE (e.deal_id IN (SELECT deals.id FROM deals WHERE ${linkedDeals}) OR (e.deal_id IS NULL AND e.contact_id IN (${linkedPeople})))
        AND (e.direction='inbound' OR (e.direction='outbound' AND e.status IN ('sent','delivered','opened','clicked','replied','answered','completed')))
        AND ${communicationVisibilityPredicate(sql`e`,principal.id)}
      ORDER BY e.created_at DESC,e.id DESC LIMIT 5`)).rows.map((row:any)=>({...row,occurredAt:new Date(row.occurredAt).toISOString()}));
    return {opportunities,work,service,conversations};
  });
}
export const COMPANY_SEARCH_DEFAULT_LIMIT=25;
export const COMPANY_SEARCH_MAX_LIMIT=50;
export const COMPANY_SEARCH_MAX_QUERY=100;
const likeEscape=(v:string)=>v.replace(/[\\%_]/g,m=>`\\${m}`);
export function encodeCompanyCursor(name:string,id:number) {
  return Buffer.from(JSON.stringify({n:name,i:id}),"utf8").toString("base64url");
}
export function decodeCompanyCursor(raw:string):{n:string;i:number} {
  try {
    const v=JSON.parse(Buffer.from(raw,"base64url").toString("utf8"));
    if(typeof v?.n!=="string" || !Number.isSafeInteger(v?.i) || v.i<1) throw new Error("shape");
    return {n:v.n,i:v.i};
  } catch { throw new WorkCommandError("Company search cursor is invalid",400); }
}
/** Bounded, authorized company search. The actor predicate is applied in SQL before ordering and the page limit,
 * so an agent can never receive (or page into) a company outside readCompanies' policy. Stable order is
 * lower(legal_name), id; the cursor is that pair. `total` is the exact authorized match count for the same filter. */
export async function searchCompanies(actor:WorkActor,input:{q?:string;limit?:number;cursor?:string;excludeContactId?:number;companyIds?:number[]}) {
  const q=(input.q ?? "").trim().slice(0,COMPANY_SEARCH_MAX_QUERY);
  const limit=Math.min(Math.max(Math.trunc(input.limit ?? COMPANY_SEARCH_DEFAULT_LIMIT),1),COMPANY_SEARCH_MAX_LIMIT);
  const cursor=input.cursor?decodeCompanyCursor(input.cursor):null;
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);
    if(input.excludeContactId!==undefined) await pinContact(tx,principal,input.excludeContactId);
    const pattern=q?`%${likeEscape(q.toLowerCase())}%`:null;
    const filter=sql`${companyPredicate(principal)} ${input.companyIds===undefined?sql`AND ${activeMasterSql('company',sql`${companies.id}`)}`:sql``}
      ${input.companyIds===undefined?sql``:input.companyIds.length?sql`AND ${inArray(companies.id,input.companyIds)}`:sql`AND FALSE`}
      ${pattern?sql`AND (lower(${companies.legalName}) LIKE ${pattern} ESCAPE '\\' OR lower(coalesce(${companies.dba},'')) LIKE ${pattern} ESCAPE '\\' OR ${companies.id}::text=${q})`:sql``}
      ${input.excludeContactId!==undefined?sql`AND NOT EXISTS (SELECT 1 FROM contact_companies x WHERE x.company_id=${companies.id} AND x.contact_id=${input.excludeContactId})`:sql``}`;
    const totalRow=await tx.select({n:sql<number>`count(*)::int`}).from(companies).where(filter);
    const scopedDeal=sql`deals.company_id=${companies.id} AND ${revenuePredicateSql(principal,"deal")}`;
    const page=await tx.select({id:companies.id,legalName:companies.legalName,dba:companies.dba,
      workspaceSteward:sql<string|null>`(SELECT nullif(concat_ws(' ',first_name,last_name),'') FROM users WHERE users.id=${companies.stewardUserId})`,
      lastActionAt:sql<string|null>`(SELECT max(updated_at)::text FROM deals WHERE ${scopedDeal})`,
      latestOpportunityStage:sql<string|null>`(SELECT stage FROM deals WHERE ${scopedDeal} ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT 1)`}).from(companies)
      .where(cursor?sql`${filter} AND (lower(${companies.legalName}),${companies.id}) > (${cursor.n.toLowerCase()},${cursor.i})`:filter)
      .orderBy(sql`lower(${companies.legalName}) ASC`,asc(companies.id)).limit(limit+1);
    const items=page.slice(0,limit);
    const last=items[items.length-1];
    return {items,total:totalRow[0]?.n ?? 0,limit,nextCursor:page.length>limit&&last?encodeCompanyCursor(last.legalName,last.id):null};
  });
}
export async function createOwnedCompany(actor:WorkActor,input:InsertCompany) {
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);
    const [company]=await tx.insert(companies).values({...input,createdByUserId:principal.id,stewardUserId:principal.id}).returning();
    await auditChange({userId:actor.id,actorType:"user",action:"company_created",entityType:"company",entityId:company.id,after:company},tx);
    return company;
  });
}
export async function updateOwnedCompany(actor:WorkActor,id:number,input:Partial<InsertCompany>,expectedVersion?:number,transaction?:Tx) {
  const run=async(tx:Tx)=>{
    const principal=await pinActor(tx,actor),before=await pinCompany(tx,principal,id);
    await assertActiveMaster(tx,'company',id);
    const versionRow=(await tx.execute(sql`SELECT edit_version FROM companies WHERE id=${id}`)).rows[0];
    if(!Number.isSafeInteger(expectedVersion) || Number(versionRow.edit_version)!==expectedVersion)
      throw new WorkCommandError("Company changed. Reload and review your edits before saving.",409);
    const [company]=await tx.update(companies).set(input).where(eq(companies.id,id)).returning();
    await auditChange({userId:actor.id,actorType:"user",action:"company_updated",entityType:"company",entityId:id,before,after:company},tx);
    return {...company,editVersion:expectedVersion!+1};
  };
  // Adapters can include the same edit/audit in an outer atomic command receipt.
  return transaction ? run(transaction) : db.transaction(run);
}
export async function readContactCompanies(actor:WorkActor,contactId:number) {
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);await pinContact(tx,principal,contactId);
    return tx.select({id:contactCompanies.id,contactId:contactCompanies.contactId,companyId:contactCompanies.companyId,
      role:contactCompanies.role,isPrimary:contactCompanies.isPrimary,createdAt:contactCompanies.createdAt,company:companies})
      .from(contactCompanies).innerJoin(companies,eq(contactCompanies.companyId,companies.id))
      .where(and(eq(contactCompanies.contactId,contactId),companyPredicate(principal))).orderBy(asc(contactCompanies.id));
  });
}
export async function readCompanyMembers(actor:WorkActor,companyId:number) {
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);await pinCompany(tx,principal,companyId);
    return tx.select({id:contacts.id,firstName:contacts.firstName,lastName:contacts.lastName,email:contacts.email,phone:contacts.phone,isPrimary:contactCompanies.isPrimary,
      emailStatus:contacts.emailStatus,isDecisionMaker:contacts.isDecisionMaker,role:contactCompanies.role,
      decisionMakerConfidence:contacts.decisionMakerConfidence,title:contacts.title,companyName:contacts.companyName,bouncedAt:contacts.bouncedAt})
      .from(contactCompanies).innerJoin(contacts,eq(contactCompanies.contactId,contacts.id))
      .where(sql`${contactCompanies.companyId}=${companyId} AND ${contacts.archivedAt} IS NULL
        ${principal.role==="agent"?sql`AND ${revenuePredicateSql(principal,"contact",{recordClass:"production"})}`:sql``}`);
  });
}
export async function linkCompany(actor:WorkActor,input:{contactId:number;companyId:number;role:string;isPrimary:boolean}) {
  return db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);await pinContact(tx,principal,input.contactId);
    await pinCompany(tx,principal,input.companyId);
    await assertActiveMaster(tx,'company',input.companyId);
    const [prior]=await tx.select().from(contactCompanies).where(and(eq(contactCompanies.contactId,input.contactId),
      eq(contactCompanies.companyId,input.companyId))).orderBy(asc(contactCompanies.id)).limit(1).for("update");
    if(prior) {
      if(prior.role!==input.role || !!prior.isPrimary!==input.isPrimary) throw new WorkCommandError("Existing company link differs. No association was overwritten.",409);
      return {link:prior,changed:false,replayed:true};
    }
    const [link]=await tx.insert(contactCompanies).values(input).returning();
    await auditChange({userId:actor.id,actorType:"user",action:"contact_company_linked",entityType:"contact_company",entityId:link.id,after:link},tx);
    return {link,changed:true,replayed:false};
  });
}
export async function unlinkCompany(actor:WorkActor,associationId:number,existingTx?:Tx) {
  const execute=async(tx:Tx)=>{
    const principal=await pinActor(tx,actor);
    const [metadata]=await tx.select({contactId:contactCompanies.contactId,companyId:contactCompanies.companyId})
      .from(contactCompanies).where(eq(contactCompanies.id,associationId));
    if(!metadata?.contactId || !metadata.companyId) throw unavailable();
    await pinContact(tx,principal,metadata.contactId);await pinCompany(tx,principal,metadata.companyId);
    const [before]=await tx.select().from(contactCompanies).where(eq(contactCompanies.id,associationId)).for("update");
    if(!before || before.contactId!==metadata.contactId || before.companyId!==metadata.companyId) throw unavailable();
    await tx.delete(contactCompanies).where(eq(contactCompanies.id,associationId));
    await auditChange({userId:actor.id,actorType:"user",action:"contact_company_unlinked",entityType:"contact_company",entityId:associationId,before},tx);
    return {changed:true,contactId:metadata.contactId};
  };
  return existingTx?execute(existingTx):db.transaction(execute);
}
