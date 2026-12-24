import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordRows} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import {companyPredicate} from './company-authority';
import {activeMasterSql} from './master-retention-state';
import type {WorkActor} from './work-item-command';
/** Discovery only. Email equality is never identity verification or a write. */
export async function intakeIdentityMatches(actor:WorkActor,source:{contact_id?:number|null;email?:string|null}){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor,true),email=source.email?.trim().toLowerCase()??'';
  const contacts=recordRows(await tx.execute(sql`SELECT id,concat_ws(' ',first_name,last_name) AS name,company_name AS "companyName",
   CASE WHEN id=${source.contact_id??null} THEN 'recorded_link' ELSE 'email_candidate' END AS basis
   FROM contacts WHERE ${revenuePredicateSql(p,'contact',{recordClass:'production'})}
   AND (id=${source.contact_id??null} OR (${email}<>'' AND lower(trim(contacts.email))=${email}))
   ORDER BY (id=${source.contact_id??null}) DESC NULLS LAST,id LIMIT 11`));
  const ids=contacts.slice(0,10).map(c=>Number(c.id));
  const companies=ids.length?recordRows(await tx.execute(sql`SELECT DISTINCT companies.id,legal_name AS name,
   CASE WHEN EXISTS(SELECT 1 FROM contact_companies cc WHERE cc.company_id=companies.id AND cc.contact_id=${source.contact_id??null})
   THEN 'recorded_link' ELSE 'candidate_contact_link' END AS basis FROM companies
   WHERE ${companyPredicate(p)} AND companies.record_class='production' AND ${activeMasterSql('company',sql`companies.id`)}
   AND EXISTS(SELECT 1 FROM contact_companies cc WHERE cc.company_id=companies.id AND cc.contact_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`, `)}))
   ORDER BY companies.id LIMIT 11`)):[];
  return {contacts:contacts.slice(0,10),companies:companies.slice(0,10),hasMore:contacts.length>10||companies.length>10,
   policy:'Recorded links are shown separately from email candidates. A shared email does not verify a person or company. Review the source before changing relationships; nothing is linked automatically.'};
 });
}
