import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/crm-operations-extension')).registerCrmOperationsExtension(app);(await import('../../server/routes/collaboration')).registerCollaboration(app)},undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 const org=(await h.pool.query(`INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('Creator Preservation Fixture','production',$1) RETURNING *`,[h.userId('agent')])).rows[0];
 const actor=(await h.request('admin','GET','/api/auth/user')).body;
 const preview=await h.request('admin','GET',`/api/operations/users/${h.userId('agent')}/impact`);eq(preview.status,200,'Admin reads actual owned-work impact');
 const result=await h.request('admin','POST',`/api/operations/users/${h.userId('agent')}/handoff`,{replacementId:h.userId('manager'),expectedVersion:preview.body.user.version,fingerprint:preview.body.fingerprint,commandId:randomUUID()},true,{'X-Operations-Actor':actor.id,'X-Operations-Version':String(actor.accountVersion)});eq(result.status,200,'Reviewed handoff commits');
 const retained=(await h.pool.query('SELECT * FROM companies WHERE id=$1',[org.id])).rows[0];eq(retained.created_by_user_id,h.userId('agent'),'Account handoff preserves original company creator');eq(retained.steward_user_id,h.userId('manager'),'Account handoff transfers separate current steward');
 const collaboration=await h.request('manager','GET',`/api/collaborations?kind=company&recordId=${org.id}`);eq(collaboration.status,200,'New steward controls current company sharing');eq(collaboration.body.ownerId,h.userId('manager'),'Sharing identifies steward rather than historical creator');
 await assert.rejects(h.pool.query('UPDATE companies SET created_by_user_id=$1 WHERE id=$2',[h.userId('admin'),org.id]));checks++;
 eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP company steward checks`);
}finally{await h.close()}
process.exit(0);
