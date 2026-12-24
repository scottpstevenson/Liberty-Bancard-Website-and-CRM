import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
 const {requireRole}=await import('../../server/replit_integrations/auth');
 app.post('/__pr17/retained-webhook',requireRole('admin'),async(req,res)=>{try{await h.pool.query("INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id,event_at) VALUES($1,$2,'fixture-location',$3,'2026-12-23T00:00:00Z')",[req.body.key,req.body.type,req.body.message]);res.json({retained:true});}catch{res.status(500).json({retained:false})}});
},undefined,{backgroundProfile:'off'});
try{
 await h.pool.query("INSERT INTO crm_communication_accounts(source,account_id,direction,state) VALUES('ghl','fixture-location','read','active')");
 const key=randomUUID();await h.pool.query("INSERT INTO crm_communication_receipts(source,account_id,provider_event_id,provider_message_id,kind,direction,occurred_at,payload,payload_hash) VALUES('ghl','fixture-location',$1,'original','message','inbound',now(),'{}','original')",[key]);
 const conflict=await h.request('admin','POST','/__pr17/retained-webhook',{key,type:'InboundMessage',message:'different'});assert.equal(conflict.status,200,'Projection conflict must not abort original webhook retention');
 const {rows:[review]}=await h.pool.query("SELECT reason FROM crm_communication_reviews WHERE record_key=$1",[key]);assert.equal(review?.reason,'NATIVE_RECEIPT_CONTENT_CONFLICT');
 assert.equal((await h.pool.query('SELECT payload_hash FROM crm_communication_receipts WHERE provider_event_id=$1',[key])).rows[0].payload_hash,'original');
 const unsupported=randomUUID();assert.equal((await h.request('admin','POST','/__pr17/retained-webhook',{key:unsupported,type:'FutureUnsupportedEvent',message:'new'})).status,200);
 assert.equal((await h.pool.query('SELECT reason FROM crm_communication_reviews WHERE record_key=$1',[unsupported])).rows[0].reason,'UNSUPPORTED_NATIVE_RECEIPT');
 console.log('PASS real HTTP writes survive native conflicts/unsupported events; quarantine retained and original observation unchanged');
 const a=await h.pool.connect(),b=await h.pool.connect();try{
  await a.query('BEGIN');await b.query('BEGIN');await b.query("SET LOCAL lock_timeout='150ms'");
  await a.query("INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES($1,'InboundMessage','fixture-location','a')",[randomUUID()]);
  await b.query("INSERT INTO ghl_provider_event_receipts(event_key,event_type,location_id,remote_event_id) VALUES($1,'InboundMessage','fixture-location','b')",[randomUUID()]);
  await a.query('COMMIT');await b.query('COMMIT');
 }finally{await a.query('ROLLBACK');await b.query('ROLLBACK');a.release();b.release();}
 assert.equal((await h.pool.query("SELECT last_read_at FROM crm_communication_accounts WHERE source='ghl' AND account_id='fixture-location'")).rows[0].last_read_at,null);
 const {refreshNativeReceiptHealth}=await import('../../server/services/communications/receipt-health');assert.equal((await refreshNativeReceiptHealth(h.pool,1)).updated,1);assert.equal((await refreshNativeReceiptHealth(h.pool,1)).updated,0);
 assert.equal(h.externalCalls(),0);console.log('PASS concurrent receipt writes avoid account hot-row updates; bounded background health updates once and replay is unchanged');
}finally{await h.close();}
