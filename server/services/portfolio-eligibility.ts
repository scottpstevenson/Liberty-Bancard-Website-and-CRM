import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordRows} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import type {WorkActor} from './work-item-command';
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
   const reasons:string[]=[];
   if(row.archived_at)reasons.push('Contact is archived or in Trash');
   if(row.record_class!=='production')reasons.push('Contact classification is '+row.record_class);
   if(!row.accounts)reasons.push('No merchant account is registered');
   else if(!row.active)reasons.push('No registered merchant account is active');
   else if(!row.activated)reasons.push('Active account activation has not been recorded');
   return {id:row.id,name:row.name,companyName:row.companyName,eligible:!reasons.length,reasons};
  }),hasMore:rows.length>25,policy:'Portfolio membership requires a production contact outside Archive/Trash and at least one active account with recorded activation. A won deal, assignment or submitted application alone does not establish membership. Search results follow your contact access; other records may be unavailable to you.'};
 });
}
