import {sql} from "drizzle-orm";
import type {FinanceJourney} from "@shared/finance-journey";
import {exactCurrencyTotals} from "@shared/finance-review";
import {db} from "../db";
import {operationsPrincipal} from "./operations-authority";
import {financeMatchState} from "./finance-review";
import {WorkCommandError,type WorkActor} from "./work-item-command";
export async function readFinanceJourney(actor:WorkActor,lineId:number,period:string):Promise<FinanceJourney>{
 return db.transaction(async tx=>{
  await operationsPrincipal(tx,actor,['admin','manager']);
  const row=(await tx.execute(sql`SELECT l.id,l.batch_id,l.source_key,l.revision,l.mid,l.amount_cents::text AS amount_cents,l.replaces_id,
   b.source,b.period,b.currency,b.created_at AS batch_recorded_at,
   (SELECT n.id FROM crm_finance_lines n WHERE n.replaces_id=l.id) AS superseded_by_id,
   r.line_id AS reviewed_line,r.reviewed_at,(SELECT coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),u.email) FROM users u WHERE u.id=r.reviewed_by) AS reviewer_name,r.reviewed_by,r.contact_id,r.company_id,r.deal_id
   FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id LEFT JOIN crm_finance_reviews r ON r.line_id=l.id
   WHERE l.id=${lineId} AND b.period=${period}`)).rows[0] as any;
  if(!row)throw new WorkCommandError('Source line unavailable in this period.',404);
  const state=await financeMatchState(tx,row.mid);
  const receipt:FinanceJourney['receipt']=row.reviewed_line?{id:'finance-review:'+row.id,reviewedAt:new Date(row.reviewed_at).toISOString(),reviewedBy:row.reviewed_by,reviewerName:row.reviewer_name??null,contactId:row.contact_id,companyId:row.company_id,dealId:row.deal_id,kind:'local_import_review',paymentReceipt:'not_observed'}:null;
  const company=row.company_id?(await tx.execute(sql`SELECT id,legal_name,dba FROM companies WHERE id=${row.company_id} AND record_class='production'`)).rows[0] as any:null;
  const lines=company?(await tx.execute(sql`SELECT l.id AS "lineId",b.source,l.source_key AS "sourceKey",l.revision,l.replaces_id AS "replacesId",b.currency,l.amount_cents::text AS "amountCents",r.deal_id AS "dealId"
   FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id JOIN crm_finance_reviews r ON r.line_id=l.id
   WHERE r.company_id=${company.id} AND b.period=${period} AND NOT EXISTS(SELECT 1 FROM crm_finance_lines n WHERE n.replaces_id=l.id) ORDER BY l.id`)).rows.map((l:any)=>({...l,lineId:Number(l.lineId),replacesId:l.replacesId?Number(l.replacesId):null})):[];
  // EXISTS prevents repeating an agent-period obligation for multiple source lines/accounts.
  // The native ledger is a payee-period aggregate, never an inferred company allocation.
  const dealIds=[...new Set(lines.filter(l=>l.dealId).map(l=>Number(l.dealId)))];
  const bindings=dealIds.length?(await tx.execute(sql`SELECT DISTINCT a.user_id FROM agent_merchants am JOIN agents a ON a.id=am.agent_id
   WHERE am.deal_id IN (${sql.join(dealIds.map(id=>sql`${id}`),sql`,`)}) AND a.user_id IS NOT NULL`)).rows:[];
  const obligations=bindings.length?(await tx.execute(sql`SELECT p.id,p.agent_user_id AS "agentUserId",(SELECT nullif(concat_ws(' ',u.first_name,u.last_name),'') FROM users u WHERE u.id=p.agent_user_id) AS "agentName",p.period_month AS period,p.gross_residual AS "grossResidual",p.agent_share AS "agentShare",p.partner_share AS "partnerShare",p.status,p.paid_at AS "paidAt"
   FROM agent_payouts p WHERE p.period_month=${period} AND p.agent_user_id IN (${sql.join(bindings.map(b=>sql`${b.user_id}`),sql`,`)}) ORDER BY p.id`)).rows as any[]:[];
  // Names are for reading only; the match itself is made on the recorded account IDs above.
  const registryIds=state.candidates.map((m:any)=>Number(m.registryId));
  const names=new Map<number,string>(registryIds.length?(await tx.execute(sql`SELECT mm.id,coalesce(nullif(co.dba,''),co.legal_name,nullif(c.company_name,''),nullif(concat_ws(' ',c.first_name,c.last_name),'')) AS name
   FROM merchant_mids mm JOIN contacts c ON c.id=mm.contact_id LEFT JOIN deals d ON d.id=mm.deal_id LEFT JOIN companies co ON co.id=d.company_id
   WHERE mm.id IN (${sql.join(registryIds.map(id=>sql`${id}`),sql`,`)})`)).rows.map((r:any)=>[Number(r.id),r.name]):[]);
  const matchState:FinanceJourney['match']['state']=row.superseded_by_id?'superseded':receipt?'matched':state.candidates.length===1?'ready':state.candidates.length?'ambiguous':'unknown';
  return {asOf:new Date().toISOString(),timezone:'UTC',periodTimezone:'not_recorded',source:'Reviewed source lines, immutable review records and existing agent_payouts ledger',providerEffects:false,
   line:{id:Number(row.id),batchId:row.batch_id,source:row.source,sourceKey:row.source_key,period:row.period,currency:row.currency,amountCents:row.amount_cents,mid:row.mid,revision:row.revision,replacesId:row.replaces_id?Number(row.replaces_id):null,supersededById:row.superseded_by_id?Number(row.superseded_by_id):null,batchRecordedAt:new Date(row.batch_recorded_at).toISOString()},
   match:{state:matchState,fingerprint:state.fingerprint,candidates:state.candidates.map((m:any)=>({registryId:m.registryId,contactId:m.contact_id,companyId:m.company_id,dealId:m.deal_id,name:names.get(Number(m.registryId))??null})),resolution:matchState==='superseded'?'A correction replaced this line. Match the correction instead.':matchState==='unknown'?'No merchant account has this MID. Add the MID to the merchant, then check again.':matchState==='ambiguous'?'More than one merchant account has this MID. Fix the duplicate, then check again.':'Matching records which merchant this line belongs to. It does not change the merchant.'},
   receipt,
   companyPeriod:company?{companyId:company.id,companyName:company.dba||company.legal_name,period,amounts:exactCurrencyTotals(lines),lines,basis:'Latest reviewed source revisions for this exact company ID and accounting period. Superseded originals remain in source history.'}:null,
   obligations:{state:obligations.length?'observed':bindings.length?'not_recorded':'relationship_unknown',rows:obligations.map(p=>({...p,paidAt:p.paidAt?new Date(p.paidAt).toISOString():null})),currency:'unknown',allocationScope:'Related payee and accounting period; native amounts may include other companies. No company portion is inferred.',earned:'not_verified',payable:'not_verified',cash:'not_observed',resolution:obligations.length?'These are existing local allocation records, not earned/payable/cash certification or a native payment receipt. Use the existing ledger authority for its separate controls.':bindings.length?'No native allocation is recorded for the related payee and this period. Do not infer a zero balance or create an obligation from a residual total.':'No verified related payee/period relationship is recorded. Obligation evidence is unavailable.'}
  };
 },{isolationLevel:'repeatable read'});
}
