import {readFinanceJourney} from "../services/finance-journey";
import {exactCurrencyTotals} from "@shared/finance-review";
import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {readFinanceReview,reviewFinanceBatch} from "../services/finance-review";
import {operationsPrincipal} from "../services/operations-authority";
import {auditChange} from "../services/audit-change";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
export function registerFinanceReview(app:Express){
 app.get('/api/finance-review/lines/:id/journey',requireRole('admin','manager'),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().safe().parse(req.params.id),period=z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/).parse(req.query.period);
  res.set('Cache-Control','private, no-store').json(await readFinanceJourney(bindWorkActor(req.user),id,period));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/finance-review/import",requireRole("admin","manager"),async(req,res)=>{try{res.json(await reviewFinanceBatch(bindWorkActor(req.user),req.body))}catch(e){operationsFailure(res,e)}});
 app.get("/api/finance-review/exceptions",requireRole("admin","manager"),async(req,res)=>{try{
  const periods=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   return (await tx.execute(sql`SELECT b.period,count(*)::int AS count,min(l.id)::text AS line
    FROM crm_finance_lines l JOIN crm_finance_batches b ON b.id=l.batch_id
    WHERE NOT EXISTS (SELECT 1 FROM crm_finance_reviews r WHERE r.line_id=l.id)
      AND NOT EXISTS (SELECT 1 FROM crm_finance_lines n WHERE n.replaces_id=l.id)
    GROUP BY b.period ORDER BY b.period DESC`)).rows;
  });
  res.set("Cache-Control","private, no-store").json({periods,asOf:new Date().toISOString()});
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/finance-review",requireRole("admin","manager"),async(req,res)=>{try{
  res.set("Cache-Control","private, no-store").json(await readFinanceReview(bindWorkActor(req.user),z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/).parse(req.query.period)));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/attribution/touches",requireRole("admin","manager"),async(req,res)=>{try{
  const b=z.object({dealId:z.number().int().positive(),sourceKey:z.string().trim().min(1).max(180),source:z.string().trim().min(1).max(180),campaign:z.string().max(180).nullable(),touchedAt:z.iso.datetime()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const target=await tx.execute(sql`SELECT id FROM deals WHERE id=${b.dealId} AND record_class='production' AND archived_at IS NULL FOR SHARE`);
   if(!target.rows.length)throw new WorkCommandError("Opportunity unavailable.",404);
   const row=(await tx.execute(sql`INSERT INTO crm_attribution_touches(deal_id,source_key,source,campaign,touched_at,created_by) VALUES(${b.dealId},${b.sourceKey},${b.source},${b.campaign},${b.touchedAt}::timestamptz,${u.id}) ON CONFLICT(source_key) DO NOTHING RETURNING id`)).rows[0];
   if(!row){
    const existing=(await tx.execute(sql`SELECT id FROM crm_attribution_touches WHERE source_key=${b.sourceKey} AND deal_id=${b.dealId} AND source=${b.source} AND campaign IS NOT DISTINCT FROM ${b.campaign} AND touched_at=${b.touchedAt}::timestamptz`)).rows[0];
    if(!existing)throw new WorkCommandError("Source touch already has different attribution.",409);return {id:existing.id,replayed:true};
   }
   await auditChange({userId:u.id,action:"attribution_touch_recorded",entityType:"deal",entityId:b.dealId,details:{touchId:row.id,providerEffects:false}},tx);return row;
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/attribution/revenue",requireRole("admin","manager"),async(req,res)=>{try{
  const period=z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/).parse(req.query.period);
  const result=await db.transaction(async tx=>{
   const report=await readFinanceReview(bindWorkActor(req.user),period,tx);
   await operationsPrincipal(tx,bindWorkActor(req.user),["admin","manager"]);
   const ids=[...new Set(report.rows.filter(r=>r.state==="reconciled"&&!r.superseded&&r.dealId).map(r=>Number(r.dealId)))];
   const touches=ids.length?(await tx.execute(sql`SELECT deal_id AS "dealId",source,campaign,touched_at AS "touchedAt" FROM crm_attribution_touches WHERE deal_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) AND touched_at<(to_date(${period},'YYYY-MM')+interval '1 month') AT TIME ZONE 'America/New_York' ORDER BY touched_at,id`)).rows:[];
   const lineage=ids.length?(await tx.execute(sql`SELECT d.id,d.inbound_request_id AS "inquiryId",d.boarding_status AS "boardingStatus",d.go_live_date AS "goLiveDate",
    (SELECT jsonb_agg(a.id ORDER BY a.id) FROM merchant_applications a WHERE a.deal_id=d.id) AS "applicationIds",
    (SELECT jsonb_agg(jsonb_build_object('id',m.id,'status',m.status,'activatedAt',m.activated_at) ORDER BY m.id) FROM merchant_mids m WHERE m.deal_id=d.id) AS "registeredMids"
    FROM deals d WHERE d.id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) ORDER BY d.id`)).rows:[];
   const lines=report.rows.filter(r=>!r.superseded).map(r=>{const linked=touches.filter(t=>t.dealId===r.dealId);return {...r,lineage:lineage.find(l=>l.id===r.dealId)??null,firstTouch:linked[0]??null,influencedTouches:linked.slice(1),attributed:r.state==="reconciled"&&linked.length>0}});
   const totals=(attributed:boolean)=>exactCurrencyTotals(lines.filter(r=>r.attributed===attributed) as unknown as Array<{currency:string;amountCents:string}>);
   const started=(await tx.execute(sql`SELECT started_at FROM crm_attribution_coverage`)).rows[0]?.started_at;
   return {historyStart:started?new Date(started as string).toISOString():null,rule:"first recorded touch by occurrence time before accounting period end; influenced touches listed separately, never added to first-touch revenue",period,asOf:report.asOf,
    lines,attributedAmounts:totals(true),unattributedAmounts:totals(false),
    coverage:{activeLines:lines.length,linkedOpportunities:ids.length,withTouches:new Set(touches.map(t=>t.dealId)).size},lineageBasis:"current stored checkpoints; not an event-time conversion funnel",paymentExecution:"not_observed"};
  },{isolationLevel:"repeatable read"});res.set("Cache-Control","private, no-store").json(result);
 }catch(e){operationsFailure(res,e)}});
}
