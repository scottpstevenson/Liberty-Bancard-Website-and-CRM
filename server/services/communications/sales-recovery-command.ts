import {z} from 'zod';
import {pool} from '../../db';
import {CommunicationError,CommunicationRecoveryStore,type RecoveryActor} from './recovery-store';
import {salesImapConfig} from '../sfp-sales-imap-reader';
const schema=z.object({commandId:z.string().uuid(),accountId:z.string().email().max(254),expectedVersion:z.number().int().positive(),confirm:z.literal('RECOVER ALL SALES METADATA')}).strict();
/** Requests a bounded scan by the existing read-only owner; does not invoke a
 * provider, open sending, change credentials, or steal a native reader lease. */
export async function requestSalesMetadataRecovery(actor:RecoveryActor,raw:unknown,configReader=salesImapConfig){
 const input=schema.parse(raw),config=configReader();
 if(!config||config.account!==input.accountId)throw new CommunicationError(409,'SALES_MAILBOX_NOT_CONFIGURED');
 return new CommunicationRecoveryStore(pool).authorizedCommand(actor,{...input,source:'sales'},async tx=>{
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['sales-metadata-recovery:'+config.key]);
  const {rows:[row]}=await tx.query('SELECT value FROM system_settings WHERE key=$1 FOR UPDATE',[config.key]);
  const value=row?.value??{};
  if(value.lease&&Date.parse(value.leaseExpiresAt)>Date.now())throw new CommunicationError(409,'NATIVE_READER_LEASED_ELSEWHERE');
  if(value.fullRecovery&&!value.caughtUp)throw new CommunicationError(409,'FULL_METADATA_RECOVERY_ALREADY_REQUESTED');
  const state={...value,historyScope:'all_metadata',fullRecovery:true,folders:{},caughtUp:false,lastSuccessAt:null,lastError:'FULL_METADATA_RECOVERY_REQUESTED',lease:null,leaseExpiresAt:null};
  await tx.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`,[config.key,JSON.stringify(state)]);
  // The native owner mirrors read health only after its actual checkpoint.
  // This command records a request, never a successful read.
  return {accountId:config.account,state:'full_metadata_recovery_requested',historyScope:'all_metadata',providerEffects:0,sendingAuthorized:false};
 });
}
