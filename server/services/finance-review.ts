import {operationalReportContract} from "@shared/operational-report-contract";
import {syntheticQaIdentitySql} from "@shared/synthetic-qa-identity";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {financeBatch,exactCurrencyTotals} from "@shared/finance-review";
import {db} from "../db";
import {auditChange} from "./audit-change";
import {operationsPrincipal} from "./operations-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";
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
    results.push({id:Number(existing.id),replayed:true});continue;
   }
   const latest=(await tx.execute(sql`SELECT l.* FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id
    WHERE b.source=${b.source} AND b.period=${b.period} AND b.currency=${b.currency} AND l.source_key=${line.sourceKey} ORDER BY revision DESC LIMIT 1`)).rows[0];
   if(latest?(line.replacesId!==Number(latest.id)||line.revision!==Number(latest.revision)+1):!!line.replacesId||line.revision!==1)throw new WorkCommandError("Correction must replace the latest source line and increment its revision.",409);
   const inserted=(await tx.execute(sql`INSERT INTO crm_finance_lines(batch_id,source_key,revision,mid,amount_cents,replaces_id)
    VALUES(${b.id}::uuid,${line.sourceKey},${line.revision},${line.mid},${line.amountCents}::bigint,${line.replacesId??null}) RETURNING id`)).rows[0];
   const id=Number(inserted.id);
   // MID registration and its independent deal lineage must agree; ambiguity is quarantined.
   const matches=await tx.execute(sql`SELECT mm.contact_id,mm.deal_id,d.company_id FROM merchant_mids mm JOIN contacts c ON c.id=mm.contact_id
    LEFT JOIN deals d ON d.id=mm.deal_id WHERE mm.mid=${line.mid} AND c.record_class='production' AND c.archived_at IS NULL AND NOT ${sql.raw(syntheticQaIdentitySql('c'))}
     AND (mm.deal_id IS NULL OR (d.record_class='production' AND d.archived_at IS NULL AND (d.contact_id IS NULL OR d.contact_id=c.id))) FOR SHARE OF mm,c`);
   if(matches.rows.length===1){
    const m=matches.rows[0];
    await tx.execute(sql`INSERT INTO crm_finance_reviews(line_id,contact_id,company_id,deal_id,reviewed_by) VALUES(${id},${m.contact_id},${m.company_id},${m.deal_id},${u.id})`);
   }
   results.push({id,replayed:false,state:matches.rows.length===1?"reconciled":"quarantined",reason:matches.rows.length===1?null:"MID relationship missing or ambiguous"});
  }
  await auditChange({userId:u.id,action:"finance_batch_reviewed",entityType:"finance_batch",entityKey:b.id,details:{lineIds:results.map(r=>r.id),currency:b.currency,period:b.period,providerEffects:false}},tx);
  return {id:b.id,results,providerEffects:false};
 });
}
export async function readFinanceReview(actor:WorkActor,period:string,existingTx?:Parameters<Parameters<typeof db.transaction>[0]>[0]){
 const execute=async(tx:Parameters<Parameters<typeof db.transaction>[0]>[0])=>{
  await operationsPrincipal(tx,actor,["admin","manager"]);
  const rows=(await tx.execute(sql`SELECT l.id,l.source_key AS "sourceKey",l.revision,l.mid,l.amount_cents::text AS "amountCents",l.replaces_id AS "replacesId",
   b.source,b.currency,b.period,r.contact_id AS "contactId",r.company_id AS "companyId",r.deal_id AS "dealId",
   CASE WHEN r.line_id IS NULL THEN 'quarantined' ELSE 'reconciled' END AS state,
   EXISTS(SELECT 1 FROM crm_finance_lines n WHERE n.replaces_id=l.id) AS superseded
   FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id LEFT JOIN crm_finance_reviews r ON r.line_id=l.id
   WHERE b.period=${period} ORDER BY b.source,l.source_key,l.revision`)).rows;
  const active=rows.filter(r=>!r.superseded);
  const totals=(state:string)=>exactCurrencyTotals(active.filter(r=>r.state===state) as unknown as Array<{currency:string;amountCents:string}>);
  return {contract:operationalReportContract({kind:'finance',asOf:new Date().toISOString(),ownerScope:'staff reviewed source lines',sampleSize:active.length,filters:{period},snapshot:'single_statement'}),rows,reconciled:totals("reconciled"),quarantined:totals("quarantined"),period,source:"reviewed source revisions",asOf:new Date().toISOString(),classification:"reconciled_local_import",paymentExecution:"not_observed"};
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
