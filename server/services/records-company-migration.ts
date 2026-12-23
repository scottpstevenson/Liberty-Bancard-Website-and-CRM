import {assertActiveMaster} from './master-retention-state';
import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../db';
import {pinCompany} from './company-authority';
import {recordsActor,recordsCommand,recordsHash,recordRows,type RecordsTx} from './records-command';
import {identitySnapshot,applyReviewedCompanyIdentity} from './records-company-workspace';
import {WorkCommandError,type WorkActor} from './work-item-command';
import {localId,reviewReason} from '../../shared/crm-records-contracts';

export const migrationPlan=z.object({items:z.array(z.object({reviewId:localId,expectedVersion:localId,relationship:z.enum(['legal_entity','dba','location'])}).strict()).min(1).max(100)}).strict();
type Plan=z.infer<typeof migrationPlan>;
/** Preview never guesses from names, DBA, email or MID. Only cited human proposals are candidates. */
async function inspect(tx:RecordsTx,plan:Plan){
 const items=[...plan.items].sort((a,b)=>a.reviewId-b.reviewId);
 if(new Set(items.map(x=>x.reviewId)).size!==items.length)throw new WorkCommandError('Each review may appear once',400);
 // Same global lock order for hierarchy and batch commands; individual links use
 // business locks below. Locks on all proposals serialize interrupted/racing runs.
 const results=[];
 for(const item of items){
  const r=recordRows(await tx.execute(sql`SELECT * FROM crm_company_relationship_reviews WHERE id=${item.reviewId} FOR UPDATE`))[0];
  let reason:string|null=!r?'Review unavailable':r.status!=='pending'?'Review is no longer pending':r.version!==item.expectedVersion?'Review version changed':null;
  let snapshot:string|null=null;
  if(r){
   snapshot=await identitySnapshot(tx,r.company_id,r.business_id);
   await tx.execute(sql`SELECT pg_advisory_xact_lock(412,${r.business_id})`);
   if(!reason&&snapshot!==r.snapshot_hash)reason='Identity changed; propose a fresh review';
   if(!reason&&recordRows(await tx.execute(sql`SELECT id FROM crm_business_company_links WHERE business_id=${r.business_id} AND archived_at IS NULL`)).length)reason='Business already has an active workspace link';
   if(!reason&&item.relationship!=='location'&&recordRows(await tx.execute(sql`SELECT id FROM legacy_company_mapping_decisions WHERE company_id=${r.company_id} AND superseded_at IS NULL AND business_id IS NOT NULL AND business_id<>${r.business_id}`)).length)reason='Canonical commercial mapping conflicts';
  }
  results.push({...item,companyId:r?.company_id??null,businessId:r?.business_id??null,sourceKind:r?.source_kind??null,sourceId:r?.source_id??null,snapshot,reason,eligible:!reason});
 }
 // A batch containing competing proposals is itself ambiguous even before apply.
 const counts=new Map<number,number>();for(const r of results)if(r.businessId)counts.set(r.businessId,(counts.get(r.businessId)??0)+1);
 for(const r of results)if(r.businessId&&(counts.get(r.businessId)??0)>1){r.reason='Competing proposals for the same business; choose one after review';r.eligible=false;}
 return {results,fingerprint:recordsHash(results),matched:results.length,eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length};
}
export async function previewCompanyMigration(actor:WorkActor,plan:Plan){
 return db.transaction(async tx=>{await recordsActor(tx,actor,true);await tx.execute(sql`SELECT pg_advisory_xact_lock(414,1)`);return {...await inspect(tx,plan),policy:'Dry run only. Apply is atomic and changes reviewed workspace links only. Names, balances, MIDs, contacts and commercial mapping remain unchanged.'};});
}
export async function applyCompanyMigration(actor:WorkActor,body:Plan&{fingerprint:string;reason:string;commandId:string;confirmed:boolean}){
 return recordsCommand(actor,body.commandId,'company_relationship_migration',body,async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(414,1)`);
  const preview=await inspect(tx,body);
  if(!body.confirmed||preview.fingerprint!==body.fingerprint||preview.blocked)throw new WorkCommandError('Migration changed or contains conflicts. Run the dry run again; nothing changed.',409);
  const mappings=[];
  for(const r of preview.results){
   const linkCommandId=randomUUID();
   const accepted=await applyReviewedCompanyIdentity(tx,actor,r.reviewId,{expectedVersion:r.expectedVersion,accept:true,relationship:r.relationship,reason:body.reason,commandId:linkCommandId});
   mappings.push({reviewId:r.reviewId,companyId:r.companyId,businessId:r.businessId,linkId:accepted.link_id,linkVersion:1,linkCommandId});
  }
  return {commandId:body.commandId,mappings,changed:mappings.length,providerEffects:false};
 },true);
}
export async function rollbackCompanyMigration(actor:WorkActor,body:{migrationCommandId:string;commandId:string;reason:string;confirmed:boolean}){
 return recordsCommand(actor,body.commandId,'company_relationship_migration_rollback',body,async tx=>{
  if(!body.confirmed)throw new WorkCommandError('Confirm the relationship rollback',400);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(414,1)`);
  // An actor can roll back their own run; another manager must review exact links
  // individually rather than obtaining someone else's potentially private receipt.
  const run=recordRows(await tx.execute(sql`SELECT receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND command_id=${body.migrationCommandId}::uuid AND kind='company_relationship_migration'`))[0];
  if(!run)throw new WorkCommandError('Migration receipt unavailable',404);
  const results=[];
  for(const m of run.receipt.mappings){
   await tx.execute(sql`SELECT pg_advisory_xact_lock(412,${m.businessId})`);
   const link=recordRows(await tx.execute(sql`SELECT * FROM crm_business_company_links WHERE id=${m.linkId} FOR UPDATE`))[0];
   if(!link||link.version!==m.linkVersion||link.archived_at||link.command_id!==m.linkCommandId)throw new WorkCommandError('A migrated link changed after apply. Review it individually; no links rolled back.',409);
   results.push(link);
  }
  for(const link of results)await tx.execute(sql`UPDATE crm_business_company_links SET archived_at=now(),archived_by=${actor.id},version=version+1 WHERE id=${link.id}`);
  return {migrationCommandId:body.migrationCommandId,archivedLinkIds:results.map(l=>l.id),changed:results.length,reason:body.reason,providerEffects:false,preserved:'All company/business edits, contacts, MIDs, balances, source rows and history'};
 },true);
}

