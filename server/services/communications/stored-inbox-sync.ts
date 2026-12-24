import type {Pool,PoolClient} from 'pg';
type Reader={query:(text:string,values?:unknown[])=>Promise<{rows:any[]}>};
/** One retained local source of older messages. `relevant` keeps outbound mail and unrelated audit rows out of the copy. */
const HISTORY=[
 {key:'canonical',table:'communication_events',store:"CASE WHEN e.channel='voicemail' THEN crm_store_inbox_voicemail(e) ELSE crm_store_inbox_event(e) END",
  relevant:"e.direction='inbound' AND e.provider='ghl' AND e.channel IN('email','sms','chat','voicemail')"},
 {key:'audit',table:'audit_logs',store:'crm_store_inbox_audit(e)',relevant:"e.action IN('inbound_message_processed','inbound_email_received','email_inbound')"},
 {key:'site',table:'live_chats',store:'crm_store_inbox_chat(e)',relevant:'true'},
] as const;
type HistoryKey=typeof HISTORY[number]['key'];
/** The marker holds the lowest id already copied; 0 means every older row has been read. No row means loading has not started. */
const marker=(key:HistoryKey)=>key+':newest';
const SCAN_PER_ITEM=20;
/** Bounded local copy of retained messages into the stored Inbox, newest first. Never runs on a GET and never calls a
 * provider: every statement reads and writes this database only. New messages arrive through the 0454/0466 triggers. */
