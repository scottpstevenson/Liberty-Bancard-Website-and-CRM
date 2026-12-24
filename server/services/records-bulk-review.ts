import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../db';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from './records-command';
import {previewLocalRecordChange,commitLocalRecordChange} from './records-local-change';
import {assignContactOwners} from './bulk-contact-ownership';
import {changeDealOwners} from './bulk-deal-ownership';
import {advanceLifecycleForStatus} from './contact-status-lifecycle';
import {pinCompany,unlinkCompany} from './company-authority';
import {revenuePredicateSql} from './revenue-read-authority';
import {taskReadPredicate} from './task-read-authority';
import {commandWorkItems,resolveWorkAssignee,validateLinks,WorkCommandError,type WorkActor} from './work-item-command';
import { sameOwnerEmail } from "./owner-email";
import {lastContactChoices,nextStepChoices,type LastContactChoice,type NextStepChoice} from '../../shared/crm-list-filters';

/** The contacts list filters a person can have on screen, so "all matching" freezes the list they are looking at. */
const text=z.string().trim().min(1).max(200).optional(),on=z.literal(true).optional();
export const contactListFilter=z.object({status:text,emailHealth:text,vertical:text,tag:text,leadSource:text,lifecycle:text,churnRisk:z.literal('high').optional(),noOutreach:z.literal('24h').optional(),blocked:on,contactedToday:on,hasAssignee:on,stale:on,recentlyUpdated:on,neverContacted:on,notContactedIn30:on,noDeal:on,createdThisWeek:on,owner:text,nextStep:z.enum(Object.keys(nextStepChoices) as [NextStepChoice,...NextStepChoice[]]).optional(),lastContact:z.enum(Object.keys(lastContactChoices) as [LastContactChoice,...LastContactChoice[]]).optional()}).strict();
export const bulkRecordPlan=z.object({kind:z.enum(['contact','deal','task','ticket']),action:z.enum(['edit','reassign','unlink_company']),ids:z.array(z.number().int().positive().max(2147483647)).max(1000).default([]),allMatching:z.boolean().default(false),filterSnapshot:z.object({q:z.string().max(200).default(''),owner:z.string().max(254).default(''),pipeline:z.enum(['sales','onboarding','partner_recruitment']).optional(),contact:contactListFilter.optional()}).strict().default({q:'',owner:''}),patch:z.record(z.string(),z.string().max(10000)).default({}),newOwner:z.string().min(1).max(254).optional(),companyId:z.number().int().positive().optional(),reason:z.string().trim().min(10).max(2000),commandId:z.string().uuid()}).strict();
type Input=z.infer<typeof bulkRecordPlan>;
type Item={id:number;rowCommandId:string;authorityCommandId:string;preview:any;fingerprint:string};
type Run={runId:string;kind:Input['kind'];action:Input['action'];input:Input;items:Item[];accountVersion:number;authEpoch:number;expiresAt:string;selectionKind:string;parentRunId?:string;excludedSucceeded:number[]};
const policy='Frozen IDs for 30 minutes. Each eligible row uses its existing authority in an isolated savepoint; up to 200 rows commit together. Larger selections run in the background in batches of 25. Results identify successes and failures; retry review excludes completed rows and never reruns the filter. No external sync, sends, implicit child reassignment or target deletion.';
function validate(input:Input){
 if(input.kind==='contact'&&input.filterSnapshot.pipeline)throw new WorkCommandError('Pipeline is not a contact filter',400);
 if(input.kind!=='contact'&&input.filterSnapshot.contact)throw new WorkCommandError('Contact filters apply to contacts only',400);
 if(!input.allMatching&&(input.filterSnapshot.q||input.filterSnapshot.owner||input.filterSnapshot.pipeline||input.filterSnapshot.contact))throw new WorkCommandError('Explicit rows and filter matching must be reviewed separately',400);
 if(input.action==='edit'&&(input.newOwner||input.companyId))throw new WorkCommandError('Field edits cannot include a handoff or unlink target',400);
 if(input.action==='reassign'&&input.companyId||input.action==='unlink_company'&&input.newOwner)throw new WorkCommandError('Review one change type at a time',400);
 if(new Set(input.ids).size!==input.ids.length)throw new WorkCommandError('Select each row once',400);
 if(input.action==='reassign'&&!input.newOwner)throw new WorkCommandError('Choose active staff for this handoff',400);
 if(input.action==='unlink_company'&&(input.kind!=='contact'||!input.companyId))throw new WorkCommandError('Choose the exact company relationship to unlink from selected contacts',400);
 if(input.action!=='edit'&&Object.keys(input.patch).length)throw new WorkCommandError('Review handoff/unlink separately from field edits',400);
 if(input.allMatching&&(!['contact','deal'].includes(input.kind)||input.ids.length))throw new WorkCommandError('All matching supports contact/opportunity search and exact owner only; do not combine it with selected IDs',400);
}
async function selection(tx:RecordsTx,actor:WorkActor,input:Input){
 const p=await recordsActor(tx,actor,true);if(!input.allMatching){if(!input.ids.length)throw new WorkCommandError('Select records or freeze a supported filter',400);return [...input.ids].sort((a,b)=>a-b)}
 const f=input.filterSnapshot;
 const rows=input.kind==='contact'?recordRows(await tx.execute(sql`SELECT contacts.id FROM contacts WHERE ${revenuePredicateSql(p,'contact',{...f.contact,recordClass:'production',search:f.q,assignedTo:f.owner||undefined})} ORDER BY id LIMIT 1001 FOR SHARE`)):
 recordRows(await tx.execute(sql`SELECT deals.id FROM deals WHERE ${revenuePredicateSql(p,'deal',{pipeline:f.pipeline??'sales',assignedTo:f.owner||undefined})} AND strpos(lower(concat_ws(' ',deals.id,deals.name,deals.stage)),lower(${f.q}))>0 ORDER BY id LIMIT 1001 FOR SHARE`));
 if(rows.length>1000)throw new WorkCommandError('More than 1,000 records match. Narrow the search/owner filter; no selection was truncated.',409);
 if(!rows.length)throw new WorkCommandError('No authorized production records match this filter',409);
 return rows.map(r=>r.id);
}
async function inspect(tx:RecordsTx,actor:WorkActor,input:Input,id:number):Promise<{preview:any;fingerprint:string;row?:any;recipient?:any;associationId?:number}>{
 if(input.action==='edit'){
  const view=await previewLocalRecordChange(actor,{kind:input.kind,ids:[id],patch:input.patch,reason:input.reason},tx);
  return {preview:{...view.results[0],sourceSystems:'Local CRM metadata only'},fingerprint:view.fingerprint};
 }
 const p=await recordsActor(tx,actor,true),table={contact:'contacts',deal:'deals',task:'tasks',ticket:'tickets'}[input.kind];
 let recipient:any=null,company:any=null;
 if(input.action==='reassign'){
  recipient=await resolveWorkAssignee(input.newOwner!,tx,undefined,input.kind==='deal');
  if(input.kind==='contact'&&recipient.role!=='agent')throw new WorkCommandError('Contact ownership requires an active sales agent',400);
 }
 if(input.action==='unlink_company')company=await pinCompany(tx,p,input.companyId!);
 const predicate=input.kind==='contact'||input.kind==='deal'?revenuePredicateSql(p,input.kind,{recordClass:'production'}):input.kind==='task'?taskReadPredicate({actor:p,asOf:new Date(),timezone:'UTC'}):sql`EXISTS(SELECT 1 FROM contacts WHERE contacts.id=tickets.contact_id AND ${revenuePredicateSql(p,'contact',{recordClass:'production'})})`;
 const row=recordRows(await tx.execute(sql`SELECT *${['contact','deal'].includes(input.kind)?sql`, updated_at AT TIME ZONE 'UTC' AS authority_updated_at`:sql``} FROM ${sql.raw(table)} WHERE id=${id} AND ${predicate} FOR UPDATE`))[0];
 let reason:string|null=row?null:'Record unavailable under the current production scope';
 const graph:unknown[]=[],dependencyDetails:any[]=[],dependencies:Record<string,number>={};let associations:any[]=[];
 if(row){
  if(row.ghl_task_id)reason='Native-linked work requires its governed propagation controls';
  if(input.kind==='deal'&&row.pipeline!=='sales')reason='This ownership authority accepts sales opportunities only';
  if(input.kind==='task'||input.kind==='ticket'){
   const links=await validateLinks(tx,{...row,contactId:row.contact_id,dealId:row.deal_id,ticketId:row.ticket_id,assignedTo:row.assigned_to},{...p,role:p.role??null},'production');
   if((links.contact&&!sameOwnerEmail(links.contact.assignedTo,recipient.email))||(links.dealOwner!==undefined&&!sameOwnerEmail(links.dealOwner,recipient.email)))reason='Proposed staff does not own every linked record. Complete the contact/opportunity ownership handoff first; linked ownership is not rewritten here.';
   graph.push(links);
  }
  if(input.kind==='contact'||input.kind==='deal'){
   const column=input.kind==='contact'?'contact_id':'deal_id';
   for(const child of ['tasks','documents','sequence_enrollments']){
    const rows=recordRows(await tx.execute(sql`SELECT * FROM ${sql.raw(child)} WHERE ${sql.raw(column)}=${id} ORDER BY id LIMIT 1001 FOR SHARE`));
    if(rows.length>1000)throw new WorkCommandError('Dependency review exceeds 1000 '+child+'; narrow the operation',409);
    graph.push([child,rows]);dependencies[child]=rows.length;dependencyDetails.push(...rows.map(r=>({kind:child,id:r.id,label:r.title??r.file_name??`Enrollment #${r.id}`,status:r.status??r.authority_state??'retained',blocking:false})));
   }
  }
  if(input.action==='unlink_company'){
   associations=recordRows(await tx.execute(sql`SELECT * FROM contact_companies WHERE contact_id=${id} AND company_id=${input.companyId!} ORDER BY id FOR UPDATE`));
   if(associations.length!==1)reason=associations.length?'Multiple recorded associations require exact manual review':'This contact has no recorded association to that company';
   dependencies.company_associations=associations.length;graph.push(associations,company);
   dependencyDetails.push(...associations.map(r=>({kind:'company_associations',id:r.id,label:`${company.legalName} · ${r.role??'member'}${r.is_primary?' · Primary':''}`,status:'Unlink this association; retain contact and company',blocking:false})));
  }
 }
 const priorOwner=row?.assigned_to??row?.owner??null;
 return {preview:{id,label:row?(row.name??row.title??row.subject??[row.first_name,row.last_name].filter(Boolean).join(' ')):'Unavailable record',eligible:!reason,reason,before:input.action==='reassign'?{owner:priorOwner}:{company:company?.legalName??'Unavailable'},after:input.action==='reassign'?{owner:recipient?.email}:{company:'Unlinked; target retained'},owner:priorOwner,dependencies,dependencyDetails,sourceSystems:'Local CRM only; external references retained, no sync'},fingerprint:recordsHash([input.kind,input.action,row??null,graph,recipient,company]),row,recipient,associationId:associations[0]?.id};
}
function publicRun(run:Run){return {reason:run.input.reason,patch:run.input.patch,newOwner:run.input.newOwner,companyId:run.input.companyId,runId:run.runId,fingerprint:recordsHash(run),kind:run.kind,action:run.action,matched:run.items.length,eligible:run.items.filter(r=>r.preview.eligible).length,blocked:run.items.filter(r=>!r.preview.eligible).length,selectionKind:run.selectionKind,filterSnapshot:run.input.filterSnapshot,expiresAt:run.expiresAt,excludedSucceeded:run.excludedSucceeded,policy,results:run.items.map(r=>r.preview)};}
async function readRun(tx:RecordsTx,actor:WorkActor,id:string){
 const p=await recordsActor(tx,actor,true);const stored=recordRows(await tx.execute(sql`SELECT receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND command_id=${id}::uuid AND kind='bulk_record_plan'`))[0];
 const run=stored?.receipt as Run|undefined;
 if(!run||run.accountVersion!==p.accountVersion||run.authEpoch!==p.authEpoch)throw new WorkCommandError('Frozen review unavailable for this account',404);
 if(Date.parse(run.expiresAt)<Date.now())throw new WorkCommandError('Frozen review expired. Start a new selection; no filter was rerun.',409);
 return run;
}
async function completedBatch(tx:RecordsTx,actor:WorkActor,items:Item[]){
 if(!items.length)return new Map<string,any>();
 const rows=recordRows(await tx.execute(sql`SELECT command_id,receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND kind='bulk_record_row' AND command_id IN (${sql.join(items.map(i=>sql`${i.rowCommandId}::uuid`),sql`,`)})`));
 return new Map<string,any>(rows.map(r=>[r.command_id,r.receipt]));
}
export async function freezeBulkRecordPlan(actor:WorkActor,input:Input){
 validate(input);
 const run=await recordsCommand(actor,input.commandId,'bulk_record_plan',input,async(tx,p)=>{
  const ids=await selection(tx,actor,input),items:Item[]=[];
  for(const id of ids){const view=await inspect(tx,actor,input,id);items.push({id,rowCommandId:randomUUID(),authorityCommandId:randomUUID(),preview:view.preview,fingerprint:view.fingerprint})}
  return {runId:input.commandId,kind:input.kind,action:input.action,input,items,accountVersion:p.accountVersion!,authEpoch:p.authEpoch,expiresAt:new Date(Date.now()+1800000).toISOString(),selectionKind:input.allMatching?'filter':'explicit',excludedSucceeded:[]};
 },true);
 return publicRun(run);
}
/** Only failed/uncommitted IDs from the retained run are re-previewed. Successful
 * row commands keep their original identities even under concurrent retries. */
