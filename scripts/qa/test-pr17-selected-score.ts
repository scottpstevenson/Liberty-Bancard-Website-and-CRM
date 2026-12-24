/** Synthetic users, real selected scoring and command receipts. */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from "../certification-provider-deny";
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>{
  (await import("../../server/routes/imports")).registerImportsRoutes(app);
},undefined,{backgroundProfile:"off"});
const q=async(sql:string,args:unknown[]=[]) =>(await h.pool.query(sql,args)).rows;
try {
  const rows=await q(`INSERT INTO contacts(first_name,last_name,phone,record_class,archived_at,lead_score,last_scored_at)
    SELECT 'Selected',i::text,'',CASE WHEN i=5 THEN 'test' ELSE 'production' END,
    CASE WHEN i=4 THEN now() END,999,CASE WHEN i=1 THEN now() END FROM generate_series(1,6)i RETURNING id`);
  const [a,b,outside,archived,test,tagged]=rows.map(r=>r.id);
  await q("INSERT INTO staff_test_records(source_kind,source_id,reason,marked_by) VALUES ('contacts',$1,'synthetic staff test','fixture')",[String(tagged)]);
  const path="/api/contacts/score-selected";
  const body={contactIds:[b,a],commandId:randomUUID(),expectedActorId:h.userId("manager"),expectedAccountVersion:1};
  const post=(fields:object={},role="manager")=>h.request(role,"POST",path,{...body,...fields});
  const state=()=>q('SELECT id,lead_score,last_scored_at,score_breakdown,edit_version FROM contacts WHERE id=ANY($1) ORDER BY id',[rows.map(r=>r.id)]);
  const before=await state();
  for(const ids of [[],[a,a],[a,0],[String(b)],Array.from({length:101},(_,i)=>i+1)])assert.equal((await post({contactIds:ids})).status,400);
  for(const id of [archived,test,tagged,2147483647])assert.equal((await post({contactIds:[a,id]})).status,409);
  for(const role of ["agent","merchant","partner"])assert.equal((await post({expectedActorId:h.userId(role)},role)).status,403);
  assert.equal((await post({expectedAccountVersion:2})).status,409);
  assert.equal((await post({expectedActorId:h.userId("admin")})).status,409);
  for(const role of ["admin","manager"])assert.equal((await h.request(role,"POST","/api/contacts/mass-score",{contactIds:[a]})).status,400);
  assert.deepEqual(await state(),before);
  // Refuse the receipt after every selected score write. Nothing may persist.
  await q(`CREATE FUNCTION fixture_score_reject() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Synthetic score receipt fault'; END $$`);
  await q("CREATE TRIGGER fixture_score_failure BEFORE INSERT ON crm_records_commands FOR EACH ROW WHEN (NEW.kind='score_selected_contacts') EXECUTE FUNCTION fixture_score_reject()");
  try {
    assert.equal((await post()).status,500);
    assert.deepEqual(await state(),before);
    assert.equal((await q("SELECT * FROM audit_logs WHERE user_id=$1 AND action='contacts_selected_score'",[h.userId("manager")])).length,0);
  } finally {
    await q("DROP TRIGGER fixture_score_failure ON crm_records_commands");
    await q("DROP FUNCTION fixture_score_reject()");
  }
  h.loseNextSuccessfulResponse("POST",path,"truncate");
  await assert.rejects(post());
  assert.equal(h.responseLossCount(),1);
  const after=await state();
  for(const row of after.slice(0,2)){
    assert.notEqual(row.lead_score,999);
    assert.equal(row.score_breakdown.total,row.lead_score);
    assert.ok(row.last_scored_at);
  }
  assert.deepEqual(after.slice(2),before.slice(2));
  const retry=await post({contactIds:[a,b]});
  assert.equal(retry.status,200);
  assert.deepEqual(retry.body,{scored:2,contactIds:[a,b],replayed:true});
  assert.equal((await post({contactIds:[outside]})).status,409);
  assert.deepEqual(await state(),after);
  assert.equal((await q("SELECT * FROM crm_records_commands WHERE command_id=$1",[body.commandId])).length,1);
  assert.equal((await q("SELECT * FROM audit_logs WHERE user_id=$1 AND action='contacts_selected_score'",[h.userId("manager")])).length,2);
  await q("UPDATE contacts SET archived_at=now() WHERE id=$1",[a]);
  assert.equal((await post()).status,409);
  const admin={contactIds:[outside],expectedActorId:h.userId("admin"),commandId:randomUUID()};
  const ok=await post(admin,"admin");assert.equal(ok.status,200);
  assert.deepEqual(ok.body,{scored:1,contactIds:[outside],replayed:false});
  assert.equal((await q("SELECT count(*)::int n FROM contact_provider_projections WHERE contact_id=ANY($1)",[[a,b,outside]]))[0].n,0);
  assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
  console.log("PASS selected-only contact scores, stale and fresh rows, invalid batches, permissions, replay, receipt and global guards");
}finally{await h.close()}