export async function backfillStoredInbox(pool:Pool,limit=50,budgetMs=0){
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('INBOX_BATCH_INVALID');
 const deadline=Date.now()+Math.min(20_000,Math.max(0,budgetMs));let observed=0,open=true;
 do{const batch=await copyBatch(pool,limit);observed+=batch.observed;open=batch.open;}while(open&&Date.now()<deadline);
 return {observed,complete:!open,providerEffects:0 as const};
}
async function copyBatch(pool:Pool,limit:number){
 const tx=await pool.connect();try{
  await tx.query('BEGIN');await tx.query("SET LOCAL lock_timeout='2s'");let observed=0,open=false;
  // A refused or missing routine holds only its own source; it stays "not started" and the others continue.
  const {rows:[routines]}=await tx.query("SELECT to_regprocedure('crm_store_inbox_voicemail(communication_events)') IS NOT NULL AND to_regprocedure('crm_store_inbox_event(communication_events)') IS NOT NULL AS canonical,to_regprocedure('crm_store_inbox_audit(audit_logs)') IS NOT NULL AS audit,to_regprocedure('crm_store_inbox_chat(live_chats)') IS NOT NULL AS site");
  for(const source of HISTORY){
   if(!routines[source.key])continue;
   await tx.query(`INSERT INTO crm_inbox_backfill_progress(source,last_id) SELECT $1,coalesce(max(id),0)+1 FROM ${source.table} ON CONFLICT DO NOTHING`,[marker(source.key)]);
   const {rows:[cursor]}=await tx.query('SELECT last_id::bigint::text AS last_id FROM crm_inbox_backfill_progress WHERE source=$1 FOR UPDATE SKIP LOCKED',[marker(source.key)]);
   if(!cursor)continue; // Another worker holds this source.
   if(Number(cursor.last_id)>0){
    const {rows:[window]}=await tx.query(`SELECT min(id)::text AS low,count(*)::int AS scanned FROM (SELECT id FROM ${source.table} WHERE id<$1 ORDER BY id DESC LIMIT $2) w`,[cursor.last_id,limit*SCAN_PER_ITEM]);
    if(window.scanned){
     observed+=await copyWindow(tx,source,window.low,cursor.last_id);
    }
    const next=window.scanned===limit*SCAN_PER_ITEM?window.low:'0';
    await tx.query('UPDATE crm_inbox_backfill_progress SET last_id=$2,updated_at=now() WHERE source=$1',[marker(source.key),next]);
    if(next!=='0')open=true;
    continue;
   }
   await tx.query('UPDATE crm_inbox_backfill_progress SET updated_at=now() WHERE source=$1',[marker(source.key)]);
   // Website chats change after they are first copied (contact linked, chat closed), so they are re-read in a slow cycle.
   if(source.key==='site'){
    const {rows:[cycle]}=await tx.query("SELECT last_id::text AS last_id FROM crm_inbox_backfill_progress WHERE source='site' FOR UPDATE SKIP LOCKED");if(!cycle)continue;
    const {rows}=await tx.query('SELECT e.id,crm_store_inbox_chat(e) FROM live_chats e WHERE id>$1 ORDER BY id LIMIT $2',[cycle.last_id,limit]);
    await tx.query("UPDATE crm_inbox_backfill_progress SET last_id=$1,updated_at=now() WHERE source='site'",[rows.length?rows.at(-1).id:0]);observed+=rows.length;
   }
  }
  await tx.query('COMMIT');return {observed,open};
 }catch(e){await tx.query('ROLLBACK');throw e;}finally{tx.release();}
}
/** One damaged old message must not stop the rest: the window is copied together, or row by row when a row is refused. */
async function copyWindow(tx:PoolClient,source:typeof HISTORY[number],low:string,high:string){
 const from=`FROM ${source.table} e WHERE e.id>=$1 AND e.id<$2 AND ${source.relevant}`;
 await tx.query('SAVEPOINT inbox_window');
 try{const {rows}=await tx.query(`SELECT e.id,${source.store} ${from} ORDER BY e.id DESC`,[low,high]);await tx.query('RELEASE SAVEPOINT inbox_window');return rows.length;}
 catch(error:any){await tx.query('ROLLBACK TO SAVEPOINT inbox_window');if(!isRowFault(error))throw error;}
 const {rows}=await tx.query(`SELECT e.id ${from} ORDER BY e.id DESC`,[low,high]);let copied=0;const refused:string[]=[];
 for(const row of rows){
  await tx.query('SAVEPOINT inbox_row');
  try{await tx.query(`SELECT ${source.store} FROM ${source.table} e WHERE e.id=$1`,[row.id]);copied++;}
  catch(error:any){await tx.query('ROLLBACK TO SAVEPOINT inbox_row');if(!isRowFault(error))throw error;refused.push(String(row.id));}
 }
 console.error(`[InboxHistory] ${source.table}: ${refused.length} older row(s) could not be copied and were skipped ids=${refused.slice(0,20).join(',')}`);
 return copied;
}
/** Bad data (22), a broken rule (23) or a routine's own refusal (P0). Lock waits, timeouts and lost connections still retry later. */
const isRowFault=(error:any)=>/^(22|23|P0)/.test(String(error?.code??''));
export type InboxHistory={state:'not_started'|'loading'|'done';percent:number;checkedAt:string|null};
/** Honest per-source progress. A source with nothing older to copy is done; an unstarted source is never reported as complete. */
export async function inboxHistory(db:Reader):Promise<Record<HistoryKey,InboxHistory>>{
 const {rows}=await db.query(`SELECT s.key,p.last_id::text AS last_id,p.updated_at,s.top::text AS top FROM (
  SELECT 'canonical' AS key,(SELECT max(id) FROM communication_events) AS top UNION ALL SELECT 'audit',(SELECT max(id) FROM audit_logs)
  UNION ALL SELECT 'site',(SELECT max(id) FROM live_chats)) s LEFT JOIN crm_inbox_backfill_progress p ON p.source=s.key||':newest'`);
 return Object.fromEntries(rows.map(row=>{
  const top=Number(row.top??0),low=row.last_id===null?null:Number(row.last_id);
  const state=low===0||(low===null&&top===0)?'done':low===null?'not_started':'loading';
  return [row.key,{state,percent:state==='done'?100:state==='not_started'?0:Math.min(99,Math.max(0,Math.floor(100*(1-(low!-1)/Math.max(top,1))))),checkedAt:row.updated_at?.toISOString()??null}];
 })) as Record<HistoryKey,InboxHistory>;
}
export const historyKeyForSource=(source:string):HistoryKey=>source==='email_audit'?'audit':source==='live_chat'?'site':'canonical';
