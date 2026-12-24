import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db';
import {recordsActor,recordsCommand,recordsHash,recordRows,type RecordsTx} from '../records-command';
import {WorkCommandError,type WorkActor} from '../work-item-command';
import {auditChange} from '../audit-change';
const intent=z.object({kind:z.literal('campaign_step'),id:z.number().int().positive(),operation:z.literal('restore'),reason:z.string().trim().min(8).max(1000)}).strict();
async function parent(tx:RecordsTx,actor:WorkActor,id:number){
 const p=await recordsActor(tx,actor,true),r=recordRows(await tx.execute(sql`SELECT * FROM campaigns WHERE id=${id} FOR UPDATE`))[0];
 if(!r||(p.role!=='admin'&&r.created_by!==p.id&&r.created_by!==p.email))throw new WorkCommandError('Step unavailable',404);
 return r;
}
async function checkEditable(tx:RecordsTx,c:any){
 if(c.status!=='draft'||Number(c.total_sent)>0||recordRows(await tx.execute(sql`SELECT 1 FROM sfp_campaign_package_versions WHERE campaign_id=${c.id} LIMIT 1`)).length||recordRows(await tx.execute(sql`SELECT 1 FROM outbound_messages WHERE campaign_id=${c.id} AND (sent_at IS NOT NULL OR ghl_message_id IS NOT NULL OR status='sending') LIMIT 1`)).length)throw new WorkCommandError('Only unpinned, unsent local draft steps can be removed or restored.',409);
}
/** Called inside the existing campaign edit lock/approval transaction. The
 * active step leaves the executable step list, but its complete row is retained. */
export async function retainEditableCampaignStep(tx:RecordsTx,actor:WorkActor,campaignId:number,stepId:number){
 const c=await parent(tx,actor,campaignId);await checkEditable(tx,c);
 const rows=recordRows(await tx.execute(sql`SELECT * FROM campaign_steps WHERE id=${stepId} AND campaign_id=${campaignId} FOR UPDATE`));
 if(!rows.length)throw new WorkCommandError('Step changed. Refresh before removing.',409);
 if(recordRows(await tx.execute(sql`SELECT 1 FROM outbound_messages WHERE step_id=${stepId} UNION ALL SELECT 1 FROM campaign_queue_items WHERE step_id=${stepId} LIMIT 1`)).length)throw new WorkCommandError('Queued or historical step references must remain unchanged.',409);
 await tx.execute(sql`INSERT INTO crm_campaign_step_trash(step_id,campaign_id,state,snapshot,removed_by) SELECT id,campaign_id,'trashed',to_jsonb(s),${actor.id} FROM campaign_steps s WHERE id=${stepId} ON CONFLICT(step_id) DO UPDATE SET state='trashed',snapshot=excluded.snapshot,removed_by=excluded.removed_by,removed_at=now(),restored_by=NULL,restored_at=NULL,version=crm_campaign_step_trash.version+1`);
 await tx.execute(sql`DELETE FROM campaign_steps WHERE id=${stepId} AND campaign_id=${campaignId}`);
 await auditChange({userId:actor.id,action:'campaign_step_moved_to_trash',entityType:'campaign_step',entityId:stepId,details:{campaignId,undoRetained:true,providerEffects:0}},tx);
}
async function inspect(tx:RecordsTx,actor:WorkActor,id:number){
 const candidate=recordRows(await tx.execute(sql`SELECT campaign_id FROM crm_campaign_step_trash WHERE step_id=${id}`))[0];
 if(!candidate)throw new WorkCommandError('Step unavailable',404);
 const c=await parent(tx,actor,candidate.campaign_id);await checkEditable(tx,c);
 const r=recordRows(await tx.execute(sql`SELECT * FROM crm_campaign_step_trash WHERE step_id=${id} FOR UPDATE`))[0];
 const collision=recordRows(await tx.execute(sql`SELECT id FROM campaign_steps WHERE id=${id} OR (campaign_id=${c.id} AND step_order=${Number(r.snapshot.step_order)})`));
 const reasons=r.state!=='trashed'?['This step has already been restored.']:collision.length?['The original step position is occupied. Review the draft order before restoring.']:[];
 return {c,r,reasons,fingerprint:recordsHash([actor,c,r,collision])};
}
export async function previewDraftStepRestore(actor:WorkActor,raw:unknown){const i=intent.parse(raw);return db.transaction(async tx=>{const v=await inspect(tx,actor,i.id);return {kind:i.kind,id:i.id,name:v.r.snapshot.subject??`Step ${i.id}`,operation:'restore',eligible:!v.reasons.length,reasons:v.reasons,dependencies:{retainedStep:1},fingerprint:recordsHash([i,v.fingerprint]),providerEffects:0,resumesWork:false};});}
export async function restoreDraftStep(actor:WorkActor,raw:unknown){
 const i=intent.extend({fingerprint:z.string().length(64),commandId:z.string().uuid(),confirmed:z.literal(true)}).parse(raw);
 return recordsCommand(actor,i.commandId,'restore_campaign_step',i,async tx=>{
  const v=await inspect(tx,actor,i.id),{fingerprint,commandId,confirmed,...body}=i;
  if(v.reasons.length||fingerprint!==recordsHash([body,v.fingerprint]))throw new WorkCommandError(v.reasons.join(' ')||'Draft changed. Review step recovery again.',409);
  await tx.execute(sql`INSERT INTO campaign_steps SELECT (jsonb_populate_record(NULL::campaign_steps,${JSON.stringify(v.r.snapshot)}::jsonb)).*`);
  await tx.execute(sql`UPDATE crm_campaign_step_trash SET state='restored',version=version+1,restored_by=${actor.id},restored_at=now() WHERE step_id=${i.id}`);
  await tx.execute(sql`UPDATE campaigns SET approved_revision=NULL,content_revision=content_revision+1,updated_at=now() WHERE id=${v.c.id}`);
  await auditChange({userId:actor.id,action:'campaign_step_restored_from_trash',entityType:'campaign_step',entityId:i.id,details:{campaignId:v.c.id,reason:i.reason,commandId,providerEffects:0,resumesWork:false}},tx);
  return {kind:i.kind,id:i.id,state:'restored',providerEffects:0,resumesWork:false};
 },true);
}
export async function listRemovedCampaignSteps(actor:WorkActor,raw:any){
 const i=z.object({kind:z.literal('campaign_step'),state:z.literal('trashed').default('trashed'),after:z.coerce.number().int().min(0).default(0)}).strict().parse(raw);
 return db.transaction(async tx=>{const p=await recordsActor(tx,actor,true),scope=p.role==='admin'?sql`TRUE`:sql`(c.created_by=${p.id} OR c.created_by=${p.email})`;
 const rows=recordRows(await tx.execute(sql`SELECT t.step_id AS id,coalesce(t.snapshot->>'subject','Untitled step') AS name,'Removed from editable draft' AS status FROM crm_campaign_step_trash t JOIN campaigns c ON c.id=t.campaign_id WHERE t.state='trashed' AND t.step_id>${i.after} AND ${scope} ORDER BY t.step_id LIMIT 26`));return {items:rows.slice(0,25),nextCursor:rows.length>25?rows[24].id:null,providerEffects:0};});
}
