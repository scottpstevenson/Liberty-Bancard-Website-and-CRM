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
import type {ColumnSort,LastContactChoice,NextStepChoice} from '../../shared/crm-list-filters';
import {ONBOARDING_STAGES,SALES_STAGES} from '../../shared/schema';

export type CompanyListOptions={includeTest?:boolean;owner?:string;sort?:ColumnSort|null;offset?:number;stage?:string;nextStep?:NextStepChoice;lastContact?:LastContactChoice};
type FactName='stage'|'touch'|'step'|'person';
/** The stage, last contact, next task and main contact of the given companies, or of every company when a sort or filter needs
 * them all. Each is worked out once as a set: one read per company would scan the messages again for every row. */
function companyFacts(p:Awaited<ReturnType<typeof recordsActor>>,needed:ReadonlySet<FactName>,only?:ReturnType<typeof sql>){
 const these=(column:string)=>only?sql`AND ${sql.raw(column)}=ANY(${only})`:sql``;
 const people=sql`people AS MATERIALIZED(SELECT cc.company_id,contacts.id AS person_id,coalesce(cc.is_primary,false) AS main,cc.id AS link_id,nullif(lower(trim(concat_ws(' ',contacts.first_name,contacts.last_name))),'') AS person_name FROM contact_companies cc JOIN contacts ON contacts.id=cc.contact_id WHERE ${revenuePredicateSql(p,'contact',{recordClass:'production'})} ${these('cc.company_id')})`;
 const work=sql`work AS MATERIALIZED(SELECT deals.company_id,deals.id AS work_id,deals.stage,deals.updated_at FROM deals WHERE deals.company_id IS NOT NULL ${these('deals.company_id')} AND ${revenuePredicateSql(p,'deal')}
   UNION ALL SELECT people.company_id,deals.id,deals.stage,deals.updated_at FROM people JOIN deals ON deals.contact_id=people.person_id WHERE deals.company_id IS NULL AND ${revenuePredicateSql(p,'deal')})`;
 const parts:Record<FactName,ReturnType<typeof sql>>={
  stage:sql`fact_stage AS(SELECT DISTINCT ON(company_id) company_id,stage FROM work ORDER BY company_id,updated_at DESC NULLS LAST,work_id DESC)`,
  touch:sql`fact_touch AS(SELECT company_id,max(at) AS at FROM(SELECT work.company_id,e.created_at AS at FROM work JOIN communication_events e ON e.deal_id=work.work_id WHERE ${realContact}
   UNION ALL SELECT people.company_id,e.created_at FROM people JOIN communication_events e ON e.contact_id=people.person_id WHERE e.deal_id IS NULL AND ${realContact}) events GROUP BY company_id)`,
  step:sql`fact_step AS(SELECT DISTINCT ON(company_id) company_id,title,due FROM(SELECT people.company_id,tasks.id AS task_id,tasks.title,tasks.due_date AS due FROM people JOIN tasks ON tasks.contact_id=people.person_id WHERE ${openTasks(p)}
   UNION ALL SELECT work.company_id,tasks.id,tasks.title,tasks.due_date FROM work JOIN tasks ON tasks.deal_id=work.work_id WHERE ${openTasks(p)}) todo ORDER BY company_id,due NULLS LAST,task_id)`,
  person:sql`fact_person AS(SELECT DISTINCT ON(company_id) company_id,person_name AS name FROM people ORDER BY company_id,main DESC,link_id)`,
 };
 const names=[...needed];
 return {
  with:names.length?sql`WITH ${sql.join([people,work,...names.map(name=>parts[name])],sql`,`)} `:sql``,
  join:sql.join(names.map(name=>sql` LEFT JOIN ${sql.raw(`fact_${name}`)} ON ${sql.raw(`fact_${name}`)}.company_id=companies.id`),sql``),
 };
}
const realContact=sql`(e.direction='inbound' OR (e.direction='outbound' AND e.status IN ('sent','delivered','opened','clicked','replied','answered','completed')))`;
const openTasks=(p:Awaited<ReturnType<typeof recordsActor>>)=>taskReadPredicate({actor:p,asOf:new Date(),timezone:'America/New_York',states:['open','in_progress']});
const utcNow=sql`(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`;
const nextStepIs:Record<NextStepChoice,ReturnType<typeof sql>>={
 any:sql`fact_step.company_id IS NOT NULL`,none:sql`fact_step.company_id IS NULL`,overdue:sql`fact_step.due<${utcNow}`,week:sql`fact_step.due>=${utcNow} AND fact_step.due<${utcNow}+INTERVAL '7 days'`,
};
const lastContactIs:Record<LastContactChoice,ReturnType<typeof sql>>={
 d7:sql`fact_touch.at>=${utcNow}-INTERVAL '7 days'`,d30:sql`fact_touch.at>=${utcNow}-INTERVAL '30 days'`,not30:sql`(fact_touch.at IS NULL OR fact_touch.at<${utcNow}-INTERVAL '30 days')`,
 not90:sql`(fact_touch.at IS NULL OR fact_touch.at<${utcNow}-INTERVAL '90 days')`,never:sql`fact_touch.at IS NULL`,
};
const stewardName=sql`(SELECT coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email) FROM users WHERE id=companies.steward_user_id)`;
/** Fixed expressions only: a sort name from the address never reaches the query. The stage follows the pipeline order. */
const companySorts:Record<string,{by:ReturnType<typeof sql>;fact?:FactName}>={
 name:{by:sql`lower(companies.legal_name)`},owner:{by:sql`lower(${stewardName})`},contact:{by:sql`fact_person.name`,fact:'person'},
 stage:{by:sql`array_position(ARRAY[${sql.join([...SALES_STAGES,...ONBOARDING_STAGES].map(stage=>sql`${stage}`),sql`,`)}]::text[],fact_stage.stage)`,fact:'stage'},
 nextStep:{by:sql`fact_step.due`,fact:'step'},lastContact:{by:sql`fact_touch.at`,fact:'touch'},
};

