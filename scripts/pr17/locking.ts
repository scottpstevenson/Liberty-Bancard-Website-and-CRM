import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {assertDisposableTestInfrastructure} from '../test-infrastructure-guard';
await assertDisposableTestInfrastructure({operation:'PR17 child claim concurrency',requireRedis:true});
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const a=await pool.connect(),b=await pool.connect();
try{
 const {rows:[c]}=await pool.query("INSERT INTO campaigns(name,status) VALUES('Synthetic concurrent parent','draft') RETURNING id");
 await a.query('BEGIN');await b.query('BEGIN');await b.query("SET LOCAL lock_timeout='150ms'");
 await a.query("INSERT INTO outbound_messages(campaign_id,status,to_email) VALUES($1,'queued','a@fixture.test')",[c.id]);
 let failure:unknown;try{await b.query("INSERT INTO outbound_messages(campaign_id,status,to_email) VALUES($1,'queued','b@fixture.test')",[c.id]);}catch(e){failure=e;}
 await a.query('ROLLBACK');await b.query('ROLLBACK');assert.equal(failure,undefined,'Independent sends for the same parent must not block one another');
 console.log('PASS independent same-parent send writes coexist in real transactions');
 await a.query('BEGIN');await a.query('SELECT id FROM campaigns WHERE id=$1 FOR UPDATE',[c.id]);await b.query('BEGIN');await b.query("SET LOCAL lock_timeout='150ms'");
 await assert.rejects(()=>b.query("INSERT INTO outbound_messages(campaign_id,status) VALUES($1,'queued')",[c.id]),(e:any)=>e.code==='55P03');await b.query('ROLLBACK');
 await a.query("UPDATE campaigns SET status='trashed' WHERE id=$1",[c.id]);await a.query("INSERT INTO crm_draft_trash(kind,object_id,state,before_snapshot,reason,trashed_by) VALUES('campaign',$1,'trashed','{}','Synthetic concurrency','fixture')",[c.id]);await a.query('COMMIT');
 await assert.rejects(()=>b.query("INSERT INTO outbound_messages(campaign_id,status) VALUES($1,'queued')",[c.id]),/DRAFT_IN_TRASH/);
 console.log('PASS Trash exclusive lock waits/excludes child claims and committed Trash rejects new sends');
 const {rows:[s]}=await pool.query("INSERT INTO follow_up_sequences(name,status) VALUES('Synthetic sequence','paused') RETURNING id");
 await a.query('BEGIN');await b.query('BEGIN');await b.query("SET LOCAL lock_timeout='150ms'");
 await a.query("INSERT INTO outbound_send_log(idempotency_key,channel,status,sequence_id,to_address) VALUES($1,'email_smtp','dispatching',$2,'synthetic@fixture.test')",[randomUUID(),s.id]);
 await b.query("INSERT INTO outbound_send_log(idempotency_key,channel,status,sequence_id,to_address) VALUES($1,'email_smtp','dispatching',$2,'synthetic@fixture.test')",[randomUUID(),s.id]);await a.query('ROLLBACK');await b.query('ROLLBACK');
 console.log('PASS same-sequence durable send claims coexist without parent serialization');
}finally{await a.query('ROLLBACK');await b.query('ROLLBACK');a.release();b.release();await pool.end();}
