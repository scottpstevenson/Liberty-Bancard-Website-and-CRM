import type { Express } from "express";
import { pool } from "../db";
import { requireRole } from "../replit_integrations/auth";
import { serverError } from "../utils/server-error";
import { contactReadPredicate, dealReadPredicate } from "../services/revenue-read-authority";
import { OPEN_SALES_LEAD_STAGES } from "@shared/schema";
import { canMutateOwnedCampaignObject } from "../services/campaign-ownership";

export function registerDepartmentWork(app:Express) {
  app.get("/api/home/department-work/:department", requireRole("admin","manager"), async (req,res)=>{
    const actor=req.user as {role:string;email?:string|null;id:string};
    const values:unknown[]=[];
    const {department}=req.params;
    res.set("Cache-Control","no-store");
    try {
      let statement:string;
      switch(department){
        case "Sales":
        case "Executive": {
          const filter=dealReadPredicate(actor,{pipeline:"sales"},values);
          const contact=contactReadPredicate(actor,{limit:1,offset:0,recordClass:"production"},values);
          const due=department==="Sales";
          if(due) values.push([...OPEN_SALES_LEAD_STAGES]);
          statement=`SELECT d.id,COALESCE(NULLIF(trim(c.company_name),''),NULLIF(trim(d.name),''),'Deal #'||d.id) AS title,
            d.stage AS context FROM deals d LEFT JOIN contacts c ON c.id=d.contact_id
            WHERE (${filter}) AND (d.contact_id IS NULL OR (${contact})) AND ${due
              ? "d.next_follow_up<=now() AND d.stage=ANY($"+values.length+"::text[]) ORDER BY d.next_follow_up,d.id"
              : "d.stage='Closed Won' AND (NULLIF(trim(d.owner),'') IS NULL OR d.company_id IS NULL) ORDER BY d.closed_at DESC NULLS LAST,d.id"} LIMIT 5`;
          break;
        }
        case "Operations": {
          const filter=contactReadPredicate(actor,{limit:1,offset:0,recordClass:"production"},values);
          statement=`SELECT t.id, t.subject AS title,coalesce(t.status,'New Ticket') AS context
            FROM tickets t LEFT JOIN contacts c ON c.id=t.contact_id
            WHERE crm_work_is_active('ticket',t.id) AND (t.contact_id IS NULL OR (${filter})) AND coalesce(t.status,'New Ticket') NOT IN ('Resolved','Closed')
            AND t.sla_deadline<now() ORDER BY t.sla_deadline,t.id LIMIT 5`;
          break;
        }
        case "Marketing": {
          const keys=[actor.id,actor.email].filter((key):key is string=>!!key&&canMutateOwnedCampaignObject(actor,key));
          values.push(actor.role==="admin",keys);
          statement=`SELECT id,name AS title,status AS context FROM campaigns WHERE ($1::boolean OR created_by=ANY($2::text[]))
            AND status IN ('draft','paused') AND (approved_revision IS NULL OR approved_revision IS DISTINCT FROM content_revision)
            ORDER BY updated_at DESC NULLS LAST,id LIMIT 5`;
          break;
        }
        case "Finance":
          statement=`SELECT id,month AS title,unmatched_rows||' unmatched' AS context FROM residual_imports
            WHERE unmatched_rows>0 AND confirmed_at IS NULL ORDER BY created_at DESC,id LIMIT 5`;
          break;
        default:return res.status(400).json({message:"Unknown department."});
      }
      const data=await pool.query(statement,values);
      return res.json({department,items:data.rows,asOf:new Date().toISOString()});
    }catch(error){return serverError(res,error)}
  });
}
