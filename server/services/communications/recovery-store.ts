import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {identityCandidates,nativeMessageKey,type Source,type SourceHealth} from './contracts';
const stable=(value:unknown):unknown=>Array.isArray(value)?value.map(stable):value && typeof value==='object' ?
  Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,stable(v)])):value;
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export class CommunicationError extends Error {
  constructor(public status:number,public code:string){super(code);}
}
const observation=z.object({
  source:z.enum(['gmail','sales','ghl','site_chat','form','call']),accountId:z.string().trim().min(1).max(254),
  providerEventId:z.string().min(1).max(512),providerMessageId:z.string().min(1).max(512),
  nativeThreadId:z.string().min(1).max(512).nullable(),occurredAt:z.string().datetime({offset:true}),
  direction:z.enum(['inbound','outbound']),kind:z.enum(['message','form_activity','internal_note','delivery']),
  participants:z.array(z.string().max(254)).max(100),canonicalEventId:z.number().int().positive().optional(),nativeTable:z.enum(['live_chat_messages','inbound_requests']).optional(),nativeId:z.string().min(1).max(200).optional(),rfcMessageId:z.string().max(998).nullable().optional(),
  intentId:z.string().max(200).nullable().optional(),delivery:z.enum(['accepted','delivered','failed','bounced','replied','uncertain']).optional(),
}).strict();
export type RecoveryActor={id:string;authEpoch:number;accountVersion?:number};
export const recoveryCommand=z.object({
  commandId:z.string().uuid(),source:z.enum(['gmail','sales','ghl','site_chat','form','call']),
  accountId:z.string().min(1).max(254),expectedVersion:z.number().int().positive(),
  operation:z.enum(['pause','resume_local_projection','retry_projection','archive_review','restore_review']),
  targetId:z.string().uuid().optional(),targetVersion:z.number().int().positive().optional(),reason:z.string().trim().min(3).max(500),
}).strict();
/** Explicit dependency: callers provide a database pool; this module imports no
 * providers, dispatch engine or environment-dependent runtime. */
