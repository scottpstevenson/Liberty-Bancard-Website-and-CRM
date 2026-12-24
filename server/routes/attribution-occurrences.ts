import type {Express} from "express";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {dealReadPredicate} from "../services/revenue-read-authority";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
const date=z.iso.datetime({offset:true});
const dealScope=sql.raw(dealReadPredicate({role:'admin'},{},[],'d'));
export function registerAttributionOccurrences(app:Express){
 app.post('/api/operations/attribution/review',requireRole('admin','manager'),async(req,res)=>{try{
  const b=z.object({dealId:z.number().int().positive(),expectedUpdatedAt:date,commandId:z.string().uuid()}).strict().parse(req.body);
  const result=await db.transaction(async tx=>{
   const actor=await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   const d=(await tx.execute(sql`SELECT d.id,d.inbound_request_id,d.updated_at FROM deals d WHERE d.id=${b.dealId} AND ${dealScope} FOR SHARE`)).rows[0] as any;
   if(!d)throw new WorkCommandError('Opportunity unavailable.',404);
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':'+b.commandId},0))`);
   const prior=(await tx.execute(sql`SELECT id,deal_id,details FROM crm_attribution_occurrences WHERE source_kind='staff_review' AND source_id=${actor.id+':'+b.commandId}`)).rows[0] as any;
   if(prior){if(prior.deal_id!==b.dealId||prior.details.expectedUpdatedAt!==b.expectedUpdatedAt)throw new WorkCommandError('Review command already used.',409);return {id:prior.id,replayed:true}}
   if(new Date(d.updated_at).toISOString()!==new Date(b.expectedUpdatedAt).toISOString())throw new WorkCommandError('Opportunity changed. Refresh before reviewing.',409);
   await tx.execute(sql`SELECT crm_append_attribution_occurrence('staff_review',${actor.id+':'+b.commandId},'opportunity_reviewed',${b.dealId},${d.inbound_request_id}::uuid,clock_timestamp(),'staff_review',true,${JSON.stringify({reviewedBy:actor.id,expectedUpdatedAt:b.expectedUpdatedAt})}::jsonb)`);
   return {recorded:true,providerEffects:false};
  });res.json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get('/api/operations/attribution/funnel',requireRole('admin','manager'),async(req,res)=>{try{
  const q=z.object({from:date,until:date,asOf:date}).parse(req.query);
  if(Date.parse(q.from)>=Date.parse(q.until)||Date.parse(q.asOf)>Date.now()+1000)throw new WorkCommandError('Choose a valid period and an observed knowledge time.',400);
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']);
   const coverage=(await tx.execute(sql`SELECT started_at FROM crm_attribution_coverage`)).rows[0] as any;
   if(!coverage||Date.parse(q.asOf)<Date.parse(coverage.started_at))throw new WorkCommandError('History before capture is unavailable.',409);
   const events=(await tx.execute(sql`WITH known AS (
    SELECT DISTINCT ON(source_kind,source_id,stage) * FROM crm_attribution_occurrences WHERE recorded_at<=${q.asOf}::timestamptz ORDER BY source_kind,source_id,stage,revision DESC
   ), links AS (SELECT DISTINCT ON(inquiry_id) inquiry_id,deal_id FROM known WHERE inquiry_id IS NOT NULL AND deal_id IS NOT NULL AND valid ORDER BY inquiry_id,recorded_at DESC,id DESC)
   SELECT k.id,k.source_kind AS "sourceKind",k.source_id AS "sourceId",k.stage,k.revision,k.inquiry_id AS "inquiryId",coalesce(k.deal_id,l.deal_id) AS "dealId",k.occurred_at AS "occurredAt",k.recorded_at AS "recordedAt",k.time_basis AS "timeBasis",k.details,nullif(d.name,'') AS "dealName",d.updated_at AS "opportunityUpdatedAt",
    (SELECT jsonb_agg(jsonb_build_object('id',t.id,'source',t.source,'campaign',t.campaign,'touchedAt',t.touched_at) ORDER BY t.touched_at,t.id)
     FROM crm_attribution_touches t WHERE t.deal_id=coalesce(k.deal_id,l.deal_id) AND t.created_at<=${q.asOf}::timestamptz AND t.touched_at<=k.occurred_at) AS touches
   FROM known k LEFT JOIN links l ON l.inquiry_id=k.inquiry_id LEFT JOIN deals d ON d.id=coalesce(k.deal_id,l.deal_id)
   WHERE k.valid AND k.occurred_at>=${q.from}::timestamptz AND k.occurred_at<${q.until}::timestamptz
    AND k.occurred_at<=${q.asOf}::timestamptz AND (coalesce(k.deal_id,l.deal_id) IS NULL OR (${dealScope}))
    AND (k.source_kind<>'inquiry' OR k.details->>'sourceClass'='sales_request') ORDER BY k.occurred_at,k.id`)).rows as any[];
   const stages=['inquiry','opportunity_created','opportunity_reviewed','application','boarding','live_merchant','residual_reconciled'].map(stage=>{
    const rows=events.filter(e=>e.stage===stage),ids=[...new Set(rows.filter(e=>e.dealId).map(e=>Number(e.dealId)))];
    return {stage,events:rows.length,opportunities:ids.length,opportunityIds:ids,unmatched:rows.filter(e=>!e.dealId).length,withTouches:new Set(rows.filter(e=>e.dealId&&e.touches?.length).map(e=>e.dealId)).size};
   });
   return {from:q.from,until:q.until,asOf:q.asOf,timezone:'America/New_York',source:'crm_attribution_occurrences',eventDate:'occurred_at',scope:'active production opportunities; staff only',coverageStartedAt:coverage.started_at,coverage:'Capture begins at installation; no pre-capture reconstruction. Missing occurrence timestamps are unavailable. Each stage counts distinct opportunities independently; these are occurrence counts, not cohort conversion rates.',stages,events:events.map(e=>({...e,firstTouch:e.touches?.[0]??null,influencedTouches:e.touches?.slice(1)??[],touches:undefined})),providerEffects:false};
  },{isolationLevel:'repeatable read'});res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
}
