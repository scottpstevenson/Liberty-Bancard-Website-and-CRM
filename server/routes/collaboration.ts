import {createHash} from "node:crypto";
import type {Express} from "express";
import {sql,eq} from "drizzle-orm";
import {z} from "zod";
import {users} from "@shared/schema";
import {syntheticQaIdentitySql} from "@shared/synthetic-qa-identity";
import {db} from "../db";
import {isDashboardUser} from "../replit_integrations/auth";
import {serverError} from "../utils/server-error";
import {auditChange} from "../services/audit-change";
import {bindWorkActor,workPrincipalFields,WorkCommandError,type WorkActor} from "../services/work-item-command";

type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
const deny=()=>new WorkCommandError("This shared record is unavailable.",404);
const conflict=()=>new WorkCommandError("The record or assignment changed. Refresh and review it again.",409);
const id=z.number().int().positive().max(2147483647);
const scope=z.enum(["deal","company"]);
const base={actorId:z.string().min(1),accountVersion:id,commandId:z.string().uuid()};
const task=z.string().trim().min(1).max(180);
const command=z.discriminatedUnion("action",[
 z.object({...base,action:z.literal("share"),kind:scope,recordId:id,ownerId:z.string().min(1),memberId:z.string().min(1),days:z.union([z.literal(1),z.literal(7),z.literal(30),z.literal(90)]).default(30),task:task.optional()}).strict(),
 z.object({...base,action:z.literal("revoke"),grantId:id}).strict(),
 z.object({...base,action:z.literal("delegate"),grantId:id,task}).strict(),
 z.object({...base,action:z.literal("decline"),grantId:id,taskId:id}).strict(),
 z.object({...base,action:z.literal("accept"),grantId:id,taskId:id}).strict(),
 z.object({...base,action:z.literal("complete"),grantId:id,taskId:id}).strict()
]);
type Command=z.infer<typeof command>;
async function principal(tx:Tx,actor:WorkActor){
 const [u]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for("share");
 if(!u||!u.email?.trim()||u.accountState!=="active"||u.authEpoch!==actor.authEpoch||u.accountVersion!==actor.accountVersion||
  !["admin","manager","agent"].includes(u.role??""))throw deny();
 return {...u,staff:u.role==="admin"||u.role==="manager"};
}
type Viewer=Awaited<ReturnType<typeof principal>>;
const eligible=sql`account_state='active' AND role IN ('admin','manager','agent') AND nullif(trim(email),'') IS NOT NULL`;
const cleanDeal=sql`d.archived_at IS NULL AND d.record_class='production'
 AND NOT EXISTS(SELECT 1 FROM contacts qa WHERE qa.id=d.contact_id AND (qa.archived_at IS NOT NULL OR qa.record_class<>'production' OR ${sql.raw(syntheticQaIdentitySql("qa"))}))`;
