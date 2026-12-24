import { syntheticQaIdentitySql } from "@shared/synthetic-qa-identity";
import type {Express} from "express";
import {z} from "zod";
import {pool} from "../db";
import {requireRole,isDashboardUser} from "../replit_integrations/auth";
import {serverError} from "../utils/server-error";
import { ownerEmailText } from "../services/owner-email";

const query=z.object({
  kind:z.enum(["all","contact","deal"]).default("all"),state:z.enum(["archive","trash"]).default("archive"),
  q:z.string().trim().max(200).default(""),by:z.string().trim().max(254).default(""),
  from:z.iso.date().optional(),to:z.iso.date().optional(),
  offset:z.coerce.number().int().nonnegative().max(2147483647).default(0)
});
const selection=z.object({kind:z.enum(["deal","contact"]),ids:z.array(z.number().int().positive().max(2147483647)).min(1).max(500)}).strict();

export function registerLocalArchive(app:Express){
  app.get("/api/local-archive",requireRole("admin","manager"),async(req,res)=>{
    const parsed=query.safeParse(req.query);
    if(!parsed.success)return res.status(400).json({message:"Choose a valid date or search."});
    const {kind,q,by,from,to,offset,state}=parsed.data;
    if(from&&to&&from>to)return res.status(400).json({message:"Start date must precede end date."});
    try{
      const page=await pool.query(`WITH archived AS (
        SELECT 'contact' AS kind,c.id,concat_ws(' · ',nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),c.company_name) AS label,
          c.archived_at,c.assigned_to AS owner,c.record_class,c.lifecycle_version AS version,c.updated_at FROM contacts c WHERE c.archived_at IS NOT NULL
        UNION ALL
        SELECT 'deal',d.id,concat_ws(' · ',coalesce(c.company_name,'Deal #'||d.id),d.pipeline,d.stage),
          d.archived_at,d.owner,d.record_class,NULL,d.updated_at FROM deals d LEFT JOIN contacts c ON c.id=d.contact_id WHERE d.archived_at IS NOT NULL
      ) SELECT a.kind,a.id,a.label,a.owner,a.archived_at AS "archivedAt",a.record_class AS "recordClass",
        a.version,a.updated_at AT TIME ZONE 'UTC' AS "updatedAt",coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email) AS "archivedBy"
        FROM archived a LEFT JOIN crm_recovery_state rs ON rs.kind=a.kind AND rs.record_id=a.id LEFT JOIN LATERAL (
          SELECT user_id FROM audit_logs WHERE entity_type=a.kind AND entity_id=a.id AND action=a.kind||'_archived'
          ORDER BY created_at DESC,id DESC LIMIT 1
        ) actor ON TRUE LEFT JOIN users u ON u.id=coalesce(rs.changed_by,actor.user_id)
        WHERE coalesce(rs.state,'archive')=$7 AND ($1='all' OR a.kind=$1) AND strpos(lower(concat_ws(' ',a.label,a.owner,a.id)),lower($2))>0
          AND strpos(lower(concat_ws(' ',u.first_name,u.last_name,u.email)),lower($3))>0
          AND ($4::date IS NULL OR a.archived_at>=$4::date) AND ($5::date IS NULL OR a.archived_at<$5::date+1)
        ORDER BY a.archived_at DESC,a.kind,a.id DESC LIMIT 26 OFFSET $6`,[kind,q,by,from??null,to??null,offset,state]);
      return res.set("Cache-Control","no-store").json({rows:page.rows.slice(0,25),hasNext:page.rows.length>25});
    }catch(error){serverError(res,error)}
  });
  app.post("/api/local-archive/preview",isDashboardUser,async(req,res)=>{
    const parsed=selection.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({message:"Choose up to 500 records."});
    const {kind,ids}=parsed.data;
    const user=req.user as any,staff=["admin","manager"].includes(user.role);
    if(!staff && (kind!=="deal" || user.role!=="agent" || !user.email?.trim()))return res.status(403).json({message:"No access to this selection."});
    try{
      const rows=kind==="contact"?await pool.query(`SELECT c.id,concat_ws(' ',c.first_name,c.last_name,c.company_name) AS label,c.assigned_to AS owner,c.archived_at AS "archivedAt",
        (SELECT count(*)::int FROM deals WHERE contact_id=c.id AND archived_at IS NULL) AS deals,
        (SELECT count(*)::int FROM tasks WHERE contact_id=c.id AND deleted_at IS NULL) AS tasks,
        (SELECT count(*)::int FROM tickets WHERE contact_id=c.id) AS tickets
        FROM contacts c WHERE c.id=ANY($1::int[]) ORDER BY c.id`,[ids]):
        await pool.query(`SELECT d.id,concat_ws(' · ',c.company_name,'Deal #'||d.id,d.stage) AS label,d.owner,d.archived_at AS "archivedAt",
          CASE WHEN $2::text IS NULL THEN (SELECT count(*)::int FROM tasks WHERE deal_id=d.id AND deleted_at IS NULL) END AS tasks
          FROM deals d LEFT JOIN contacts c ON c.id=d.contact_id AND ($2::text IS NULL OR (${ownerEmailText('c.assigned_to','$2')} AND c.archived_at IS NULL AND c.record_class='production'))
          WHERE d.id=ANY($1::int[]) AND ($2::text IS NULL OR (${ownerEmailText('d.owner','$2')} AND d.record_class='production' AND NOT EXISTS (SELECT 1 FROM contacts qa WHERE qa.id=d.contact_id AND ${syntheticQaIdentitySql('qa')}))) ORDER BY d.id`,[ids,staff?null:user.email]);
      if(rows.rows.length!==ids.length)return res.status(404).json({message:"Selection changed or unavailable."});
      res.set("Cache-Control","no-store").json({rows:rows.rows});
    }catch(error){serverError(res,error)}
  });
}
