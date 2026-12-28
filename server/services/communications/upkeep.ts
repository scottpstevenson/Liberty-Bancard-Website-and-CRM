import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {CommunicationError,CommunicationRecoveryStore} from './recovery-store';
const inputSchema=z.object({commandId:z.string().uuid(),receiptId:z.string().uuid(),expectedSourceVersion:z.number().int().positive(),dryRun:z.boolean()}).strict();
const iso=(value:Date|string|null)=>value?new Date(value).toISOString():null;
/** Worker-only deterministic upkeep. The existing ingestion owner supplies a
 * committed receipt, linked by its canonical projection. No text matching,
 * provider calls, stage decisions, suppression writes or arbitrary fields. */
export async function applyCommunicationUpkeep(pool:Pool,raw:unknown,existingTx?:PoolClient){
 const input=inputSchema.parse(raw),store=new CommunicationRecoveryStore(pool);
 const execute=async(tx:PoolClient)=>{
  // Use the same source-account lock as pause/recovery before target locks.
  const {rows:[scope]}=await tx.query(`SELECT r.source,r.account_id FROM crm_communication_receipts r WHERE r.id=$1`,[input.receiptId]);
  if(!scope)throw new CommunicationError(404,'RECEIPT_UNAVAILABLE');
  const {rows:[account]}=await tx.query(`SELECT a.version,a.state FROM crm_communication_accounts a
    WHERE a.source=$1 AND a.account_id=$2 FOR SHARE OF a`,[scope.source,scope.account_id]);
  const {rows:[policy]}=await tx.query(`SELECT enabled FROM crm_communication_upkeep_policy WHERE source=$1 AND account_id=$2 AND field='last_contacted_at' FOR SHARE`,[scope.source,scope.account_id]);
  if(!policy?.enabled || account?.state!=='active')return {status:'paused',providerEffects:0};
  if(account.version!==input.expectedSourceVersion)throw new CommunicationError(409,'SOURCE_VERSION_CONFLICT');
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[`upkeep:${input.commandId}`]);
  const {rows:[prior]}=await tx.query(`SELECT * FROM crm_communication_upkeep_receipts WHERE command_id=$1`,[input.commandId]);
  if(prior){if(prior.receipt_id!==input.receiptId || prior.source_version!==input.expectedSourceVersion)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');return {status:prior.state,replayed:true,providerEffects:0};}
  if(scope.source==='gmail' && (await tx.query(`SELECT 1 FROM crm_communication_audit
    WHERE action='gmail_evidence_retained' AND source='gmail' AND account_id=$1 AND command_id=$2`,[scope.account_id,input.receiptId])).rowCount)
    return {status:'unchanged',reason:'EVIDENCE_ONLY',providerEffects:0};
  const {rows:[fact]}=await tx.query(`SELECT e.contact_id,r.occurred_at,r.kind,r.direction,e.direction AS canonical_direction,e.channel,e.status,e.metadata->>'source' AS origin
    FROM crm_communication_receipts r JOIN crm_communication_identity_links l ON l.observation_id=r.id
    JOIN communication_events e ON e.id=l.canonical_event_id WHERE r.id=$1`,[input.receiptId]);
  if(!fact || fact.direction!==fact.canonical_direction || fact.kind!=='message' || !['email','sms','chat','call','voicemail','portal','rvm'].includes(fact.channel))
    return {status:'review',reason:'CANONICAL_CUSTOMER_MESSAGE_REQUIRED',providerEffects:0};
  // A completed HighLevel call can be voicemail, not verified contact.
  if(fact.channel==='call' && fact.origin==='meta_lead_history')
    return {status:'review',reason:'CALL_ATTEMPT_ONLY',providerEffects:0};
  if(fact.direction==='outbound' && !['sent','accepted','delivered'].includes(fact.status))
    return {status:'review',reason:'ACCEPTANCE_NOT_OBSERVED',providerEffects:0};
  const {rows:[contact]}=await tx.query(`SELECT id,last_contacted_at AT TIME ZONE 'UTC' AS last_contacted_at,last_contact_channel,updated_at AT TIME ZONE 'UTC' AS updated_at,xmin::text AS row_version FROM contacts
    WHERE id=$1 AND archived_at IS NULL AND record_class='production' FOR UPDATE`,[fact.contact_id]);
  if(!contact)throw new CommunicationError(404,'CONTACT_UNAVAILABLE');
  const at=new Date(fact.occurred_at);
  if(contact.last_contacted_at && new Date(contact.last_contacted_at)>=at){
   if(!input.dryRun && new Date(contact.last_contacted_at)>at)await tx.query(`INSERT INTO crm_communication_reviews
    (source,account_id,kind,record_key,reason,expected_version,details) VALUES($1,$2,'field_conflict',$3,'REMOTE_TOUCH_OLDER_THAN_LOCAL',$4,$5)
    ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO UPDATE SET details=excluded.details,expected_version=excluded.expected_version,version=crm_communication_reviews.version+1
    WHERE crm_communication_reviews.details IS DISTINCT FROM excluded.details`,[scope.source,scope.account_id,`contact:${contact.id}:last_contacted_at`,account.version,
      {receiptId:input.receiptId,field:'last_contacted_at',contactVersion:contact.row_version,incoming:at.toISOString(),current:new Date(contact.last_contacted_at).toISOString()}]);
   return {status:'no_change',reason:'NEWER_LOCAL_TOUCH_PRESERVED',providerEffects:0};
  }
  const before={lastContactedAt:iso(contact.last_contacted_at),lastContactChannel:contact.last_contact_channel,updatedAt:iso(contact.updated_at)};
  const after={lastContactedAt:at.toISOString(),lastContactChannel:fact.channel};
  if(input.dryRun)return {status:'preview',contactId:contact.id,before,after,providerEffects:0};
  const {rows:[updated]}=await tx.query(`UPDATE contacts SET last_contacted_at=($2::timestamptz AT TIME ZONE 'UTC'),last_contact_channel=$3,updated_at=(clock_timestamp() AT TIME ZONE 'UTC') WHERE id=$1 RETURNING updated_at AT TIME ZONE 'UTC' AS updated_at,updated_at::text AS version_token,xmin::text AS row_version`,[contact.id,at,fact.channel]);
  const storedAfter={...after,updatedAt:iso(updated.updated_at),versionToken:updated.version_token,rowVersion:updated.row_version};
  const actorId=`ingestion:${scope.source}`;
  await tx.query(`INSERT INTO crm_communication_upkeep_receipts(command_id,receipt_id,contact_id,before_state,after_state,source_version,state,actor_id)
    VALUES($1,$2,$3,$4,$5,$6,'applied',$7)`,[input.commandId,input.receiptId,contact.id,before,storedAfter,input.expectedSourceVersion,actorId]);
  await tx.query(`INSERT INTO crm_communication_audit(actor_id,command_id,action,source,account_id,before_state,after_state)
    VALUES($1,$2,'derived_last_touch',$3,$4,$5,$6)`,[actorId,input.commandId,scope.source,scope.account_id,before,storedAfter]);
  return {status:'applied',contactId:contact.id,before,after:storedAfter,providerEffects:0};
 };
 return existingTx?execute(existingTx):store.transaction(execute);
}
/** Worker rollback must name the exact original intent. Any intervening target
 * mutation blocks undo, including a newer local contact touch. */
