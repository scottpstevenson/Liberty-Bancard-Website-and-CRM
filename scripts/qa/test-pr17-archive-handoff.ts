/** AC10. Deterministic lock ordering on real PostgreSQL, no sleeps to manufacture a winner. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/contacts')).registerContactsRoutes(app),undefined,{backgroundProfile:'off'});
const q=async(text:string,values:unknown[]=[]) =>(await h.pool.query(text,values)).rows;
const one=async(text:string,values:unknown[]=[]) =>(await q(text,values))[0];
try{
 const {freezeRecoverySelection:preview,commitRecoverySelection:commit}=await import('../../server/services/operations-recovery');
 const {previewAccountImpact,transferAndDeactivate}=await import('../../server/services/account-impact');
 const admin=await one('SELECT id,auth_epoch AS "authEpoch",account_version AS "accountVersion" FROM users WHERE id=$1',[h.userId('admin')]);
 const contacts=await q("INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) SELECT 'Handoff',i::text,'handoff'||i||'@example.test','555000400'||i,$1,'production' FROM generate_series(1,2) i RETURNING id,email",[h.email('agent')]);
 const ids=contacts.map(c=>c.id);
 await q("INSERT INTO sequence_enrollments(contact_id,status) VALUES($1,'active'),($2,'paused')",ids);
 const freeze=(operation:'archive'|'restore')=>preview(admin,{kind:'contact',operation,ids,filterSnapshot:{}});
 const command=(s:{id:string,fingerprint:string})=>({selectionId:s.id,fingerprint:s.fingerprint,commandId:randomUUID(),confirmed:true});
 const initial=await freeze('archive');assert.equal(initial.eligible,2);
 const impact=await previewAccountImpact(admin,h.userId('agent'));
 const handoff={userId:h.userId('agent'),replacementId:h.userId('other'),expectedVersion:1,fingerprint:impact.fingerprint,commandId:randomUUID()};
 const barrier=await h.pool.connect();
 try{
  await barrier.query('BEGIN');
  await barrier.query('SELECT id FROM contacts WHERE id=$1 FOR UPDATE',[ids[0]]);
  const blocker=(await barrier.query('SELECT pg_backend_pid() pid')).rows[0].pid;
  const waitBehind=async(pid:number)=>{
   const until=Date.now()+30000;
   do{
    const waiting=(await barrier.query('SELECT pid FROM pg_locks WHERE NOT granted AND $1=ANY(pg_blocking_pids(pid))',[pid])).rows[0];
    if(waiting)return waiting.pid;
    await new Promise(resolve=>setTimeout(resolve,25));
   }while(Date.now()<until);
   throw Error('Expected concurrent database lock was not observed');
  };
  const transfer=transferAndDeactivate(admin,handoff);
  const handoffPid=await waitBehind(blocker);
  const stale=assert.rejects(commit(admin,command(initial)),{status:409});
  await waitBehind(handoffPid);
  await barrier.query('COMMIT');
  const [receipt]=await Promise.all([transfer,stale]);
  assert.deepEqual(receipt.ids.contacts,ids);
  assert.equal(receipt.providerEffects,false);
 }finally{await barrier.query('ROLLBACK');barrier.release()}
 assert.equal((await transferAndDeactivate(admin,handoff)).replayed,true);
 assert.equal((await one('SELECT account_state FROM users WHERE id=$1',[handoff.userId])).account_state,'deactivated');
 assert.ok([401,403].includes((await h.request('agent','GET','/api/contacts/'+ids[0])).status));
 const people=()=>q('SELECT assigned_to,archived_at FROM contacts WHERE id=ANY($1) ORDER BY id',[ids]);
 assert.deepEqual(await people(),ids.map(()=>({assigned_to:h.email('other'),archived_at:null})));
 const archive=command(await freeze('archive'));
 assert.equal((await commit(admin,archive)).changed,2);
 assert.equal((await commit(admin,archive)).replayed,true);
 const restore=command(await freeze('restore'));
 const duplicate=await one("INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Collision','Review',$1,'5550004019','production') RETURNING id",[contacts[0].email]);
 await assert.rejects(commit(admin,restore),{status:409});
 assert.equal((await freeze('restore')).blocked,1);
 assert.ok((await people()).every(c=>c.archived_at!==null));
 await q("UPDATE contacts SET email='resolved@example.test' WHERE id=$1",[duplicate.id]);
 assert.equal((await commit(admin,command(await freeze('restore')))).changed,2);
 assert.deepEqual(await people(),ids.map(()=>({assigned_to:h.email('other'),archived_at:null})));
 assert.deepEqual((await q('SELECT status FROM sequence_enrollments WHERE contact_id=ANY($1) ORDER BY id',[ids])).map(r=>r.status),['paused','paused']);
 assert.deepEqual((await q("SELECT action FROM audit_logs WHERE user_id=$1 AND action IN ('user_work_handoff','recovery_archive','recovery_restore') ORDER BY id",[admin.id])).map(r=>r.action),['user_work_handoff','recovery_archive','recovery_restore']);
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log('PASS AC10 concurrent owner deactivation and two-row archive, stale refusal, revoked session, replay-safe handoff, restore collision, retained pauses and single audit per change');
}finally{await h.close()}