export class CommunicationRecoveryStore {
  constructor(private pool:Pool){}
  async transaction<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
    const tx=await this.pool.connect();
    try{await tx.query('BEGIN');const result=await fn(tx);await tx.query('COMMIT');return result;}
    catch(error){await tx.query('ROLLBACK');throw error;}finally{tx.release();}
  }
  private async actor(tx:PoolClient,actor:RecoveryActor){
    const {rows:[user]}=await tx.query(`SELECT id,email,role,auth_epoch,account_version,account_state FROM users WHERE id=$1 FOR SHARE`,[actor.id]);
    // Native Sales and Scott Gmail currently belong to admins; do not widen via health metadata.
    if(!user || user.role!=='admin' || user.account_state!=='active' || user.auth_epoch!==actor.authEpoch ||
      user.account_version!==actor.accountVersion) throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
    return user;
  }
  private async account(tx:PoolClient,user:{id:string;email:string|null},source:Source,accountId:string,write=false){
    const {rows:[account]}=await tx.query(`SELECT * FROM crm_communication_accounts WHERE source=$1 AND account_id=$2 ${write?'FOR UPDATE':'FOR SHARE'}`,[source,accountId]);
    if(!account || (source==='gmail' && account.owner_user_id!==user.id &&
      (!user.email || accountId.toLowerCase()!==user.email.toLowerCase()))) throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
    return account;
  }
  async health(actor:RecoveryActor):Promise<SourceHealth[]>{
    return this.transaction(async tx=>{
      const user=await this.actor(tx,actor);
      const {rows}=await tx.query(`SELECT a.*,o.pending,o.oldest_pending,o.failed,o.dead_letters,COALESCE(r.repairs,0)::int AS repairs
        FROM crm_communication_accounts a LEFT JOIN LATERAL (
         SELECT count(*) FILTER(WHERE o.state='pending')::int AS pending,min(r.received_at) FILTER(WHERE o.state='pending') AS oldest_pending,count(*) FILTER(WHERE o.state='failed')::int AS failed,
           count(*) FILTER(WHERE o.state='dead_letter')::int AS dead_letters
         FROM crm_communication_outbox o JOIN crm_communication_receipts r ON r.id=o.receipt_id
         WHERE r.source=a.source AND r.account_id=a.account_id) o ON true
        LEFT JOIN LATERAL(SELECT count(*)::int AS repairs FROM crm_communication_reviews r
         WHERE r.source=a.source AND r.account_id=a.account_id AND r.state='open') r ON true WHERE (a.source<>'gmail' OR a.owner_user_id=$2 OR lower(a.account_id)=lower($1)) ORDER BY a.source,a.account_id`,[user.email??'',user.id]);
      const iso=(value:Date|null)=>value ? new Date(value).toISOString() : null;
      return rows.map(row=>({source:row.source,accountId:row.account_id,direction:row.direction,permissions:row.permissions,
        state:row.state,cursorPresent:!!row.cursor,cursorExpiresAt:iso(row.cursor_expires_at),lastReadAt:iso(row.last_read_at),
        lastWriteAt:iso(row.last_write_at),lastError:row.last_error,pending:row.pending,oldestPendingAt:iso(row.oldest_pending),failed:row.failed,
        deadLetters:row.dead_letters,excluded:row.excluded,repairs:row.repairs,version:row.version}));
    });
  }
  async reviews(actor:RecoveryActor,source:Source,accountId:string){
    return this.transaction(async tx=>{
      const user=await this.actor(tx,actor);
      await this.account(tx,user,source,accountId);
      return (await tx.query(`SELECT id,kind,record_key,reason,expected_version,state,owner_id,version,created_at,details,resolution
        FROM crm_communication_reviews WHERE source=$1 AND account_id=$2 AND state IN ('open','archived')
        ORDER BY created_at,id LIMIT 100`,[source,accountId])).rows;
    });
  }
  async projectionPreview(actor:RecoveryActor,source:Source,accountId:string){
    return this.transaction(async tx=>{
      const user=await this.actor(tx,actor);await this.account(tx,user,source,accountId);
      return (await tx.query(`SELECT r.id,r.provider_event_id,r.provider_message_id,r.native_thread_id,r.kind,
        r.occurred_at,o.state,o.attempts,o.last_error,o.applied_at
        FROM crm_communication_receipts r JOIN crm_communication_outbox o ON o.receipt_id=r.id
        WHERE r.source=$1 AND r.account_id=$2 ORDER BY r.received_at DESC,r.id DESC LIMIT 100`,[source,accountId])).rows;
    });
  }
  /** Trusted provider adapters call only AFTER verifying authenticity. Acknowledge
   * only after this transaction commits. Same-event/different-payload is a conflict. */
  async ingest(raw:unknown,verification:{verified:boolean}){
    if(verification.verified!==true)throw new CommunicationError(401,'UNVERIFIED_RECEIPT');
    const event=observation.parse(raw),digest=hash(event);
    return this.transaction(async tx=>{
      const {rows:[account]}=await tx.query(`SELECT state FROM crm_communication_accounts WHERE source=$1 AND account_id=$2 FOR SHARE`,[event.source,event.accountId]);
      if(!account)throw new CommunicationError(409,'SOURCE_ACCOUNT_UNKNOWN');
      const {rows:[row]}=await tx.query(`INSERT INTO crm_communication_receipts
        (source,account_id,provider_event_id,provider_message_id,native_thread_id,kind,direction,occurred_at,payload,payload_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(source,account_id,provider_event_id)
        DO UPDATE SET provider_event_id=EXCLUDED.provider_event_id RETURNING id,payload_hash`,
      [event.source,event.accountId,event.providerEventId,event.providerMessageId,event.nativeThreadId,event.kind,event.direction,event.occurredAt,event,digest]);
      if(row.payload_hash!==digest)throw new CommunicationError(409,'PROVIDER_EVENT_CONFLICT');
      await tx.query(`INSERT INTO crm_communication_outbox(receipt_id) VALUES($1) ON CONFLICT DO NOTHING`,[row.id]);
      if(event.kind==='message' && event.rfcMessageId){
        const {rows:others}=await tx.query(`SELECT payload FROM crm_communication_receipts
          WHERE id<>$1 AND kind='message' AND payload->>'rfcMessageId'=$2 ORDER BY received_at,id LIMIT 101`,[row.id,event.rfcMessageId]);
        const candidates=identityCandidates(event,others.map(other=>observation.parse(other.payload)));
        if(candidates.length)await tx.query(`INSERT INTO crm_communication_reviews
          (source,account_id,kind,record_key,reason,expected_version,details)
          VALUES($1,$2,'identity',$3,'CROSS_SOURCE_IDENTITY_REQUIRES_REVIEW',1,$4)
          ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING`,
          [event.source,event.accountId,nativeMessageKey(event),{receiptId:row.id,candidates,bounded:others.length>100}]);
      }
      if(event.delivery==='uncertain')await tx.query(`INSERT INTO crm_communication_reviews
        (source,account_id,kind,record_key,reason,expected_version,details)
        VALUES($1,$2,'uncertain_send',$3,'RECONCILE_PROVIDER_EVIDENCE_NO_BLIND_RETRY',1,$4)
        ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING`,
        [event.source,event.accountId,nativeMessageKey(event),{receiptId:row.id,intentId:event.intentId??null}]);
      return {receiptId:row.id,durable:true};
    });
  }
  /** Apply local effects and mark completion in ONE transaction. The adapter
   * must use tx for every effect and must never call a provider here. */
  private async projectInTx(tx:PoolClient,project:(tx:PoolClient,event:z.infer<typeof observation>,receiptId:string)=>Promise<void>,now:Date,scope?:{source:Source;accountId:string}){
      const {rows:[job]}=await tx.query(`SELECT o.receipt_id,r.payload FROM crm_communication_outbox o
        JOIN crm_communication_receipts r ON r.id=o.receipt_id
        JOIN crm_communication_accounts a ON a.source=r.source AND a.account_id=r.account_id
        WHERE o.state IN ('pending','failed') AND o.next_attempt_at<=$1 AND a.state='active' AND ($2::text IS NULL OR (r.source=$2 AND r.account_id=$3))
        ORDER BY o.next_attempt_at,o.receipt_id FOR UPDATE OF o SKIP LOCKED LIMIT 1`,[now,scope?.source??null,scope?.accountId??null]);
      if(!job)return {status:'idle' as const};
      await tx.query('SAVEPOINT local_effect');
      try{
        await project(tx,observation.parse(job.payload),job.receipt_id);
        await tx.query(`UPDATE crm_communication_outbox SET state='applied',applied_at=$2,last_error=NULL WHERE receipt_id=$1`,[job.receipt_id,now]);
        return {status:'applied' as const,receiptId:job.receipt_id};
      }catch{
        await tx.query('ROLLBACK TO SAVEPOINT local_effect');
        await tx.query(`UPDATE crm_communication_outbox SET attempts=attempts+1,state=CASE WHEN attempts+1>=5 THEN 'dead_letter' ELSE 'failed' END,
          last_error='LOCAL_PROJECTION_FAILED',next_attempt_at=$2::timestamptz+interval '1 minute'*power(2,LEAST(attempts,8)) WHERE receipt_id=$1`,[job.receipt_id,now]);
        return {status:'failed' as const,receiptId:job.receipt_id};
      }
  }
  private async nativeProjection(tx:PoolClient,event:z.infer<typeof observation>,id:string){
    const {rows:[result]}=await tx.query('SELECT crm_project_local_receipt($1) AS state',[id]);
    if(result.state==='linked'){
      const {rows:[account]}=await tx.query('SELECT version FROM crm_communication_accounts WHERE source=$1 AND account_id=$2',[event.source,event.accountId]);
      const {applyCommunicationUpkeep}=await import('./upkeep');
      await applyCommunicationUpkeep(this.pool,{commandId:id,receiptId:id,expectedSourceVersion:account.version,dryRun:false},tx);
    }
  }
  async projectOne(project:(tx:PoolClient,event:z.infer<typeof observation>,receiptId:string)=>Promise<void>=(tx,event,id)=>this.nativeProjection(tx,event,id),now=new Date()){
    return this.transaction(async tx=>{
      const {rows:[account]}=await tx.query(`SELECT a.source,a.account_id FROM crm_communication_accounts a WHERE a.state='active'
        AND EXISTS(SELECT 1 FROM crm_communication_receipts r JOIN crm_communication_outbox o ON o.receipt_id=r.id
          WHERE r.source=a.source AND r.account_id=a.account_id AND o.state IN ('pending','failed') AND o.next_attempt_at<=$1)
        ORDER BY a.source,a.account_id FOR SHARE OF a SKIP LOCKED LIMIT 1`,[now]);
      if(!account)return {status:'idle' as const};
      return this.projectInTx(tx,project,now,{source:account.source,accountId:account.account_id});
    });
  }
  async processLocal(actor:RecoveryActor,raw:unknown){
    const input=z.object({commandId:z.string().uuid(),source:z.enum(['gmail','sales','ghl','site_chat','form','call']),accountId:z.string().min(1).max(254),expectedVersion:z.number().int().positive(),limit:z.number().int().min(1).max(25)}).strict().parse(raw);
    return this.authorizedCommand(actor,input,async(tx)=>{
      const receipts=[];
      for(let i=0;i<input.limit;i++){
        const result=await this.projectInTx(tx,(client,event,id)=>this.nativeProjection(client,event,id),new Date(),input);
        if(result.status==='idle')break;receipts.push(result);
      }
      return {receipts,providerEffects:0};
    });
  }
  /** Shared local command fence for recovery, task and reviewed field owners. */
  async authorizedCommand<T extends Record<string,unknown>>(actor:RecoveryActor,input:{commandId:string;source:Source;accountId:string;expectedVersion:number},effect:(tx:PoolClient)=>Promise<T>):Promise<T&{replayed:boolean}>{
    const digest=hash(input);
    return this.transaction(async tx=>{
      const user=await this.actor(tx,actor);
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`communication-command:${actor.id}:${input.commandId}`]);
      const account=await this.account(tx,user,input.source,input.accountId);
      const {rows:[prior]}=await tx.query('SELECT payload_hash,result FROM crm_communication_commands WHERE actor_id=$1 AND command_id=$2',[actor.id,input.commandId]);
      if(prior){if(prior.payload_hash!==digest)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');return {...prior.result,replayed:true};}
      if(account.version!==input.expectedVersion)throw new CommunicationError(409,'SOURCE_VERSION_CONFLICT');
      const result=await effect(tx);
      await tx.query('INSERT INTO crm_communication_commands(actor_id,command_id,payload_hash,result) VALUES($1,$2,$3,$4)',[actor.id,input.commandId,digest,result]);
      await tx.query(`INSERT INTO crm_communication_audit(actor_id,command_id,action,source,account_id,after_state) VALUES($1,$2,'local_domain_command',$3,$4,$5)`,[actor.id,input.commandId,input.source,input.accountId,result]);
      return {...result,replayed:false};
    });
  }
  /** Cursor advances only after every receipt through that checkpoint applied.
   * CAS prevents an old batch moving a newer cursor backward. */
  async checkpoint(source:Source,accountId:string,expectedVersion:number,cursor:string,through:Date){
    return this.transaction(async tx=>{
      const {rows:[account]}=await tx.query(`SELECT version FROM crm_communication_accounts WHERE source=$1 AND account_id=$2 FOR UPDATE`,[source,accountId]);
      if(account?.version!==expectedVersion)throw new CommunicationError(409,'SOURCE_VERSION_CONFLICT');
      const {rows:[pending]}=await tx.query(`SELECT 1 FROM crm_communication_receipts r JOIN crm_communication_outbox o ON o.receipt_id=r.id
        WHERE r.source=$1 AND r.account_id=$2 AND r.received_at<=$3 AND o.state<>'applied' LIMIT 1`,[source,accountId,through]);
      if(pending)throw new CommunicationError(409,'CHECKPOINT_HAS_PENDING_EFFECTS');
      await tx.query(`UPDATE crm_communication_accounts SET cursor=$3,last_read_at=$4,last_error=NULL,version=version+1 WHERE source=$1 AND account_id=$2`,[source,accountId,cursor,through]);
      return {version:expectedVersion+1};
    });
  }
  async command(actor:RecoveryActor,raw:unknown){
    const input=recoveryCommand.parse(raw),digest=hash(input);
    return this.transaction(async tx=>{
      const user=await this.actor(tx,actor);
      await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[`communication-command:${actor.id}:${input.commandId}`]);
      const account=await this.account(tx,user,input.source,input.accountId,true);
      const {rows:[prior]}=await tx.query(`SELECT payload_hash,result FROM crm_communication_commands WHERE actor_id=$1 AND command_id=$2`,[actor.id,input.commandId]);
      if(prior){if(prior.payload_hash!==digest)throw new CommunicationError(409,'COMMAND_PAYLOAD_CONFLICT');return {...prior.result,replayed:true};}
      if(account.version!==input.expectedVersion)throw new CommunicationError(409,'SOURCE_VERSION_CONFLICT');
      if(input.operation==='pause' || input.operation==='resume_local_projection'){
        // This flag controls this LOCAL outbox only. Never opens provider readers.
        await tx.query(`UPDATE crm_communication_accounts SET state=$3,version=version+1 WHERE source=$1 AND account_id=$2`,[input.source,input.accountId,input.operation==='pause'?'paused':'active']);
      }else if(input.operation==='retry_projection'){
        if(!input.targetId)throw new CommunicationError(422,'TARGET_REQUIRED');
        const result=await tx.query(`UPDATE crm_communication_outbox o SET state='pending',attempts=0,next_attempt_at=now(),last_error=NULL FROM crm_communication_receipts r
          WHERE o.receipt_id=r.id AND r.id=$3 AND r.source=$1 AND r.account_id=$2 AND o.state IN ('failed','dead_letter') RETURNING o.receipt_id`,[input.source,input.accountId,input.targetId]);
        if(!result.rowCount)throw new CommunicationError(409,'LOCAL_RETRY_UNAVAILABLE');
      }else{
        if(!input.targetId || !input.targetVersion)throw new CommunicationError(422,'TARGET_VERSION_REQUIRED');
        const result=await tx.query(`UPDATE crm_communication_reviews SET state=$4,version=version+1 WHERE id=$3 AND source=$1 AND account_id=$2 AND state=$5 AND version=$6 RETURNING id`,
          [input.source,input.accountId,input.targetId,input.operation==='archive_review'?'archived':'open',input.operation==='archive_review'?'open':'archived',input.targetVersion]);
        if(!result.rowCount)throw new CommunicationError(409,'REVIEW_CHANGED');
      }
      if(!['pause','resume_local_projection'].includes(input.operation)) await tx.query(`UPDATE crm_communication_accounts SET version=version+1 WHERE source=$1 AND account_id=$2`,[input.source,input.accountId]);
      const result={ok:true,replayed:false,version:input.expectedVersion+1,providerEffects:0,operation:input.operation};
      // No raw cursor, credentials, bodies or addresses in audit snapshots.
      await tx.query(`INSERT INTO crm_communication_audit(actor_id,command_id,action,source,account_id,before_state,after_state) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [actor.id,input.commandId,input.operation,input.source,input.accountId,{state:account.state,version:account.version},{...result,reason:input.reason,targetId:input.targetId}]);
      await tx.query(`INSERT INTO crm_communication_commands(actor_id,command_id,payload_hash,result) VALUES($1,$2,$3,$4)`,[actor.id,input.commandId,digest,result]);
      return result;
    });
  }
}
