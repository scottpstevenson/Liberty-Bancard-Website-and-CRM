import type {Express} from "express";
import {z} from "zod";
import {sql} from "drizzle-orm";
import {requireRole} from "../replit_integrations/auth";
import {bindWorkActor} from "../services/work-item-command";
import {operationsPrincipal} from "../services/operations-authority";
import {taskReadPredicate} from "../services/task-read-authority";
import {operationsFailure} from "./department-report";
import {db} from "../db";

import {BUSINESS_TIMEZONE} from "@shared/business-time";
const day=z.string().date().refine(value=>!value.startsWith("0000")).optional();
const query=z.object({from:day,until:day,kind:z.enum(["all","contact","deal","company","location","task","ticket","rfi","request","campaign","sequence","user"]).default("all"),q:z.string().trim().max(200).default(""),offset:z.coerce.number().int().min(0).max(1000000).default(0)}).strict().refine(({from,until})=>!from||!until||from<=until,"Check the date range");
// Staff only. Agents keep the more restrictive, actor-scoped Work Trash authority.
export function registerCombinedTrash(app:Express){
 app.get("/api/operations/trash",requireRole("admin","manager"),async(req,res)=>{
  try{
   const {kind,q,offset,from,until}=query.parse(req.query);
   const actor=bindWorkActor(req.user);
   const rows=await db.transaction(async tx=>{
    const user=await operationsPrincipal(tx,actor,["admin","manager"]);
    const draftScope=user.role==="admin"?sql`true`:sql`(r.created_by=${user.id} OR r.created_by=${user.email})`;
    const tasks=taskReadPredicate({actor:{role:user.role??undefined,email:user.email},asOf:new Date(),timezone:"UTC",includeDeletedForCommand:true});
    return (await tx.execute(sql`
     WITH removed(kind,id,label,removed_at,actor,fence) AS (
       SELECT s.kind,s.record_id::text,concat_ws(' ',c.first_name,c.last_name,c.company_name),s.changed_at,s.changed_by,NULL::integer
       FROM crm_recovery_state s JOIN contacts c ON c.id=s.record_id WHERE s.kind='contact' AND s.state='trash' AND c.archived_at IS NOT NULL
       UNION ALL SELECT s.kind,s.record_id::text,coalesce(nullif(d.name,''),concat_ws(' · ',d.pipeline,d.stage)),s.changed_at,s.changed_by,NULL
       FROM crm_recovery_state s JOIN deals d ON d.id=s.record_id WHERE s.kind='deal' AND s.state='trash' AND d.archived_at IS NOT NULL
       UNION ALL SELECT m.kind,m.record_id::text,c.legal_name,m.changed_at,m.changed_by,m.version FROM crm_master_record_retention m JOIN companies c ON c.id=m.record_id WHERE m.kind='company' AND m.state='trashed'
       UNION ALL SELECT m.kind,m.record_id::text,b.canonical_name,m.changed_at,m.changed_by,m.version FROM crm_master_record_retention m JOIN businesses b ON b.id=m.record_id WHERE m.kind='location' AND m.state='trashed'
       UNION ALL SELECT w.object_kind,w.object_id::text,tasks.title,w.trashed_at,w.trashed_by,tasks.authority_fence FROM crm_work_trash w JOIN tasks ON tasks.id=w.object_id WHERE w.object_kind='task' AND w.restored_at IS NULL AND ${tasks}
       UNION ALL SELECT w.object_kind,w.object_id::text,t.subject,w.trashed_at,w.trashed_by,t.authority_fence FROM crm_work_trash w JOIN tickets t ON t.id=w.object_id LEFT JOIN contacts c ON c.id=t.contact_id WHERE w.object_kind='ticket' AND w.restored_at IS NULL AND (t.contact_id IS NULL OR (c.archived_at IS NULL AND c.record_class='production'))
       UNION ALL SELECT w.object_kind,w.object_id::text,r.subject,w.trashed_at,w.trashed_by,r.authority_fence FROM crm_work_trash w JOIN rfis r ON r.id=w.object_id LEFT JOIN contacts c ON c.id=r.contact_id LEFT JOIN deals d ON d.id=r.deal_id LEFT JOIN contacts dc ON dc.id=d.contact_id WHERE w.object_kind='rfi' AND w.restored_at IS NULL AND (r.contact_id IS NULL OR (c.archived_at IS NULL AND c.record_class='production')) AND (r.deal_id IS NULL OR (d.record_class='production' AND d.archived_at IS NULL AND (r.contact_id IS NULL OR d.contact_id=r.contact_id) AND (d.contact_id IS NULL OR (dc.record_class='production' AND dc.archived_at IS NULL))))
       UNION ALL SELECT t.kind,t.object_id::text,r.name,t.trashed_at,t.trashed_by,t.version FROM crm_draft_trash t JOIN campaigns r ON r.id=t.object_id WHERE t.kind='campaign' AND t.state='trashed' AND ${draftScope}
       UNION ALL SELECT t.kind,t.object_id::text,r.name,t.trashed_at,t.trashed_by,t.version FROM crm_draft_trash t JOIN follow_up_sequences r ON r.id=t.object_id WHERE t.kind='sequence' AND t.state='trashed' AND ${draftScope}
       UNION ALL SELECT 'request',a.source_id,coalesce(nullif(r.attribution_refs->>'businessName',''),nullif(r.attribution_refs->>'submittedName',''),replace(r.source_type,'_',' ')),a.trashed_at,a.trashed_by,a.version FROM crm_intake_accountability a JOIN inbound_requests r ON r.id::text=a.source_id WHERE a.trashed_at IS NOT NULL AND a.source_kind='forms' AND r.source_class IN ('sales_request','support_request','fulfillment_request')
       UNION ALL SELECT 'user',t.user_id,coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email),t.trashed_at,t.trashed_by,NULL FROM crm_user_trash t JOIN users u ON u.id=t.user_id WHERE ${user.role==="admin"&&process.env.LIBERTY_PERMANENT_DELETE==="true"}
     )
     SELECT r.kind,r.id,r.label,r.fence,r.removed_at AS "deletedAt",coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email,'Former user') AS "deletedBy"
     FROM removed r LEFT JOIN users u ON u.id=r.actor
     WHERE (${kind}='all' OR r.kind=${kind}) AND strpos(lower(concat_ws(' ',r.label,r.kind,r.id,u.first_name,u.last_name,u.email)),lower(${q}))>0
       AND ${from?sql`r.removed_at >= (${from}::date::timestamp AT TIME ZONE ${BUSINESS_TIMEZONE})`:sql`true`}
       AND ${until?sql`r.removed_at < ((${until}::date + 1)::timestamp AT TIME ZONE ${BUSINESS_TIMEZONE})`:sql`true`}
     ORDER BY removed_at DESC,r.kind,r.id LIMIT 26 OFFSET ${offset}`)).rows;
   });
   res.set("Cache-Control","private, no-store").json({rows:rows.slice(0,25),hasNext:rows.length>25});
  }catch(e){operationsFailure(res,e)}
 });
}