async function control(tx:Tx,u:Viewer,kind:"company"|"deal",recordId:number){
 const target=kind==="deal"?sql`SELECT d.contact_id,o.id AS owner,concat_ws(' · ',coalesce(
    (SELECT nullif(btrim(coalesce(nullif(btrim(n.company_name),''),concat_ws(' ',n.first_name,n.last_name))),'') FROM contacts n WHERE n.id=d.contact_id),nullif(btrim(d.name),''),'Deal #'||d.id),d.stage) AS label
  FROM deals d JOIN users o ON lower(btrim(o.email))=lower(nullif(btrim(d.owner),'')) WHERE d.id=${recordId} AND ${cleanDeal}
  ORDER BY (o.account_state='active') DESC,o.id FOR SHARE OF d,o`:
 sql`SELECT o.id AS owner,c.legal_name AS label FROM companies c JOIN users o ON o.id=c.steward_user_id
  WHERE c.id=${recordId} AND c.record_class='production' FOR SHARE OF c,o`;
 const row=(await tx.execute(target)).rows[0];
 if(!row||(!u.staff&&row.owner!==u.id))throw deny();
 if(kind==="deal"&&row.contact_id){
  // A marker may commit while the first statement waits. Recheck in a fresh snapshot.
  await tx.execute(sql`SELECT id FROM contacts WHERE id=${row.contact_id} FOR SHARE`);
  const contact=await tx.execute(sql`SELECT qa.id FROM contacts qa WHERE qa.id=${row.contact_id} AND qa.archived_at IS NULL AND qa.record_class='production'
    AND NOT ${sql.raw(syntheticQaIdentitySql("qa"))} FOR SHARE`);
  if(!contact.rows.length)throw deny();
 }
 const owner=(await tx.execute(sql`SELECT id FROM users WHERE id=${row.owner} AND ${eligible} FOR SHARE`)).rows[0];
 if(!owner)throw deny();
 return {ownerId:String(owner.id),label:String(row.label)};
}
// The read-only summary a teammate sees. The business, never the person: no names, contact details, money, risk or notes.
const summary=sql`CASE WHEN g.deal_id IS NULL THEN jsonb_build_object('business',c.legal_name,'tradingName',nullif(btrim(c.dba),''),
   'industry',nullif(btrim(c.vertical),''),'address',nullif(btrim(c.address),''),'website',nullif(btrim(c.website),''))
  ELSE jsonb_build_object('business',nullif(btrim(dn.company_name),''),'industry',nullif(btrim(dn.vertical),''),
   'address',nullif(concat_ws(', ',nullif(btrim(dn.city),''),nullif(btrim(dn.state),'')),''),'website',nullif(btrim(dn.website),''),
   'stage',d.stage,'openedAt',d.created_at AT TIME ZONE 'UTC','followUpAt',d.next_follow_up AT TIME ZONE 'UTC','goLiveAt',coalesce(d.go_live_date,d.expected_go_live_date) AT TIME ZONE 'UTC','live',d.go_live_date IS NOT NULL) END`;
