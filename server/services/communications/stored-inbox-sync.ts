import type {Pool} from 'pg';
/** Bounded local catch-up of durable writers. Never runs on a GET or calls GHL. */
export async function backfillStoredInbox(pool:Pool,limit=50){
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('INBOX_BATCH_INVALID');
 const tx=await pool.connect();try{
  await tx.query('BEGIN');let observed=0;
  for(const source of ['canonical','audit','site']){
   const {rows:[cursor]}=await tx.query('SELECT last_id FROM crm_inbox_backfill_progress WHERE source=$1 FOR UPDATE SKIP LOCKED',[source]);if(!cursor)continue;
   const table=source==='canonical'?'communication_events':source==='audit'?'audit_logs':'live_chats',fn=source==='canonical'?'crm_store_inbox_event':source==='audit'?'crm_store_inbox_audit':'crm_store_inbox_chat';
   const {rows}=await tx.query(`SELECT e.id,${fn}(e) FROM ${table} e WHERE id>$1 ORDER BY id LIMIT $2`,[cursor.last_id,limit]);
   if(rows.length)await tx.query('UPDATE crm_inbox_backfill_progress SET last_id=$2,updated_at=now() WHERE source=$1',[source,rows.at(-1).id]);else if(source==='site')await tx.query("UPDATE crm_inbox_backfill_progress SET last_id=0 WHERE source='site'");observed+=rows.length;
  }
  await tx.query('COMMIT');return {observed,providerEffects:0};
 }catch(e){await tx.query('ROLLBACK');throw e;}finally{tx.release();}
}