export async function undoCommunicationUpkeep(pool:Pool,commandId:string){
 z.string().uuid().parse(commandId);
 return new CommunicationRecoveryStore(pool).transaction(async tx=>{
  const {rows:[receipt]}=await tx.query(`SELECT * FROM crm_communication_upkeep_receipts WHERE command_id=$1 FOR UPDATE`,[commandId]);
  if(!receipt)throw new CommunicationError(404,'UPKEEP_RECEIPT_UNAVAILABLE');
  if(receipt.state==='undone')return {status:'undone',replayed:true,providerEffects:0};
  const {rows:[contact]}=await tx.query(`SELECT last_contacted_at AT TIME ZONE 'UTC' AS last_contacted_at,last_contact_channel,updated_at,updated_at::text AS version_token,xmin::text AS row_version FROM contacts WHERE id=$1 FOR UPDATE`,[receipt.contact_id]);
  if(!contact || contact.version_token!==receipt.after_state.versionToken || contact.row_version!==receipt.after_state.rowVersion || iso(contact.last_contacted_at)!==receipt.after_state.lastContactedAt || contact.last_contact_channel!==receipt.after_state.lastContactChannel)
    throw new CommunicationError(409,'UPKEEP_TARGET_CHANGED');
  await tx.query(`UPDATE contacts SET last_contacted_at=($2::timestamptz AT TIME ZONE 'UTC'),last_contact_channel=$3,updated_at=(clock_timestamp() AT TIME ZONE 'UTC') WHERE id=$1`,[receipt.contact_id,receipt.before_state.lastContactedAt,receipt.before_state.lastContactChannel]);
  await tx.query(`UPDATE crm_communication_upkeep_receipts SET state='undone',undone_at=now() WHERE command_id=$1`,[commandId]);
  const {rows:[source]}=await tx.query(`SELECT source,account_id FROM crm_communication_receipts WHERE id=$1`,[receipt.receipt_id]);
  await tx.query(`INSERT INTO crm_communication_audit(actor_id,command_id,action,source,account_id,before_state,after_state)
    VALUES($1,$2,'undo_derived_last_touch',$3,$4,$5,$6)`,[receipt.actor_id,commandId,source.source,source.account_id,receipt.after_state,receipt.before_state]);
  return {status:'undone',replayed:false,providerEffects:0};
 });
}
