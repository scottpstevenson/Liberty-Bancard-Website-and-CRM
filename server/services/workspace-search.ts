import {and,desc,eq,sql,type SQL} from "drizzle-orm";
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

export async function searchWorkspace(user:{role:string;email?:string|null;id:string},input:z.infer<typeof workspaceQuery>,quick=false){
  const {q,dateFrom,dateTo,tags,entityType}=input;
  const staff=["admin","manager"].includes(user.role);
  const owner=user.role==="agent"?user.email:input.assignedTo;
  const limit=quick?5:50;
  const match=(fields:SQL)=>q?sql`strpos(lower(${fields}),lower(${q}::text))>0`:undefined;
  const dates=(column:SQL)=>and(dateFrom?sql`${column} >= ${dateFrom}::date`:undefined,
    dateTo?sql`${column} < ${dateTo}::date + interval '1 day'`:undefined);
  const wants=(kind:string)=>!entityType||entityType===kind;
  const tagList=tags?.split(",").map(t=>t.trim()).filter(Boolean)??[];
  const [people,opportunities,service,work,leads]=await Promise.all([
    wants("contact")?db.select({id:contacts.id,firstName:contacts.firstName,lastName:contacts.lastName,companyName:contacts.companyName,
      email:contacts.email,phone:contacts.phone}).from(contacts).where(and(
      revenuePredicateSql(user,"contact",{recordClass:"production"}),owner?eq(contacts.assignedTo,owner):undefined,
      dates(sql`${contacts.createdAt}`),tagList.length?sql`${contacts.tags} && ARRAY[${sql.join(tagList.map(t=>sql`${t}`),sql`,`)}]::text[]`:undefined,
      match(sql`concat_ws(' ',first_name,last_name,email,company_name,phone)`)
    )).orderBy(desc(contacts.id)).limit(limit):[],
    wants("deal")?db.select({id:deals.id,stage:deals.stage,pipeline:deals.pipeline,offerPath:deals.offerPath}).from(deals).where(and(
      revenuePredicateSql(user,"deal"),owner?eq(deals.owner,owner):undefined,dates(sql`${deals.createdAt}`),
      match(sql`concat_ws(' ',offer_path,stage,pipeline,'deal #'||id,owner,${quick?sql`NULL`:sql`notes`})`)
    )).orderBy(desc(deals.id)).limit(limit):[],
    staff&&wants("ticket")?db.select({id:tickets.id,subject:tickets.subject,category:tickets.category,status:tickets.status}).from(tickets).where(and(sql`crm_work_is_active('ticket',${tickets.id})`,
      sql`(contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts WHERE contacts.id=tickets.contact_id AND ${revenuePredicateSql(user,"contact",{recordClass:"production"})}))`,
      owner?sql`coalesce(canonical_assignee,assigned_to)=${owner}`:undefined,dates(sql`${tickets.createdAt}`),
      match(sql`concat_ws(' ',subject,category,status,${quick?sql`NULL`:sql`description`})`)
    )).orderBy(desc(tickets.id)).limit(limit):[],
    wants("task")?db.select({id:tasks.id,title:tasks.title,status:tasks.status}).from(tasks).where(and(
      taskReadPredicate({actor:user,asOf:new Date(),timezone:"UTC"}),dates(sql`${tasks.createdAt}`),
      input.assignedTo&&staff?eq(tasks.assignedTo,input.assignedTo):undefined,
      match(sql`concat_ws(' ',title,description,status)`)
    )).orderBy(desc(tasks.id)).limit(limit):[],
    quick&&staff?db.select({id:prospects.id,companyName:prospects.companyName,vertical:prospects.vertical,score:prospects.score}).from(prospects).where(and(
      eq(prospects.recordClass,"production"),match(sql`concat_ws(' ',company_name,dba,owner_first_name,owner_last_name,email,vertical)`)
    )).orderBy(desc(prospects.id)).limit(limit):[]
  ]);
  return {contacts:people,deals:opportunities,tickets:service,tasks:work,prospects:leads};
}