export async function reviewFailedBulkRows(actor:WorkActor,parentId:string,commandId:string){
 const run=await recordsCommand(actor,commandId,'bulk_record_plan',{parentId,commandId},async(tx,p)=>{
  const parent=await readRun(tx,actor,parentId),items:Item[]=[],excludedSucceeded=[...parent.excludedSucceeded];
  const done=await completedBatch(tx,actor,parent.items);
  for(const item of parent.items){if(done.has(item.rowCommandId)){excludedSucceeded.push(item.id);continue}const view=await inspect(tx,actor,parent.input,item.id);items.push({...item,preview:view.preview,fingerprint:view.fingerprint})}
  if(!items.length)throw new WorkCommandError('Every frozen row already completed. No failed rows remain.',409);
  return {...parent,runId:commandId,parentRunId:parentId,items,accountVersion:p.accountVersion!,expiresAt:new Date(Date.now()+1800000).toISOString(),selectionKind:'failed_only',excludedSucceeded:[...new Set(excludedSucceeded)]};
 },true);
 return publicRun(run);
}
async function commitRow(actor:WorkActor,run:Run,item:Item,parent:RecordsTx){
 return parent.transaction(rowTx=>recordsCommand(actor,item.rowCommandId,'bulk_record_row',{root:run.input.commandId,kind:run.kind,action:run.action,id:item.id,newOwner:run.input.newOwner,companyId:run.input.companyId,patch:run.input.patch},async tx=>{
  const view=await inspect(tx,actor,run.input,item.id);
  if(!view.preview.eligible||view.fingerprint!==item.fingerprint)throw new WorkCommandError(view.preview.reason??'Record, dependency or recipient changed. Review this failed row again.',409);
  const b=run.input,commandId=item.authorityCommandId;
  if(b.action==='edit')await commitLocalRecordChange(actor,{kind:b.kind,ids:[item.id],patch:b.patch,reason:b.reason,fingerprint:view.fingerprint,commandId,confirmed:true},tx);
  else if(b.action==='unlink_company')await unlinkCompany(actor,view.associationId!,tx);
  else if(b.kind==='contact')await assignContactOwners(actor,{commandId,owner:view.recipient.email,items:[{id:item.id,owner:view.row.assigned_to,email:view.row.email,updatedAt:view.row.authority_updated_at?new Date(view.row.authority_updated_at).toISOString():null}]},tx);
  else if(b.kind==='deal')await changeDealOwners(actor,{commandId,expectedActorId:actor.id,expectedAccountVersion:actor.accountVersion!,owner:view.recipient.email,items:[{id:item.id,owner:view.row.owner,updatedAt:view.row.authority_updated_at?new Date(view.row.authority_updated_at).toISOString():null}]},tx);
  else await commandWorkItems({kind:b.kind,actor,commandId,items:[{id:item.id,expectedFence:view.row.authority_fence}],operation:'edit',updates:{assignedTo:view.recipient.id},context:{via:'shared_impact_handoff',runId:run.runId}},tx);
  return {id:item.id,label:item.preview.label,status:'succeeded',action:b.action,providerEffects:false,targetRecordsRetained:true};
 },true,rowTx));
}
async function applyRows(tx:RecordsTx,actor:WorkActor,run:Run){
  const results=[];const prior=await completedBatch(tx,actor,run.items);
  for(const item of run.items){
   if(prior.has(item.rowCommandId)){results.push({id:item.id,label:item.preview.label,status:'succeeded',replayed:true});continue}
   if(!item.preview.eligible){results.push({id:item.id,label:item.preview.label,status:'failed',reason:item.preview.reason});continue}
   try{results.push(await commitRow(actor,run,item,tx))}
   catch(error){results.push({id:item.id,label:item.preview.label,status:'failed',reason:error instanceof WorkCommandError?error.message:'Local authority could not commit this row. Review failed rows before retrying.'})}
  }
  const final=await completedBatch(tx,actor,run.items);
  for(const [i,item] of run.items.entries()){const saved=final.get(item.rowCommandId);if(saved&&results[i].status!=='succeeded')results[i]={...saved,replayed:true}}
  return results;
}

