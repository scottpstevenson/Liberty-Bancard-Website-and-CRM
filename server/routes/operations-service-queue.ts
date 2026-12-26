import type {Express} from "express";
import {z} from "zod";
import {db,pool} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor} from "../services/work-item-command";
import {contactReadPredicate} from "../services/revenue-read-authority";
import {zonedRow} from "../services/zoned-row";
import {operationsFailure} from "./department-report";
import { ownerEmailText } from '../services/owner-email';
import {BUSINESS_TIMEZONE} from '@shared/business-time';
const sorts=z.array(z.object({field:z.enum(['subject','category','priority','status','dueDate','comments','owner','createdAt']),direction:z.enum(['asc','desc'])}).strict()).max(8);
export function registerOperationsServiceQueue(app:Express){
 app.get('/api/operations/tickets/queue',requireRole('admin','manager','agent'),async(req,res)=>{try{
  const q=z.object({state:z.enum(['all','open','resolved']).default('all'),sla:z.enum(['all','breached']).default('all'),view:z.enum(['all','urgent','waiting','breached','due_today','unassigned']).default('all'),owner:z.enum(['any','mine','unassigned']).default('any'),q:z.string().max(250).default(''),status:z.string().max(100).default(''),id:z.coerce.number().int().positive().max(2147483647).optional(),page:z.coerce.number().int().positive().max(100000).default(1),sorts:z.string().max(2000).default('[]').transform((raw,ctx)=>{try{return sorts.parse(JSON.parse(raw))}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:'Invalid ticket sorts'});return z.NEVER}})}).strict().parse(req.query);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user)),staff=['admin','manager'].includes(u.role??'');
   const values:unknown[]=[101,(q.page-1)*100],param=(value:unknown)=>'$'+values.push(value);
   const visible=contactReadPredicate({role:u.role??undefined,email:u.email},{limit:1,offset:0,recordClass:'production'},values),open="coalesce(t.status,'New Ticket') NOT IN ('Resolved','Closed')";
   const where=[`crm_work_is_active('ticket',t.id)`,`((${visible}) OR (t.contact_id IS NULL AND ${staff?'TRUE':'FALSE'}))`];
   if(q.state==='open'||q.sla==='breached')where.push(open);
   if(q.state==='resolved')where.push('NOT ('+open+')');
   if(q.sla==='breached')where.push('t.sla_deadline<statement_timestamp()');
   // One ticket with the same facts and the same visibility as its row in the list.
   if(q.id)where.push('t.id='+param(q.id)+'::int');
   if(q.status)where.push('t.status='+param(q.status));
   if(q.q)where.push(`strpos(lower(concat_ws(' ',t.subject,t.description)),lower(${param(q.q)}::text))>0`);
   const assignee="nullif(btrim(coalesce(t.canonical_assignee,t.assigned_to)),'')";
   if(q.owner==='mine')where.push(u.email?.trim()?ownerEmailText(assignee,param(u.email)):'FALSE');
   if(q.owner==='unassigned')where.push(assignee+' IS NULL');
   // Every quick view is about open tickets. Due today means still to come today in business time, so it never repeats an overdue ticket.
   const today=`(statement_timestamp() AT TIME ZONE '${BUSINESS_TIMEZONE}')::date`;
   const views={urgent:"t.priority='Urgent'",waiting:'EXISTS(SELECT 1 FROM crm_service_actions sa WHERE sa.ticket_id=t.id AND sa.waiting_on_merchant)',breached:'t.sla_deadline<statement_timestamp()',due_today:`(t.sla_deadline>=statement_timestamp() AND (t.sla_deadline AT TIME ZONE 'UTC' AT TIME ZONE '${BUSINESS_TIMEZONE}')::date=${today})`,unassigned:assignee+' IS NULL'};
   const flags=Object.entries(views).map(([key,rule])=>`coalesce(${open} AND ${rule},FALSE) AS view_${key}`).join(','),counts=Object.keys(views).map(key=>`'${key}',count(*) FILTER(WHERE view_${key})`).join(',');
   const fields:Record<string,string>={subject:"nullif(lower(subject),'')",category:"nullif(lower(category),'')",priority:"CASE lower(priority) WHEN 'low' THEN 0 WHEN 'normal' THEN 1 WHEN 'medium' THEN 1 WHEN 'high' THEN 2 WHEN 'urgent' THEN 3 WHEN 'critical' THEN 4 END",status:"nullif(lower(status),'')",dueDate:'sla_deadline',comments:'comment_count',owner:"nullif(lower(coalesce(canonical_assignee,assigned_to)),'')",createdAt:'created_at'};
   const order=[...(q.sorts.length?q.sorts.map(s=>fields[s.field]+' '+s.direction.toUpperCase()+' NULLS LAST'):["(coalesce(status,'New Ticket') IN ('Resolved','Closed'))",'sla_deadline ASC NULLS LAST']),'id DESC'].join(',');
   const query=await pool.query(`WITH base AS MATERIALIZED(
    SELECT t.*,${flags},(SELECT count(*)::int FROM ticket_comments tc WHERE tc.ticket_id=t.id) AS comment_count
    FROM tickets t LEFT JOIN contacts c ON c.id=t.contact_id WHERE ${where.join(' AND ')}
   ), visible AS(SELECT * FROM base${q.view==='all'?'':` WHERE view_${q.view}`}), page AS(SELECT * FROM visible ORDER BY ${order} LIMIT $1 OFFSET $2), decorated AS(
    SELECT p.*,row_number() OVER(ORDER BY ${order}) AS display_order FROM page p
   ) SELECT statement_timestamp() AS as_of,(SELECT count(*)::int FROM visible) AS total,(SELECT json_build_object('all',count(*),${counts}) FROM base) AS views,
    (SELECT coalesce(jsonb_agg(result ORDER BY display_order),'[]'::jsonb) FROM(
     SELECT p.*,coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email) AS owner_name,c.company_name,nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),'') AS contact_name,
      (SELECT cc.company_id FROM contact_companies cc WHERE cc.contact_id=p.contact_id AND cc.is_primary ORDER BY cc.id LIMIT 1) AS company_id,
      (SELECT max(r.created_at) FROM crm_portal_replies r WHERE r.ticket_id=p.id) AS last_reply_at,
      sa.next_action,sa.version AS action_version,coalesce(sa.waiting_on_merchant,false) AS waiting_on_merchant
     FROM decorated p LEFT JOIN contacts c ON c.id=p.contact_id LEFT JOIN crm_service_actions sa ON sa.ticket_id=p.id
     LEFT JOIN LATERAL(SELECT first_name,last_name,email FROM users WHERE lower(email)=lower(btrim(coalesce(p.canonical_assignee,p.assigned_to))) OR id=coalesce(p.canonical_assignee,p.assigned_to) ORDER BY id LIMIT 1)u ON TRUE
    )result) AS items`,values);
   const row=query.rows[0],items=row.items as any[],hasNext=items.length>100;
   return {data:items.slice(0,100).map(({display_order,...item})=>zonedRow(Object.fromEntries(Object.entries(item).filter(([key])=>!key.startsWith('view_')).map(([key,value])=>[key.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),value])))),total:row.total,views:row.views,page:q.page,pageSize:100,next:hasNext?q.page+1:null,asOf:new Date(row.as_of).toISOString(),filters:q,snapshot:'single_statement',sortScope:'complete matching population before paging'};
  });res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
}
