import type {Express} from "express";
import {sql,eq} from "drizzle-orm";
import {z} from "zod";
import {users} from "@shared/schema";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {previewAccountImpact,transferAndDeactivate} from "../services/account-impact";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {auditChange} from "../services/audit-change";
import {operationsFailure} from "./department-report";
import { normalizeOwnerEmail, ownerEmailSql, sameOwnerEmail } from "../services/owner-email";
export function registerOperationsAdmin(app:Express){
 app.get("/api/operations/users/:id/impact",requireRole("admin"),async(req,res)=>{try{res.set("Cache-Control","private, no-store").json(await previewAccountImpact(bindWorkActor(req.user),String(req.params.id)))}catch(e){operationsFailure(res,e)}});
 app.post("/api/operations/users/:id/handoff",requireRole("admin"),async(req,res)=>{try{
  const b=z.object({replacementId:z.string().min(1),expectedVersion:z.number().int().positive(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.string().uuid()}).strict().parse(req.body);
  res.json(await transferAndDeactivate(bindWorkActor(req.user),{...b,userId:String(req.params.id)}));
 }catch(e){operationsFailure(res,e)}});
 app.patch("/api/operations/users/:id/profile",requireRole("admin"),async(req,res)=>{try{
  const b=z.object({expectedVersion:z.number().int().positive(),firstName:z.string().trim().min(1).max(120),lastName:z.string().trim().min(1).max(120),email:z.string().email().max(254),team:z.string().trim().max(180).nullable(),isTest:z.boolean()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),["admin"]);
   const [before]=await tx.select().from(users).where(eq(users.id,String(req.params.id))).for("update");
   if(!before)throw new WorkCommandError("User unavailable.",404);
   if(before.accountVersion!==b.expectedVersion)throw new WorkCommandError("User changed. Refresh before editing.",409);
   // Sign-in looks up lower-case addresses. A capitals-only difference is the same login, not an email change.
   const email=sameOwnerEmail(b.email,before.email)?before.email!:normalizeOwnerEmail(b.email);
   if(email!==before.email){
    const owns=(column:ReturnType<typeof sql>)=>sql`(${ownerEmailSql(column,before.email)} OR ${column}=${before.id})`;
    const linked=await tx.execute(sql`SELECT 1 FROM agents WHERE user_id=${before.id} UNION ALL SELECT 1 FROM contacts WHERE ${owns(sql`assigned_to`)} UNION ALL SELECT 1 FROM deals WHERE ${owns(sql`owner`)} UNION ALL SELECT 1 FROM tasks WHERE ${owns(sql`coalesce(canonical_assignee,assigned_to)`)} UNION ALL SELECT 1 FROM tickets WHERE ${owns(sql`coalesce(canonical_assignee,assigned_to)`)} LIMIT 1`);
    if(linked.rows.length)throw new WorkCommandError("This email owns CRM work or a linked agent profile. Complete an identity handoff before changing it.",409);
    if((await tx.execute(sql`SELECT id FROM users WHERE lower(email)=${email} AND id<>${before.id}`)).rows.length)throw new WorkCommandError("Another login already uses this email.",409);
   }
   await tx.update(users).set({firstName:b.firstName,lastName:b.lastName,email,accountVersion:before.accountVersion+1,updatedAt:new Date(),...(email!==before.email?{authEpoch:before.authEpoch+1,emailVerified:null,trustedDevices:[]}: {})}).where(eq(users.id,before.id));
   // One person, one name: the linked commission profile follows the login.
   if(b.firstName!==before.firstName||b.lastName!==before.lastName)await tx.execute(sql`UPDATE agents SET first_name=${b.firstName},last_name=${b.lastName},updated_at=greatest(now(),updated_at+interval '1 millisecond') WHERE user_id=${before.id} AND (first_name,last_name) IS DISTINCT FROM (${b.firstName},${b.lastName})`);
   if(email!==before.email){
    await tx.execute(sql`UPDATE user_sessions SET is_invalidated=true,invalidated_at=now() WHERE user_id=${before.id} AND NOT is_invalidated`);
    await tx.execute(sql`UPDATE auth_actions SET revoked_at=now() WHERE subject_type='user' AND subject_id=${before.id} AND consumed_at IS NULL AND revoked_at IS NULL`);
   }
   await tx.execute(sql`INSERT INTO crm_staff_directory(user_id,team,is_test,updated_by) VALUES(${before.id},${b.team},${b.isTest},${(req.user as any).id}) ON CONFLICT(user_id) DO UPDATE SET team=excluded.team,is_test=excluded.is_test,updated_by=excluded.updated_by,updated_at=now()`);
   await auditChange({userId:(req.user as any).id,action:"user_profile_updated",entityType:"user",entityKey:before.id,details:{fields:["firstName","lastName","email","team","isTest"],providerEffects:false}},tx);
   return {id:before.id,accountVersion:before.accountVersion+1};
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/operations/agents/:id/impact",requireRole("admin","manager"),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().parse(req.params.id);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const row=(await tx.execute(sql`SELECT a.id,a.status,a.email,concat_ws(' ',a.first_name,a.last_name) AS name,a.updated_at AS "updatedAt",
     (SELECT jsonb_build_object('name',coalesce(nullif(btrim(concat_ws(' ',u.first_name,u.last_name)),''),u.email),'email',u.email,'active',u.account_state='active') FROM users u WHERE u.id=a.user_id) AS login,
     (SELECT concat_ws(' ',m.first_name,m.last_name) FROM agents m WHERE m.id=a.manager_id) AS manager,
     (SELECT count(*)::int FROM contacts c WHERE c.archived_at IS NULL AND lower(btrim(c.assigned_to))=lower(btrim(a.email))) AS contacts,
     (SELECT count(*)::int FROM deals d WHERE d.archived_at IS NULL AND lower(btrim(d.owner))=lower(btrim(a.email))) AS deals,
     (SELECT count(*)::int FROM agent_merchants WHERE agent_id=a.id) AS merchants,
     (SELECT count(*)::int FROM merchant_residuals WHERE agent_id=a.id) AS observations,
     (SELECT count(*)::int FROM residual_import_rows WHERE agent_id=a.id) AS import_history,
     (SELECT count(*)::int FROM agent_payouts WHERE agent_user_id=a.user_id) AS payout_history,
     (SELECT count(*)::int FROM agent_payouts WHERE agent_user_id=a.user_id AND status<>'paid') AS unpaid_payouts,
     (SELECT count(*)::int FROM tasks WHERE (lower(btrim(coalesce(canonical_assignee,assigned_to)))=lower(btrim(a.email)) OR coalesce(canonical_assignee,assigned_to)=a.user_id) AND deleted_at IS NULL) AS tasks
     FROM agents a WHERE a.id=${id} FOR SHARE`)).rows[0];
   if(!row)throw new WorkCommandError("Agent unavailable.",404);
   return {...row,purgeAllowed:false,reason:"Archiving stops new leads from being routed to this agent. Commission, payout and activity history stays as it is, and the sign-in is managed separately."};
  });res.set("Cache-Control","private, no-store").json(result);
 }catch(e){operationsFailure(res,e)}});
}
