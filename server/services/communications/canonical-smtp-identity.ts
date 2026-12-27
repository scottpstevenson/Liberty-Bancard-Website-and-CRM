import {AsyncLocalStorage} from 'node:async_hooks';
import {pool} from '../../db';
import {deriveRfcMessageId} from '../website-email-contracts';
interface Identity {key:string;contactId:number;recipient:string;sender:string;messageId:string;}
const context=new AsyncLocalStorage<Identity>();
export class CanonicalSmtpIdentityError extends Error {}
/** Internal worker capability. No request field selects the RFC identity. */
export async function withCanonicalSmtpIdentity<T>(key:string,send:()=>Promise<T>):Promise<T>{
 const {rows:[l]}=await pool.query(`SELECT l.contact_id,l.to_address,l.from_address FROM outbound_send_log l
  JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id AND e.contact_id=l.contact_id
  WHERE l.idempotency_key=$1 AND l.channel='email_smtp' AND l.status='dispatching' AND e.status='active'
   AND e.current_step=l.step_order-1 AND e.metadata ? 'canonicalRelease'`,[key]);
 if(!l?.contact_id||!l.from_address)throw new CanonicalSmtpIdentityError('CANONICAL_SMTP_IDENTITY_NOT_OWNED');
 // Use the sending domain: Mailforge delivery reports are matched on it.
 const messageId=deriveRfcMessageId(key,l.from_address.slice(l.from_address.lastIndexOf('@')+1).toLowerCase());
 return context.run({key,contactId:l.contact_id,recipient:l.to_address,sender:l.from_address,messageId},send);
}
/** Recheck immediately before the provider I/O; a sibling send or payload may
 * not borrow the capability, even if it supplies similarly named properties. */
export async function canonicalSmtpMessageId(input:{contactId?:number;recipient:string;sender:string}){
 const owned=context.getStore();if(!owned)return undefined;
 if(input.contactId!==owned.contactId||input.recipient.trim().toLowerCase()!==owned.recipient.trim().toLowerCase()||input.sender.toLowerCase()!==owned.sender.toLowerCase())throw new CanonicalSmtpIdentityError('CANONICAL_SMTP_IDENTITY_SCOPE_CHANGED');
 const {rowCount}=await pool.query(`SELECT 1 FROM outbound_send_log l JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id AND e.contact_id=l.contact_id
  WHERE l.idempotency_key=$1 AND l.channel='email_smtp' AND l.status='dispatching' AND e.status='active' AND e.current_step=l.step_order-1 AND e.metadata ? 'canonicalRelease'`,[owned.key]);
 if(rowCount!==1)throw new CanonicalSmtpIdentityError('CANONICAL_SMTP_IDENTITY_NOT_OWNED');
 return owned.messageId;
}
