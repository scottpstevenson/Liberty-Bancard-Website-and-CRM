import {syntheticQaIdentitySql} from "@shared/synthetic-qa-identity";
import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal,type OperationsTx} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {auditChange} from "../services/audit-change";
import {operationsFailure} from "./department-report";
async function workspace(tx:OperationsTx,orgId:number,portal:boolean){
 const org=(await tx.execute(sql`SELECT id,name,slug,status,commission_rate AS "commissionRate" FROM partner_organizations WHERE id=${orgId} FOR SHARE`)).rows[0];
 if(!org||(portal&&org.status!=="active"))throw new WorkCommandError("Partner workspace unavailable.",404);
 const contacts=(await tx.execute(sql`SELECT id,first_name AS "firstName",last_name AS "lastName",company_name AS "companyName" FROM contacts c
  WHERE partner_org_id=${orgId} AND record_class='production' AND archived_at IS NULL AND NOT ${sql.raw(syntheticQaIdentitySql('c'))} ORDER BY id`)).rows;
 const deals=(await tx.execute(sql`SELECT d.id,d.name,(SELECT legal_name FROM companies WHERE id=d.company_id) AS "companyName",d.stage,d.company_id AS "companyId",d.contact_id AS "contactId" FROM deals d
  WHERE d.partner_org_id=${orgId} AND d.record_class='production' AND d.archived_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=d.contact_id AND (c.record_class<>'production' OR c.archived_at IS NOT NULL OR ${sql.raw(syntheticQaIdentitySql('c'))})) ORDER BY d.id`)).rows;
 const people=(await tx.execute(sql`SELECT p.id,p.contact_name AS "contactName",p.company_name AS "partnerLabel",p.agreement_date AS "agreementDate",l.company_id AS "companyId",(SELECT legal_name FROM companies WHERE id=l.company_id) AS "companyName",l.portal_visible AS "portalVisible",l.version,p.status
  FROM crm_partner_workspace_links l JOIN partners p ON p.id=l.partner_id WHERE l.org_id=${orgId} ${portal?sql`AND l.portal_visible`:sql``} ORDER BY p.id`)).rows;
 const applications=(await tx.execute(sql`SELECT a.id,a.partner_id AS "partnerId",a.path,a.review_status AS "reviewStatus" FROM partner_applications a JOIN crm_partner_workspace_links l ON l.partner_id=a.partner_id WHERE l.org_id=${orgId} ${portal?sql`AND l.portal_visible`:sql``} ORDER BY a.id`)).rows;
 const access=portal?[]:(await tx.execute(sql`SELECT id,first_name AS "firstName",last_name AS "lastName",status,role FROM partner_org_users WHERE partner_org_id=${orgId} ORDER BY id`)).rows;
 return {org,people,applications,contacts,deals,portalAccess:access,commission:{classification:"commercial_terms_only",rate:org.commissionRate,reconciledEarnings:null,currency:null},terms:"Recorded organization commission rate; a rate is not an earned or paid commission. Agreements are linked to explicit partner persons.",testPolicy:"Production records only",asOf:new Date().toISOString()};
}
export function registerOperationsPartners(app:Express){
 app.get('/api/operations/partners/:id/people-options',requireRole('admin','manager'),async(req,res)=>{try{
  const orgId=z.coerce.number().int().positive().parse(req.params.id),q=z.string().trim().max(100).default('').parse(req.query.q);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   const items=(await tx.execute(sql`SELECT p.id,coalesce(nullif(trim(p.contact_name),''),nullif(trim(p.company_name),''),'Name unavailable') AS name,p.company_name AS detail FROM partners p WHERE NOT EXISTS(SELECT 1 FROM crm_partner_workspace_links l WHERE l.partner_id=p.id AND l.org_id<>${orgId}) AND strpos(lower(concat_ws(' ',p.contact_name,p.company_name)),lower(${q}))>0 ORDER BY p.contact_name,p.company_name,p.id LIMIT 26`)).rows;
   return {items:items.slice(0,25),more:items.length>25};
  });res.set('Cache-Control','no-store').json(result);
 }catch(e){operationsFailure(res,e)}});

 app.get("/api/operations/partners/:id/workspace",requireRole("admin","manager"),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().parse(req.params.id);
  res.set("Cache-Control","private, no-store").json(await db.transaction(async tx=>{await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);return workspace(tx,id,false)}));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/operations/partners/:id/people",requireRole("admin","manager"),async(req,res)=>{try{
  const orgId=z.coerce.number().int().positive().parse(req.params.id),b=z.object({partnerId:z.number().int().positive(),companyId:z.number().int().positive().nullable(),portalVisible:z.boolean().default(false)}).strict().parse(req.body);
  await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   await workspace(tx,orgId,false);
   if(!(await tx.execute(sql`SELECT id FROM partners WHERE id=${b.partnerId} FOR UPDATE`)).rows.length)throw new WorkCommandError("Partner person unavailable.",404);
   if(b.companyId&&!(await tx.execute(sql`SELECT id FROM companies WHERE id=${b.companyId} AND record_class='production' FOR SHARE`)).rows.length)throw new WorkCommandError("Company unavailable.",404);
   const previous=(await tx.execute(sql`SELECT org_id,company_id,portal_visible FROM crm_partner_workspace_links WHERE partner_id=${b.partnerId} FOR UPDATE`)).rows;
   if(previous.some(p=>p.org_id!==orgId))throw new WorkCommandError("Partner person already belongs to a different workspace. Review the association first.",409);
   if(previous.length&&(previous[0].company_id!==b.companyId||previous[0].portal_visible!==b.portalVisible))throw new WorkCommandError("This association already has different company or sharing settings. Review the existing association before changing it.",409);
   await tx.execute(sql`INSERT INTO crm_partner_workspace_links(org_id,partner_id,company_id,linked_by,portal_visible) VALUES(${orgId},${b.partnerId},${b.companyId},${u.id},${b.portalVisible}) ON CONFLICT(org_id,partner_id) DO NOTHING`);
   await auditChange({userId:u.id,action:"partner_workspace_linked",entityType:"partner_org",entityId:orgId,details:{partnerId:b.partnerId,companyId:b.companyId,portalVisible:b.portalVisible,loginAccessChanged:false}},tx);
  });res.json({linked:true,loginAccessChanged:false});
 }catch(e){operationsFailure(res,e)}});
 app.patch("/api/operations/partners/:id/people/:partnerId/visibility",requireRole("admin","manager"),async(req,res)=>{try{
  const orgId=z.coerce.number().int().positive().parse(req.params.id),partnerId=z.coerce.number().int().positive().parse(req.params.partnerId);
  const b=z.object({expectedVersion:z.number().int().positive(),portalVisible:z.boolean()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const before=(await tx.execute(sql`SELECT version,portal_visible FROM crm_partner_workspace_links WHERE org_id=${orgId} AND partner_id=${partnerId} FOR UPDATE`)).rows[0];
   if(!before)throw new WorkCommandError("Partner association unavailable.",404);
   if(before.version!==b.expectedVersion)throw new WorkCommandError("Partner sharing changed. Refresh and review it again.",409);
   if(before.portal_visible===b.portalVisible)return {version:before.version,portalVisible:b.portalVisible};
   const after=(await tx.execute(sql`UPDATE crm_partner_workspace_links SET portal_visible=${b.portalVisible},version=version+1 WHERE org_id=${orgId} AND partner_id=${partnerId} RETURNING version`)).rows[0];
   await auditChange({userId:u.id,action:"partner_summary_visibility_changed",entityType:"partner_org",entityId:orgId,details:{partnerId,portalVisible:b.portalVisible,version:after.version,loginAccessChanged:false}},tx);
   return {...after,portalVisible:b.portalVisible};
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/partner-org/workspace",async(req,res)=>{try{
  const s=req.session as any;
  if(!s?.partnerOrgUserId||!s?.partnerOrgId)return res.status(401).json({message:"Please sign in."});
  const data=await db.transaction(async tx=>{
   const member=(await tx.execute(sql`SELECT partner_org_id FROM partner_org_users WHERE id=${s.partnerOrgUserId} AND partner_org_id=${s.partnerOrgId} AND status='active' AND session_version=${s.partnerOrgSessionVersion} FOR SHARE`)).rows[0];
   if(!member)throw new WorkCommandError("Partner workspace unavailable.",404);
   return workspace(tx,Number(member.partner_org_id),true);
  });res.set("Cache-Control","private, no-store").json(data);
 }catch(e){operationsFailure(res,e)}});
}
