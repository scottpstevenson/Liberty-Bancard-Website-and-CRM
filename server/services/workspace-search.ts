import {searchOwnerName} from './search-preview';
import {closeSpellings,matchRank,matchesClosely,matchesPhone,matchesWords,ownerFilter,sameOwner} from './search-match';
import {and,desc,eq,or,sql,type SQL} from "drizzle-orm";
import {db} from "../db";
import {contacts,deals,tickets,tasks,prospects} from "@shared/schema";
import {taskReadPredicate} from "./task-read-authority";
import {revenuePredicateSql} from "./revenue-read-authority";
import {z} from "zod";

export const workspaceQuery=z.object({
  q:z.string().trim().max(250).default(""),
  dateFrom:z.iso.date().optional(),dateTo:z.iso.date().optional(),
  assignedTo:z.string().trim().max(254).optional(),tags:z.string().max(500).optional(),
  entityType:z.enum(["contact","deal","task","ticket"]).optional()
}).refine(v=>!v.dateFrom||!v.dateTo||v.dateFrom<=v.dateTo,"Check the date range");

/** `quick` is the search box: it also returns the lead database. `limit` applies to each type after access and matching. */
export async function searchWorkspace(user:{role:string;email?:string|null;id:string},input:z.infer<typeof workspaceQuery>,quick=false,limit=quick?5:50,types?:readonly string[],/** Used after an exact search found nothing: allows one mistake in each word of a name. */close=false){
  const {q,dateFrom,dateTo,tags,entityType}=input;
  const staff=["admin","manager"].includes(user.role);
  const agentEmail=user.role==="agent"?user.email??"":null;
  const owned=(column:SQL)=>agentEmail!==null?sameOwner(column,agentEmail):input.assignedTo?ownerFilter(column,input.assignedTo):undefined;
  const spellings=close?closeSpellings(q):null;
  const match=(fields:SQL,phone?:SQL)=>spellings?matchesClosely(spellings,fields):q?or(matchesWords(q,fields),phone?matchesPhone(q,phone):undefined):undefined;
  const best=(exact:SQL[],name:SQL,phone?:SQL)=>q?matchRank(q,exact,name,phone):sql`0::int`;
  const dates=(column:SQL)=>and(dateFrom?sql`${column} >= ${dateFrom}::date`:undefined,
    dateTo?sql`${column} < ${dateTo}::date + interval '1 day'`:undefined);
  const wants=(kind:string)=>(!entityType||entityType===kind)&&(!types||types.includes(kind));
  const tagList=tags?.split(",").map(t=>t.trim()).filter(Boolean)??[];
  const fullName=sql`concat_ws(' ',${contacts.firstName},${contacts.lastName})`;
  // The people and businesses behind a deal. A contact this person cannot open is never used to find it.
  const dealNames=sql`(SELECT concat_ws(' ',contacts.first_name,contacts.last_name,contacts.company_name) FROM contacts WHERE contacts.id=deals.contact_id AND ${revenuePredicateSql(user,"contact",{recordClass:"production"})})`;
  const dealBusiness=sql`coalesce((SELECT coalesce(nullif(companies.legal_name,''),companies.dba) FROM companies WHERE companies.id=deals.company_id),(SELECT contacts.company_name FROM contacts WHERE contacts.id=deals.contact_id AND ${revenuePredicateSql(user,"contact",{recordClass:"production"})}))`;
  const [people,opportunities,service,work,leads]=await Promise.all([
    wants("contact")?db.select({id:contacts.id,firstName:contacts.firstName,lastName:contacts.lastName,companyName:contacts.companyName,
      email:contacts.email,phone:contacts.phone,ownerName:searchOwnerName(sql`${contacts.assignedTo}`),hasOwner:sql<boolean>`nullif(trim(${contacts.assignedTo}),'') IS NOT NULL`,lastActionAt:contacts.updatedAt}).from(contacts).where(and(
      revenuePredicateSql(user,"contact",{recordClass:"production"}),owned(sql`${contacts.assignedTo}`),
      dates(sql`${contacts.createdAt}`),tagList.length?sql`${contacts.tags} && ARRAY[${sql.join(tagList.map(t=>sql`${t}`),sql`,`)}]::text[]`:undefined,
      match(sql`concat_ws(' ',first_name,last_name,email,company_name,phone)`,sql`${contacts.phone}`)
    )).orderBy(best([fullName,sql`${contacts.email}`,sql`${contacts.companyName}`,sql`${contacts.id}`],fullName,sql`${contacts.phone}`),desc(contacts.id)).limit(limit):[],
    wants("deal")?db.select({id:deals.id,name:deals.name,business:sql<string|null>`${dealBusiness}`,ownerName:searchOwnerName(sql`${deals.owner}`),hasOwner:sql<boolean>`nullif(trim(${deals.owner}),'') IS NOT NULL`,lastActionAt:deals.updatedAt,stage:deals.stage,pipeline:deals.pipeline,offerPath:deals.offerPath}).from(deals).where(and(
      revenuePredicateSql(user,"deal"),owned(sql`${deals.owner}`),dates(sql`${deals.createdAt}`),
      match(sql`concat_ws(' ',name,offer_path,stage,pipeline,'deal #'||id,owner,${dealNames},(SELECT concat_ws(' ',companies.legal_name,companies.dba) FROM companies WHERE companies.id=deals.company_id),${quick?sql`NULL`:sql`notes`})`)
    )).orderBy(best([sql`${deals.name}`,dealBusiness,sql`${deals.id}`],sql`coalesce(nullif(${deals.name},''),${dealBusiness})`),desc(deals.id)).limit(limit):[],
    staff&&wants("ticket")?db.select({id:tickets.id,ownerName:searchOwnerName(sql`coalesce(${tickets.canonicalAssignee},${tickets.assignedTo})`),hasOwner:sql<boolean>`nullif(trim(coalesce(${tickets.canonicalAssignee},${tickets.assignedTo})),'') IS NOT NULL`,lastActionAt:tickets.updatedAt,subject:tickets.subject,category:tickets.category,status:tickets.status}).from(tickets).where(and(sql`crm_work_is_active('ticket',${tickets.id})`,
      sql`(contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts WHERE contacts.id=tickets.contact_id AND ${revenuePredicateSql(user,"contact",{recordClass:"production"})}))`,
      owned(sql`coalesce(canonical_assignee,assigned_to)`),dates(sql`${tickets.createdAt}`),
      match(sql`concat_ws(' ',subject,category,status,'ticket #'||id,${quick?sql`NULL`:sql`description`})`)
    )).orderBy(best([sql`${tickets.subject}`,sql`${tickets.id}`],sql`${tickets.subject}`),desc(tickets.id)).limit(limit):[],
    wants("task")?db.select({id:tasks.id,ownerName:searchOwnerName(sql`coalesce(${tasks.canonicalAssignee},${tasks.assignedTo})`),hasOwner:sql<boolean>`nullif(trim(coalesce(${tasks.canonicalAssignee},${tasks.assignedTo})),'') IS NOT NULL`,lastActionAt:sql<Date|null>`greatest(${tasks.completedAt},${tasks.createdAt},(SELECT max(created_at) FROM task_authority_events WHERE task_id=tasks.id))`,title:tasks.title,status:tasks.status}).from(tasks).where(and(
      taskReadPredicate({actor:user,asOf:new Date(),timezone:"UTC"}),dates(sql`${tasks.createdAt}`),
      input.assignedTo&&staff?ownerFilter(sql`coalesce(${tasks.canonicalAssignee},${tasks.assignedTo})`,input.assignedTo):undefined,
      match(sql`concat_ws(' ',title,description,status,'task #'||id)`)
    )).orderBy(best([sql`${tasks.title}`,sql`${tasks.id}`],sql`${tasks.title}`),desc(tasks.id)).limit(limit):[],
    quick&&staff&&wants("prospect")?db.select({id:prospects.id,lastActionAt:prospects.updatedAt,companyName:prospects.companyName,vertical:prospects.vertical,score:prospects.score}).from(prospects).where(and(
      eq(prospects.recordClass,"production"),match(sql`concat_ws(' ',company_name,dba,owner_first_name,owner_last_name,email,phone,vertical)`,sql`${prospects.phone}`)
    )).orderBy(best([sql`${prospects.companyName}`,sql`${prospects.dba}`,sql`${prospects.email}`],sql`${prospects.companyName}`,sql`${prospects.phone}`),desc(prospects.id)).limit(limit):[]
  ]);
  return {contacts:people,deals:opportunities,tickets:service,tasks:work,prospects:leads};
}
