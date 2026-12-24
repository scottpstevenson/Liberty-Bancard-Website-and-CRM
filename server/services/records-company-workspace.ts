import {masterStateSql,activeMasterSql,assertActiveMaster} from './master-retention-state';
import {sql} from 'drizzle-orm';
import {db} from '../db';
import {companies} from '../../shared/schema';
import {companyPredicate,mainContactSql,pinCompany} from './company-authority';
import {auditChange} from './audit-change';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from './records-command';
import {revenuePredicateSql} from './revenue-read-authority';
import {taskReadPredicate} from './task-read-authority';
import {WorkCommandError,type WorkActor} from './work-item-command';

/** All counts are scoped children; company membership never grants access to a sibling. */
export async function readCompanyDirectory(actor:WorkActor,q='',after=0,state:'active'|'archived'|'all'='active',options:{includeTest?:boolean;owner?:'mine'|'none'}={}){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor),pattern='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  const people=sql`SELECT contacts.id FROM contacts JOIN contact_companies cc ON cc.contact_id=contacts.id
   WHERE cc.company_id=companies.id AND ${revenuePredicateSql(p,'contact',{recordClass:'production'})}`;
  const opportunities=sql`${revenuePredicateSql(p,'deal')} AND (deals.company_id=companies.id OR (deals.company_id IS NULL AND deals.contact_id IN (${people})))`;
  const isTest=sql`companies.record_class IN ('test','demo','synthetic')`;
  const owner=options.owner==='mine'?sql`AND companies.steward_user_id=${p.id}`:options.owner==='none'?sql`AND companies.steward_user_id IS NULL`:sql``;
  const matching=sql`${companyPredicate(p)} ${owner} AND ${state==='all'?sql`${masterStateSql('company',sql`companies.id`)}<>'trashed'`:sql`${masterStateSql('company',sql`companies.id`)}=${state}`} AND (${companies.legalName} ILIKE ${pattern} OR coalesce(${companies.dba},'') ILIKE ${pattern} OR ${companies.id}::text=${q})`;
  const filter=options.includeTest?matching:sql`${matching} AND NOT ${isTest}`;
  const totals=recordRows(await tx.execute(sql`SELECT count(*) FILTER(WHERE ${options.includeTest?sql`TRUE`:sql`NOT ${isTest}`})::int total,count(*) FILTER(WHERE ${isTest})::int "testMatches" FROM companies WHERE ${matching}`))[0];
  // An empty result needs a true reason: nothing assigned, everything put away, or only this search is empty.
  const scope=totals.total?null:recordRows(await tx.execute(sql`SELECT count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='active' AND NOT ${isTest})::int active,
   count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='archived')::int archived,count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='trashed')::int trashed FROM companies WHERE ${companyPredicate(p)}`))[0];
  const items=recordRows(await tx.execute(sql`SELECT companies.id,legal_name AS "legalName",dba,${masterStateSql('company',sql`companies.id`)} AS "localState",record_class AS "recordClass",edit_version AS "editVersion",
   steward_user_id AS "ownerId",(SELECT coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email) FROM users WHERE id=companies.steward_user_id) AS "workspaceSteward",
   ${mainContactSql(p)} AS "mainContact",
   (SELECT count(*)::int FROM contacts WHERE contacts.id IN (${people})) AS "contactCount",
   (SELECT count(*)::int FROM deals WHERE ${opportunities} AND stage NOT IN ('Closed Won','Closed Lost')) AS "openOpportunities",
   (SELECT max(updated_at) FROM deals WHERE ${opportunities}) AS "lastDealUpdate",
   (SELECT stage FROM deals WHERE ${opportunities} ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT 1) AS "lifecycleStage",
   (SELECT max(e.created_at) AT TIME ZONE 'UTC' FROM communication_events e
    WHERE (e.deal_id IN (SELECT deals.id FROM deals WHERE ${opportunities}) OR (e.deal_id IS NULL AND e.contact_id IN (${people})))
    AND (e.direction='inbound' OR (e.direction='outbound' AND e.status IN ('sent','delivered','opened','clicked','replied','answered','completed')))) AS "lastCommunicationAt",
   (SELECT title FROM tasks WHERE ${taskReadPredicate({actor:p,asOf:new Date(),timezone:'America/New_York',states:['open','in_progress']})}
    AND (tasks.contact_id IN (${people}) OR tasks.deal_id IN (SELECT deals.id FROM deals WHERE ${opportunities})) ORDER BY due_date NULLS LAST,tasks.id LIMIT 1) AS "nextAction"
   FROM companies WHERE ${filter} AND companies.id>${after} ORDER BY companies.id LIMIT 26`));
  return {items:items.slice(0,25),total:totals.total,testMatches:totals.testMatches,scope,nextCursor:items.length>25?items[24].id:null,
   countScope:'Contact and deal counts cover the records you can open.'};
 });
}

/** One company, one owner. Uses the same version check, audit record and replay receipt as every other company change. The owner
 * column also decides which rep may open the company, so only managers and administrators may move it. */
export async function changeCompanyOwner(actor:WorkActor,id:number,input:{ownerId:string;expectedVersion:number;commandId:string}){
 return recordsCommand(actor,input.commandId,'company_owner_changed',[id,input.ownerId,input.expectedVersion],async(tx,p)=>{
  const company=await pinCompany(tx,p,id);
  await assertActiveMaster(tx,'company',id);
  const row=recordRows(await tx.execute(sql`SELECT edit_version FROM companies WHERE id=${id}`))[0];
  if(Number(row.edit_version)!==input.expectedVersion)throw new WorkCommandError('This company changed while you were choosing an owner. Reload it and choose again.',409);
  const owner=recordRows(await tx.execute(sql`SELECT id,email,coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email) AS name FROM users
   WHERE id=${input.ownerId} AND account_state='active' AND role IN ('admin','manager','agent') FOR SHARE`))[0];
  if(!owner)throw new WorkCommandError('Choose an active staff member.',400);
  if(company.stewardUserId===owner.id)return {id,ownerId:owner.id,ownerName:owner.name,editVersion:input.expectedVersion,changed:false};
  const saved=recordRows(await tx.execute(sql`UPDATE companies SET steward_user_id=${owner.id} WHERE id=${id} RETURNING edit_version`))[0];
  await auditChange({userId:actor.id,actorType:'user',action:'company_owner_changed',entityType:'company',entityId:id,before:{stewardUserId:company.stewardUserId},after:{stewardUserId:owner.id},details:{commandId:input.commandId}},tx);
  return {id,ownerId:owner.id,ownerName:owner.name,editVersion:Number(saved.edit_version),changed:true};
 },true);
}

export async function readCompanyIdentity(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);await pinCompany(tx,p,id);
  // Business inventory currently has a separate authority; unlinked inventory is management-only.
  const links=p.role==='agent'?[]:recordRows(await tx.execute(sql`SELECT l.id,l.business_id AS "businessId",l.relationship,l.source_kind AS "sourceKind",l.source_id AS "sourceId",
   l.version,l.archived_at AS "archivedAt",b.canonical_name AS name,b.city,b.state,${masterStateSql('location',sql`b.id`)} AS "localState" FROM crm_business_company_links l
   JOIN businesses b ON b.id=l.business_id WHERE company_id=${id} ORDER BY l.id`));
  const reviews=p.role==='agent'?[]:recordRows(await tx.execute(sql`SELECT id,business_id AS "businessId",status,reason,version FROM crm_company_relationship_reviews WHERE company_id=${id} ORDER BY id DESC LIMIT 25`));
  return {companyId:id,links,reviews,restrictedInventory:p.role==='agent',identityPolicy:'Companies are relationship workspaces. Business inventory IDs are independent. Reviewed workspace links do not rewrite canonical commercial mapping or grant business access.'};
 });
}
export async function identitySnapshot(tx:RecordsTx,companyId:number,businessId:number){
 const c=recordRows(await tx.execute(sql`SELECT id,legal_name,dba,edit_version,record_class FROM companies WHERE id=${companyId} FOR SHARE`))[0];
 const b=recordRows(await tx.execute(sql`SELECT id,canonical_name,city,state,website_domain,main_phone,record_class FROM businesses WHERE id=${businessId} FOR SHARE`))[0];
 if(!c||!b)throw new WorkCommandError('Identity unavailable',404);
 await assertActiveMaster(tx,'company',companyId);await assertActiveMaster(tx,'location',businessId);
 const canonical=recordRows(await tx.execute(sql`SELECT id,business_id,decision,revision FROM legacy_company_mapping_decisions WHERE company_id=${companyId} AND superseded_at IS NULL ORDER BY id`));
 return recordsHash([c,b,canonical]);
}
export async function proposeCompanyIdentity(actor:WorkActor,input:{companyId:number;businessId:number;sourceKind:string;sourceId:string;reason:string;commandId:string}){
 return recordsCommand(actor,input.commandId,'company_identity_proposed',input,async tx=>{
  const hash=await identitySnapshot(tx,input.companyId,input.businessId);
  const row=recordRows(await tx.execute(sql`INSERT INTO crm_company_relationship_reviews(company_id,business_id,source_kind,source_id,snapshot_hash,reason,proposed_by)
   VALUES(${input.companyId},${input.businessId},${input.sourceKind},${input.sourceId},${hash},${input.reason},${actor.id})
   ON CONFLICT(company_id,business_id,source_kind,source_id,snapshot_hash) DO NOTHING RETURNING *`))[0];
  return row??recordRows(await tx.execute(sql`SELECT * FROM crm_company_relationship_reviews WHERE company_id=${input.companyId} AND business_id=${input.businessId}
   AND source_kind=${input.sourceKind} AND source_id=${input.sourceId} AND snapshot_hash=${hash}`))[0];
 },true);
}
export async function decideCompanyIdentity(actor:WorkActor,id:number,input:{expectedVersion:number;accept:boolean;relationship:'legal_entity'|'dba'|'location';reason:string;commandId:string}){
 return recordsCommand(actor,input.commandId,'company_identity_reviewed',[id,input],async tx=>{
  return applyReviewedCompanyIdentity(tx,actor,id,input);
 },true);
}
/** Shared transaction authority for single review and all-or-nothing migration batches. */
export async function applyReviewedCompanyIdentity(tx:RecordsTx,actor:WorkActor,id:number,input:{expectedVersion:number;accept:boolean;relationship:'legal_entity'|'dba'|'location';reason:string;commandId:string}){
  const r=recordRows(await tx.execute(sql`SELECT * FROM crm_company_relationship_reviews WHERE id=${id} FOR UPDATE`))[0];
  if(!r)throw new WorkCommandError('Review unavailable',404);
  if(r.version!==input.expectedVersion||r.status!=='pending')throw new WorkCommandError('Review changed. Reload before deciding.',409);
  if(await identitySnapshot(tx,r.company_id,r.business_id)!==r.snapshot_hash)throw new WorkCommandError('Identity changed. Propose a fresh review.',409);
  let linkId:number|null=null;
  if(input.accept){
   const canonical=recordRows(await tx.execute(sql`SELECT business_id FROM legacy_company_mapping_decisions WHERE company_id=${r.company_id} AND superseded_at IS NULL AND business_id IS NOT NULL FOR SHARE`));
   if(input.relationship!=='location'&&canonical.some(m=>m.business_id!==r.business_id))throw new WorkCommandError('Canonical company mapping conflicts. Review it through the commercial identity authority first.',409);
   // Business-level serialization makes two competing reviews produce one explicit winner.
   await tx.execute(sql`SELECT pg_advisory_xact_lock(412,${r.business_id})`);
   const conflict=recordRows(await tx.execute(sql`SELECT id FROM crm_business_company_links WHERE business_id=${r.business_id} AND archived_at IS NULL`))[0];
   if(conflict)throw new WorkCommandError('Business already has a reviewed workspace. Review that relationship first.',409);
   linkId=recordRows(await tx.execute(sql`INSERT INTO crm_business_company_links(company_id,business_id,relationship,source_kind,source_id,reason,reviewed_by,command_id)
    VALUES(${r.company_id},${r.business_id},${input.relationship},${r.source_kind},${r.source_id},${input.reason},${actor.id},${input.commandId}::uuid) RETURNING id`))[0].id;
  }
  return recordRows(await tx.execute(sql`UPDATE crm_company_relationship_reviews SET status=${input.accept?'accepted':'rejected'},reason=${input.reason},
   reviewed_by=${actor.id},reviewed_at=now(),link_id=${linkId},version=version+1 WHERE id=${id} RETURNING *`))[0];
}
/** Rollback changes only the exact reviewed link; subsequent company/business edits remain untouched. */
export async function archiveCompanyIdentity(actor:WorkActor,id:number,expectedVersion:number,archive:boolean,commandId:string){
 return recordsCommand(actor,commandId,'company_identity_archive',[id,expectedVersion,archive],async tx=>{
  const link=recordRows(await tx.execute(sql`SELECT * FROM crm_business_company_links WHERE id=${id} FOR UPDATE`))[0];
  if(!link)throw new WorkCommandError('Relationship unavailable',404);
  if(link.version!==expectedVersion)throw new WorkCommandError('Relationship changed',409);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(412,${link.business_id})`);
  if(!archive&&recordRows(await tx.execute(sql`SELECT id FROM crm_business_company_links WHERE business_id=${link.business_id} AND archived_at IS NULL AND id<>${id}`)).length)
   throw new WorkCommandError('Another active relationship requires review',409);
  return recordRows(await tx.execute(sql`UPDATE crm_business_company_links SET archived_at=${archive?new Date():null},archived_by=${archive?actor.id:null},version=version+1 WHERE id=${id} RETURNING id,version,archived_at`))[0];
 },true);
}
/** Management-only inventory picker. Matching is a proposal, never a link or a new business row. */
export async function searchCompanyInventory(actor:WorkActor,q:string){
 return db.transaction(async tx=>{
  await recordsActor(tx,actor,true);const pattern='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  return recordRows(await tx.execute(sql`SELECT id,canonical_name AS name,city,state,record_class AS "recordClass" FROM businesses
   WHERE ${activeMasterSql('location',sql`businesses.id`)} AND (canonical_name ILIKE ${pattern} OR id::text=${q}) ORDER BY canonical_name,id LIMIT 25`));
 });
}
