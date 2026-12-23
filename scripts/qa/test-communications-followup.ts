/** Real native owners, private DB, blocked network, metadata-only fake transport. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async()=>{},undefined,{backgroundProfile:'off'});
const q=async(s:string,p:unknown[]=[]) => (await h.pool.query(s,p)).rows as any[];
const one=async(s:string,p:unknown[]=[]) => (await q(s,p))[0];
try{
 await h.pool.query(readFileSync(new URL('../../migrations/0428_gmail_metadata_recovery.sql',import.meta.url),'utf8'));
 const {storage}=await import('../../server/storage');
 const {recoverGmailMetadata}=await import('../../server/services/communications/gmail-metadata-recovery');
 const {pollMailboxOnce}=await import('../../server/services/gmail-mailbox-reader');
 const account=h.email('admin');await storage.setSystemSetting('gmail_oauth_email',account);
 await q("INSERT INTO gmail_mailbox_reader_state(account_email,state,history_cursor,last_error,phase7_history_complete) VALUES($1,'needs_resync','expired','HISTORY_CURSOR_EXPIRED',false)",[account]);
 const u=await one('SELECT id,auth_epoch,account_version FROM users WHERE id=$1',[h.userId('admin')]);
 const actor={id:u.id,authEpoch:u.auth_epoch,accountVersion:u.account_version};
 let fail=true;const pages:Array<string|undefined>=[],gets:string[]=[];
 const fake={users:{
  getProfile:async()=>({data:{historyId:'200'}}),
  messages:{
   list:async(args:any)=>{
    pages.push(args.pageToken);assert.equal(args.includeSpamTrash,true);
    return {data:args.pageToken?{messages:[{id:'old-2'}]}:{messages:[{id:'old-1'}],nextPageToken:'page-two'}};
   },
   get:async(args:any)=>{
    assert.equal(args.format,'metadata');gets.push(args.id);
    if(fail&&args.id==='old-2')throw Error('Injected reader outage');
    return {data:{id:args.id,threadId:args.id,internalDate:String(Date.now()),payload:{headers:[
     {name:'From',value:'unknown@example.test'},
     {name:'Message-ID',value:'<'+args.id+'@example.test>'},
     {name:'Subject',value:'Recovered metadata'},
    ]}}};
   },
  },
  history:{list:async(args:any)=>{
   assert.equal(args.startHistoryId,'200');
   return {data:{history:[{id:'210',messagesAdded:[{message:{id:'arrived-during-scan'}}]}],historyId:'210'}};
  }},
 }};
 const deps={getClient:async()=>({ok:true as const,gmail:fake as any,account}),now:()=>new Date()};
 await assert.rejects(()=>recoverGmailMetadata({...actor,id:h.userId('manager')},{accountId:account,expectedVersion:0},deps));assert.equal(pages.length,0);
 const first=await recoverGmailMetadata(actor,{accountId:account,expectedVersion:0},deps);assert.equal(first.hasMore,true);assert.equal(first.readinessGranted,false);
 assert.equal((await one('SELECT phase7_history_complete FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).phase7_history_complete,false);
 await assert.rejects(()=>recoverGmailMetadata(actor,{accountId:account,expectedVersion:first.version},deps));
 assert.equal((await one('SELECT page_token FROM crm_gmail_metadata_recovery WHERE account_email=$1',[account])).page_token,'page-two');
 fail=false;const second=await recoverGmailMetadata(actor,{accountId:account,expectedVersion:first.version},deps);assert.equal(second.state,'catchup');
 assert.equal((await one('SELECT history_cursor FROM gmail_mailbox_reader_state WHERE account_email=$1',[account])).history_cursor,'200');
 assert.deepEqual(pages,[undefined,'page-two','page-two']);
 await pollMailboxOnce(deps);const state=await one('SELECT history_cursor,phase7_history_complete,last_error FROM gmail_mailbox_reader_state WHERE account_email=$1',[account]);
 assert.equal(state.history_cursor,'210');assert.equal(state.phase7_history_complete,true);assert.equal(state.last_error,null);
 assert.equal(Number((await one('SELECT count(*) n FROM website_inbound_evidence WHERE account_email=$1',[account])).n),3);
 assert.equal((await one("SELECT last_error FROM crm_communication_accounts WHERE source='gmail' AND account_id=$1",[account])).last_error,null);
 console.log('PASS AC03 / LB-UX-48,52: native metadata scan retains pagination on outage, resumes, captures historical receipts, catches concurrent arrival from pre-scan history anchor; readiness held until incremental catch-up; foreign principal denied.');
 assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS zero external network attempts');
}finally{await h.close();}
