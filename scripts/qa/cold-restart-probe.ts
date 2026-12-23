import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {assertDisposableTestInfrastructure} from '../test-infrastructure-guard';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
await assertDisposableTestInfrastructure({operation:'Adopted cold uncertain process restart'});
applyCertificationProviderDenyBoundary({fatal:true});
let calls=0;nodemailer.createTransport=(()=>({sendMail:async()=>{calls++;throw Error('UNEXPECTED_RESTART_PROVIDER_CALL');}})) as any;
const {pool}=await import('../../server/db');
try{
 const {processSequenceEnrollments}=await import('../../server/services/sequence-worker');
 await processSequenceEnrollments({canonicalReleaseOnly:true});
 assert.equal(calls,0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS separate-process adopted cold restart: no provider calls from held uncertain journey');
}finally{await pool.end();}
