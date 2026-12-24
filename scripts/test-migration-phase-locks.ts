import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import {launchLocalPostgres16} from './local-rehearsal-core';
import {applyJournalPhases} from '../server/migration-phases';
const cluster=await launchLocalPostgres16(),folder=await mkdtemp(path.join(os.tmpdir(),'crm-phase-test-'));
const config={host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'};
const owner=new pg.Client(config),migrator=new pg.Client(config),writer=new pg.Client(config),observer=new pg.Client(config);
try{
 await Promise.all([owner.connect(),migrator.connect(),writer.connect(),observer.connect()]);
 await owner.query(`CREATE TABLE contacts(id integer PRIMARY KEY);INSERT INTO contacts SELECT generate_series(1,100000);CREATE TABLE communication_events(id integer PRIMARY KEY,contact_id integer REFERENCES contacts(id));INSERT INTO communication_events SELECT id,id FROM contacts`);
 await mkdir(folder+'/meta');await writeFile(folder+'/meta/_journal.json',JSON.stringify({version:'7',dialect:'postgresql',entries:[{idx:0,version:'7',when:1,tag:'0409_communication_receipts',breakpoints:true},{idx:1,version:'7',when:2,tag:'later_phase',breakpoints:true}]}));
 await writeFile(folder+'/0409_communication_receipts.sql',await readFile('migrations/0409_communication_retention.sql','utf8'));
 await writeFile(folder+'/later_phase.sql','SELECT pg_sleep(0.5);');
 await writer.query("SET lock_timeout='80ms'");
 let unvalidatedObserved=false;
 const migration=applyJournalPhases(migrator,folder,{afterPhase:async e=>{if(e.migration===1&&e.phase===0){unvalidatedObserved=(await observer.query("SELECT NOT convalidated value FROM pg_constraint WHERE conname='communication_events_contact_id_fkey'")).rows[0].value;await writer.query('UPDATE communication_events SET contact_id=1 WHERE id=1');}}});migration.catch(()=>{});
 for(let n=0;n<100;n++){const s=await observer.query("SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND query='SELECT pg_sleep(0.5);' AND state='active'");if(s.rowCount)break;await new Promise(r=>setTimeout(r,15));}
 let code:string|null=null;try{await writer.query("UPDATE communication_events SET receipt_key='synthetic' WHERE id=1");}catch(e:any){code=e.code;}
 await migration;assert.equal(unvalidatedObserved,true);assert.equal((await observer.query("SELECT convalidated FROM pg_constraint WHERE conname='communication_events_contact_id_fkey'")).rows[0].convalidated,true);assert.equal(code,null,'an earlier communication_events migration must release locks before a later phase runs');
 // Retried short DDL lock timeout and interrupted-phase resume.
 const retryFolder=folder+'/retry';await mkdir(retryFolder+'/meta',{recursive:true});
 await writeFile(retryFolder+'/meta/_journal.json',JSON.stringify({version:'7',dialect:'postgresql',entries:[{idx:0,version:'7',when:3,tag:'retry',breakpoints:true}]}));
 await writeFile(retryFolder+'/retry.sql','ALTER TABLE communication_events ADD COLUMN phase_retry text;');
 await writer.query('BEGIN;LOCK TABLE communication_events IN ACCESS EXCLUSIVE MODE');let retries=0;const retryWaitMs:number[]=[];
 const blocked=applyJournalPhases(migrator,retryFolder,{lockTimeoutMs:60,retryDelayMs:10,maxAttempts:8,observe:e=>{if(e.event==='retry'){retries++;retryWaitMs.push(e.elapsedMs);}}});
 await new Promise(r=>setTimeout(r,160));const observedWaits=(await observer.query("SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type='Lock'")).rows[0].n;await writer.query('COMMIT');await blocked;assert.ok(retries>0);
 const movementFolder=folder+'/movement';await mkdir(movementFolder+'/meta',{recursive:true});
 await writeFile(movementFolder+'/meta/_journal.json',JSON.stringify({version:'7',dialect:'postgresql',entries:[{idx:0,version:'7',when:4,tag:'0431_operations_movement',breakpoints:true}]}));
 const fs=await import('node:fs/promises');const movementName=(await fs.readdir('migrations')).find(n=>n.startsWith('0431_'))!;await writeFile(movementFolder+'/0431_operations_movement.sql',await readFile('migrations/'+movementName,'utf8'));
 await owner.query(`CREATE TABLE users(id varchar PRIMARY KEY);CREATE TABLE deals(id serial PRIMARY KEY,stage text,owner text,pipeline text,record_class text,archived_at timestamp);INSERT INTO deals(stage,owner,pipeline,record_class) SELECT 'New Lead','synthetic-owner','sales','production' FROM generate_series(1,100000)`);
 let observations:any[]=[],stopped=false;
 await assert.rejects(()=>applyJournalPhases(migrator,movementFolder,{batchSize:500,afterPhase:async e=>{observations.push(e);if(e.phase===-1&&!stopped){stopped=true;throw new Error('synthetic interruption after committed batch')}}}),/synthetic interruption/);
 const progress=(await owner.query('SELECT * FROM crm_movement_baseline_progress')).rows[0];assert.equal(progress.last_id,500);assert.equal(progress.complete,false);assert.equal(Number((await owner.query("SELECT count(*) n FROM crm_deal_movements WHERE event_kind='baseline'")).rows[0].n),500);
 // A later changed deal's first captured before-state is its installation state.
 await writer.query("UPDATE deals SET stage='Review In Progress' WHERE id=90000");
 let running=true,writes=0,reads=0,maxWriteMs=0,maxReadMs=0;
 const traffic=(async()=>{while(running){let t=performance.now();await writer.query("UPDATE deals SET stage=CASE WHEN stage='New Lead' THEN 'Review In Progress' ELSE 'New Lead' END WHERE id=1");maxWriteMs=Math.max(maxWriteMs,performance.now()-t);writes++;t=performance.now();await observer.query('SELECT count(*) FROM communication_events WHERE contact_id>0');maxReadMs=Math.max(maxReadMs,performance.now()-t);reads++;await new Promise(r=>setTimeout(r,2));}})();
 const start=performance.now();try{await applyJournalPhases(migrator,movementFolder,{batchSize:1000,observe:e=>observations.push(e)});}finally{running=false;await traffic;}
 const elapsedMs=performance.now()-start;assert.ok(writes>1&&reads>1);assert.ok(maxWriteMs<1000&&maxReadMs<1000);
 assert.equal(Number((await owner.query("SELECT count(*) n FROM crm_deal_movements WHERE event_kind='baseline'")).rows[0].n),100000);assert.equal((await owner.query("SELECT after_state->>'stage' stage FROM crm_deal_movements WHERE deal_id=90000 AND event_kind='baseline'")).rows[0].stage,'New Lead');assert.equal((await owner.query('SELECT complete FROM crm_movement_baseline_progress')).rows[0].complete,true);
 const before=Number((await owner.query('SELECT count(*) n FROM crm_deal_movements')).rows[0].n);await applyJournalPhases(migrator,movementFolder);assert.equal(Number((await owner.query('SELECT count(*) n FROM crm_deal_movements')).rows[0].n),before);
 const invalidFolder=folder+'/invalid';await mkdir(invalidFolder+'/meta',{recursive:true});await writeFile(invalidFolder+'/meta/_journal.json',JSON.stringify({version:'7',dialect:'postgresql',entries:[{idx:0,version:'7',when:5,tag:'invalid',breakpoints:true}]}));await writeFile(invalidFolder+'/invalid.sql','CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS synthetic_retry_idx ON communication_events(contact_id);');
 await writer.query('UPDATE communication_events SET contact_id=1 WHERE id=2');await assert.rejects(()=>applyJournalPhases(migrator,invalidFolder),(e:any)=>e.code==='23505');assert.equal((await observer.query("SELECT indisvalid FROM pg_index WHERE indexrelid='synthetic_retry_idx'::regclass")).rows[0].indisvalid,false);await writer.query('UPDATE communication_events SET contact_id=2 WHERE id=2');await applyJournalPhases(migrator,invalidFolder);assert.equal((await observer.query("SELECT indisvalid FROM pg_index WHERE indexrelid='synthetic_retry_idx'::regclass")).rows[0].indisvalid,true);
 const lockWaits=(await owner.query("SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type='Lock' AND pid<>pg_backend_pid()")).rows[0].n;
 console.log(JSON.stringify({foreignKeyCommittedBeforeValidation:unvalidatedObserved,invalidConcurrentIndexRecovered:true,syntheticCommunicationRows:100000,syntheticDeals:100000,elapsedMs:Math.round(elapsedMs),writes,reads,maxWriteMs:Math.round(maxWriteMs),maxReadMs:Math.round(maxReadMs),shortLockRetries:retries,retryWaitMs,observedLockWaiters:observedWaits,remainingLockWaits:lockWaits,resumedFrom:500,batches:observations.filter(e=>e.phase===-1).length}));
 console.log('PASS separately committed phases release earlier table locks during later migrations (100000 synthetic communication rows).');
}finally{await Promise.allSettled([owner.end(),migrator.end(),writer.end(),observer.end()]);await cluster.stop();await rm(folder,{recursive:true,force:true});}
