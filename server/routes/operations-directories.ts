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
 /** Everyone, once: a login, a commission profile, or both joined on the linked login. Managers get people with a commission
  * profile and never anything about the login beyond whether there is one. */
 app.get('/api/operations/people-directory',requireRole('admin','manager'),async(req,res)=>{try{
  const q=common.extend({view:z.enum(['active','off','portal','test','all']).default('active'),sort:z.enum(['name','email','territory','joined','last_active']).default('name'),twoFactor:z.enum(['any','off']).default('any'),person:z.string().regex(/^[ua][\w:.@-]{1,120}$/).optional()}).strict().parse(req.query);
  const order={name:sql`lower(coalesce(last_name,'')),lower(coalesce(first_name,'')),key`,email:sql`lower(coalesce(email,'')),key`,territory:sql`lower(coalesce(agent->>'territory','')),key`,joined:sql`joined DESC NULLS LAST,key`,last_active:sql`last_active DESC NULLS LAST,key`}[q.sort];
  const {admin,...result}=await db.transaction(async tx=>{
   const actor=await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']),admin=actor.role==='admin';
   if(!admin&&(q.view==='portal'||q.twoFactor!=='any'||q.sort==='last_active'))throw new WorkCommandError('Only an administrator can see logins.',400);
   const row=(await tx.execute(sql`WITH joined_people AS MATERIALIZED(
    SELECT coalesce('a'||a.id,'u'||u.id) AS key,u.id AS user_id,a.id AS agent_id,
     coalesce(u.first_name,a.first_name) AS first_name,coalesce(u.last_name,a.last_name) AS last_name,coalesce(u.email,a.email) AS email,coalesce(u.created_at,a.created_at) AS joined,
     u.role,u.account_state,u.totp_enabled,d.team,(SELECT max(s.last_active_at) FROM user_sessions s WHERE s.user_id=u.id) AS last_active,
     (coalesce(d.is_test,false) OR coalesce(u.email,a.email,'')~*'@(example[.](test|invalid)|.*libertybancard[.]internal)$') AS is_test,
     CASE WHEN u.account_state='deactivated' THEN 'off' WHEN u.id IS NOT NULL OR coalesce(a.status,'active')='active' THEN 'active' WHEN a.status='pending' THEN 'pending' ELSE 'archived' END AS state,
     (u.role IS NULL OR u.role NOT IN ('admin','manager','agent')) AND a.id IS NULL AS portal,
     CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id',u.id,'email',u.email,'firstName',u.first_name,'lastName',u.last_name,'role',u.role,'authProvider',u.auth_provider,'emailVerified',u.email_verified,'totpEnabled',u.totp_enabled,'accountState',u.account_state,'accountVersion',u.account_version,'createdAt',u.created_at,'team',d.team,'isTest',coalesce(d.is_test,false)) END AS account,
     CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id,'firstName',a.first_name,'lastName',a.last_name,'email',a.email,'phone',a.phone,'role',a.role,'status',a.status,'territory',a.territory,'commissionSplitPercent',a.commission_split_percent,'managerId',a.manager_id,'userId',a.user_id,'hireDate',a.hire_date,'vestingMonths',a.vesting_months,'notes',a.notes,'totalDeals',a.total_deals,'totalRevenue',a.total_revenue,'createdAt',a.created_at,'updatedAt',a.updated_at) END AS agent
    FROM users u FULL JOIN agents a ON a.user_id=u.id LEFT JOIN crm_staff_directory d ON d.user_id=u.id
    WHERE ${admin} OR a.id IS NOT NULL
   ),matched AS MATERIALIZED(SELECT * FROM joined_people WHERE
    (${q.person??null}::text IS NULL OR key=${q.person??null} OR (${admin} AND 'u'||user_id=${q.person??null}))
    AND (${q.view}='all' OR (${q.view}='test' AND is_test) OR (${q.view}='portal' AND portal AND state='active' AND NOT is_test) OR (${q.view}='off' AND state IN ('off','archived'))
     OR (${q.view}='active' AND state IN ('active','pending') AND NOT is_test AND NOT portal))
    AND (${q.twoFactor}='any' OR (account_state='active' AND role IN ('admin','manager','agent') AND totp_enabled IS NOT TRUE))
    AND strpos(lower(concat_ws(' ',CASE WHEN ${admin} THEN concat_ws(' ',user_id,team,role) END,first_name,last_name,email,agent->>'territory')),lower(${q.q}))>0)
   SELECT statement_timestamp() AS "asOf",(SELECT count(*)::int FROM matched) AS total,
    CASE WHEN ${admin} THEN (SELECT jsonb_build_object('staff',count(DISTINCT user_id)::int,'without',count(DISTINCT user_id) FILTER(WHERE totp_enabled IS NOT TRUE)::int,
      'people',coalesce(jsonb_agg(DISTINCT coalesce(nullif(btrim(concat_ws(' ',first_name,last_name)),''),email)) FILTER(WHERE totp_enabled IS NOT TRUE),'[]'::jsonb))
     FROM joined_people WHERE account_state='active' AND role IN ('admin','manager','agent') AND (${q.view}='all' OR is_test=(${q.view}='test'))) END AS "twoFactor",
    (SELECT coalesce(jsonb_agg(p),'[]'::jsonb) FROM(SELECT key,coalesce(nullif(btrim(concat_ws(' ',first_name,last_name)),''),email,'Name not recorded') AS name,email,state,is_test AS "isTest",user_id IS NOT NULL AS "hasLogin",account,agent,last_active FROM matched ORDER BY ${order} LIMIT 50 OFFSET ${(q.page-1)*50})p) AS items`)).rows[0];
   return {...row,admin} as Record<string,unknown>&{admin:boolean};
  });
  const items=(result.items as Array<Record<string,any>>).map(({last_active,account,agent,...person})=>({...person,
   account:admin&&account?zonedRow({...account,lastActiveAt:last_active}):null,agent:agent?{...zonedRow(agent),userId:admin?agent.userId:null}:null}));
  res.set('Cache-Control','private, no-store').json({...result,items,page:q.page,pageSize:50,filters:q});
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
}
