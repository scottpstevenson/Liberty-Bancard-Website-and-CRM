import {merchantProgress} from "@shared/merchant-progress";
import {merchantProgressByDeal} from "../services/merchant-progress";
import {MERCHANT_DOCUMENT_CATEGORIES} from "@shared/merchant-document-access";
import type {Express} from "express";
import {sql,eq} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {tickets} from "@shared/schema";
import {isAuthenticated,isDashboardUser,requireRole} from "../replit_integrations/auth";
import {bindWorkActor,WorkCommandError,resolveWorkAssignee} from "../services/work-item-command";
import {operationsPrincipal,type OperationsTx} from "../services/operations-authority";
import {storage} from "../storage";
import {auditChange} from "../services/audit-change";
import {operationsFailure} from "./department-report";
import { ownerEmailSql } from "../services/owner-email";
const id=z.coerce.number().int().positive().max(2147483647);
async function portalCase(tx:OperationsTx,user:any,ticketId:number){
 const [t]=await tx.select().from(tickets).where(eq(tickets.id,ticketId)).for("update");
 if(t&&!(await tx.execute(sql`SELECT crm_work_is_active('ticket',${t.id}) active`)).rows[0].active)throw new WorkCommandError('Support conversation unavailable.',404);
 if(!t||t.producer!=="merchant_portal")throw new WorkCommandError("Support conversation unavailable.",404);
 if(user.role==="merchant"){
  const profiles=await tx.execute(sql`SELECT id,contact_id FROM merchant_profiles WHERE user_id=${user.id} FOR SHARE`);
  const p=profiles.rows[0];
  if(profiles.rows.length!==1||!p.contact_id||p.contact_id!==t.contactId||!t.issueKey?.startsWith(`portal:${p.id}:${p.contact_id}:`))throw new WorkCommandError("Support conversation unavailable.",404);
 }else if(user.role==="agent"){
  const contact=await tx.execute(sql`SELECT id FROM contacts WHERE id=${t.contactId} AND ${ownerEmailSql(sql`assigned_to`,user.email)} AND archived_at IS NULL AND record_class='production' FOR SHARE`);
  if(!contact.rows.length)throw new WorkCommandError("Support conversation unavailable.",404);
 }
 return t;
}
async function caseFiles(tx:OperationsTx,contactId:number|null,documentIds?:number[]){
 if(!contactId)return [];
 const ids=documentIds?sql`AND d.id IN (${sql.join(documentIds.map(id=>sql`${id}`),sql`,`)})`:sql``;
 if(documentIds&&!documentIds.length)return [];
 return (await tx.execute(sql`SELECT d.id,d.file_name AS name,d.category FROM documents d JOIN contacts c ON c.id=d.contact_id
  WHERE d.contact_id=${contactId} AND c.archived_at IS NULL AND d.access_scope='merchant' AND d.status='approved'
  AND d.category IN (${sql.join(MERCHANT_DOCUMENT_CATEGORIES.map(category=>sql`${category}`),sql`,`)}) ${ids} ORDER BY d.id FOR SHARE OF d,c`)).rows;
}
export function registerOperationsService(app:Express){
 app.get("/api/merchant-portal/service-home",isAuthenticated,requireRole("merchant"),async(req,res)=>{try{
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["merchant"]);
   const rows=await tx.execute(sql`SELECT p.id,p.account_status AS "accountStatus",m.milestone,m.equipment,m.tracking,m.contact_name AS "contactName",m.contact_email AS "contactEmail",m.updated_at AS "updatedAt",
     p.deal_id AS "dealId",nullif(btrim(p.merchant_mid),'') IS NOT NULL AS "hasMerchantId",a.status AS "applicationStatus"
    FROM merchant_profiles p LEFT JOIN crm_merchant_milestones m ON m.profile_id=p.id LEFT JOIN merchant_applications a ON a.id=p.application_id WHERE p.user_id=${u.id} FOR SHARE OF p`);
   if(rows.rows.length!==1)throw new WorkCommandError("Merchant account unavailable.",404);
   const {dealId,hasMerchantId,applicationStatus,...m}=rows.rows[0] as Record<string,any>;
   // Only the four shared steps leave the server. The internal stage names stay here.
   const progress=(dealId?(await merchantProgressByDeal([Number(dealId)],tx)).get(Number(dealId)):undefined)??merchantProgress({hasMerchantId,applicationStatus,accountStatus:m.accountStatus});
   const status=String(m.accountStatus??"pending");
   const nextAction=m.milestone?{title:m.milestone,detail:"Your support team recorded this next milestone.",destination:"onboarding"}:
    progress.outcome==="live"||["active","live","approved"].includes(status)?{title:"Your account is active",detail:"Ask for support if something is not working.",destination:"support"}:
    progress.outcome==="in_progress"&&progress.current==="underwriting"?{title:"Your application is being reviewed",detail:"We check the business details and decide on approval. We will tell you if anything is missing.",destination:"onboarding"}:
    progress.outcome==="in_progress"&&progress.current==="boarding"?{title:"Your account is being set up",detail:"You are approved. Next come your equipment and your first card payments.",destination:"onboarding"}:
    ["declined","withdrawn","closed"].includes(progress.outcome)?{title:progress.outcome==="declined"?"Your application was not approved":"Your application is closed",detail:"Contact support if you have questions or want to apply again.",destination:"support"}:
    {title:"Review your application checklist",detail:"See what is still needed and upload any documents we asked for.",destination:"onboarding"};
   return {milestone:m,progress,nextAction,source:"staff-reviewed merchant status",asOf:new Date().toISOString()};
  });res.set("Cache-Control","private, no-store").json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/operations/merchant-milestones",requireRole("admin","manager"),async(req,res)=>{try{
  const contactId=id.parse(req.query.contactId);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const rows=(await tx.execute(sql`SELECT p.id AS "profileId",coalesce(m.version,0) AS version,m.milestone,m.equipment,m.tracking,m.contact_name AS "contactName",m.contact_email AS "contactEmail"
    FROM merchant_profiles p LEFT JOIN crm_merchant_milestones m ON m.profile_id=p.id WHERE p.contact_id=${contactId} FOR SHARE OF p`)).rows;
   if(rows.length!==1)throw new WorkCommandError("This contact has no unique linked merchant account. Review the account link first.",409);
   return rows[0];
  });res.set("Cache-Control","private, no-store").json(result);
 }catch(e){operationsFailure(res,e)}});
 app.put("/api/operations/merchant-milestones/:id",requireRole("admin","manager"),async(req,res)=>{try{
  const profileId=id.parse(req.params.id),b=z.object({expectedVersion:z.number().int().nonnegative(),milestone:z.string().trim().min(1).max(300),equipment:z.string().max(300).nullable(),tracking:z.string().max(300).nullable(),contactName:z.string().max(180).nullable(),contactEmail:z.string().email().nullable()}).strict().parse(req.body);
  const row=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   if(!(await tx.execute(sql`SELECT id FROM merchant_profiles WHERE id=${profileId} FOR UPDATE`)).rows.length)throw new WorkCommandError("Merchant unavailable.",404);
   const before=(await tx.execute(sql`SELECT version FROM crm_merchant_milestones WHERE profile_id=${profileId} FOR UPDATE`)).rows[0];
   if(Number(before?.version??0)!==b.expectedVersion)throw new WorkCommandError("Merchant milestone changed. Refresh and review.",409);
   const after=(await tx.execute(sql`INSERT INTO crm_merchant_milestones(profile_id,milestone,equipment,tracking,contact_name,contact_email,updated_by)
    VALUES(${profileId},${b.milestone},${b.equipment},${b.tracking},${b.contactName},${b.contactEmail},${u.id}) ON CONFLICT(profile_id) DO UPDATE
    SET milestone=excluded.milestone,equipment=excluded.equipment,tracking=excluded.tracking,contact_name=excluded.contact_name,contact_email=excluded.contact_email,updated_by=excluded.updated_by,updated_at=now(),version=crm_merchant_milestones.version+1 RETURNING version`)).rows[0];
   await auditChange({userId:u.id,action:"merchant_milestone_updated",entityType:"merchant_profile",entityId:profileId,details:{version:after.version,providerEffects:false}},tx);return after;
  });res.json(row);
 }catch(e){operationsFailure(res,e)}});
 for(const merchant of [true,false]){
  const path=merchant?"/api/merchant-portal/tickets/:id/replies":"/api/operations/tickets/:id/replies";
  const auth=merchant?requireRole("merchant"):isDashboardUser;
  app.get(path.replace("/replies","/files"),isAuthenticated,auth,async(req,res)=>{try{
   const files=await db.transaction(async tx=>{const u=await operationsPrincipal(tx,bindWorkActor(req.user),merchant?["merchant"]:["admin","manager","agent"]);const t=await portalCase(tx,u,id.parse(req.params.id));return caseFiles(tx,t.contactId)});
   res.set("Cache-Control","private, no-store").json({files});
  }catch(e){operationsFailure(res,e)}});
  app.get(path,isAuthenticated,auth,async(req,res)=>{try{
   const result=await db.transaction(async tx=>{
    const u=await operationsPrincipal(tx,bindWorkActor(req.user),merchant?["merchant"]:["admin","manager","agent"]);
    const t=await portalCase(tx,u,id.parse(req.params.id));
    const replies=await tx.execute(sql`SELECT r.id,r.content,r.created_at AS "createdAt",CASE WHEN u.role='merchant' THEN 'Merchant' ELSE 'Support team' END AS author
     FROM crm_portal_replies r JOIN users u ON u.id=r.author_id WHERE r.ticket_id=${t.id} ORDER BY r.id`);
    // Explicit DTO: ticket_comments (including internal notes) is never read here.
    const files=await caseFiles(tx,t.contactId);
    const attached=(await tx.execute(sql`SELECT a.reply_id AS "replyId",a.document_id AS "documentId" FROM crm_service_reply_documents a JOIN crm_portal_replies r ON r.id=a.reply_id WHERE r.ticket_id=${t.id} ORDER BY a.document_id`)).rows;
    return {id:t.id,subject:t.subject,description:t.description,status:t.status,replies:replies.rows.map(r=>({...r,files:attached.filter(a=>String(a.replyId)===String(r.id)).flatMap(a=>files.filter(f=>f.id===a.documentId))}))};
   });res.set("Cache-Control","private, no-store").json(result);
  }catch(e){operationsFailure(res,e)}});
  app.post(path,isAuthenticated,auth,async(req,res)=>{try{
   const b=z.object({commandId:z.string().uuid(),content:z.string().trim().min(1).max(5000),documentIds:z.array(id).max(5).default([])}).strict().parse(req.body);
   const result=await db.transaction(async tx=>{
    const u=await operationsPrincipal(tx,bindWorkActor(req.user),merchant?["merchant"]:["admin","manager","agent"]);
    const t=await portalCase(tx,u,id.parse(req.params.id));
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${u.id+":"+b.commandId},0))`);
    const prior=(await tx.execute(sql`SELECT id,ticket_id,content FROM crm_portal_replies WHERE author_id=${u.id} AND command_id=${b.commandId}::uuid`)).rows[0];
    const documentIds=[...new Set(b.documentIds)].sort((a,b)=>a-b);
    if(documentIds.length!==b.documentIds.length)throw new WorkCommandError("Choose each file once.",400);
    if(prior){
     const previousFiles=(await tx.execute(sql`SELECT document_id FROM crm_service_reply_documents WHERE reply_id=${prior.id} ORDER BY document_id`)).rows.map(r=>Number(r.document_id));
     if(JSON.stringify(previousFiles)!==JSON.stringify(documentIds)||prior.ticket_id!==t.id||prior.content!==b.content)throw new WorkCommandError("Reply ID was already used with different content.",409);return {id:prior.id,replayed:true};}
    if(["completed","cancelled"].includes(t.authorityState))throw new WorkCommandError("This case is closed. Open a new support request.",409);
    if((await caseFiles(tx,t.contactId,documentIds)).length!==documentIds.length)throw new WorkCommandError("A selected file is unavailable or is not approved for merchant access.",404);
    const row=(await tx.execute(sql`INSERT INTO crm_portal_replies(ticket_id,author_id,command_id,content,audience) VALUES(${t.id},${u.id},${b.commandId}::uuid,${b.content},'merchant') RETURNING id`)).rows[0];
    for(const documentId of documentIds)await tx.execute(sql`INSERT INTO crm_service_reply_documents(reply_id,document_id) VALUES(${row.id},${documentId})`);
    await auditChange({userId:u.id,action:"portal_reply_recorded",entityType:"ticket",entityId:t.id,details:{replyId:row.id,providerEffects:false}},tx);return row;
   });res.status(201).json(result);
  }catch(e){operationsFailure(res,e)}});
 }
 app.put("/api/operations/tickets/:id/next-action",requireRole("admin","manager"),async(req,res)=>{try{
  const ticketId=id.parse(req.params.id),b=z.object({expectedVersion:z.number().int().nonnegative(),nextAction:z.string().trim().min(1).max(500),waitingOnMerchant:z.boolean()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   if(!(await tx.execute(sql`SELECT id FROM tickets WHERE id=${ticketId} AND crm_work_is_active('ticket',id) FOR UPDATE`)).rows.length)throw new WorkCommandError("Ticket unavailable.",404);
   const before=(await tx.execute(sql`SELECT version FROM crm_service_actions WHERE ticket_id=${ticketId} FOR UPDATE`)).rows[0];
   if(Number(before?.version??0)!==b.expectedVersion)throw new WorkCommandError("The next action changed. Refresh and review.",409);
   const after=(await tx.execute(sql`INSERT INTO crm_service_actions(ticket_id,next_action,waiting_on_merchant,updated_by) VALUES(${ticketId},${b.nextAction},${b.waitingOnMerchant},${u.id}) ON CONFLICT(ticket_id) DO UPDATE
    SET next_action=excluded.next_action,waiting_on_merchant=excluded.waiting_on_merchant,version=crm_service_actions.version+1,updated_by=excluded.updated_by,updated_at=now() RETURNING version`)).rows[0];
   await auditChange({userId:u.id,action:"ticket_next_action_updated",entityType:"ticket",entityId:ticketId,details:{version:after.version,waitingOnMerchant:b.waitingOnMerchant}},tx);return after;
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/operations/tickets/:id/escalate",requireRole("admin","manager"),async(req,res)=>{try{
  const ticketId=id.parse(req.params.id),b=z.object({expectedFence:z.number().int().nonnegative()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const [t]=await tx.select().from(tickets).where(eq(tickets.id,ticketId)).for("update");
   if(!t||!(await tx.execute(sql`SELECT crm_work_is_active('ticket',${ticketId}) active`)).rows[0].active)throw new WorkCommandError("Ticket unavailable.",404);
   if(t.authorityFence!==b.expectedFence||["completed","cancelled"].includes(t.authorityState))throw new WorkCommandError("Ticket changed or closed. Refresh before escalating.",409);
   const existing=(await tx.execute(sql`SELECT id FROM tasks WHERE command_key=${`service-escalation:${ticketId}`} FOR SHARE`)).rows[0];
   if(existing)return {taskId:existing.id,providerEffects:false,replayed:true};
   const identity=t.canonicalAssignee??t.assignedTo;
   const assignee=identity?await resolveWorkAssignee(identity,tx):null;
   const task=await storage.createAuthorityTask({title:`Review escalated ticket #${ticketId}`,description:"Review the service case and agree the next action.",ticketId,contactId:t.contactId,priority:"High",assignedTo:assignee?.email??null,source:"service_escalation"},
    {producer:"service_escalation",subjectType:"ticket",subjectId:ticketId,issueKey:"service_review",commandKey:`service-escalation:${ticketId}`,actorId:u.id},tx);
   await auditChange({userId:u.id,action:"ticket_escalation_reviewed",entityType:"ticket",entityId:ticketId,details:{taskId:task.id,providerEffects:false}},tx);
   return {taskId:task.id,providerEffects:false};
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
}
