import {inspectMasterRetention,applyMasterRetention,masterRetentionPolicy} from './records-master-retention';
import {assertActiveMaster} from './master-retention-state';
import {randomUUID} from 'node:crypto';
import {commandSequence} from './sequence-command';
import {canMutateOwnedCampaignObject} from './campaign-ownership';
import {sql,type SQL} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../db';
import {recordChangeFields,type RecordChangeKind} from '../../shared/record-change-fields';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import {taskReadPredicate} from './task-read-authority';
import {commandWorkItems,WorkCommandError,type WorkActor} from './work-item-command';
import {auditChange} from './audit-change';
const tables={company:'companies',contact:'contacts',deal:'deals',location:'businesses',task:'tasks',ticket:'tickets',document:'documents',campaign:'campaigns',sequence:'follow_up_sequences'} as const;
const columns:Record<string,string>={companyName:'company_name',notes:'notes',name:'name',streetAddress:'street_address',city:'city',state:'state',postalCode:'postal_code',title:'title',description:'description',priority:'priority',subject:'subject',category:'category',status:'status',retention:'retired_at'};
export const localChangePlan=z.object({kind:z.enum(['company','contact','deal','location','task','ticket','document','campaign','sequence']),ids:z.array(z.number().int().positive().max(2147483647)).min(1).max(200),patch:z.record(z.string(),z.string().max(10000)),reason:z.string().trim().min(10).max(2000).optional()}).strict();
type Plan=z.infer<typeof localChangePlan>;
function patchFor(plan:Plan){
 const fields=recordChangeFields[plan.kind] as Record<string,{max?:number;options?:readonly string[]}>;
 if(plan.patch.retention&&Object.keys(plan.patch).length!==1)throw new WorkCommandError('Review retention separately from metadata edits',400);
 if(!Object.keys(plan.patch).length)throw new WorkCommandError('Choose a field to change',400);
 for(const [key,value] of Object.entries(plan.patch)){
  const field=fields[key];if(!Object.hasOwn(fields,key)||!Object.hasOwn(columns,key)||!field||!columns[key]||(field.options&&!field.options.includes(value))||(field.max!==undefined&&value.length>field.max))throw new WorkCommandError('This field or value is unavailable for local edits',400);
  if(['title','subject','name'].includes(key)&&!value.trim())throw new WorkCommandError('A name or title is required',400);
 }
 return plan.patch;
}
async function inspect(tx:RecordsTx,actor:WorkActor,plan:Plan){
 const p=await recordsActor(tx,actor),patch=patchFor(plan),ids=[...new Set(plan.ids)].sort((a,b)=>a-b);
 if(ids.length!==plan.ids.length)throw new WorkCommandError('Each selected record must appear once',400);
 if(p.role==='agent'&&!['contact','deal','task','ticket'].includes(plan.kind))throw new WorkCommandError('Record unavailable',404);
 if((plan.kind==='company'||plan.kind==='location')&&patch.retention){
  if(!plan.reason)throw new WorkCommandError('Give an evidence-based archive, Delete to Trash or restore reason of at least ten characters',400);
  return inspectMasterRetention(tx,actor,{...plan,kind:plan.kind});
 }
 const table=tables[plan.kind];let scope:SQL=sql`TRUE`;
 if(plan.kind==='contact'||plan.kind==='deal')scope=revenuePredicateSql(p,plan.kind,{recordClass:'production'});
 if(plan.kind==='task')scope=taskReadPredicate({actor:p,asOf:new Date(),timezone:'UTC'});
 if(plan.kind==='ticket')scope=sql`EXISTS(SELECT 1 FROM contacts WHERE contacts.id=tickets.contact_id AND ${revenuePredicateSql(p,'contact',{recordClass:'production'})})`;
 if((plan.kind==='campaign'||plan.kind==='sequence')&&p.role!=='admin')scope=sql`(created_by=${p.id} OR created_by=${p.email})`;
 const rows=recordRows(await tx.execute(sql`SELECT * FROM ${sql.raw(table)} WHERE id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) AND ${scope} ORDER BY id FOR UPDATE`));
 const results=[];
 for(const id of ids){
  const row=rows.find(r=>r.id===id);let reason=row?null:'Record unavailable under your current production scope';
  // Work authority owns native propagation and link/assignee checks. Metadata
  // changes to native-linked work must use that dedicated command surface.
  if(row&&plan.kind==='location')await assertActiveMaster(tx,'location',id);
  if(row?.ghl_task_id)reason='Native-linked work requires its governed editing command';
  if(row&&(plan.kind==='campaign'||plan.kind==='sequence')){
   if(!canMutateOwnedCampaignObject(p,row.created_by))reason='Only the creator or an administrator can change this draft';
   const col=plan.kind==='campaign'?'campaign_id':'sequence_id';
   const pinned=recordRows(await tx.execute(sql`SELECT package_key FROM sfp_campaign_package_versions WHERE ${sql.raw(col)}=${id} AND (lifecycle_state='current' OR id IN(SELECT package_version_id FROM crm_campaign_future_revisions)) LIMIT 1`));
   if(pinned.length)reason='Pinned package content requires its paired revision workflow';
   if(plan.kind==='campaign'){
    if(patch.status==='draft'&&row.status!=='archived')reason='Restore to draft is available only for an archived draft';
    if(row.status!=='draft'&&!(patch.status==='draft'&&row.status==='archived'))reason='Only unsent draft campaigns can be edited or archived';
    const scheduled=recordRows(await tx.execute(sql`SELECT id FROM outbound_messages WHERE campaign_id=${id} AND status IN('queued','scheduled','sending') ORDER BY id`));
    if(scheduled.length)reason='Scheduled or sending work must be reviewed through the campaign controls first';
   }else{
    if(patch.retention==='paused'&&!row.retired_at)reason='Only a retired sequence can be restored to paused';
    if((row.retired_at&&patch.retention!=='paused')||!['paused','draft'].includes(row.status))reason='Pause the sequence before editing or retiring it; retired sequences must be restored first';
   }
  }
  if(row?.deleted_at)reason='Task is retained in Trash; review recovery before editing';
  if(plan.kind==='location'&&row?.record_class!=='production')reason='Location identity needs classification review first';
  if(plan.kind==='document'&&patch.status==='pending'&&row?.status!=='archived')reason='Only an archived document can be restored to pending review';
  const deps:Record<string,number>={};let dependencies:unknown[]=[];
  if(row&&(plan.kind==='contact'||plan.kind==='deal')){
   const column=plan.kind==='contact'?'contact_id':'deal_id';
   for(const child of ['tasks','documents','sequence_enrollments']){
    const childRows=recordRows(await tx.execute(sql`SELECT to_jsonb(c) AS row FROM ${sql.raw(child)} c WHERE ${sql.raw(column)}=${id} ORDER BY id FOR SHARE`));deps[child]=childRows.length;dependencies.push([child,childRows]);
   }
  }
  if(row&&plan.kind==='document'){
   const reviews=recordRows(await tx.execute(sql`SELECT id,status,version FROM statement_reviews WHERE document_id=${id} ORDER BY id FOR SHARE`));deps.statement_reviews=reviews.length;dependencies.push(reviews);
  }
  if(row&&plan.kind==='location'){
   const links=recordRows(await tx.execute(sql`SELECT id,company_id,version,archived_at FROM crm_business_company_links WHERE business_id=${id} ORDER BY id FOR SHARE`));deps.workspace_links=links.length;dependencies.push(links);
  }
  if(row&&(plan.kind==='campaign'||plan.kind==='sequence')){
   const childTables=plan.kind==='campaign'?['campaign_steps','outbound_messages']:['sequence_steps','sequence_enrollments'];
   const column=plan.kind==='campaign'?'campaign_id':'sequence_id';
   for(const child of childTables){const childRows=recordRows(await tx.execute(sql`SELECT to_jsonb(c) AS row FROM ${sql.raw(child)} c WHERE ${sql.raw(column)}=${id} ORDER BY id FOR SHARE`));deps[child]=childRows.length;dependencies.push([child,childRows]);}
  }
  const before=Object.fromEntries(Object.keys(patch).map(k=>[k,row?.[columns[k]]??null]));
  results.push({id,label:row?(row.title??row.subject??row.name??row.canonical_name??row.file_name??[row.first_name,row.last_name].filter(Boolean).join(' ')??`Record #${id}`):'Unavailable record',eligible:!reason,reason,before,after:patch,owner:row?.assigned_to??row?.owner??null,dependencies:deps,fence:row?.authority_fence??null,recordVersion:row?.version??null,privateFingerprint:recordsHash([row??null,dependencies])});
 }
 return {results,fingerprint:recordsHash([plan.kind,patch,results]),matched:ids.length,eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length};
}
export async function previewLocalRecordChange(actor:WorkActor,plan:Plan,existingTx?:RecordsTx){
 const execute=async(tx:RecordsTx)=>{const view=await inspect(tx,actor,plan);return {...view,results:view.results.map(({privateFingerprint,...r})=>r),policy:('retention' in plan.patch&&(plan.kind==='company'||plan.kind==='location'))?masterRetentionPolicy:'Exact selected records, frozen by their current fields and dependencies. Confirmation is all-or-nothing. No provider effects, automatic analysis, ownership transfer, or linked record deletion. Restoring a document returns it to pending review.'};};
 return existingTx?execute(existingTx):db.transaction(execute);
}
export async function commitLocalRecordChange(actor:WorkActor,body:Plan&{fingerprint:string;commandId:string;confirmed:boolean},existingTx?:RecordsTx){
 return recordsCommand(actor,body.commandId,'local_record_metadata_change',body,async tx=>{
  const now=await inspect(tx,actor,body);
  if(!body.confirmed||now.blocked||now.fingerprint!==body.fingerprint)throw new WorkCommandError('A selected record or dependency changed, or the selection is blocked. Recalculate the preview; nothing changed.',409);
  if((body.kind==='company'||body.kind==='location')&&body.patch.retention){
   await applyMasterRetention(tx,actor,{...body,kind:body.kind},body.commandId,body.reason!);
  }else if(body.kind==='sequence'){
   for(const r of now.results)await commandSequence(actor,r.id,body.patch.retention==='retired'?'retire':body.patch.retention==='paused'?'restore':'edit',
    {commandId:randomUUID(),expectedVersion:r.recordVersion,expectedActorId:actor.id,expectedAccountVersion:actor.accountVersion},body.patch.retention?{}:body.patch,undefined,tx);
  }else   if(body.kind==='task'||body.kind==='ticket'){
   await commandWorkItems({actor,kind:body.kind,items:now.results.map(r=>({id:r.id,expectedFence:r.fence!})),commandId:body.commandId,operation:'edit',updates:body.patch},tx);
  }else{
   const setters=Object.entries(body.patch).map(([k,v])=>sql`${sql.raw(columns[k])}=${v}`);
   if(body.kind==='contact')setters.push(sql`updated_at=clock_timestamp()`);
   if(body.kind==='deal')setters.push(sql`updated_at=clock_timestamp()`);
   if(body.kind==='campaign')setters.push(sql`updated_at=clock_timestamp()`,sql`content_revision=content_revision+1`,sql`approved_revision=NULL`);
   for(const r of now.results){
    await tx.execute(sql`UPDATE ${sql.raw(tables[body.kind])} SET ${sql.join(setters,sql`, `)} WHERE id=${r.id}`);
    await auditChange({userId:actor.id,action:'local_record_metadata_changed',entityType:body.kind,entityId:r.id,before:r.before,after:r.after,details:{commandId:body.commandId,providerEffects:false}},tx);
   }
  }
  return {changed:now.results.length,results:now.results.map(r=>({id:r.id,label:r.label,status:'changed',before:r.before,after:r.after})),providerEffects:false,atomic:true};
 },false,existingTx);
}
