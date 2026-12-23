import assert from 'node:assert/strict';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>(await import('../../server/routes/admin')).registerAdminRoutes(app),undefined,{backgroundProfile:'off'});
try{
 const ids=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class) VALUES('Liberty','QA Geo','review-geo@example.test','+15555550126','production'),('Attest','Commerce','attest@example.test','+15555550127','production') RETURNING *`)).rows;
 const result=await h.request('admin','GET','/api/admin/commercial-classification/review-cohorts');assert.equal(result.status,200);assert.equal(result.body.likelyTestRecords?.available,true,'Likely-test human review cohort is available');
 assert.ok(result.body.likelyTestRecords.sample.some((r:any)=>r.contactId===ids[0].id));assert.ok(!result.body.likelyTestRecords.sample.some((r:any)=>r.contactId===ids[1].id));
 assert.deepEqual((await h.pool.query('SELECT * FROM contacts WHERE id=ANY($1::int[]) ORDER BY id',[ids.map(r=>r.id)])).rows,ids,'Review suggestion does not change class or record');
 assert.equal((await h.request('agent','GET','/api/admin/commercial-classification/review-cohorts')).status,403);assert.equal(h.externalCalls(),0);console.log('PASS 7 real HTTP likely-test human review checks');
}finally{await h.close()}
process.exit(0);
