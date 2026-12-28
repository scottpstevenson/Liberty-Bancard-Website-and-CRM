import {backfillStoredInbox} from './stored-inbox-sync';
import {refreshNativeReceiptHealth} from './receipt-health';
import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {applyCommunicationUpkeep} from './upkeep';
import {CommunicationError} from './recovery-store';
export function upkeepCommandId(receiptId:string,sourceVersion:number){
 const h=createHash('sha256').update(JSON.stringify(['local-upkeep-v1',receiptId,sourceVersion])).digest('hex');
 return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
}
/** Older messages load in short batches so one tick never holds the worker for long. */
const HISTORY_BUDGET_MS=8_000;
/** Routine local-only caller. Reads already-committed projections, never polls a provider or guesses an identity.
 * Selection, account activity and field policy are independent gates; the command rechecks them inside its transaction. */
export async function runCommunicationUpkeepTick(pool:Pool,limit=50){
 if(!Number.isSafeInteger(limit)||limit<1||limit>200)throw new Error('UPKEEP_BATCH_INVALID');
 await refreshNativeReceiptHealth(pool,limit);
 const history=await backfillStoredInbox(pool,limit,HISTORY_BUDGET_MS);
 const {rows}=await pool.query(`SELECT r.id,r.source,r.account_id,a.version FROM crm_communication_receipts r
  JOIN crm_communication_outbox o ON o.receipt_id=r.id AND o.state='applied'
  JOIN crm_communication_accounts a ON a.source=r.source AND a.account_id=r.account_id AND a.state='active'
  JOIN crm_communication_upkeep_policy p ON p.source=a.source AND p.account_id=a.account_id AND p.enabled AND p.field='last_contacted_at'
  LEFT JOIN crm_communication_identity_links l ON l.observation_id=r.id
  LEFT JOIN communication_events e ON e.id=l.canonical_event_id LEFT JOIN contacts c ON c.id=e.contact_id
  WHERE r.kind='message'
   AND NOT (r.source='gmail' AND r.provider_event_id LIKE 'gmail-evidence:%'
     AND EXISTS(SELECT 1 FROM crm_communication_audit retained WHERE retained.action='gmail_evidence_retained'
       AND retained.source=r.source AND retained.account_id=r.account_id AND retained.command_id=r.id::text))
   AND (e.channel='call' AND e.metadata->>'source'='meta_lead_history') IS NOT TRUE
   AND NOT EXISTS(SELECT 1 FROM crm_communication_upkeep_receipts u WHERE u.receipt_id=r.id)
   AND NOT EXISTS(SELECT 1 FROM crm_communication_reviews v WHERE v.source=r.source AND v.account_id=r.account_id
    AND v.kind='field_conflict' AND v.record_key='upkeep:'||r.id::text AND v.state='open')
   AND (c.id IS NULL OR (c.archived_at IS NULL AND c.record_class='production'
     AND (c.last_contacted_at IS NULL OR r.occurred_at>(c.last_contacted_at AT TIME ZONE 'UTC'))))
  ORDER BY r.occurred_at,r.id LIMIT $1`,[limit]);
 const result={examined:rows.length,applied:0,replayed:0,unchanged:0,paused:0,review:0,historyCopied:history.observed,historyComplete:history.complete,providerEffects:0};
 for(const row of rows){
  let decision:Awaited<ReturnType<typeof applyCommunicationUpkeep>>;
  try{decision=await applyCommunicationUpkeep(pool,{commandId:upkeepCommandId(row.id,row.version),receiptId:row.id,expectedSourceVersion:row.version,dryRun:false});}
  catch(error){if(error instanceof CommunicationError&&error.status===409){result.paused++;continue;}
   if(error instanceof CommunicationError&&error.status===404)decision={status:'review',reason:'CANONICAL_CONTACT_UNAVAILABLE',providerEffects:0};else throw error;}
  if(decision.status==='review'){
   await pool.query(`INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
    VALUES($1,$2,'field_conflict',$3,$4,$5,$6) ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING`,
    [row.source,row.account_id,'upkeep:'+row.id,decision.reason,row.version,{receiptId:row.id,field:'last_contacted_at',actor:'local-upkeep-worker'}]);result.review++;
  }else if(decision.status==='paused')result.paused++;
  else if(decision.status==='applied'){if('replayed' in decision&&decision.replayed)result.replayed++;else result.applied++;}
  else result.unchanged++;
 }
 return result;
}
