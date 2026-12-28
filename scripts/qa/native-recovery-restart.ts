/** New OS process resumes only the saved page in an owned private fixture. */
import assert from 'node:assert/strict';
import {assertDisposableTestInfrastructure} from '../test-infrastructure-guard';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
await assertDisposableTestInfrastructure({operation:'Independent metadata recovery process restart'});
applyCertificationProviderDenyBoundary({fatal:true});
const [account,id,version]=process.argv.slice(2);assert.ok(account?.endsWith('@example.test'));assert.ok(id&&Number.isSafeInteger(Number(version)));
const {pool}=await import('../../server/db');
try{
 const u=(await pool.query('SELECT id,auth_epoch AS "authEpoch",account_version AS "accountVersion" FROM users WHERE id=$1',[id])).rows[0];assert.ok(u);
 const fake={users:{getProfile:async()=>({data:{historyId:'200',emailAddress:account}}),messages:{
  list:async(args:any)=>{assert.equal(args.pageToken,'page-two');return {data:{messages:[{id:'qa-old-2'}]}};},
  get:async(args:any)=>{assert.equal(args.id,'qa-old-2');assert.equal(args.format,'metadata');return {data:{id:args.id,threadId:'qa-thread-2',internalDate:String(Date.now()),payload:{headers:[{name:'From',value:'unmatched@example.test'},{name:'Message-ID',value:'<qa-old-2@example.test>'},{name:'Subject',value:'Recovered metadata'}]}}};},
 }}};
 const {recoverGmailMetadata}=await import('../../server/services/communications/gmail-metadata-recovery');
 const result=await recoverGmailMetadata(u,{accountId:account,expectedVersion:Number(version)},{getClient:async()=>({ok:true as const,gmail:fake as any,account}),now:()=>new Date()});
 assert.equal(result.state,'catchup');assert.equal(result.readinessGranted,false);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS separate-process metadata scan resumes exact durable page, not the first page; catch-up still required');
}finally{await pool.end()}
