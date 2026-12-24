import {pool} from '../../db';
import {CommunicationRecoveryStore} from './recovery-store';
import {extractAddress,type MailboxMessageHeaders} from '../website-email-contracts';
/** The authenticated read-only IMAP owner supplies account and native IDs.
 * Retain unmatched metadata before acknowledging the native page cursor.
 * No body/subject copy, invented contact match or external write. */
export async function captureSalesMetadata(input:{account:string;messageId:string;receivedAt:Date;headers:MailboxMessageHeaders;direction?:'inbound'|'outbound'}){
 await pool.query(`INSERT INTO crm_communication_accounts(source,account_id,direction,permissions,state)
  VALUES('sales',$1,'read','["imap.readonly"]','active') ON CONFLICT(source,account_id) DO NOTHING`,[input.account]);
 const from=extractAddress(input.headers.from);
 return new CommunicationRecoveryStore(pool).ingest({source:'sales',accountId:input.account,providerEventId:'imap:'+input.messageId,
  providerMessageId:input.messageId,nativeThreadId:null,direction:input.direction??'inbound',kind:input.direction==='outbound'?'delivery':'message',...(input.direction==='outbound'?{delivery:'accepted' as const}:{}),occurredAt:input.receivedAt.toISOString(),
  participants:from?[from,input.account]:[input.account],rfcMessageId:input.headers.messageId??null},{verified:true});
}
