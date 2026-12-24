import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import {merchantHandoffBlockers} from '../../shared/crm-records-contracts';
import {WorkCommandError,type WorkActor} from './work-item-command';
async function readDeal(tx:RecordsTx,id:number){
 return recordRows(await tx.execute(sql`SELECT id,company_id,contact_id,owner,pipeline,stage,opportunity_type,updated_at,record_class,archived_at FROM deals WHERE id=${id} FOR UPDATE`))[0];
}
function snapshot(row:any){return {id:row.id,companyId:row.company_id,contactId:row.contact_id,owner:row.owner,pipeline:row.pipeline,stage:row.stage,
 opportunityType:row.opportunity_type,updatedAt:new Date(row.updated_at).toISOString(),recordClass:row.record_class,archivedAt:row.archived_at};}
async function evidenceExists(tx:RecordsTx,ref:string,deal:any){
 const [kind,value]=ref.split(':');if(!/^[1-9]\d*$/.test(value??''))return false;
 if(kind==='application')return recordRows(await tx.execute(sql`SELECT id FROM merchant_applications WHERE id=${Number(value)} AND deal_id=${deal.id}
  AND contact_id=${deal.contact_id} AND company_id=${deal.company_id} AND status IN ('submitted','in_review','approved')`)).length===1;
 if(kind==='account')return recordRows(await tx.execute(sql`SELECT id FROM merchant_mids WHERE id=${Number(value)} AND deal_id=${deal.id} AND contact_id=${deal.contact_id}
  AND status NOT IN ('closed','suspended')`)).length===1;
 return false;
}
async function handoffTruth(tx:RecordsTx,deal:any){
 const review=recordRows(await tx.execute(sql`SELECT * FROM crm_merchant_handoff_reviews WHERE deal_id=${deal.id}`))[0];
 const identity=recordRows(await tx.execute(sql`SELECT c.id FROM contacts c JOIN companies co ON co.id=${deal.company_id}
  WHERE c.id=${deal.contact_id} AND c.archived_at IS NULL AND c.record_class='production' AND co.record_class='production'`)).length===1;
 const owner=recordRows(await tx.execute(sql`SELECT id FROM users WHERE email=${deal.owner??''} AND account_state='active' AND role IN ('admin','manager','agent')`));
 const linked=review?recordRows(await tx.execute(sql`SELECT id FROM crm_business_company_links WHERE company_id=${deal.company_id} AND business_id=${review.location_business_id} AND archived_at IS NULL`)).length===1:false;
 const assigned=recordRows(await tx.execute(sql`SELECT am.agent_id,a.status FROM agent_merchants am JOIN agents a ON a.id=am.agent_id WHERE am.deal_id=${deal.id}`));
 const agentMatches=!!review&&(review.agent_disposition==='assigned' ? assigned.length===1&&assigned[0].status==='active'&&assigned[0].agent_id===review.assigned_agent_id:assigned.length===0&&review.assigned_agent_id===null);
 const reviewed=!!review&&agentMatches&&recordsHash(review.deal_version_snapshot)===recordsHash(snapshot(deal))&&identity&&linked&&owner.some(u=>u.id===review.owner_id);
 const evidence=!!review&&await evidenceExists(tx,review.account_evidence_ref,deal);
 const blockers=merchantHandoffBlockers({opportunityType:deal.opportunity_type,stage:deal.stage,companyId:identity?deal.company_id:null,owner:owner.length===1?deal.owner:null,
  contactId:identity?deal.contact_id:null,reviewed,hasAccountEvidence:evidence,agentDisposition:review?.agent_disposition??null});
 return {blockers,reviewed,reviewVersion:review?.version??0};
}
export async function readOpportunityHandoff(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  const allowed=recordRows(await tx.execute(sql`SELECT id FROM deals WHERE id=${id} AND ${revenuePredicateSql(p,'deal')}`));
  if(!allowed.length)throw new WorkCommandError('Opportunity unavailable',404);
  const deal=await readDeal(tx,id),truth=await handoffTruth(tx,deal);
  const management=p.role!=='agent';
  const locations=management&&deal.company_id?recordRows(await tx.execute(sql`SELECT l.business_id AS id,b.canonical_name AS label FROM crm_business_company_links l JOIN businesses b ON b.id=l.business_id WHERE company_id=${deal.company_id} AND l.archived_at IS NULL ORDER BY l.business_id`)):[];
  const applications=management?recordRows(await tx.execute(sql`SELECT 'application:'||id AS value,'Application #'||id||' · '||status AS label FROM merchant_applications
   WHERE deal_id=${id} AND contact_id=${deal.contact_id} AND company_id=${deal.company_id} AND status IN ('submitted','in_review','approved')`)):[];
  const accounts=management?recordRows(await tx.execute(sql`SELECT 'account:'||id AS value,'Registered account #'||id||' · '||processor_name||' · '||status AS label
   FROM merchant_mids WHERE deal_id=${id} AND contact_id=${deal.contact_id} AND status NOT IN ('closed','suspended')`)):[];
  return {dealId:id,...truth,opportunityType:deal.opportunity_type,updatedAt:new Date(deal.updated_at).toISOString(),pipeline:deal.pipeline,stage:deal.stage,
   locations,evidenceOptions:[...applications,...accounts],management,companyId:deal.company_id,
   note:'Won, submitted, boarded and processing are independent states. This review does not board an account or start provider work.'};
 });
}
export async function reviewMerchantHandoff(actor:WorkActor,id:number,input:{expectedUpdatedAt:string;expectedVersion:number;locationBusinessId:number;agentDisposition:'assigned'|'house_account'|'not_applicable';evidenceRef:string;commandId:string}){
 return recordsCommand(actor,input.commandId,'merchant_handoff_review',[id,input],async tx=>{
  const deal=await readDeal(tx,id);
  if(!deal||deal.archived_at||deal.record_class!=='production')throw new WorkCommandError('Opportunity unavailable',404);
  if(new Date(deal.updated_at).toISOString()!==input.expectedUpdatedAt)throw new WorkCommandError('Opportunity changed. Reload before reviewing.',409);
  if(deal.opportunity_type!=='merchant'||deal.pipeline!=='sales'||deal.stage!=='Closed Won'||!deal.company_id||!deal.contact_id||!deal.owner?.trim())throw new WorkCommandError('Confirm merchant type, winning company, contact and owner before handoff.',409);
  const owner=recordRows(await tx.execute(sql`SELECT id FROM users WHERE email=${deal.owner} AND account_state='active' AND role IN ('admin','manager','agent') FOR SHARE`));
  if(owner.length!==1)throw new WorkCommandError('Confirm one active accountable owner',409);
  const prior=recordRows(await tx.execute(sql`SELECT version FROM crm_merchant_handoff_reviews WHERE deal_id=${id} FOR UPDATE`))[0];
  if((prior?.version??0)!==input.expectedVersion)throw new WorkCommandError('Handoff review changed',409);
  if(!await evidenceExists(tx,input.evidenceRef,deal))throw new WorkCommandError('Choose current account or submitted application evidence for this opportunity',409);
  const link=recordRows(await tx.execute(sql`SELECT id FROM crm_business_company_links WHERE company_id=${deal.company_id} AND business_id=${input.locationBusinessId} AND archived_at IS NULL FOR SHARE`));
  if(link.length!==1)throw new WorkCommandError('Review the exact company/location relationship first',409);
  const agent=recordRows(await tx.execute(sql`SELECT am.agent_id,a.status FROM agent_merchants am JOIN agents a ON a.id=am.agent_id WHERE am.deal_id=${id} FOR SHARE`));
  if(input.agentDisposition==='assigned' ? agent.length!==1||agent[0].status!=='active' : agent.length!==0)throw new WorkCommandError('Reconcile the recorded assigned agent before confirming this disposition.',409);
  await tx.execute(sql`INSERT INTO crm_merchant_handoff_reviews(deal_id,company_id,owner_id,assigned_agent_id,agent_disposition,location_business_id,account_evidence_ref,reviewed_by,deal_version_snapshot)
   VALUES(${id},${deal.company_id},${owner[0].id},${agent[0]?.agent_id??null},${input.agentDisposition},${input.locationBusinessId},${input.evidenceRef},${actor.id},${JSON.stringify(snapshot(deal))}::jsonb)
   ON CONFLICT(deal_id) DO UPDATE SET company_id=EXCLUDED.company_id,owner_id=EXCLUDED.owner_id,assigned_agent_id=EXCLUDED.assigned_agent_id,agent_disposition=EXCLUDED.agent_disposition,
    location_business_id=EXCLUDED.location_business_id,account_evidence_ref=EXCLUDED.account_evidence_ref,reviewed_by=EXCLUDED.reviewed_by,
    reviewed_at=now(),deal_version_snapshot=EXCLUDED.deal_version_snapshot,version=crm_merchant_handoff_reviews.version+1`);
  return {id,...await handoffTruth(tx,deal)};
 },true);
}
/** Recheck immediately before the existing onboarding owner is allowed to continue. */
export async function assertReviewedMerchantHandoff(id:number){
 const truth=await db.transaction(async tx=>{const row=await readDeal(tx,id);if(!row)throw new WorkCommandError('Opportunity unavailable',404);return handoffTruth(tx,row);});
 if(truth.blockers.length)throw new WorkCommandError('Merchant handoff needs review: '+truth.blockers.join('; '),409);
}
export async function classifyOpportunity(actor:WorkActor,id:number,input:{expectedUpdatedAt:string;type:'merchant'|'partner_recruitment';reason:string;commandId:string}){
 return recordsCommand(actor,input.commandId,'opportunity_type_reviewed',[id,input],async tx=>{
  const deal=await readDeal(tx,id);if(!deal||deal.archived_at||deal.record_class!=='production')throw new WorkCommandError('Opportunity unavailable',404);
  if(new Date(deal.updated_at).toISOString()!==input.expectedUpdatedAt)throw new WorkCommandError('Opportunity changed. Reload before classifying.',409);
  if(deal.opportunity_type===input.type)throw new WorkCommandError('This classification is already recorded.',409);
  if(deal.opportunity_type&&deal.opportunity_type!==input.type)throw new WorkCommandError('Existing opportunity type requires a separate migration review',409);
  if(deal.opportunity_type===input.type)return {id,type:input.type,prior:snapshot(deal),reason:input.reason,contactId:deal.contact_id,companyId:deal.company_id,providerEffects:0};
  const partner=input.type==='partner_recruitment';
  if(!partner&&!['sales','onboarding'].includes(deal.pipeline))throw new WorkCommandError('Review partner pipeline history before any merchant conversion.',409);
  if(partner&&deal.pipeline!=='partner_recruitment'&& !['New','New Lead'].includes(deal.stage))throw new WorkCommandError('Review advanced merchant opportunity history before moving it to partner recruitment.',409);
  await tx.execute(sql`UPDATE deals SET opportunity_type=${input.type},pipeline=${partner?'partner_recruitment':deal.pipeline},stage=${partner?'New':deal.stage},updated_at=now() WHERE id=${id}`);
  return {id,type:input.type,prior:snapshot(deal),reason:input.reason,contactId:deal.contact_id,companyId:deal.company_id,providerEffects:0};
 },true);
}