type StatusChange={ids:number[];status:string};
/** Contacts this attempt itself moved to a new status; replayed rows were followed up when they first committed. */
function changedContacts(run:Run,results:Array<any>):StatusChange|null{
 if(run.kind!=='contact'||run.action!=='edit'||!run.input.patch.status)return null;
 return {ids:results.filter(r=>r.status==='succeeded'&&!r.replayed).map(r=>r.id),status:run.input.patch.status};
}
const followStatusChange=(actor:WorkActor,change:StatusChange)=>advanceLifecycleForStatus(change.ids,change.status,actor.id);
type Attempt={runId:string;fingerprint:string;commandId:string;confirmed:boolean};
// A claim lasts exactly one transaction. A lost process cannot strand a lease.
// Retrying the same reviewed selection resumes its first uncommitted batch.
async function drainReview(actor:WorkActor,id:string){
 for(;;){
  const changed:{value:StatusChange|null}={value:null};
  const again=await db.transaction(async tx=>{
   const job=recordRows(await tx.execute(sql`SELECT * FROM crm_bulk_review_jobs WHERE actor_id=${actor.id} AND run_id=${id}::uuid AND state='queued' FOR UPDATE SKIP LOCKED`))[0];
   if(!job)return false;
   const run=await readRun(tx,actor,id);
   const items=run.items.slice(job.next_row,job.next_row+25);
   const results=await applyRows(tx,actor,{...run,items});
   changed.value=changedContacts(run,results);
   const next=job.next_row+items.length,finished=next===run.items.length;
   await tx.execute(sql`UPDATE crm_bulk_review_jobs SET next_row=${next},results=results||${JSON.stringify(results)}::jsonb,state=${finished?'complete':'queued'},updated_at=clock_timestamp() WHERE actor_id=${actor.id} AND run_id=${id}::uuid`);
   return !finished;
  });
  if(changed.value)await followStatusChange(actor,changed.value);
  if(!again)return;
 }
}
export async function confirmBulkReview(actor:WorkActor,b:Attempt){
 const queued=await db.transaction(async tx=>{
  const run=await readRun(tx,actor,b.runId);
  if(!b.confirmed||recordsHash(run)!==b.fingerprint)throw new WorkCommandError('Review the current selection first.',409);
  if(run.items.length<=200)return false;
  await tx.execute(sql`INSERT INTO crm_bulk_review_jobs(actor_id,run_id,command_id) VALUES(${actor.id},${b.runId}::uuid,${b.commandId}::uuid)
    ON CONFLICT(actor_id,run_id) DO UPDATE SET state='queued',updated_at=clock_timestamp() WHERE crm_bulk_review_jobs.state='interrupted'`);
  return true;
 });
 if(!queued)return executeBulkRecordPlan(actor,b);
 setImmediate(()=>void drainReview(actor,b.runId).catch(async()=>{
  try{await db.execute(sql`UPDATE crm_bulk_review_jobs SET state='interrupted',updated_at=clock_timestamp() WHERE actor_id=${actor.id} AND run_id=${b.runId}::uuid AND state='queued'`)}
  catch{console.error('Bulk review interrupted. Resume from the last recorded batch.')}
 }));
 return {queued:true,runId:b.runId};
}

