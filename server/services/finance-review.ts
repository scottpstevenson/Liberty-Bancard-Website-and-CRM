import {createHash} from "node:crypto";
import type {OperationsTx} from "./operations-authority";
import {operationalReportContract} from "@shared/operational-report-contract";
import {syntheticQaIdentitySql} from "@shared/synthetic-qa-identity";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {financeBatch,exactCurrencyTotals} from "@shared/finance-review";
import {db} from "../db";
import {auditChange} from "./audit-change";
import {operationsPrincipal} from "./operations-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";
/** Same MID/account authority used on initial import and a later review of an unmatched line. */
export async function financeMatchState(tx:OperationsTx,mid:string){
 const candidates=(await tx.execute(sql`SELECT mm.id AS "registryId",mm.contact_id,mm.deal_id,d.company_id,
  c.lifecycle_version AS "contactVersion",d.updated_at AS "dealUpdatedAt",mm.status AS "registryStatus",mm.updated_at AS "registryUpdatedAt"
  FROM merchant_mids mm JOIN contacts c ON c.id=mm.contact_id
  LEFT JOIN LATERAL(SELECT d.id,d.company_id,d.contact_id,d.record_class,d.archived_at,d.updated_at FROM deals d WHERE d.id=mm.deal_id FOR SHARE)d ON true
  WHERE mm.mid=${mid} AND c.record_class='production' AND c.archived_at IS NULL AND NOT ${sql.raw(syntheticQaIdentitySql('c'))}
   AND (mm.deal_id IS NULL OR (d.record_class='production' AND d.archived_at IS NULL AND (d.contact_id IS NULL OR d.contact_id=c.id)))
  ORDER BY mm.id FOR SHARE OF mm,c`)).rows;
 return {candidates,fingerprint:createHash('sha256').update(JSON.stringify({mid,candidates})).digest('hex')};
}
async function reviewExistingAccount(tx:OperationsTx,id:number,mid:string,userId:string,expected?:string){
 const state=await financeMatchState(tx,mid);
 if(expected&&expected!==state.fingerprint)throw new WorkCommandError('The registered account changed. Refresh and review the match again; nothing changed.',409);
 const prior=(await tx.execute(sql`SELECT line_id FROM crm_finance_reviews WHERE line_id=${id}`)).rows[0];
 if(!prior&&state.candidates.length===1){const m=state.candidates[0];
  await tx.execute(sql`INSERT INTO crm_finance_reviews(line_id,contact_id,company_id,deal_id,reviewed_by) VALUES(${id},${m.contact_id},${m.company_id},${m.deal_id},${userId}) ON CONFLICT(line_id) DO NOTHING`);
 }
 const matched=prior||state.candidates.length===1;
 return {state:matched?'reconciled':'quarantined',reason:matched?null:'MID relationship missing or ambiguous',receipt:matched?'finance-review:'+id:null};
}
export async function reviewFinanceBatch(actor:WorkActor,body:unknown){
 const b=financeBatch.parse(body);
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor,["admin","manager"]);
  // Serialize a source period across different upload UUIDs; each source key/revision is a single obligation.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([b.source,b.period,b.currency])},0))`);
  const prior=(await tx.execute(sql`SELECT source,period,currency FROM crm_finance_batches WHERE id=${b.id}::uuid`)).rows[0];
  if(prior&&(prior.source!==b.source||prior.period!==b.period||prior.currency!==b.currency))throw new WorkCommandError("Import ID belongs to a different source, period or currency.",409);
  if(!prior)await tx.execute(sql`INSERT INTO crm_finance_batches(id,source,period,currency,created_by) VALUES(${b.id}::uuid,${b.source},${b.period},${b.currency},${u.id})`);
  const results=[];
  for(const line of b.lines){
   const existing=(await tx.execute(sql`SELECT l.* FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id
    WHERE b.source=${b.source} AND b.period=${b.period} AND b.currency=${b.currency} AND l.source_key=${line.sourceKey} AND l.revision=${line.revision}`)).rows[0];
   if(existing){
    if(existing.mid!==line.mid||String(existing.amount_cents)!==line.amountCents||Number(existing.replaces_id??0)!==(line.replacesId??0))throw new WorkCommandError("A source revision already has different values. Submit a new correction revision.",409);
    const superseded=(await tx.execute(sql`SELECT id FROM crm_finance_lines WHERE replaces_id=${existing.id}`)).rows.length>0;
    if(superseded&&line.matchFingerprint)throw new WorkCommandError('This line was superseded. Review its current correction instead.',409);
    const match=superseded?{state:'superseded',reason:'Original retained; review the latest revision',receipt:null}:await reviewExistingAccount(tx,Number(existing.id),line.mid,u.id,line.matchFingerprint);
    results.push({id:Number(existing.id),replayed:true,...match});continue;
   }
   const latest=(await tx.execute(sql`SELECT l.* FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id
    WHERE b.source=${b.source} AND b.period=${b.period} AND b.currency=${b.currency} AND l.source_key=${line.sourceKey} ORDER BY revision DESC LIMIT 1`)).rows[0];
   if(latest?(line.replacesId!==Number(latest.id)||line.revision!==Number(latest.revision)+1):!!line.replacesId||line.revision!==1)throw new WorkCommandError("Correction must replace the latest source line and increment its revision.",409);
   const inserted=(await tx.execute(sql`INSERT INTO crm_finance_lines(batch_id,source_key,revision,mid,amount_cents,replaces_id)
    VALUES(${b.id}::uuid,${line.sourceKey},${line.revision},${line.mid},${line.amountCents}::bigint,${line.replacesId??null}) RETURNING id`)).rows[0];
   const id=Number(inserted.id);
   const match=await reviewExistingAccount(tx,id,line.mid,u.id,line.matchFingerprint);
   results.push({id,replayed:false,...match});
  }
  await auditChange({userId:u.id,action:"finance_batch_reviewed",entityType:"finance_batch",entityKey:b.id,details:{lineIds:results.map(r=>r.id),currency:b.currency,period:b.period,providerEffects:false}},tx);
  return {id:b.id,results,providerEffects:false};
 });
}
export async function readFinanceReview(actor:WorkActor,period:string,existingTx?:Parameters<Parameters<typeof db.transaction>[0]>[0]){
 const execute=async(tx:Parameters<Parameters<typeof db.transaction>[0]>[0])=>{
  await operationsPrincipal(tx,actor,["admin","manager"]);
  const rows=(await tx.execute(sql`SELECT l.id,l.source_key AS "sourceKey",l.revision,l.mid,l.amount_cents::text AS "amountCents",l.replaces_id AS "replacesId",
   b.source,b.currency,b.period,l.created_at AS "recordedAt",r.contact_id AS "contactId",r.company_id AS "companyId",r.deal_id AS "dealId",
   coalesce(nullif(co.dba,''),co.legal_name) AS "companyName",coalesce(nullif(c.company_name,''),nullif(concat_ws(' ',c.first_name,c.last_name),'')) AS "contactName",
   CASE WHEN r.line_id IS NULL THEN 'quarantined' ELSE 'reconciled' END AS state,
   EXISTS(SELECT 1 FROM crm_finance_lines n WHERE n.replaces_id=l.id) AS superseded
   FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id LEFT JOIN crm_finance_reviews r ON r.line_id=l.id
   LEFT JOIN companies co ON co.id=r.company_id LEFT JOIN contacts c ON c.id=r.contact_id
   WHERE b.period=${period} ORDER BY b.source,l.source_key,l.revision`)).rows;
  const active=rows.filter(r=>!r.superseded);
  const totals=(state:string)=>exactCurrencyTotals(active.filter(r=>r.state===state) as unknown as Array<{currency:string;amountCents:string}>);
  const asOf=new Date().toISOString();
  return {contract:operationalReportContract({kind:'finance',asOf,ownerScope:'staff reviewed source lines',sampleSize:active.length,filters:{period},snapshot:'single_statement'}),rows,reconciled:totals("reconciled"),quarantined:totals("quarantined"),period,source:"reviewed source revisions",asOf,classification:"reconciled_local_import",paymentExecution:"not_observed"};
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
