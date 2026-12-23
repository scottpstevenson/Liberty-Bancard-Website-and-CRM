import {createHash,randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db';
import type {WorkActor} from '../work-item-command';
import {getGmailReaderClient,readGmailSenderEvidence} from '../gmail-oauth';
import {applyReaderMetadata,READER_LEASE_MS} from '../gmail-mailbox-reader';
import {mirrorNativeReadCheckpoint} from './native-checkpoint';
import {CommunicationError} from './recovery-store';
const inputSchema=z.object({accountId:z.string().email().max(254),expectedVersion:z.number().int().nonnegative()}).strict();
const rows=(r:any):any[]=>r.rows??[];
const statusOf=(error:any)=>Number(error?.response?.status??error?.code);
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
async function authorize(tx:Tx,actor:WorkActor,account:string){
 const u=rows(await tx.execute(sql`SELECT * FROM users WHERE id=${actor.id} FOR SHARE`))[0];
 if(!u||u.role!=='admin'||u.account_state!=='active'||u.auth_epoch!==actor.authEpoch||u.account_version!==actor.accountVersion||u.email?.toLowerCase()!==account)
  throw new CommunicationError(404,'COMMUNICATION_CONTEXT_UNAVAILABLE');
}
/** Read-only provider boundary. One request scans at most 100 metadata records.
 * The pre-scan history anchor catches messages arriving during the scan. A scan
 * never marks phase7 history complete or authorizes any send. */
export async function recoverGmailMetadata(actor:WorkActor,raw:unknown,deps={getClient:getGmailReaderClient,now:()=>new Date()}){
 const input=inputSchema.parse(raw),account=input.accountId.toLowerCase(),token=randomUUID();
 const configured=await readGmailSenderEvidence();
 if(configured.account!==account)throw new CommunicationError(409,'MAILBOX_ACCOUNT_CHANGED');
 let claimed=false;
 try{
  await db.transaction(async tx=>{
   await authorize(tx,actor,account);
   const state=rows(await tx.execute(sql`SELECT * FROM gmail_mailbox_reader_state WHERE account_email=${account} FOR UPDATE`))[0];
   const recovery=rows(await tx.execute(sql`SELECT * FROM crm_gmail_metadata_recovery WHERE account_email=${account} FOR UPDATE`))[0];
   if(state?.state!=='needs_resync')throw new CommunicationError(409,'MAILBOX_NOT_AWAITING_RESYNC');
   if(state.account_fingerprint&&state.account_fingerprint!==createHash('sha256').update('gmail-account:'+account).digest('hex'))throw new CommunicationError(409,'MAILBOX_ACCOUNT_CHANGED');
   if((recovery?.version??0)!==input.expectedVersion)throw new CommunicationError(409,'RECOVERY_VERSION_CONFLICT');
   if(state.lease_token&&new Date(state.lease_expires_at)>deps.now())throw new CommunicationError(409,'READER_LEASED_ELSEWHERE');
   await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET lease_token=${token},lease_expires_at=${new Date(deps.now().getTime()+READER_LEASE_MS)},phase7_history_complete=false WHERE account_email=${account}`);
  });
  claimed=true;
  const client=await deps.getClient();
  if(!client.ok)throw new CommunicationError(503,'GMAIL_READ_ACCESS_REFUSED');
  if(client.account.toLowerCase()!==account)throw new CommunicationError(409,'MAILBOX_ACCOUNT_CHANGED');
  const gmail=client.gmail;
  let recovery=rows(await db.execute(sql`SELECT * FROM crm_gmail_metadata_recovery WHERE account_email=${account}`))[0];
  if(!recovery||recovery.state==='catchup'){
   const profile=await gmail.users.getProfile({userId:'me'});
   if(!profile.data.historyId)throw new CommunicationError(503,'PROFILE_HISTORY_ID_MISSING');
   const anchor=profile.data.historyId;
   recovery=await db.transaction(async tx=>{
    await authorize(tx,actor,account);
    const lease=rows(await tx.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE account_email=${account} AND state='needs_resync' AND lease_token=${token} AND lease_expires_at>${deps.now()} FOR UPDATE`));
    if(!lease.length)throw new CommunicationError(409,'READER_LEASE_LOST');
    return rows(await tx.execute(sql`INSERT INTO crm_gmail_metadata_recovery(account_email,anchor_history_id,state) VALUES(${account},${anchor},'scanning')
     ON CONFLICT(account_email) DO UPDATE SET anchor_history_id=excluded.anchor_history_id,page_token=NULL,scanned=0,state='scanning',last_error=NULL,version=crm_gmail_metadata_recovery.version+1,updated_at=now() RETURNING *`))[0];
   });
  }
  const page=await gmail.users.messages.list({userId:'me',maxResults:100,includeSpamTrash:true,...(recovery.page_token?{pageToken:recovery.page_token}:{})});
  const ids=[...new Set((page.data.messages??[]).flatMap(m=>m.id?[m.id]:[]))];
  if(ids.length>100)throw new CommunicationError(503,'RECOVERY_PAGE_TOO_LARGE');
  for(const id of ids){
   const lease=rows(await db.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE account_email=${account} AND state='needs_resync' AND lease_token=${token} AND lease_expires_at>${deps.now()}`));
   if(!lease.length)throw new CommunicationError(409,'READER_LEASE_LOST');
   try{
    const message=await gmail.users.messages.get({userId:'me',id,format:'metadata',metadataHeaders:['From','To','Delivered-To','Subject','Message-ID','In-Reply-To','References','Auto-Submitted','Precedence','X-Autoreply','X-Failed-Recipients','Content-Type']});
    await applyReaderMetadata(account,message,id,deps.now());
   }catch(error){
    if(statusOf(error)!==404)throw error;
    // Provider-confirmed disappearance is retained as a repair, not invented
    // message/direction evidence and not silently skipped. Replay is one review.
    await db.transaction(async tx=>{
     await authorize(tx,actor,account);
     const lease=rows(await tx.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE account_email=${account} AND state='needs_resync' AND lease_token=${token} AND lease_expires_at>${deps.now()} FOR UPDATE`));
     if(!lease.length)throw new CommunicationError(409,'READER_LEASE_LOST');
     await mirrorNativeReadCheckpoint(tx,'gmail',account,{cursor:null,lastSuccessAt:null,lastError:'METADATA_RECOVERY_IN_PROGRESS'});
     const inserted=rows(await tx.execute(sql`INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
      SELECT 'gmail',${account},'repair',${'metadata-missing:'+id},'PROVIDER_METADATA_MESSAGE_NOT_FOUND',version,${JSON.stringify({nativeMessageId:id,anchorHistoryId:recovery.anchor_history_id,metadataUnavailable:true})}::jsonb
      FROM crm_communication_accounts WHERE source='gmail' AND account_id=${account}
      ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING RETURNING id`));
     if(inserted.length)await tx.execute(sql`UPDATE crm_communication_accounts SET excluded=excluded+1 WHERE source='gmail' AND account_id=${account}`);
    });
   }
  }
  return await db.transaction(async tx=>{
   await authorize(tx,actor,account);
   const lease=rows(await tx.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE account_email=${account} AND state='needs_resync' AND lease_token=${token} AND lease_expires_at>${deps.now()} FOR UPDATE`));
   if(!lease.length)throw new CommunicationError(409,'READER_LEASE_LOST');
   const more=page.data.nextPageToken??null;
   const saved=rows(await tx.execute(sql`UPDATE crm_gmail_metadata_recovery SET page_token=${more},scanned=scanned+${ids.length},state=${more?'scanning':'catchup'},version=version+1,last_error=NULL,updated_at=now() WHERE account_email=${account} RETURNING *`))[0];
   await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET state=${more?'needs_resync':'active'},history_cursor=${more?null:recovery.anchor_history_id},last_error=${more?'METADATA_RECOVERY_IN_PROGRESS':'METADATA_RECOVERY_CATCHUP_REQUIRED'},phase7_history_complete=false,lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE account_email=${account} AND lease_token=${token}`);
   await mirrorNativeReadCheckpoint(tx,'gmail',account,{cursor:more?null:recovery.anchor_history_id,lastSuccessAt:null,lastError:more?'METADATA_RECOVERY_IN_PROGRESS':'METADATA_RECOVERY_CATCHUP_REQUIRED'});
   return {accountId:account,state:saved.state,version:saved.version,scanned:saved.scanned,hasMore:!!more,readinessGranted:false,providerWrites:0};
  });
 }catch(error){
  if(claimed)await db.transaction(async tx=>{
   const expiredPage=statusOf(error)===400;
   const code=error instanceof CommunicationError?error.code:expiredPage?'METADATA_PAGE_TOKEN_EXPIRED_SCAN_RESTARTED':'METADATA_RECOVERY_READ_FAILED';
   const released=rows(await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET lease_token=NULL,lease_expires_at=NULL,last_error=${code},updated_at=now() WHERE account_email=${account} AND lease_token=${token} RETURNING 1`));
   if(!released.length)return;
   await tx.execute(sql`UPDATE crm_gmail_metadata_recovery SET last_error=${code},page_token=CASE WHEN ${expiredPage} THEN NULL ELSE page_token END,version=version+CASE WHEN ${expiredPage} THEN 1 ELSE 0 END,updated_at=now() WHERE account_email=${account}`);
   await mirrorNativeReadCheckpoint(tx,'gmail',account,{cursor:null,lastSuccessAt:null,lastError:code});
  });
  throw error;
 }
}