export async function executeBulkRecordPlan(actor:WorkActor,b:{runId:string;fingerprint:string;commandId:string;confirmed:boolean}){
 const changed:{value:StatusChange|null}={value:null};
 const receipt=await recordsCommand(actor,b.commandId,'bulk_record_attempt',b,async tx=>{
  const run=await readRun(tx,actor,b.runId);if(!b.confirmed||recordsHash(run)!==b.fingerprint)throw new WorkCommandError('Confirm the exact frozen impact preview',409);
  const results=await applyRows(tx,actor,run);
  changed.value=changedContacts(run,results);
  return {runId:run.runId,results,succeeded:results.filter(r=>r.status==='succeeded').length,failed:results.filter(r=>r.status==='failed').length,providerEffects:false,mode:'per_record',policy:'Successful rows commit together when this attempt finishes; failed rows roll back to their savepoints. Failed-only review never reruns the filter or re-applies a completed row.'};
 },true);
 if(changed.value)await followStatusChange(actor,changed.value);
 return receipt;
}

export async function readBulkRecordPlan(actor:WorkActor,id:string){
 return db.transaction(async tx=>{
  const run=await readRun(tx,actor,id);
  const job=run.items.length>200?recordRows(await tx.execute(sql`SELECT state,next_row,results,updated_at<now()-interval '2 minutes' AS stalled FROM crm_bulk_review_jobs WHERE actor_id=${actor.id} AND run_id=${id}::uuid`))[0]:null;
  if(job){
   const results=job.results as Array<{status:string}>;
   return {...publicRun(run),background:{processed:job.next_row,state:job.state==='queued'&&job.stalled?'interrupted':job.state},execution:job.state==='complete'?{runId:id,results,succeeded:results.filter(r=>r.status==='succeeded').length,failed:results.filter(r=>r.status==='failed').length,providerEffects:false}:null};
  }
  const latest=recordRows(await tx.execute(sql`SELECT receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND kind='bulk_record_attempt' AND receipt->>'runId'=${id} ORDER BY created_at DESC LIMIT 1`))[0]?.receipt;
  const completed=await completedBatch(tx,actor,run.items);
  const results=[];for(const item of run.items){const done=completed.get(item.rowCommandId);results.push(done??latest?.results?.find((r:any)=>r.id===item.id)??{id:item.id,label:item.preview.label,status:item.preview.eligible?'pending':'failed',reason:item.preview.reason})}
  return {...publicRun(run),execution:latest?{...latest,results,succeeded:results.filter(r=>r.status==='succeeded').length,failed:results.filter(r=>r.status==='failed').length}:null};
 });
}
