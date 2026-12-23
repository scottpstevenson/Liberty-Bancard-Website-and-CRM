/** Journal-compatible phases with durable resumability. No application/provider imports. */
import type pg from 'pg';
import {readMigrationFiles} from 'drizzle-orm/migrator';
export type PhaseObservation={migration:number;phase:number;event:'committed'|'retry';attempt:number;elapsedMs:number};
type Options={lockTimeoutMs?:number;retryDelayMs?:number;maxAttempts?:number;batchSize?:number;observe?:(event:PhaseObservation)=>void;afterPhase?:(event:PhaseObservation)=>Promise<void>};
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export async function applyJournalPhases(client:pg.Client,folder:string,options:Options={}){
 const lockMs=Math.max(1,Math.min(options.lockTimeoutMs??1500,2000)),attempts=Math.max(1,Math.min(options.maxAttempts??5,8));
 const batch=Math.max(1,Math.min(options.batchSize??1000,5000));
 async function retry(migration:number,phase:number,work:()=>Promise<void>){
  for(let attempt=1;;attempt++){const start=Date.now();try{await work();const event={migration,phase,event:'committed' as const,attempt,elapsedMs:Date.now()-start};options.observe?.(event);await options.afterPhase?.(event);return;
   }catch(e:any){await client.query('ROLLBACK').catch(()=>{});if(!['55P03','40P01','40001'].includes(e.code)||attempt>=attempts)throw e;
    options.observe?.({migration,phase,event:'retry',attempt,elapsedMs:Date.now()-start});await sleep(options.retryDelayMs??100);}
  }
 }
 let locked=false;
 try{
  await client.query(`SET lock_timeout='${lockMs}ms'`);
  for(let n=0;n<attempts;n++){locked=(await client.query("SELECT pg_try_advisory_lock(hashtextextended('liberty:journal-migrations',0)) locked")).rows[0].locked;if(locked)break;await sleep(options.retryDelayMs??100);}
  if(!locked)throw new Error('Migration runner busy. Retry after the other runner completes.');
  await client.query(`CREATE SCHEMA IF NOT EXISTS drizzle;CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);CREATE TABLE IF NOT EXISTS drizzle.__migration_phases(migration_when bigint NOT NULL,migration_hash text NOT NULL,phase integer NOT NULL,committed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(migration_when,phase))`);
  const last=Number((await client.query('SELECT max(created_at) value FROM drizzle.__drizzle_migrations')).rows[0].value??-1);
  for(const migration of readMigrationFiles({migrationsFolder:folder})){
   if(migration.folderMillis<=last)continue;
   const retained=await client.query('SELECT DISTINCT migration_hash FROM drizzle.__migration_phases WHERE migration_when=$1',[migration.folderMillis]);
   if(retained.rows.some(r=>r.migration_hash!==migration.hash))throw new Error('An incomplete migration changed after a committed phase. Restore its reviewed SQL before resuming.');
   const phases=migration.sql.some(s=>/CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY/i.test(s))?migration.sql:[migration.sql.join('\n')];
   for(const [phase,text]of phases.entries()){
    if((await client.query('SELECT 1 FROM drizzle.__migration_phases WHERE migration_when=$1 AND phase=$2',[migration.folderMillis,phase])).rowCount)continue;
    const concurrent=/CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z_0-9]*)/i.exec(text);
    await retry(migration.folderMillis,phase,async()=>{
     if(concurrent){
      await client.query(`SET lock_timeout='${lockMs}ms'`);
      const invalid=await client.query('SELECT i.indisvalid,i.indisready FROM pg_index i WHERE i.indexrelid=to_regclass($1)',[concurrent[1]]);
      if(invalid.rows.length&&(!invalid.rows[0].indisvalid||!invalid.rows[0].indisready))await client.query('DROP INDEX CONCURRENTLY '+concurrent[1]);
      await client.query(text);
      await client.query('BEGIN');
     }else{await client.query('BEGIN');await client.query(`SET LOCAL lock_timeout='${lockMs}ms'`);await client.query(text);}
     await client.query('INSERT INTO drizzle.__migration_phases(migration_when,migration_hash,phase) VALUES($1,$2,$3)',[migration.folderMillis,migration.hash,phase]);await client.query('COMMIT');
    });
   }
   if(migration.sql.some(s=>s.includes('-- migrate:deal-baseline-batches'))){
    for(;;){let complete=false;
     await retry(migration.folderMillis,-1,async()=>{
      await client.query('BEGIN');await client.query(`SET LOCAL lock_timeout='${lockMs}ms'`);
      const progress=(await client.query('SELECT * FROM crm_movement_baseline_progress WHERE singleton FOR UPDATE')).rows[0];
      if(progress.complete){complete=true;await client.query('COMMIT');return;}
      const ids=(await client.query('SELECT id FROM deals WHERE id>$1 AND id<=$2 ORDER BY id LIMIT $3 FOR SHARE',[progress.last_id,progress.high_water,batch])).rows.map(r=>r.id);
      if(ids.length){
       // Read after obtaining row locks: an earlier concurrent writer has now
       // committed its captured before-state. New writes wait for this batch only.
       await client.query(`INSERT INTO crm_deal_movements(deal_id,event_kind,recorded_at,after_state)
        SELECT d.id,'baseline',c.started_at,coalesce(first_event.before_state,jsonb_build_object('stage',d.stage,'owner',d.owner,'pipeline',d.pipeline,'recordClass',d.record_class,'archived',d.archived_at IS NOT NULL))
        FROM deals d CROSS JOIN crm_movement_coverage c LEFT JOIN LATERAL(SELECT event_kind,before_state FROM crm_deal_movements WHERE deal_id=d.id AND event_kind<>'baseline' ORDER BY recorded_at,id LIMIT 1)first_event ON true
        WHERE d.id=ANY($1::int[]) AND first_event.event_kind IS DISTINCT FROM 'created'
         AND NOT EXISTS(SELECT 1 FROM crm_deal_movements existing WHERE existing.deal_id=d.id AND existing.event_kind='baseline')`,[ids]);
       await client.query('UPDATE crm_movement_baseline_progress SET last_id=$1 WHERE singleton',[ids[ids.length-1]]);
      }else{await client.query('UPDATE crm_movement_baseline_progress SET complete=true WHERE singleton');complete=true;}
      await client.query('COMMIT');
     });if(complete)break;
    }
   }
   await retry(migration.folderMillis,-2,async()=>{await client.query('BEGIN');await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migration.hash,migration.folderMillis]);await client.query('COMMIT');});
  }
 }finally{await client.query('ROLLBACK').catch(()=>{});await client.query("SET lock_timeout=DEFAULT").catch(()=>{});if(locked)await client.query("SELECT pg_advisory_unlock(hashtextextended('liberty:journal-migrations',0))").catch(()=>{});}
}
