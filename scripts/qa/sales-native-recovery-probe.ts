import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
export async function probeNativeRecovery(h:any,contactId:number){
 const one=async(s:string,p:unknown[]=[]) =>(await h.pool.query(s,p)).rows[0];
 const {pollSalesImapOnce}=await import('../../server/services/sfp-sales-imap-reader');
 const {listSalesInbox}=await import('../../server/services/sales-inbox-mailbox');
 const {nativeWorkFilters}=await import('../../shared/native-mailbox-work');
 const account='sales@meetlibertybancard.com',key='sfpSalesImap:local-'+randomUUID();
 let fail=false,validity=111,highWater=1;const historyQueries:any[]=[];
 const reads:string[]=[];
 const fake:any={connect:async()=>{if(fail)throw Error('Local IMAP outage');},close:()=>{},list:async()=>[],
  getMailboxLock:async(path:string,options:any)=>{assert.equal(options.readOnly,true);fake.mailbox={uidValidity:BigInt(validity),uidNext:highWater+1};return {release:()=>{}};},
  search:async(query:any)=>{if(query.body)return [];reads.push(query.uid);historyQueries.push(query);const [from,to]=query.uid.split(':').map(Number);return Array.from({length:highWater},(_,i)=>i+1).filter(id=>id>=from&&id<=to);},
  fetchAll:async(uids:number[])=>uids.map(uid=>({uid,seq:uid,flags:new Set(),internalDate:new Date('2026-12-23T10:00:00Z'),envelope:{from:[{address:'unmatched@example.test'}],subject:'Retained metadata',messageId:'<sales-'+uid+'@example.test>'},headers:Buffer.from('From: unmatched@example.test\r\nMessage-ID: <sales-'+uid+'@example.test>\r\nSubject: Retained metadata\r\n'),bodyStructure:{type:'text/plain'}})),
 };
 const deps={config:()=>({host:'local.fixture.test',account,pass:'unused-local-fixture',key}),client:()=>fake};
 assert.equal((await pollSalesImapOnce(deps)).status,'polled');
 let state=(await one('SELECT value FROM system_settings WHERE key=$1',[key])).value;assert.equal(state.folders.INBOX.lastUid,1);
 fail=true;assert.equal((await pollSalesImapOnce(deps)).status,'error');
 assert.equal((await one("SELECT last_error FROM crm_communication_accounts WHERE source='sales' AND account_id=$1",[account])).last_error,'MAILFORGE_IMAP_READ_FAILED');
 fail=false;highWater=2;assert.equal((await pollSalesImapOnce(deps)).status,'polled');
 assert.ok(reads.includes('2:2'));state=(await one('SELECT value FROM system_settings WHERE key=$1',[key])).value;assert.equal(state.folders.INBOX.lastUid,2);
 assert.equal(Number((await one("SELECT count(*) n FROM crm_communication_receipts WHERE source='sales' AND account_id=$1 AND provider_event_id LIKE 'imap:%'",[account])).n),2);
 await pollSalesImapOnce(deps);
 assert.equal(Number((await one("SELECT count(*) n FROM crm_communication_receipts WHERE source='sales' AND account_id=$1 AND provider_event_id LIKE 'imap:%'",[account])).n),2);
 const all=await listSalesInbox('',undefined,'inbox','all',{filter:nativeWorkFilters.parse({state:'unread'}),actorId:h.userId('admin')},deps);assert.equal(all.items.length,2);
 const scoped=await listSalesInbox('',undefined,'inbox','all',{filter:nativeWorkFilters.parse({owner:'me',company:'unmatched'}),actorId:h.userId('admin')},deps);assert.equal(scoped.items.length,0);
 validity=222;await pollSalesImapOnce(deps);
 assert.equal(Number((await one("SELECT count(*) n FROM crm_communication_receipts WHERE source='sales' AND account_id=$1 AND provider_event_id LIKE 'imap:%'",[account])).n),4);
 const {requestSalesMetadataRecovery}=await import('../../server/services/communications/sales-recovery-command');
 const user=await one('SELECT id,auth_epoch,account_version FROM users WHERE id=$1',[h.userId('admin')]);
 const actor={id:user.id,authEpoch:user.auth_epoch,accountVersion:user.account_version};
 const accountState=await one("SELECT version FROM crm_communication_accounts WHERE source='sales' AND account_id=$1",[account]);
 const command={accountId:account,expectedVersion:accountState.version,commandId:randomUUID(),confirm:'RECOVER ALL SALES METADATA'};
 let entered!:()=>void,release!:()=>void;
 const started=new Promise<void>(r=>entered=r),blocked=new Promise<void>(r=>release=r);
 fake.connect=async()=>{entered();await blocked;};
 const reading=pollSalesImapOnce(deps);await started;
 await assert.rejects(()=>requestSalesMetadataRecovery(actor,command,deps.config),/NATIVE_READER_LEASED_ELSEWHERE/);
 release();assert.equal((await reading).status,'polled');fake.connect=async()=>{};
 const requested=await requestSalesMetadataRecovery(actor,command,deps.config);assert.equal(requested.sendingAuthorized,false);
 assert.equal((await requestSalesMetadataRecovery(actor,command,deps.config)).replayed,true);
 await assert.rejects(()=>requestSalesMetadataRecovery({...actor,id:h.userId('agent')},{...command,commandId:randomUUID()},deps.config));
 await pollSalesImapOnce(deps);
 assert.equal(historyQueries.at(-1).since,undefined,'explicit full metadata recovery has no 14-day cutoff');
 state=(await one('SELECT value FROM system_settings WHERE key=$1',[key])).value;assert.equal(state.historyScope,'all_metadata');assert.equal(state.caughtUp,true);assert.equal(state.fullRecovery,false);
 assert.equal(Number((await one("SELECT count(*) n FROM crm_communication_receipts WHERE source='sales' AND account_id=$1 AND provider_event_id LIKE 'imap:%'",[account])).n),4,'full scan replays native identities without copies');
 console.log('PASS Sales full historical recovery: current admin request and identical replay are durable; foreign actor refused; actual bounded reader removes date cutoff only after explicit source-scoped request and replays retained IDs once, with no sending authority.');
 console.log('PASS AC03 / LB-UX-48,52 Sales: actual poll owner retains unmatched metadata before cursor, outage preserves UID, restart reads only next UID, replay is stable, UIDVALIDITY reset retains separate native IDs; actual list applies unread/work/company filters without sender inference. Default recovery stays 14 days until the explicit full-history request.');
 const receipt=await import('../../server/services/ghl-webhook-receipts');
 const effects=await import('../../server/services/ghl-webhook-effects');
 const {recordInboundEventInTx}=await import('../../server/services/communication-events');
 const meta={locationId:'local-location',remoteEventId:'local-message-'+randomUUID(),payloadFingerprint:'f'.repeat(64)};
 const eventKey='local-recovery:'+randomUUID();
 const first=await receipt.claimGhlWebhookReceipt(eventKey,'InboundMessage',meta);assert.equal(first.decision,'process');if(first.decision!=='process')throw Error('No initial claim');
 const apply=async(claim:typeof first)=>effects.receiptStepContext.run({receiptId:claim.receiptId,claimToken:claim.claimToken,lost:false},()=>effects.runReceiptTxStep('local-canonical-message',async tx=>recordInboundEventInTx(tx,{contactId,channel:'email',direction:'inbound',provider:'ghl',externalMessageId:meta.remoteEventId,subject:'Local receipt recovery',metadata:{nativeAccountId:meta.locationId,nativeMessageId:meta.remoteEventId}} as any)));
 const written=await apply(first);assert.equal(written.replayed,false);
 assert.equal(await receipt.markGhlWebhookReceipt(first.receiptId,first.claimToken,'failed','Injected acknowledgement loss'),true);
 const second=await receipt.claimGhlWebhookReceipt(eventKey,'InboundMessage',meta);assert.equal(second.decision,'process');if(second.decision!=='process')throw Error('No recovery claim');
 const replayed=await apply(second);assert.equal(replayed.replayed,true);assert.equal(replayed.result,written.result);
 assert.equal(await receipt.markGhlWebhookReceipt(first.receiptId,first.claimToken,'applied'),false);
 assert.equal(await receipt.markGhlWebhookReceipt(second.receiptId,second.claimToken,'applied'),true);
 assert.equal((await receipt.claimGhlWebhookReceipt(eventKey,'InboundMessage',meta)).decision,'duplicate_applied');
 assert.equal(Number((await one('SELECT count(*) n FROM communication_events WHERE external_message_id=$1',[meta.remoteEventId])).n),1);
 console.log('PASS AC03 GHL: real receipt claim, transactional canonical step, failed acknowledgement, new claim and step replay retain one canonical event; stale claim cannot settle, durable applied replay is a duplicate. Signature transport is outside this probe.');
}
