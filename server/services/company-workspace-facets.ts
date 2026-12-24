import {sql} from 'drizzle-orm';
import {db} from '../db';
import {pinActor,pinCompany} from './company-authority';
import {revenuePredicateSql} from './revenue-read-authority';
import type {WorkActor} from './work-item-command';
/** Explicit relationship projections only. Membership never authorizes a hidden sibling. */
export async function readCompanyFacets(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  const p=await pinActor(tx,actor);const company=await pinCompany(tx,p,id),management=p.role==='admin'||p.role==='manager';
  const people=sql`SELECT contacts.id FROM contacts JOIN contact_companies cc ON cc.contact_id=contacts.id WHERE cc.company_id=${id} AND ${revenuePredicateSql(p,'contact',{recordClass:'production'})}`;
  const opportunities=sql`SELECT deals.id FROM deals WHERE (deals.company_id=${id} OR (deals.company_id IS NULL AND deals.contact_id IN (${people}))) AND ${revenuePredicateSql(p,'deal')}`;
  const rows=async(query:any)=>{const r:any=await tx.execute(query);const items=r.rows??r;return {items:items.map(({total,...item}:any)=>item),total:Number(items[0]?.total??0),restricted:false};};
  const contacts=await rows(sql`SELECT c.id,concat_ws(' ',c.first_name,c.last_name) title,concat_ws(' · ',c.title,c.status) subtitle,'contact' kind,c.id AS "contactId",count(*) OVER()::int total FROM contacts c WHERE c.id IN (${people}) ORDER BY c.id LIMIT 25`);
  const deals=await rows(sql`SELECT d.id,coalesce(nullif(d.name,''),'Opportunity #'||d.id) title,concat_ws(' · ',d.stage,d.owner) subtitle,'deal' kind,d.contact_id AS "contactId",count(*) OVER()::int total FROM deals d WHERE d.id IN (${opportunities}) ORDER BY d.updated_at DESC,d.id DESC LIMIT 25`);
  const activity=await rows(sql`SELECT a.id,replace(a.action,'_',' ') title,a.created_at::text subtitle,'activity' kind,NULL::int AS "contactId",count(*) OVER()::int total FROM audit_logs a WHERE a.entity_type='company' AND a.entity_id=${id} ORDER BY a.id DESC LIMIT 25`);
  const documents=management?await rows(sql`SELECT d.id,d.file_name title,concat_ws(' · ',d.category,d.status) subtitle,'document' kind,d.contact_id AS "contactId",count(*) OVER()::int total FROM documents d WHERE (d.contact_id IN (${people}) OR (d.contact_id IS NULL AND d.deal_id IN (${opportunities}))) AND (d.deal_id IS NULL OR d.deal_id IN (${opportunities})) ORDER BY d.id DESC LIMIT 25`):{items:[],total:null,restricted:true};
  const accounts=management?await rows(sql`SELECT m.id,'Merchant account #'||m.id title,concat_ws(' · ',m.processor_name,m.status) subtitle,'account' kind,m.contact_id AS "contactId",count(*) OVER()::int total FROM merchant_mids m WHERE m.contact_id IN (${people}) AND (m.deal_id IS NULL OR m.deal_id IN (${opportunities})) ORDER BY m.id DESC LIMIT 25`):{items:[],total:null,restricted:true};
  const service=management?await rows(sql`SELECT t.id,t.subject title,concat_ws(' · ',t.status,t.priority) subtitle,'ticket' kind,t.contact_id AS "contactId",count(*) OVER()::int total FROM tickets t WHERE crm_work_is_active('ticket',t.id) AND t.contact_id IN (${people}) ORDER BY t.id DESC LIMIT 25`):{items:[],total:null,restricted:true};
  const marketing=management?await rows(sql`SELECT e.id,coalesce(s.name,'Sequence enrollment') title,concat_ws(' · ',e.status,'Step '||e.current_step) subtitle,'enrollment' kind,e.contact_id AS "contactId",count(*) OVER()::int total FROM sequence_enrollments e LEFT JOIN follow_up_sequences s ON s.id=e.sequence_id WHERE e.contact_id IN (${people}) AND (e.deal_id IS NULL OR e.deal_id IN (${opportunities})) ORDER BY e.id DESC LIMIT 25`):{items:[],total:null,restricted:true};
  const steward:any=(await tx.execute(sql`SELECT concat_ws(' ',first_name,last_name) name FROM users WHERE id=${company.stewardUserId}`)).rows[0];
  return {companyId:id,steward:steward?.name||'Not recorded',scope:'Only currently authorized, explicit company/contact/opportunity relationships. Counts include all matching records; at most 25 rows per facet. Workspace steward is the recorded current owner; creator attribution is retained separately.',asOf:new Date().toISOString(),facets:{activity,contacts,opportunities:deals,marketing,documents,accounts,service}};
 });
}
