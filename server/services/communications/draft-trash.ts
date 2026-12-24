import {listRemovedCampaignSteps,previewDraftStepRestore,restoreDraftStep} from './draft-step-trash';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from '../records-command';
import {WorkCommandError,type WorkActor} from '../work-item-command';
import {auditChange} from '../audit-change';
export const draftTrashIntent=z.object({kind:z.enum(['campaign','sequence']),id:z.number().int().positive(),operation:z.enum(['trash','restore']),reason:z.string().trim().min(8).max(1000)}).strict();
export const draftTrashCommit=draftTrashIntent.extend({fingerprint:z.string().length(64),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict();
type Intent=z.infer<typeof draftTrashIntent>;
const table=(kind:Intent['kind'])=>sql.raw(kind==='campaign'?'campaigns':'follow_up_sequences');
async function inspect(tx:RecordsTx,actor:WorkActor,input:Intent){
 const p=await recordsActor(tx,actor,true);
 const r=recordRows(await tx.execute(sql`SELECT * FROM ${table(input.kind)} WHERE id=${input.id} FOR UPDATE`))[0];
 if(!r||(p.role!=='admin'&&r.created_by!==p.id&&r.created_by!==p.email))throw new WorkCommandError('Draft unavailable',404);
 const trash=recordRows(await tx.execute(sql`SELECT * FROM crm_draft_trash WHERE kind=${input.kind} AND object_id=${input.id} FOR UPDATE`))[0];
 const reasons:string[]=[],deps:Record<string,any[]>={};
 const read=async(key:string,q:ReturnType<typeof sql>)=>{deps[key]=recordRows(await tx.execute(q));return deps[key];};
 const col=sql.raw(input.kind==='campaign'?'campaign_id':'sequence_id');
 await read('steps',sql`SELECT * FROM ${sql.raw(input.kind==='campaign'?'campaign_steps':'sequence_steps')} WHERE ${col}=${input.id} ORDER BY id FOR SHARE`);
 if((await read('packages',sql`SELECT id,lifecycle_state FROM sfp_campaign_package_versions WHERE ${col}=${input.id}`)).length)reasons.push('Pinned package revisions and their history use the immutable paired workflow.');
 if(input.operation==='restore'){
  if(trash?.state!=='trashed'||r.status!=='trashed')reasons.push('This draft is not in Trash.');
 }else{
  if(trash?.state==='trashed'||r.status==='trashed')reasons.push('This draft is already in Trash.');
  if(input.kind==='campaign'){
   if(!['draft','archived'].includes(r.status))reasons.push('Only local draft campaigns can move to Trash.');
   if([r.total_sent,r.total_opened,r.total_replied,r.total_bounced,r.total_unsubscribed].some(n=>Number(n)>0))reasons.push('Sent campaign history is retained outside draft Trash.');
   const messages=await read('messages',sql`SELECT * FROM outbound_messages WHERE campaign_id=${input.id} ORDER BY id FOR UPDATE`);
   if(messages.some(m=>m.ghl_message_id||m.sending_at||m.sent_at||m.opened_at||m.replied_at||m.bounced_at||!['queued','scheduled','cancelled'].includes(m.status)))reasons.push('Provider-linked, claimed or historical messages prevent draft deletion.');
   const runs=await read('runs',sql`SELECT * FROM campaign_queue_runs WHERE campaign_id=${input.id} ORDER BY id FOR UPDATE`);
   if(runs.some(q=>q.claim_token||q.lease_expires_at||q.state==='running'))reasons.push('A queue worker has claimed this campaign. Wait for its governed recovery.');
   await read('previews',sql`SELECT id,status,targeting_hash,expires_at FROM campaign_previews WHERE campaign_id=${input.id} ORDER BY id FOR UPDATE`);
  }else{
   if(!['draft','paused'].includes(r.status)||r.trigger_type!=='manual')reasons.push('Only paused/manual local draft sequences can move to Trash.');
   if((await read('providerMappings',sql`SELECT id FROM ghl_workflow_mappings WHERE sequence_name=${r.name} AND ghl_workflow_id IS NOT NULL`)).length)reasons.push('This sequence has a native provider workflow.');
   if((await read('warmRevisions',sql`SELECT id FROM website_warm_revisions WHERE source_sequence_id=${input.id}`)).length)reasons.push('Reviewed website journey revisions remain retained.');
   const pending=await read('pendingIntents',sql`SELECT * FROM post_enrichment_enrollment_intents WHERE sequence_id=${input.id} ORDER BY id FOR UPDATE`);
   if(pending.some(i=>i.status==='processing'||i.status==='completed'||i.claim_token||i.lease_expires_at))reasons.push('Claimed or completed intake enrollment work prevents draft deletion.');
   const members=await read('enrollments',sql`SELECT * FROM sequence_enrollments WHERE sequence_id=${input.id} ORDER BY id FOR UPDATE`);
   if(members.some(e=>e.status==='active'&&e.next_action_at&&new Date(e.next_action_at)<=new Date()))reasons.push('Due enrollment work must finish its existing pause/recovery review before deletion.');
   if(members.length&&deps.steps.some(s=>!['email','sms','wait'].includes(s.action_type)))reasons.push('Scheduled call or task steps require their existing work controls before deletion.');
   if(members.some(e=>Number(e.current_step)>0||e.website_admission_id||e.metadata?.canonicalRelease||!['active','paused'].includes(e.status)))reasons.push('Started, released, website or historical journeys prevent draft deletion.');
   if((await read('sendLogs',sql`SELECT id,status FROM outbound_send_log WHERE sequence_id=${input.id} OR sequence_enrollment_id IN(SELECT id FROM sequence_enrollments WHERE sequence_id=${input.id}) ORDER BY id`)).length)reasons.push('Retained send attempts prevent draft deletion.');
   if((await read('events',sql`SELECT id FROM communication_events WHERE sequence_id=${input.id} LIMIT 1`)).length)reasons.push('Communication history prevents draft deletion.');
  }
 }
 return {row:r,trash,reasons,dependencies:Object.fromEntries(Object.entries(deps).map(([k,v])=>[k,v.length])),fingerprint:recordsHash([input,p.id,p.authEpoch,p.accountVersion,p.role,r,trash??null,deps])};
}
export async function previewDraftTrash(actor:WorkActor,raw:unknown){
 if((raw as any)?.kind==='campaign_step')return previewDraftStepRestore(actor,raw);
 const input=draftTrashIntent.parse(raw);
 return db.transaction(async tx=>{const v=await inspect(tx,actor,input);return {kind:input.kind,id:input.id,name:v.row.name,operation:input.operation,eligible:!v.reasons.length,reasons:v.reasons,dependencies:v.dependencies,fingerprint:v.fingerprint,providerEffects:0,resumesWork:false};});
}
export async function commandDraftTrash(actor:WorkActor,raw:unknown){
 if((raw as any)?.kind==='campaign_step')return restoreDraftStep(actor,raw);
 const input=draftTrashCommit.parse(raw);
 return recordsCommand(actor,input.commandId,'local_draft_trash',input,async tx=>{
  const {fingerprint,commandId,confirmed,...intent}=input;
  const v=await inspect(tx,actor,intent);
  if(v.reasons.length||fingerprint!==v.fingerprint)throw new WorkCommandError(v.reasons.join(' ')||'Draft or scheduled work changed. Review again; nothing changed.',409);
  if(input.operation==='trash'){
   if(input.kind==='campaign'){
    await tx.execute(sql`UPDATE outbound_messages SET status='cancelled',scheduled_for=NULL,error='DRAFT_IN_TRASH',metadata=CASE WHEN metadata ? 'draftTrashHold' THEN metadata ELSE coalesce(metadata,'{}'::jsonb)||jsonb_build_object('draftTrashHold',${commandId}::text) END WHERE campaign_id=${input.id}`);
    await tx.execute(sql`UPDATE campaign_queue_items SET disposition='excluded',reason_code='DRAFT_IN_TRASH',completed_at=now() WHERE queue_run_id IN(SELECT id FROM campaign_queue_runs WHERE campaign_id=${input.id}) AND disposition='pending'`);
    await tx.execute(sql`UPDATE campaign_queue_runs SET state='cancelled',failure_code='DRAFT_IN_TRASH',claim_token=NULL,lease_expires_at=NULL,completed_at=now() WHERE campaign_id=${input.id}`);
    await tx.execute(sql`UPDATE campaign_previews SET expires_at=least(coalesce(expires_at,now()),now()) WHERE campaign_id=${input.id}`);
    await tx.execute(sql`UPDATE campaigns SET status='trashed',approved_revision=NULL,content_revision=content_revision+1,updated_at=now() WHERE id=${input.id}`);
   }else{
    await tx.execute(sql`UPDATE sequence_enrollments SET status='paused',next_action_at=NULL,paused_at=now(),updated_at=now(),metadata=CASE WHEN metadata ? 'draftTrashHold' THEN metadata ELSE coalesce(metadata,'{}'::jsonb)||jsonb_build_object('draftTrashHold',${commandId}::text) END WHERE sequence_id=${input.id}`);
    await tx.execute(sql`UPDATE post_enrichment_enrollment_intents SET status='cancelled',eligible_after=NULL,last_error_code='DRAFT_IN_TRASH',last_error='Local sequence moved to Trash',updated_at=now() WHERE sequence_id=${input.id} AND status IN('pending','failed','cancelled')`);
    await tx.execute(sql`UPDATE follow_up_sequences SET status='trashed',version=version+1,updated_at=now() WHERE id=${input.id}`);
   }
   await tx.execute(sql`INSERT INTO crm_draft_trash(kind,object_id,state,before_snapshot,reason,trashed_by) VALUES(${input.kind},${input.id},'trashed',${JSON.stringify(v.row)}::jsonb,${input.reason},${actor.id}) ON CONFLICT(kind,object_id) DO UPDATE SET state='trashed',version=crm_draft_trash.version+1,before_snapshot=excluded.before_snapshot,reason=excluded.reason,trashed_by=excluded.trashed_by,trashed_at=now(),restored_by=NULL,restored_at=NULL`);
  }else{
   await tx.execute(sql`UPDATE crm_draft_trash SET state='restored',version=version+1,restored_by=${actor.id},restored_at=now() WHERE kind=${input.kind} AND object_id=${input.id}`);
   if(input.kind==='campaign')await tx.execute(sql`UPDATE campaigns SET status='draft',approved_revision=NULL,content_revision=content_revision+1,updated_at=now() WHERE id=${input.id}`);
   else await tx.execute(sql`UPDATE follow_up_sequences SET status='paused',retired_at=NULL,version=version+1,updated_at=now() WHERE id=${input.id}`);
  }
  await auditChange({userId:actor.id,action:'draft_'+input.operation,entityType:input.kind,entityId:input.id,before:{status:v.row.status},after:{status:input.operation==='trash'?'trashed':input.kind==='campaign'?'draft':'paused'},details:{commandId,reason:input.reason,dependencies:v.dependencies,providerEffects:0,resumesWork:false,historyRetained:true}},tx);
  return {kind:input.kind,id:input.id,state:input.operation==='trash'?'trashed':'restored',providerEffects:0,resumesWork:false};
 },true);
}
export async function listDraftTrash(actor:WorkActor,raw:unknown){
 if((raw as any)?.kind==='campaign_step')return listRemovedCampaignSteps(actor,raw);
 const input=z.object({kind:z.enum(['campaign','sequence']).default('campaign'),state:z.enum(['available','trashed']).default('available'),after:z.coerce.number().int().min(0).default(0)}).strict().parse(raw);
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor,true),scope=p.role==='admin'?sql`TRUE`:sql`(r.created_by=${p.id} OR r.created_by=${p.email})`;
  const rows=recordRows(await tx.execute(sql`SELECT r.id,r.name,r.status,t.reason,t.trashed_at AS "trashedAt" FROM ${table(input.kind)} r LEFT JOIN crm_draft_trash t ON t.kind=${input.kind} AND t.object_id=r.id WHERE ${scope} AND r.id>${input.after} AND ${input.state==='trashed'?sql`t.state='trashed'`:sql`coalesce(r.status,'')<>'trashed'`} ORDER BY r.id LIMIT 26`));
  return {items:rows.slice(0,25),nextCursor:rows.length>25?rows[24].id:null,providerEffects:0};
 });
}
