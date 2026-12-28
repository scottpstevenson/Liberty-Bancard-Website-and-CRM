import assert from 'node:assert/strict';
import type {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {spawnCertificationTsx,waitForCertificationChild} from '../certification-child-process';
export async function nativeRecoveryRestartProbe(h:Awaited<ReturnType<typeof stage3BHttpFixture>>, observe?:(phase:'outage'|'catchup'|'complete')=>Promise<void>){
 const one=async(sql:string,args:unknown[]=[]) =>(await h.pool.query(sql,args)).rows[0];
 const account=h.email('admin');
 const {storage}=await import('../../server/storage');await storage.setSystemSetting('gmail_oauth_email',account);
 await h.pool.query("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor,last_error,phase7_history_complete) VALUES($1,'needs_resync','expired','HISTORY_CURSOR_EXPIRED',false)",[account]);
 const actor=await one('SELECT id,auth_epoch AS "authEpoch",account_version AS "accountVersion" FROM users WHERE id=$1',[h.userId('admin')]);
 const pages:Array<string|undefined>=[];
 const fake={users:{getProfile:async()=>({data:{historyId:'200',emailAddress:account}}),messages:{
  list:async(args:any)=>{pages.push(args.pageToken);return {data:args.pageToken?{messages:[{id:'qa-old-2'}]}:{messages:[{id:'qa-old-1'}],nextPageToken:'page-two'}};},
  get:async(args:any)=>{assert.equal(args.format,'metadata');if(args.id==='qa-old-2')throw Error('Independent metadata outage');return {data:{id:args.id,threadId:args.id+'-thread',internalDate:String(Date.now()),payload:{headers:[{name:'From',value:'unmatched@example.test'},{name:'Message-ID',value:'<'+args.id+'@example.test>'},{name:'Subject',value:'Independent metadata scan'}]}}};},
 },history:{list:async(args:any)=>{
  assert.equal(args.startHistoryId,'200');
  return {data:{history:[{id:'210',messagesAdded:[{message:{id:'qa-during-scan'}}]}],historyId:'210'}};
 }}}};
 const deps={getClient:async()=>({ok:true as const,gmail:fake as any,account}),now:()=>new Date()};
 const {recoverGmailMetadata}=await import('../../server/services/communications/gmail-metadata-recovery');
 const first=await recoverGmailMetadata(actor,{accountId:account,expectedVersion:0},deps);assert.equal(first.readinessGranted,false);
 await assert.rejects(()=>recoverGmailMetadata(actor,{accountId:account,expectedVersion:first.version},deps),/Independent metadata outage/);
 assert.deepEqual(pages,[undefined,'page-two']);
 assert.equal((await one('SELECT page_token FROM crm_gmail_metadata_recovery WHERE account_email=$1',[account])).page_token,'page-two');
 assert.deepEqual((await h.pool.query('SELECT provider_message_id FROM website_inbound_evidence WHERE account_email=$1',[account])).rows.map(r=>r.provider_message_id),['qa-old-1']);
 await observe?.('outage');
 await waitForCertificationChild(spawnCertificationTsx('scripts/qa/native-recovery-restart.ts',[account,actor.id,String(first.version)]));
 const before=await one('SELECT history_cursor,phase7_history_complete FROM gmail_mailbox_reader_state WHERE account_email=$1',[account]);assert.equal(before.history_cursor,'200');assert.equal(before.phase7_history_complete,false);
 await observe?.('catchup');
 const {pollMailboxOnce}=await import('../../server/services/gmail-mailbox-reader');await pollMailboxOnce(deps);
 const evidence=(await h.pool.query('SELECT provider_message_id FROM website_inbound_evidence WHERE account_email=$1 ORDER BY provider_message_id',[account])).rows.map(r=>r.provider_message_id);
 assert.deepEqual(evidence,['qa-during-scan','qa-old-1','qa-old-2']);
 const state=await one('SELECT history_cursor,phase7_history_complete,last_error FROM gmail_mailbox_reader_state WHERE account_email=$1',[account]);assert.deepEqual(state,{history_cursor:'210',phase7_history_complete:true,last_error:null});
 assert.equal((await one("SELECT last_error FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1",[account])).last_error,null);
 await observe?.('complete');
 return 'Actual metadata recovery survives injected outage plus separate Node-process restart at exact saved page; exact historical/concurrent native ID set reconciles, incremental cursor200->210 commits and reader/mirrored stale error clears only after catch-up.';
}
