import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
const common=z.object({q:z.string().trim().max(180).default(''),page:z.coerce.number().int().min(1).max(100000).default(1)});
export function registerOperationsDirectories(app:Express){
 app.get('/api/operations/users-directory',requireRole('admin'),async(req,res)=>{try{
  const q=common.extend({view:z.enum(['active','test','retired','all']).default('active'),sort:z.enum(['name','email','joined','last_active']).default('name')}).strict().parse(req.query);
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
    AND strpos(lower(concat_ws(' ',id,email,"firstName","lastName",team,role)),lower(${q.q}))>0)
   SELECT statement_timestamp() AS "asOf",(SELECT count(*)::int FROM matched) AS total,
    (SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM(SELECT * FROM matched ORDER BY ${order} LIMIT 50 OFFSET ${(q.page-1)*50})p) AS items`)).rows[0];
  });res.set('Cache-Control','private, no-store').json({...result,page:q.page,pageSize:50,filters:q,selectionPolicy:'This directory has individual account controls. No all-matching bulk mutation is supported.'});
 }catch(e){operationsFailure(res,e)}});
 app.get('/api/operations/agents-directory',requireRole('admin','manager'),async(req,res)=>{try{
  const q=common.extend({view:z.enum(['active','test','archived','all']).default('active'),sort:z.enum(['name','email','territory','joined']).default('name')}).strict().parse(req.query);
  const order={name:sql`lower(last_name),lower(first_name),id`,email:sql`lower(email),id`,territory:sql`lower(coalesce(territory,'')),id`,joined:sql`created_at DESC NULLS LAST,id`}[q.sort];
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   return (await tx.execute(sql`WITH matched AS MATERIALIZED(SELECT a.* FROM agents a WHERE strpos(lower(concat_ws(' ',a.id,a.first_name,a.last_name,a.email,a.territory)),lower(${q.q}))>0 AND (${q.view}='all' OR (${q.view}='active' AND a.status='active' AND NOT a.email~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') OR (${q.view}='test' AND a.email~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') OR (${q.view}='archived' AND a.status IS DISTINCT FROM 'active')))
   SELECT statement_timestamp() AS "asOf",(SELECT count(*)::int FROM matched) AS total,
    (SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM(SELECT id,first_name AS "firstName",last_name AS "lastName",email,phone,role,status,territory,commission_split_percent AS "commissionSplitPercent",manager_id AS "managerId",user_id AS "userId",hire_date AS "hireDate",vesting_months AS "vestingMonths",notes,total_deals AS "totalDeals",total_revenue AS "totalRevenue",created_at AS "createdAt",updated_at AS "updatedAt" FROM matched ORDER BY ${order} LIMIT 50 OFFSET ${(q.page-1)*50})p) AS items`)).rows[0];
  });res.set('Cache-Control','private, no-store').json({...result,page:q.page,pageSize:50,filters:q,selectionPolicy:'Individual agent controls only. Financial history is retained; no bulk removal or provider action.'});
 }catch(e){operationsFailure(res,e)}});
}