/** All counts are scoped children; company membership never grants access to a sibling. */
export async function readCompanyDirectory(actor:WorkActor,q='',after=0,state:'active'|'archived'|'all'='active',options:CompanyListOptions={}){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor),pattern='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  const isTest=sql`companies.record_class IN ('test','demo','synthetic')`;
  const owner=options.owner==='mine'?sql`AND companies.steward_user_id=${p.id}`:options.owner==='none'?sql`AND companies.steward_user_id IS NULL`:options.owner?sql`AND companies.steward_user_id=${options.owner}`:sql``;
  const order=options.sort?companySorts[options.sort.field]:null,needed=new Set<FactName>();
  if(order?.fact)needed.add(order.fact);if(options.stage)needed.add('stage');if(options.nextStep)needed.add('step');if(options.lastContact)needed.add('touch');
  const narrowed=new Set([...needed].filter(name=>name!==order?.fact||(name==='stage'?options.stage:name==='step'?options.nextStep:options.lastContact)));
  const facts=companyFacts(p,needed),counting=companyFacts(p,narrowed);
  const columns=sql.join([options.stage?options.stage==='none'?sql` AND fact_stage.company_id IS NULL`:sql` AND fact_stage.stage=${options.stage}`:sql``,options.nextStep?sql` AND ${nextStepIs[options.nextStep]}`:sql``,options.lastContact?sql` AND ${lastContactIs[options.lastContact]}`:sql``],sql``);
  const matching=sql`${companyPredicate(p)} ${owner} AND ${state==='all'?sql`${masterStateSql('company',sql`companies.id`)}<>'trashed'`:sql`${masterStateSql('company',sql`companies.id`)}=${state}`} AND (${companies.legalName} ILIKE ${pattern} OR coalesce(${companies.dba},'') ILIKE ${pattern} OR ${companies.id}::text=${q})${columns}`;
  const filter=options.includeTest?matching:sql`${matching} AND NOT ${isTest}`;
  const totals=recordRows(await tx.execute(sql`${counting.with}SELECT count(*) FILTER(WHERE ${options.includeTest?sql`TRUE`:sql`NOT ${isTest}`})::int total,count(*) FILTER(WHERE ${isTest})::int "testMatches" FROM companies${counting.join} WHERE ${matching}`))[0];
  // An empty result needs a true reason: nothing assigned, everything put away, or only this search is empty.
  const scope=totals.total?null:recordRows(await tx.execute(sql`SELECT count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='active' AND NOT ${isTest})::int active,
   count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='archived')::int archived,count(*) FILTER(WHERE ${masterStateSql('company',sql`companies.id`)}='trashed')::int trashed FROM companies WHERE ${companyPredicate(p)}`))[0];
  // Choose the 25 companies first, then read who is linked to them once. The link table has no index on the company.
  const page=recordRows(await tx.execute(sql`${facts.with}SELECT companies.id FROM companies${facts.join} WHERE ${filter} AND companies.id>${after}
   ORDER BY ${order?sql`${order.by} ${sql.raw(options.sort!.direction==='desc'?'DESC':'ASC')} NULLS LAST,companies.id`:sql`companies.id`} LIMIT 26 OFFSET ${options.offset??0}`)).map(row=>Number(row.id));
  const chosen=sql`ARRAY[${sql.join(page.map(id=>sql`${id}`),sql`,`)}]::int[]`;
  const shown=companyFacts(p,new Set(['stage','touch','step']),chosen);
  const items=!page.length?[]:recordRows(await tx.execute(sql`${shown.with}SELECT companies.id,legal_name AS "legalName",dba,${masterStateSql('company',sql`companies.id`)} AS "localState",record_class AS "recordClass",edit_version AS "editVersion",
   steward_user_id AS "ownerId",${stewardName} AS "workspaceSteward",${mainContactSql(p)} AS "mainContact",
   (SELECT count(DISTINCT person_id)::int FROM people WHERE people.company_id=companies.id) AS "contactCount",
   (SELECT count(DISTINCT work_id)::int FROM work WHERE work.company_id=companies.id AND work.stage NOT IN ('Closed Won','Closed Lost')) AS "openOpportunities",
   (SELECT max(updated_at) FROM work WHERE work.company_id=companies.id) AS "lastDealUpdate",
   fact_stage.stage AS "lifecycleStage",fact_touch.at AT TIME ZONE 'UTC' AS "lastCommunicationAt",fact_step.title AS "nextAction",fact_step.due AT TIME ZONE 'UTC' AS "nextActionDue"
   FROM companies${shown.join} WHERE companies.id=ANY(${chosen}) ORDER BY array_position(${chosen},companies.id)`));
  return {items:items.slice(0,25),total:totals.total,testMatches:totals.testMatches,scope,nextCursor:items.length>25&&!order&&!options.offset?items[24].id:null,hasMore:items.length>25,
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
