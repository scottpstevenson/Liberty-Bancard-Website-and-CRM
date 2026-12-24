import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordRows} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import type {WorkActor} from './work-item-command';
function exclusionReasons(row:Record<string,any>){
 const reasons:string[]=[];
 if(row.archived_at)reasons.push('Contact is archived or in Trash');
 if(row.record_class!=='production')reasons.push('Contact classification is '+row.record_class);
 if(!row.accounts)reasons.push('No merchant account is registered');
 else if(!row.active)reasons.push('No registered merchant account is active');
 else if(!row.activated)reasons.push('Active account activation has not been recorded');
 return reasons;
}
/** Business name without case, punctuation or a trailing company form, so "Bay Cafe, LLC" matches "BAY CAFE". */
export const businessNameKey=(name:string|null|undefined)=>(name??'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').trim().replace(/\s+(llc|inc|corp|corporation|co|company|ltd)$/,'').replace(/\s+/g,' ').trim();
export type OnboardingDeal={id:number;name:string|null;stage:string|null;companyId:number|null;contactId:number|null;business:string|null;createdAt:string|null};
/** Open onboarding deals that point at the same business. Reported for a person to review; nothing is merged. */
export function likelyDuplicateOnboardings(deals:OnboardingDeal[]){
 const checks:[string,(d:OnboardingDeal)=>string|number|null][]=[['Same company record',d=>d.companyId],['Same contact',d=>d.contactId],['Same business name',d=>businessNameKey(d.business)||null]];
 const group=new Map<number,number>(deals.map(d=>[d.id,d.id])),why=new Map<string,Set<string>>();
 const root=(id:number):number=>{const next=group.get(id)!;return next===id?id:root(next);};
 const pairs:[number,number,string][]=[];
 for(const [reason,key] of checks){
  const first=new Map<string|number,number>();
  for(const deal of deals){const value=key(deal);if(value===null)continue;const other=first.get(value);
   if(other===undefined)first.set(value,deal.id);else{pairs.push([other,deal.id,reason]);group.set(root(deal.id),root(other));}}
 }
 for(const [id,,reason] of pairs){const key=String(root(id));why.set(key,(why.get(key)??new Set()).add(reason));}
 return [...why].map(([key,reasons])=>{const members=deals.filter(d=>String(root(d.id))===key);
  return {business:members.find(d=>d.business)?.business??null,reasons:[...reasons],deals:members.map(({id,name,stage,createdAt})=>({id,name,stage,createdAt}))};});
}
/** Merchants with an account, a won sale or a live onboarding that the portfolio does not show, and why. */
export async function portfolioLeftOut(actor:WorkActor){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  const rows=recordRows(await tx.execute(sql`WITH left_out AS (SELECT contacts.id,concat_ws(' ',first_name,last_name) AS name,company_name AS "companyName",record_class,archived_at,
   (SELECT count(*)::int FROM merchant_mids m WHERE m.contact_id=contacts.id) AS accounts,
   (SELECT count(*)::int FROM merchant_mids m WHERE m.contact_id=contacts.id AND m.status='active') AS active,FALSE AS activated,
   EXISTS(SELECT 1 FROM deals d WHERE d.contact_id=contacts.id AND d.archived_at IS NULL AND d.record_class='production' AND d.pipeline='sales' AND d.stage='Closed Won') AS won
   FROM contacts WHERE ${revenuePredicateSql(p,'contact',{recordClass:'production'})} AND contacts.archived_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM merchant_mids m WHERE m.contact_id=contacts.id AND m.status='active' AND m.activated_at IS NOT NULL)
   AND (EXISTS(SELECT 1 FROM merchant_mids m WHERE m.contact_id=contacts.id)
    OR EXISTS(SELECT 1 FROM deals d WHERE d.contact_id=contacts.id AND d.archived_at IS NULL AND d.record_class='production'
      AND ((d.pipeline='sales' AND d.stage='Closed Won') OR (d.pipeline='onboarding' AND d.stage IN ('Live (First Batch)','Active (7 Days)','Active (30 Days)'))))))
   SELECT *,count(*) OVER()::int AS total FROM left_out ORDER BY won DESC,coalesce("companyName",name),id LIMIT 100`));
  const onboarding=recordRows(await tx.execute(sql`SELECT deals.id,deals.name,deals.stage,deals.company_id AS "companyId",deals.contact_id AS "contactId",
   coalesce(nullif(btrim(c.company_name),''),b.legal_name,nullif(btrim(b.dba),'')) AS business,(deals.created_at AT TIME ZONE 'UTC') AS "createdAt"
   FROM deals LEFT JOIN companies b ON b.id=deals.company_id LEFT JOIN contacts c ON c.id=deals.contact_id
   WHERE ${revenuePredicateSql(p,'deal',{recordClass:'production'})} AND deals.archived_at IS NULL AND deals.pipeline='onboarding' ORDER BY deals.created_at,deals.id`));
  return {total:rows[0]?.total??0,leftOut:rows.map(row=>({id:row.id,name:row.companyName||row.name||null,contact:row.companyName?row.name:null,won:row.won,reasons:exclusionReasons(row)})),
   duplicates:likelyDuplicateOnboardings(onboarding as OnboardingDeal[])};
 });
}
export async function portfolioEligibility(actor:WorkActor,q:string){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  const rows=recordRows(await tx.execute(sql`SELECT contacts.id,concat_ws(' ',first_name,last_name) AS name,company_name AS "companyName",record_class,archived_at,
   (SELECT count(*)::int FROM merchant_mids m WHERE m.contact_id=contacts.id) AS accounts,
   (SELECT count(*)::int FROM merchant_mids m WHERE m.contact_id=contacts.id AND m.status='active') AS active,
   EXISTS(SELECT 1 FROM merchant_mids m WHERE m.contact_id=contacts.id AND m.status='active' AND m.activated_at IS NOT NULL) AS activated
   FROM contacts WHERE ${p.role==='agent'?revenuePredicateSql(p,'contact',{recordClass:'production'}):sql`TRUE`}
   AND (strpos(lower(concat_ws(' ',first_name,last_name,company_name)),lower(${q}))>0 OR id::text=${q}) ORDER BY id LIMIT 26`));
  return {items:rows.slice(0,25).map(row=>{
   const reasons=exclusionReasons(row);
   return {id:row.id,name:row.name,companyName:row.companyName,eligible:!reasons.length,reasons};
  }),hasMore:rows.length>25,policy:'A merchant appears in the portfolio once one of its merchant accounts is active and has an activation date. A won deal or a submitted application is not enough. You only see contacts you have access to.'};
 });
}