// Separate projections deliberately do not authorize a full deal, person, file or export.
async function grants(tx:Tx,u:Viewer,filter:{grantId?:number;kind?:string;recordId?:number;q?:string;by?:"me"}){
 const {grantId,kind,recordId,q,by}=filter;
 const list=await tx.execute(sql`SELECT g.id,g.deal_id AS "dealId",g.company_id AS "companyId",
   CASE WHEN g.deal_id IS NULL THEN c.legal_name ELSE concat(coalesce(nullif(btrim(dn.company_name),''),'Deal #'||d.id),' · ',d.stage) END AS label,
   CASE WHEN g.deal_id IS NULL THEN 'company' ELSE 'deal' END AS kind,${grantId?sql`${summary} AS summary,`:sql``}
   g.member_id=${u.id} AS recipient, g.granted_at AS "grantedAt",g.version,g.expires_at AS "expiresAt",
   coalesce(nullif(trim(concat_ws(' ',o.first_name,o.last_name)),''),o.email) AS owner,
   coalesce(nullif(trim(concat_ws(' ',m.first_name,m.last_name)),''),m.email) AS member,
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'task',t.task,'acceptedAt',t.accepted_at,'declinedAt',t.declined_at,'completedAt',t.completed_at,'createdAt',t.created_at)
     ORDER BY t.id DESC) FROM crm_delegations t WHERE t.grant_id=g.id),'[]'::jsonb) AS tasks
   FROM crm_collaborations g JOIN users m ON m.id=g.member_id JOIN users o ON o.id=g.owner_id
   LEFT JOIN deals d ON d.id=g.deal_id LEFT JOIN contacts dn ON dn.id=d.contact_id LEFT JOIN companies c ON c.id=g.company_id
   WHERE g.revoked_at IS NULL AND g.expires_at>clock_timestamp() AND o.account_state='active' AND m.account_state='active'
   AND m.role IN ('agent','manager','admin') AND o.role IN ('agent','manager','admin')
   AND ((g.deal_id IS NOT NULL AND lower(btrim(d.owner))=lower(btrim(o.email)) AND ${cleanDeal})
      OR (g.company_id IS NOT NULL AND c.steward_user_id=o.id AND c.record_class='production'))
   AND ${kind?(kind==="deal"?sql`g.deal_id=${recordId}`:sql`g.company_id=${recordId}`):by?sql`(g.owner_id=${u.id} OR ${u.staff?sql`g.granted_by=${u.id}`:sql`FALSE`})`:sql`g.member_id=${u.id}`}
   ${grantId?sql`AND g.id=${grantId}`:sql``}
   ${q?sql`AND (strpos(lower(concat_ws(' ',c.legal_name,dn.company_name,d.stage,'Deal #'||d.id)),lower(${q}))>0 OR EXISTS
      (SELECT 1 FROM crm_delegations t WHERE t.grant_id=g.id AND strpos(lower(t.task),lower(${q}))>0))`:sql``}
   ORDER BY g.id DESC ${q?sql`LIMIT 5`:sql``}`);
 return list.rows;
}
export async function searchShares(actor:WorkActor,q:string){
 return db.transaction(async tx=>grants(tx,await principal(tx,actor),{q}));
}
async function change(tx:Tx,u:Viewer,b:Command){
 await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"collaboration:"+u.id+":"+b.commandId},0))`);
 const fingerprint=createHash("sha256").update(JSON.stringify(b)).digest("hex");
 const prior=(await tx.execute(sql`SELECT c.fingerprint,c.receipt,g.revoked_at,g.expires_at<=clock_timestamp() AS expired FROM crm_collaboration_commands c
   JOIN crm_collaborations g ON g.id=c.grant_id WHERE c.actor_id=${u.id} AND c.command_id=${b.commandId}::uuid FOR SHARE OF g`)).rows[0];
 if(prior){
  if(prior.fingerprint!==fingerprint||((prior.revoked_at||prior.expired)&&b.action!=="revoke"))throw conflict();
  return {...prior.receipt as object,replayed:true};
 }
 const result=await applyChange(tx,u,b);
 await tx.execute(sql`INSERT INTO crm_collaboration_commands(actor_id,command_id,fingerprint,grant_id,receipt)
  VALUES(${u.id},${b.commandId}::uuid,${fingerprint},${result.grantId},${JSON.stringify(result)}::jsonb)`);
 return result;
}
async function applyChange(tx:Tx,u:Viewer,b:Command){
 let grantId:number;
 let kind:"deal"|"company";
 let recordId:number;
 if(b.action==="share"){
  kind=b.kind;recordId=b.recordId;
  const target=await control(tx,u,kind,recordId);
  if(target.ownerId!==b.ownerId)throw conflict();
  if(b.memberId===target.ownerId||b.memberId===u.id)throw deny();
  const member=await tx.execute(sql`SELECT id FROM users WHERE id=${b.memberId} AND ${eligible} FOR SHARE`);
  if(!member.rows.length)throw deny();
  await tx.execute(sql`UPDATE crm_collaborations SET revoked_at=now(),reason='expired' WHERE revoked_at IS NULL
    AND expires_at<=clock_timestamp() AND member_id=${b.memberId} AND ${kind==="deal"?sql`deal_id=${recordId}`:sql`company_id=${recordId}`}`);
  const inserted=await tx.execute(sql`INSERT INTO crm_collaborations(deal_id,company_id,owner_id,member_id,granted_by,command_id,expires_at)
    VALUES(${kind==="deal"?recordId:null},${kind==="company"?recordId:null},${target.ownerId},${b.memberId},${u.id},${b.commandId}::uuid,now()+${b.days}*interval '1 day')
    ON CONFLICT DO NOTHING RETURNING id`);
  if(!inserted.rows.length)throw conflict();
  grantId=Number(inserted.rows[0].id);
 }else{
  grantId=b.grantId;
  const row=(await tx.execute(sql`SELECT * FROM crm_collaborations WHERE id=${grantId}`)).rows[0];
  if(!row)throw deny();
  kind=row.deal_id?"deal":"company";recordId=Number(row.deal_id??row.company_id);
  if(b.action==="accept"||b.action==="decline"||b.action==="complete"){
   if(row.member_id!==u.id||!(await grants(tx,u,{grantId})).length)throw deny();
  }else{
   const target=await control(tx,u,kind,recordId);
   if(row.owner_id!==target.ownerId)throw deny();
  }
  const live=await tx.execute(sql`SELECT id FROM crm_collaborations WHERE id=${grantId} AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`);
  if(!live.rows.length)throw deny();
 }
 let taskId:number|undefined;
 if((b.action==="share"||b.action==="delegate")&&b.task){
  const result=await tx.execute(sql`INSERT INTO crm_delegations(grant_id,task,created_by,command_id)
    VALUES(${grantId},${b.task},${u.id},${b.commandId}::uuid) ON CONFLICT DO NOTHING RETURNING id`);
  if(!result.rows.length){
   const prior=(await tx.execute(sql`SELECT id FROM crm_delegations WHERE grant_id=${grantId} AND created_by=${u.id} AND task=${b.task} AND command_id=${b.commandId}::uuid`)).rows[0];
   if(!prior)throw conflict();
   return {grantId,taskId:prior.id,replayed:true};
  }
  taskId=Number(result.rows[0].id);
 }
 if(b.action==="revoke")await tx.execute(sql`UPDATE crm_collaborations SET revoked_at=now(),revoked_by=${u.id},reason='manual' WHERE id=${grantId}`);
 if(b.action==="accept"||b.action==="decline"||b.action==="complete"){
  taskId=b.taskId;
  const task=(await tx.execute(sql`SELECT * FROM crm_delegations WHERE id=${taskId} AND grant_id=${grantId} FOR UPDATE`)).rows[0];
  if(!task)throw deny();
  if(b.action==="decline"&&task.accepted_at)throw conflict();
  if(task.declined_at){
   if(b.action==="decline")return {grantId,taskId,replayed:true};
   throw conflict();
  }
  if(b.action==="complete"&&!task.accepted_at)throw conflict();
  if(b.action==="accept"?task.accepted_at:task.completed_at)return {grantId,taskId,replayed:true};
  await tx.execute(sql`UPDATE crm_delegations SET ${b.action==="decline"?sql`declined_at`:b.action==="accept"?sql`accepted_at`:sql`completed_at`}=now() WHERE id=${taskId}`);
 }
 await auditChange({actorType:"user",userId:u.id,entityType:kind,entityId:recordId,action:"collaboration_"+b.action,
  details:{grantId,taskId,memberId:b.action==="share"?b.memberId:undefined}},tx);
 return {grantId,taskId};
}
export function registerCollaboration(app:Express){
 const query=z.object({kind:scope.optional(),recordId:z.coerce.number().pipe(id).optional(),grantId:z.coerce.number().pipe(id).optional(),by:z.literal("me").optional()}).strict();
 function fail(res:import("express").Response,e:unknown){
  if(e instanceof WorkCommandError)return res.status(e.status).json({message:e.message});
  if(e instanceof z.ZodError)return res.status(400).json({message:"Check the selected record and task."});
  serverError(res,e);
 }
 app.get("/api/collaborations",isDashboardUser,async(req,res)=>{
  res.set("Cache-Control","private, no-store");
  try{
   const params=query.parse(req.query);
   const data=await db.transaction(async tx=>{
    const u=await principal(tx,bindWorkActor(req.user));
    if(params.kind&&params.recordId&&!params.grantId&&!params.by){
     const target=await control(tx,u,params.kind,params.recordId);
     const people=await tx.execute(sql`SELECT id,trim(concat_ws(' ',first_name,last_name)) AS name,email FROM users
       WHERE ${eligible} AND id NOT IN (${target.ownerId},${u.id}) AND NOT EXISTS
        (SELECT 1 FROM crm_collaborations g WHERE g.member_id=users.id AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
         AND ${params.kind==="deal"?sql`g.deal_id=${params.recordId}`:sql`g.company_id=${params.recordId}`}) ORDER BY first_name,last_name,email`);
     return {...target,people:people.rows,rows:await grants(tx,u,params)};
    }
    if(params.kind||params.recordId||(params.by&&params.grantId))throw deny();
    const rows=await grants(tx,u,params);
    if(params.grantId&&!rows.length)throw deny();
    return {rows};
   });
   res.json(data);
  }catch(e){fail(res,e)}
 });
 app.post("/api/collaborations",isDashboardUser,async(req,res)=>{
  try{
   const b=command.parse(req.body);
   const actor=bindWorkActor(req.user,b.actorId,b.accountVersion);
   res.json(await db.transaction(async tx=>change(tx,await principal(tx,actor),b)));
  }catch(e){fail(res,e)}
 });
}
