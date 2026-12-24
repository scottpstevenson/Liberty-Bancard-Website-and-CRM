import assert from 'node:assert/strict';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
import {decodeQueuePage} from '../../client/src/lib/communication-queue';
applyCertificationProviderDenyBoundary({fatal:true});let calls:any;
const h=await stage3BHttpFixture(async app=>{calls=await(await import('../qa/communications-mailbox-fixture')).registerCommunicationsMailboxFixture(app);},undefined,{backgroundProfile:'off'});
try{
 const result=await h.request('admin','GET','/api/inbox/sales?search=');assert.equal(result.status,200,JSON.stringify(result.body));const page=decodeQueuePage('sales',result.body);assert.equal(page.items.length,1);assert.equal(page.items[0].subject,'Synthetic mailbox observation');assert.equal(page.failures.length,0);assert.equal(page.lastSyncAt,null);
 assert.equal((await h.request('agent','GET','/api/inbox/sales?search=')).status,403);assert.ok(calls.connect>0&&calls.fetch>0);assert.equal(h.externalCalls(),0);
 console.log('PASS real Sales queue route and native reader use private synthetic IMAP transport, preserve agent denial and report unknown sync honestly; zero external calls');
}finally{await h.close();}
