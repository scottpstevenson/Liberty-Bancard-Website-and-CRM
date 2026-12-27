import {pool} from '../../db';
import {drizzle} from 'drizzle-orm/node-postgres';
import {recordOutboundSendInTx} from '../communication-events';
/** Native reader only, not an HTTP approval: consume a durably captured outbound
 * Sent observation whose stable RFC ID matches one claimed canonical attempt.
 * IDs use the sending domain; older attempts used libertybancard.com.
 * Records provider acceptance, not inbox delivery, and leaves the uncertain
 * journey held for the existing explicit hold-resolution authority. */
export async function reconcileCanonicalSentEvidence(receiptId:string){
 const tx=await pool.connect();
 try{
  await tx.query('BEGIN');
  const {rows:[r]}=await tx.query(`SELECT * FROM crm_communication_receipts WHERE id=$1 AND source='sales' AND direction='outbound' AND kind='delivery' AND payload->>'delivery'='accepted' FOR SHARE`,[receiptId]);
  if(!r){await tx.query('ROLLBACK');return {state:'not_applicable' as const};}
  const rfc=r.payload.rfcMessageId;
  if(typeof rfc!=='string'){await tx.query('ROLLBACK');return {state:'unmatched' as const};}
  const {rows:matches}=await tx.query(`SELECT l.* FROM outbound_send_log l
   JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id AND e.contact_id=l.contact_id
   WHERE l.channel='email_smtp' AND lower(l.from_address)=lower($1) AND e.metadata ? 'canonicalRelease'
    AND l.status IN ('dispatching','sent','delivered','bounced','complained')
    AND $2 IN (SELECT '<lbw.'||substr(encode(sha256(convert_to('rfc-message-id:'||l.idempotency_key,'UTF8')),'hex'),1,32)||'@'||domain||'>'
     FROM unnest(ARRAY[lower(split_part(l.from_address,'@',2)),'libertybancard.com']) domain)
   FOR UPDATE OF l`,[r.account_id,rfc]);
  if(matches.length!==1){await tx.query('ROLLBACK');return {state:'unmatched' as const};}
  const l=matches[0];
  if(l.provider_message_id&&l.provider_message_id!==rfc)throw Error('CANONICAL_SENT_PROVIDER_ID_CONFLICT');
  await tx.query(`UPDATE outbound_send_log SET status=CASE WHEN status IN ('delivered','bounced','complained') THEN status ELSE 'sent' END,
   sent_at=coalesce(sent_at,$2),provider_message_id=coalesce(provider_message_id,$3),updated_at=now() WHERE id=$1`,[l.id,r.occurred_at,rfc]);
  const eventId=await recordOutboundSendInTx(drizzle(tx) as any,{contactId:l.contact_id,channel:'email',provider:'smtp',subject:l.subject,
   sequenceId:l.sequence_id,externalMessageId:rfc,metadata:{providerAccountId:l.from_address,nativeAccountId:l.from_address,nativeMessageId:rfc,sfp:{sendId:l.id,enrollmentId:l.sequence_enrollment_id}}});
  const linked=await tx.query(`INSERT INTO crm_communication_identity_links(observation_id,canonical_event_id,reviewed_by,command_id)
   VALUES($1,$2,'native-sent-reader',$3) ON CONFLICT(observation_id) DO UPDATE SET canonical_event_id=excluded.canonical_event_id
   WHERE crm_communication_identity_links.canonical_event_id=excluded.canonical_event_id RETURNING observation_id`,[receiptId,eventId,receiptId]);
  if(linked.rowCount!==1)throw Error('CANONICAL_SENT_IDENTITY_CONFLICT');
  await tx.query("UPDATE crm_communication_outbox SET state='applied',applied_at=coalesce(applied_at,now()),last_error=NULL WHERE receipt_id=$1",[receiptId]);
  await tx.query('COMMIT');return {state:'accepted' as const,sendId:l.id,eventId,journeyStateUnchanged:true};
 }catch(error){await tx.query('ROLLBACK');throw error;}finally{tx.release();}
}
