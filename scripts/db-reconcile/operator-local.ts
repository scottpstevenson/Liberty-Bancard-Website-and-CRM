import {dirname} from 'node:path';
import adoption from '../../server/database-adoption.json';
import {pool} from '../../server/db';
import {operate} from './operate';
import {writeFileSync,readFileSync,statSync} from 'node:fs';
import {getGhlSyncControl} from '../../server/services/ghl-sync-control';
import {digest,verifyTarget,verifyBuild} from '../../server/database-release';
import {verifyEffects} from './verify-effects';
const mode=process.env.OP_MODE;
try {
 if(mode==='read'){
   const view=await pool.query(`SELECT current_setting('transaction_read_only') AS ro,
    value=$1::jsonb AS stable FROM system_settings WHERE key='ghlSyncControl'`,[JSON.stringify(await getGhlSyncControl())]);
   console.log("SAFE readonly", view.rows[0]);
 }else if(mode==='verify') {
   verifyBuild();
   await verifyTarget(pool);
   const c=await pool.connect();
   try {
     await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
     const {checks,data}=await verifyEffects(c);
     const ctl=await getGhlSyncControl();
     console.log("SAFE live",checks.length,checks.filter(x=>x.status==="exact_reference").length,data.length,"crm",ctl.enabled,"consent",ctl.permissionsEnabled,"transition",ctl.transitioning,"epoch",ctl.epoch);
   } finally {await c.query("ROLLBACK");c.release();}
 }else if(mode==='rehearse'||mode==='apply'){
   const file=process.env.EVIDENCE_FILE!;
   if(!file || statSync(dirname(file)).mode&0o077 || !/^[0-9a-f]{64}$/.test(process.env.BACKUP_SHA256??'')) throw Error("Private evidence location and backup required");
   if(mode==='apply'){
     const bytes=readFileSync(process.env.REHEARSAL_PROOF!);
     const proof=JSON.parse(bytes.toString());
     if(digest(bytes)!==process.env.REHEARSAL_SHA256 || proof.backup!==process.env.BACKUP_SHA256 ||
       proof.catalog!==adoption.catalog || proof.ledger!==adoption.ledger ||
       proof.backup!==JSON.parse(readFileSync('scripts/db-reconcile/evidence/0360_downgrade_undated_valid_email_status.json','utf8')).backup)
       throw Error('Unapproved rehearsal');
   }
   const {groups,evidence}=await operate(mode);
   const {journal,effects,...catalog}=groups;
   const proof={groups,evidence,ledger:digest(JSON.stringify(journal)),catalog:digest(JSON.stringify(catalog)),backup:process.env.BACKUP_SHA256,observedAt:new Date().toISOString()};
   writeFileSync(process.env.EVIDENCE_FILE!,JSON.stringify(proof),{mode:0o600});
   console.log("SAFE",mode,proof.ledger,proof.catalog,effects.join(','),evidence.checks.length,evidence.data.length);
 } else throw Error("Expected explicit operation mode");
} catch(e:any) {
 const text=String(e.message);
 const known=e.code==='P0001' || text.match(/^(Unreviewed catalog difference|Incomplete catalog evidence|Excessive reader access|Unexpected consent control|Data invariant failed|Incomplete data evidence|Protected cohort|Expected private|GHL_|Unexpected migration history|Database release blocked|Unrecognized history|Expected values|permission denied|role |relation |column |function |syntax error|cannot |invalid |operator does not exist|duplicate key|value too long|connection |connect |unable to verify|certificate|read-only|canceling statement|unrecognized configuration)/i);
 console.log('SAFE error',e.code,known?text.split('\n')[0].slice(0,140):'suppressed',e.position, String(e.stack).split('\n').filter((x:string)=>x.includes('db-reconcile/')).map((x:string)=>x.split('db-reconcile/')[1].slice(0,45)).join(' '));
 process.exitCode=1;
}finally{await pool.end();}
