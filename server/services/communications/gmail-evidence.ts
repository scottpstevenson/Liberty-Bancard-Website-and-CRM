import type {Pool} from "pg";
import {SCOTT_GMAIL_ADDRESS as account} from "@shared/scott-gmail";
import {mailboxFingerprint} from "../gmail-mailbox-reader";

// 0453 emits a local projection job even for website-lifecycle evidence which
// intentionally has no contact event. Preserve that evidence and its original
// disposition. The projection for those observations is an audit entry only.
// Human replies, suppression decisions, repairs and linked mail stay with their owners.
export async function projectMailboxEvidence(pool:Pool,apply=false,limit=100,requireUpkeepOff=false) {
  if(!Number.isSafeInteger(limit)||limit<1||limit>(apply?200:2500))throw Error("EVIDENCE_LIMIT");
  const tx=await pool.connect();
  try{
    await tx.query(apply?"BEGIN":"BEGIN READ ONLY");
    await tx.query("SET LOCAL lock_timeout='2s'");
    // The pre-release operator must also exclude legacy last-contact workers.
    if(requireUpkeepOff){
      if(apply)await tx.query("LOCK TABLE crm_communication_upkeep_policy IN SHARE MODE NOWAIT");
      if((await tx.query("SELECT 1 FROM crm_communication_upkeep_policy WHERE source='gmail' AND account_id=$1 AND enabled",[account])).rowCount)
        throw Error("GMAIL_UPKEEP_ENABLED");
    }
    const {rows:owners}=await tx.query(`SELECT a.version,s.last_success_at
      FROM crm_communication_accounts a
      JOIN gmail_mailbox_reader_state s ON s.account_email=a.account_id
      JOIN users u ON lower(u.email)=a.account_id AND u.role='admin' AND u.account_state='active'
      JOIN system_settings cfg ON cfg.key='gmail_oauth_email' AND lower(cfg.value #>> '{}')=a.account_id
      WHERE a.source='gmail' AND a.account_id=$1 AND a.state='active' AND a.direction IN ('read','bidirectional')
        AND (a.owner_user_id IS NULL OR a.owner_user_id=u.id)
        AND NOT EXISTS(SELECT FROM users other WHERE other.id<>u.id AND lower(other.email)=$1
          AND other.role='admin' AND other.account_state='active')
        AND s.state='active' AND s.account_fingerprint=$2 AND s.phase7_history_complete AND s.last_error IS NULL
        AND s.history_cursor=a.cursor AND a.last_error IS NULL AND s.last_success_at IS NOT NULL
        AND s.lease_token IS NULL
      ${apply?"FOR SHARE OF s,a,u,cfg":""}`,[account,mailboxFingerprint(account)]);
    if(owners.length!==1){
      await tx.query("ROLLBACK");
      return {ready:false,eligible:0,processed:0,hasMore:false};
    }
    const {rows}=await tx.query(`SELECT o.receipt_id,w.id AS evidence_id,w.state,w.reason
      FROM crm_communication_receipts r
      JOIN crm_communication_outbox o ON o.receipt_id=r.id
      JOIN website_inbound_evidence w ON w.account_email=r.account_id
        AND r.provider_event_id='gmail-evidence:'||w.id::text AND r.provider_message_id=w.provider_message_id
        AND r.native_thread_id IS NOT DISTINCT FROM w.thread_id AND r.occurred_at=coalesce(w.received_at,w.created_at)
      WHERE r.source='gmail' AND r.account_id=$1 AND r.direction='inbound' AND r.received_at<=$2
        AND w.send_receipt_id IS NULL AND w.contact_id IS NULL
        AND ((w.kind='auto_reply' AND w.reason='AUTO_REPLY_EVIDENCE_ONLY' AND w.state='applied' AND r.kind='message')
          OR (w.kind='other' AND w.reason='NO_CORRELATION' AND w.state='unapplied' AND r.kind='message')
          OR (w.kind='bounce' AND w.reason IN ('NO_MATCHING_ADMISSION','BOUNCE_RECIPIENT_UNKNOWN') AND w.state='unapplied' AND r.kind='delivery'))
        AND o.state='pending' AND o.attempts=0 AND o.last_error IS NULL AND o.applied_at IS NULL AND o.next_attempt_at<=now()
        AND r.payload_hash=md5(r.payload::text) AND r.payload=jsonb_build_object(
          'source',r.source,'accountId',r.account_id,'providerEventId',r.provider_event_id,
          'providerMessageId',r.provider_message_id,'nativeThreadId',r.native_thread_id,
          'occurredAt',to_char(r.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'direction',r.direction,'kind',r.kind,'participants','[]'::jsonb)
        AND NOT EXISTS(SELECT FROM crm_communication_identity_links l WHERE l.observation_id=r.id)
        AND NOT EXISTS(SELECT FROM crm_communication_receipts c WHERE c.source=r.source AND c.account_id=r.account_id
          AND c.provider_message_id=r.provider_message_id AND c.payload ? 'canonicalEventId')
        AND NOT EXISTS(SELECT FROM crm_communication_native_links n WHERE n.observation_id=r.id)
        AND NOT EXISTS(SELECT FROM communication_events e WHERE e.provider='gmail' AND
          (e.metadata#>>'{websiteLifecycle,evidenceId}'=w.id::text OR
           r.provider_message_id IN (e.external_message_id,e.ghl_message_id,e.metadata#>>'{sfp,salesMessageId}',e.metadata->>'providerMessageId',e.metadata->>'nativeMessageId')
            OR e.metadata->'metaAliases' ? r.provider_message_id))
        AND NOT EXISTS(SELECT FROM crm_communication_receipts c WHERE c.source=r.source AND c.account_id=r.account_id
          AND c.provider_message_id=r.provider_message_id AND c.id<>r.id
          AND NOT (c.provider_event_id='contact-history:v1:'||r.provider_message_id AND c.direction='inbound'
            AND coalesce(c.payload->>'historyVersion','')='1' AND c.kind='message' AND NOT EXISTS
              (SELECT FROM crm_communication_outbox other WHERE other.receipt_id=c.id)))
        AND NOT EXISTS(SELECT FROM crm_communication_audit a WHERE a.action='gmail_evidence_retained'
          AND a.source=r.source AND a.account_id=r.account_id AND a.command_id=r.id::text)
        AND NOT EXISTS(SELECT FROM crm_communication_reviews v WHERE v.source=r.source AND v.account_id=r.account_id
          AND v.state='open' AND (v.record_key IN (r.id::text,r.provider_event_id,r.provider_message_id,'metadata-missing:'||r.provider_message_id,'upkeep:'||r.id::text) OR v.details->>'receiptId'=r.id::text OR v.details->>'nativeMessageId'=r.provider_message_id))
      ORDER BY o.receipt_id LIMIT $3 ${apply?"FOR UPDATE OF o,r SKIP LOCKED FOR SHARE OF w":""}`,
      [account,owners[0].last_success_at,limit+1]);
    const selected=rows.slice(0,limit);
    if(apply && selected.length){
      const written=await tx.query(`WITH audit AS (
        INSERT INTO crm_communication_audit(actor_id,command_id,action,source,account_id,after_state)
        SELECT 'gmail-evidence-worker',x.receipt_id::text,'gmail_evidence_retained','gmail',$1,
          jsonb_build_object('evidenceId',x.evidence_id,'nativeState',x.state,'reason',x.reason,'accountVersion',$3::int)
        FROM jsonb_to_recordset($2::jsonb) AS x(receipt_id uuid,evidence_id int,state text,reason text)
        RETURNING command_id)
        UPDATE crm_communication_outbox o SET state='applied',applied_at=now()
        FROM audit WHERE o.receipt_id=audit.command_id::uuid AND o.state='pending'`,
        [account,JSON.stringify(selected),owners[0].version]);
      if(written.rowCount!==selected.length)throw Error("EVIDENCE_COUNT_MISMATCH");
    }
    await tx.query(apply?"COMMIT":"ROLLBACK");
    return {ready:true,eligible:selected.length,processed:apply?selected.length:0,hasMore:rows.length>limit};
  }catch(error){
    await tx.query("ROLLBACK");throw error;
  }finally{tx.release();}
}
