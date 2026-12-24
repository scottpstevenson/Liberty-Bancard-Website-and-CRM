import type {Pool} from 'pg';
import {DEADLINE_CHECK_KEY,WORKFLOW_WATCH_KEY,DEADLINE_CHECK_EVERY_MS,type DeadlineCheck,type WorkflowWatch} from './deadline-checks';
import {directoryFreshness} from './directory-refresh';
import {historyKeyForSource,inboxHistory} from './stored-inbox-sync';
import {crmInboxSources} from '../../../shared/inbox-worklist';
/** Two missed runs, so one slow tick is not reported as late. */
export const DEADLINE_CHECK_LATE_MS=DEADLINE_CHECK_EVERY_MS*3;
type Run='never_run'|'on_time'|'late';
const run=(at:string|null|undefined,now:number,lateMs:number):Run=>!at||!Number.isFinite(Date.parse(at))?'never_run':now-Date.parse(at)>lateMs?'late':'on_time';
/** Saved results only: this read starts no job and calls no provider. */
export async function readLocalJobHealth(pool:Pool,now=Date.now()){
 const {rows}=await pool.query("SELECT key,value FROM system_settings WHERE key=ANY($1)",[[DEADLINE_CHECK_KEY,WORKFLOW_WATCH_KEY,'workflow_executor_heartbeat']]);
 const saved=new Map(rows.map(row=>[row.key,row.value]));
 const deadlines=(saved.get(DEADLINE_CHECK_KEY)??null) as DeadlineCheck|null,watch=(saved.get(WORKFLOW_WATCH_KEY)??null) as WorkflowWatch|null;
 const executorAt=saved.get('workflow_executor_heartbeat')?.observedAt??null;
 const history=await inboxHistory(pool);
 const {rows:accounts}=await pool.query('SELECT source,max(last_read_at) AS read FROM crm_communication_accounts GROUP BY source');
 const {rows:newest}=await pool.query(`SELECT source_item_type,source_namespace='audit:local' AS audit,max(coalesce(source_received_at,created_at AT TIME ZONE 'UTC')) AS at FROM inbox_items GROUP BY 1,2`);
 const newestFor=(source:string)=>{const type=source==='email_audit'||source==='ghl_email'?'email':source==='live_chat'?'site':source.replace('ghl_','')==='chat'?'ghl_chat':source.replace('ghl_','');
  return newest.filter(r=>r.source_item_type===type&&(type!=='email'||!!r.audit===(source==='email_audit'))).map(r=>r.at?.toISOString()).filter(Boolean).sort().at(-1)??null;};
 return {asOf:new Date(now).toISOString(),
  deadlines:{run:run(deadlines?.observedAt,now,DEADLINE_CHECK_LATE_MS),result:deadlines},
  workflows:{run:run(watch?.observedAt,now,DEADLINE_CHECK_LATE_MS),watch,stepsRunAt:executorAt},
  directory:await directoryFreshness(pool,now),
  sources:crmInboxSources.map(source=>({source,history:history[historyKeyForSource(source)],newestMessageAt:newestFor(source),
   lastSyncAt:accounts.find(a=>a.source===(source.startsWith('ghl')?'ghl':source==='live_chat'?'site_chat':null))?.read?.toISOString()??null})),
  providerEffects:0 as const};
}
