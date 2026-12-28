import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {SCOTT_GMAIL_ADDRESS as account} from "@shared/scott-gmail";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary} from "../certification-provider-deny";
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async()=>{},undefined,{backgroundProfile:"off"});
try {
  const {projectMailboxEvidence:processEvidence}=await import("../../server/services/communications/gmail-evidence");
  const {mailboxFingerprint}=await import("../../server/services/gmail-mailbox-reader");
  const {applyCommunicationUpkeep}=await import("../../server/services/communications/upkeep");
  const q=async(s:string,p:any[]=[]) => (await h.pool.query(s,p)).rows;
  await q("UPDATE users SET email=$1 WHERE id=$2",[account,h.userId("admin")]);
  await q("INSERT INTO system_settings(key,value) VALUES ('gmail_oauth_email',to_jsonb($1::text)) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[account]);
  await q("INSERT INTO crm_communication_accounts(source,account_id,direction,state,cursor) VALUES ('gmail',$1,'read','active','100') ON CONFLICT(source,account_id) DO UPDATE SET state='active',cursor='100'",[account]);
  await q("INSERT INTO gmail_mailbox_reader_state(account_email,state,account_fingerprint,history_cursor,phase7_history_complete,last_success_at) VALUES($1,'active',$2,'100',true,now()+interval '1 minute')",[account,mailboxFingerprint(account)]);
  for(const [id,kind,state,reason] of [
    ["other","other","unapplied","NO_CORRELATION"],["bounce","bounce","unapplied","NO_MATCHING_ADMISSION"],
    ["auto","auto_reply","applied","AUTO_REPLY_EVIDENCE_ONLY"],["unknown","bounce","unapplied","BOUNCE_RECIPIENT_UNKNOWN"],
    ["reply","reply","unapplied","REPLY_RECEIPT_NOT_FOUND"],["wrong","other","applied","NO_CORRELATION"],
    ["review","other","unapplied","NO_CORRELATION"],["tampered","other","unapplied","NO_CORRELATION"],
    ["foreign-alias","other","unapplied","NO_CORRELATION"],["failed","other","unapplied","NO_CORRELATION"]]){
    await q(`INSERT INTO website_inbound_evidence(account_email,provider_message_id,kind,state,reason,evidence_hash)
       VALUES ($1,$2,$3,$4,$5,md5($2))`,[account,id,kind,state,reason]);
  }
  await q("INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version) VALUES('gmail',$1,'repair','metadata-missing:review','fixture',1)",[account]);
  await q("UPDATE crm_communication_receipts SET payload_hash='broken' WHERE provider_message_id='tampered'");
  await q("UPDATE crm_communication_outbox SET attempts=1 WHERE receipt_id IN (SELECT id FROM crm_communication_receipts WHERE provider_message_id='failed')");
  await q(`INSERT INTO communication_events(direction,channel,provider,subject,status,metadata)
    VALUES('inbound','email','gmail','Different observation','received',$1)`,[{sfp:{salesMessageId:'foreign-alias'}}]);
  const snapshot=()=>q("SELECT * FROM website_inbound_evidence ORDER BY id");
  const before=await snapshot();
  assert.equal((await processEvidence(h.pool,false,100,true)).eligible,4);
  await q("UPDATE gmail_mailbox_reader_state SET phase7_history_complete=false");
  assert.equal((await processEvidence(h.pool,true)).ready,false);
  await q("UPDATE gmail_mailbox_reader_state SET phase7_history_complete=true");
  assert.equal((await processEvidence(h.pool,true,2,true)).processed,2);
  assert.equal((await processEvidence(h.pool,true,100,true)).processed,2);
  assert.equal((await processEvidence(h.pool,true)).processed,0);
  assert.deepEqual(await snapshot(),before);
  const audit=await q("SELECT command_id FROM crm_communication_audit WHERE action='gmail_evidence_retained'");
  assert.equal(audit.length,4);
  assert.equal((await q("SELECT * FROM crm_communication_reviews WHERE source='gmail'")).length,1);
  assert.equal((await q("SELECT * FROM crm_communication_identity_links l JOIN crm_communication_receipts r ON r.id=l.observation_id WHERE r.provider_event_id LIKE 'gmail-evidence:%'")).length,0);
  await q("INSERT INTO crm_communication_upkeep_policy(source,account_id,enabled,field) VALUES ('gmail',$1,true,'last_contacted_at')",[account]);
  await assert.rejects(processEvidence(h.pool,true,100,true),/UPKEEP_ENABLED/);
  const result=await applyCommunicationUpkeep(h.pool,{commandId:randomUUID(),receiptId:audit[0].command_id,expectedSourceVersion:1,dryRun:false});
  assert.equal(result.status,"unchanged");
  console.log("PASS native evidence-only queue processing, preview, restart, identity review, audit, policy and direct upkeep");
} finally {await h.close();}
