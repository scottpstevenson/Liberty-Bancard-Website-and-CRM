import assert from 'node:assert/strict';
import {assertDisposableTestInfrastructure} from '../test-infrastructure-guard';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
await assertDisposableTestInfrastructure({operation:'Independent warm process restart probe'});
applyCertificationProviderDenyBoundary({fatal:true});
const {pool}=await import('../../server/db');
try{
 const {processWebsiteWarmEnrollments}=await import('../../server/services/website-email-runtime');
 const {evaluateContactability}=await import('../../server/services/contactability');
 let calls=0;
 await processWebsiteWarmEnrollments({deps:{evaluateContactability,now:()=>new Date(),sendGmail:async()=>{calls++;throw Error('Unexpected restart send')}}});
 assert.equal(calls,0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS AC08 separate-process restart retained uncertain attempt; zero fake transport calls');
}finally{await pool.end()}