export const hierarchyChange=z.object({parentId:localId,childId:localId,relationship:z.enum(['parent','location']),reason:reviewReason,expectedFingerprint:z.string().length(64),archived:z.boolean(),commandId:z.string().uuid()}).strict();
async function hierarchy(tx:RecordsTx){return recordRows(await tx.execute(sql`SELECT h.*,p.legal_name AS "parentName",c.legal_name AS "childName" FROM crm_company_relationships h JOIN companies p ON p.id=h.parent_company_id JOIN companies c ON c.id=h.child_company_id ORDER BY h.id`));}
export async function readCompanyHierarchy(actor:WorkActor,companyId:number){
 return db.transaction(async tx=>{const p=await recordsActor(tx,actor,true);await pinCompany(tx,p,companyId);const all=await hierarchy(tx);return {edges:all.filter(e=>e.parent_company_id===companyId||e.child_company_id===companyId),fingerprint:recordsHash(all)};});
}
export async function changeCompanyHierarchy(actor:WorkActor,body:z.infer<typeof hierarchyChange>){
 return recordsCommand(actor,body.commandId,'company_hierarchy_change',body,async(tx,p)=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(414,1)`);
  for(const id of [...new Set([body.parentId,body.childId])].sort((a,b)=>a-b))await pinCompany(tx,p,id);
  if(!body.archived){await assertActiveMaster(tx,'company',body.parentId);await assertActiveMaster(tx,'company',body.childId);}
  if(body.parentId===body.childId)throw new WorkCommandError('A company cannot be its own parent',409);
  const all=await hierarchy(tx);
  if(recordsHash(all)!==body.expectedFingerprint)throw new WorkCommandError('Company hierarchy changed. Reload and review again.',409);
  const active=all.filter(e=>!e.archived_at),exact=active.find(e=>e.parent_company_id===body.parentId&&e.child_company_id===body.childId&&e.relationship===body.relationship);
  if(body.archived){
   if(!exact)throw new WorkCommandError('Active relationship unavailable',409);
   await tx.execute(sql`UPDATE crm_company_relationships SET archived_at=now() WHERE id=${exact.id}`);
   return {id:exact.id,archived:true};
  }
  if(exact)throw new WorkCommandError('This relationship is already active',409);
  if(active.some(e=>e.child_company_id===body.childId))throw new WorkCommandError('Child already has a parent or location owner. Review the existing relationship first.',409);
  const descendants=new Set([body.childId]);let changed=true;
  while(changed){changed=false;for(const e of active)if(descendants.has(e.parent_company_id)&&!descendants.has(e.child_company_id)){descendants.add(e.child_company_id);changed=true;}}
  if(descendants.has(body.parentId))throw new WorkCommandError('This relationship would create a company cycle',409);
  return recordRows(await tx.execute(sql`INSERT INTO crm_company_relationships(parent_company_id,child_company_id,relationship,reviewed_by,reason) VALUES(${body.parentId},${body.childId},${body.relationship},${actor.id},${body.reason}) RETURNING id`))[0];
 },true);
}
