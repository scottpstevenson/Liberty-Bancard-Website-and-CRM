import type {Pool} from 'pg';
import {z} from 'zod';
import {CommunicationError,CommunicationRecoveryStore,type RecoveryActor} from './recovery-store';
const inputSchema=z.object({commandId:z.string().uuid(),source:z.enum(['gmail','sales','ghl','site_chat','form','call']),accountId:z.string().min(1).max(254),
 expectedVersion:z.number().int().positive(),reviewId:z.string().uuid(),expectedReviewVersion:z.number().int().positive(),
 operation:z.enum(['prepare_task','keep_local','reapply_source']),reason:z.string().trim().min(3).max(500)}).strict();
/** Actual task owner and reviewed derived-field commands; no provider adapters. */
export async function commandCommunicationReview(pool:Pool,actor:RecoveryActor,raw:unknown){
 const input=inputSchema.parse(raw);
 return new CommunicationRecoveryStore(pool).authorizedCommand(actor,input,async tx=>{
  const {rows:[review]}=await tx.query(`SELECT * FROM crm_communication_reviews WHERE id=$1 AND source=$2 AND account_id=$3 FOR UPDATE`,[input.reviewId,input.source,input.accountId]);
  if(!review || review.state!=='open' || review.version!==input.expectedReviewVersion)throw new CommunicationError(409,'REVIEW_CHANGED');
  const receiptId=z.string().uuid().safeParse(review.details?.receiptId);
  if(!receiptId.success)throw new CommunicationError(409,'REVIEW_RECEIPT_REQUIRED');
  const {rows:[fact]}=await tx.query(`SELECT e.contact_id,e.channel,e.direction,r.occurred_at,r.kind
   FROM crm_communication_receipts r JOIN crm_communication_identity_links l ON l.observation_id=r.id
   JOIN communication_events e ON e.id=l.canonical_event_id
   WHERE r.id=$1 AND r.source=$2 AND r.account_id=$3`,[receiptId.data,input.source,input.accountId]);
  if(!fact?.contact_id)throw new CommunicationError(409,'LINKED_CONTACT_REQUIRED');
  const {rows:[contact]}=await tx.query(`SELECT id,last_contacted_at AT TIME ZONE 'UTC' AS last_contacted_at,
   last_contact_channel,xmin::text AS row_version FROM contacts WHERE id=$1 AND archived_at IS NULL AND record_class='production' FOR UPDATE`,[fact.contact_id]);
  if(!contact)throw new CommunicationError(404,'CONTACT_UNAVAILABLE');
  if(input.operation==='prepare_task'){
   const {storage}=await import('../../storage');
   const {drizzle}=await import('drizzle-orm/node-postgres');
   const task=await storage.createAuthorityTask({contactId:contact.id,title:'Review communication source evidence',
    description:'Review the authorized communication recovery worklist. No outreach is authorized by this task.',
    status:'pending',priority:'normal',source:'communication_review',automationKey:`communication-review:${review.id}`},
    {producer:'communication_review',actorId:actor.id,commandKey:`communication-review:${review.id}`,issueKey:review.id,
     context:{reviewId:review.id,receiptId:receiptId.data,providerEffects:0}},drizzle(tx) as never);
   await tx.query(`UPDATE crm_communication_reviews SET details=details||jsonb_build_object('taskId',$2::int),version=version+1 WHERE id=$1`,[review.id,task.id]);
   return {taskId:task.id,reviewId:review.id,version:review.version+1,providerEffects:0};
  }
  if(review.kind!=='field_conflict' || review.details?.field!=='last_contacted_at' || review.details?.contactVersion!==contact.row_version)
   throw new CommunicationError(409,'FIELD_CONFLICT_TARGET_CHANGED');
  const before={lastContactedAt:contact.last_contacted_at?new Date(contact.last_contacted_at).toISOString():null,lastContactChannel:contact.last_contact_channel};
  let after=before;
  if(input.operation==='reapply_source'){
   if(fact.kind!=='message' || new Date(fact.occurred_at)<new Date(contact.last_contacted_at??0))throw new CommunicationError(409,'NEWER_LOCAL_TOUCH_PRESERVED');
   await tx.query(`UPDATE contacts SET last_contacted_at=($2::timestamptz AT TIME ZONE 'UTC'),last_contact_channel=$3,updated_at=(clock_timestamp() AT TIME ZONE 'UTC') WHERE id=$1`,[contact.id,fact.occurred_at,fact.channel]);
   after={lastContactedAt:new Date(fact.occurred_at).toISOString(),lastContactChannel:fact.channel};
  }
  const resolution={operation:input.operation,actorId:actor.id,reason:input.reason,before,after,commandId:input.commandId};
  await tx.query(`UPDATE crm_communication_reviews SET state='resolved',resolution=$2,resolved_at=now(),version=version+1 WHERE id=$1`,[review.id,resolution]);
  return {reviewId:review.id,version:review.version+1,resolution,providerEffects:0};
 });
}
