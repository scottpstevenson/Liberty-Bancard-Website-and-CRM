import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {revenuePredicateSql} from "../services/revenue-read-authority";
import {normalizeOwnerEmail,sameOwnerEmail} from "../services/owner-email";
import {zonedRow} from "../services/zoned-row";
import {operationsFailure} from "./department-report";
const common=z.object({q:z.string().trim().max(180).default(''),page:z.coerce.number().int().min(1).max(100000).default(1)});
export function registerOperationsDirectories(app:Express){
 app.get('/api/operations/users-directory',requireRole('admin'),async(req,res)=>{try{
  const q=common.extend({view:z.enum(['active','test','retired','all']).default('active'),sort:z.enum(['name','email','joined','last_active']).default('name'),twoFactor:z.enum(['any','off']).default('any')}).strict().parse(req.query);
  const order={name:sql`lower(coalesce("lastName",'')),lower(coalesce("firstName",'')),id`,email:sql`lower(coalesce(email,'')),id`,joined:sql`"createdAt" DESC NULLS LAST,id`,last_active:sql`"lastActiveAt" DESC NULLS LAST,id`}[q.sort];
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin']);
   return (await tx.execute(sql`WITH directory AS MATERIALIZED(
    SELECT u.id,u.email,u.first_name AS "firstName",u.last_name AS "lastName",u.role,u.auth_provider AS "authProvider",u.email_verified AS "emailVerified",u.totp_enabled AS "totpEnabled",u.permissions,u.account_state AS "accountState",u.account_version AS "accountVersion",u.created_at AS "createdAt",d.team,
     (coalesce(d.is_test,false) OR coalesce(u.email,'')~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') AS "isTest",
     (SELECT max(s.last_active_at) FROM user_sessions s WHERE s.user_id=u.id) AS "lastActiveAt"
    FROM users u LEFT JOIN crm_staff_directory d ON d.user_id=u.id
   ),matched AS MATERIALIZED(SELECT * FROM directory WHERE
    (${q.view}='all' OR (${q.view}='test' AND "isTest") OR (${q.view}='retired' AND "accountState"='deactivated') OR (${q.view}='active' AND "accountState"='active' AND NOT "isTest"))
    AND (${q.twoFactor}='any' OR ("accountState"='active' AND role IN ('admin','manager','agent') AND "totpEnabled" IS NOT TRUE))
    AND strpos(lower(concat_ws(' ',id,email,"firstName","lastName",team,role)),lower(${q.q}))>0)
   SELECT statement_timestamp() AS "asOf",(SELECT count(*)::int FROM matched) AS total,
    (SELECT jsonb_build_object('staff',count(*)::int,'without',count(*) FILTER(WHERE "totpEnabled" IS NOT TRUE)::int,
      'people',coalesce(jsonb_agg(coalesce(nullif(btrim(concat_ws(' ',"firstName","lastName")),''),email) ORDER BY lower(coalesce("lastName",'')),lower(coalesce("firstName",'')),id) FILTER(WHERE "totpEnabled" IS NOT TRUE),'[]'::jsonb))
     FROM directory WHERE "accountState"='active' AND role IN ('admin','manager','agent') AND (${q.view}='all' OR "isTest"=(${q.view}='test'))) AS "twoFactor",
    (SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM(SELECT * FROM matched ORDER BY ${order} LIMIT 50 OFFSET ${(q.page-1)*50})p) AS items`)).rows[0];
  });res.set('Cache-Control','private, no-store').json({...result,items:(result.items as Record<string,unknown>[]).map(zonedRow),page:q.page,pageSize:50,filters:q,selectionPolicy:'This directory has individual account controls. No all-matching bulk mutation is supported.'});
 }catch(e){operationsFailure(res,e)}});
 /** Names for every "assigned to" picker. Current active staff only, never typed text. A record linked to a contact or
  * opportunity can only be assigned to that record's owner (the command enforces it), so the picker says who that is
  * instead of offering choices that would be refused. An agent can only choose themselves. */
 app.get('/api/operations/staff-options',requireRole('admin','manager','agent'),async(req,res)=>{try{
  const recordId=z.coerce.number().int().positive().max(2147483647).optional();
  const q=z.object({contactId:recordId,dealId:recordId}).strict().parse(req.query);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user)),agent=u.role==='agent';
   const actor={role:u.role??undefined,email:u.email};
   const owners:Array<{kind:string;owner:string|null}>=[];
   for(const [kind,table,column,id] of [['contact','contacts','assigned_to',q.contactId],['opportunity','deals','owner',q.dealId]] as const){
    if(!id)continue;
    const row=(await tx.execute(sql`SELECT ${sql.raw(column)} AS owner FROM ${sql.raw(table)} WHERE id=${id} AND ${revenuePredicateSql(actor,kind==='contact'?'contact':'deal',{recordClass:'production'})}`)).rows[0];
    if(!row)throw new WorkCommandError('The linked record is unavailable. Choose another.',404);
    owners.push({kind,owner:row.owner as string|null});
   }
   const people=(await tx.execute(sql`SELECT id,email,role,coalesce(nullif(btrim(concat_ws(' ',first_name,last_name)),''),email) AS name FROM users
    WHERE account_state='active' AND role IN ('admin','manager','agent') AND nullif(btrim(email),'') IS NOT NULL
    AND email !~* '@([^@]+[.])?libertybancard[.]internal$' AND (${!agent} OR id=${u.id}) ORDER BY lower(coalesce(nullif(btrim(first_name),''),email)),id`)).rows as Array<{id:string;email:string;role:string;name:string}>;
   const items=people.map(p=>({...p,eligible:owners.every(o=>sameOwnerEmail(o.owner,p.email))}));
   const blocking=owners.find(o=>!people.some(p=>sameOwnerEmail(o.owner,p.email)))??null;
   return {items,restricted:owners.length>0,linkedOwner:owners.length?items.find(p=>p.eligible)?.name??null:null,
    reason:!owners.length?null:blocking?`The linked ${blocking.kind} ${normalizeOwnerEmail(blocking.owner)?'belongs to someone without an active staff login':'has no owner'}. Give it a current owner first, or leave this unassigned.`:
     items.some(p=>p.eligible)?null:'The linked contact and opportunity have different owners. Give them the same owner first, or leave this unassigned.'};
  });res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get('/api/operations/agents-directory',requireRole('admin','manager'),async(req,res)=>{try{
  const q=common.extend({view:z.enum(['active','test','archived','all']).default('active'),sort:z.enum(['name','email','territory','joined']).default('name')}).strict().parse(req.query);
  const order={name:sql`lower(last_name),lower(first_name),id`,email:sql`lower(email),id`,territory:sql`lower(coalesce(territory,'')),id`,joined:sql`created_at DESC NULLS LAST,id`}[q.sort];
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   return (await tx.execute(sql`WITH matched AS MATERIALIZED(SELECT a.* FROM agents a WHERE strpos(lower(concat_ws(' ',a.id,a.first_name,a.last_name,a.email,a.territory)),lower(${q.q}))>0 AND (${q.view}='all' OR (${q.view}='active' AND a.status='active' AND NOT a.email~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') OR (${q.view}='test' AND a.email~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') OR (${q.view}='archived' AND a.status IS DISTINCT FROM 'active')))
   SELECT statement_timestamp() AS "asOf",(SELECT count(*)::int FROM matched) AS total,
    (SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM(SELECT id,first_name AS "firstName",last_name AS "lastName",email,phone,role,status,territory,commission_split_percent AS "commissionSplitPercent",manager_id AS "managerId",user_id AS "userId",hire_date AS "hireDate",vesting_months AS "vestingMonths",notes,total_deals AS "totalDeals",total_revenue AS "totalRevenue",created_at AS "createdAt",updated_at AS "updatedAt" FROM matched ORDER BY ${order} LIMIT 50 OFFSET ${(q.page-1)*50})p) AS items`)).rows[0];
  });res.set('Cache-Control','private, no-store').json({...result,items:(result.items as Record<string,unknown>[]).map(zonedRow),page:q.page,pageSize:50,filters:q,selectionPolicy:'Individual agent controls only. Financial history is retained; no bulk removal or provider action.'});
 }catch(e){operationsFailure(res,e)}});
}
