import {advanceLifecycleForStatus} from '../services/contact-status-lifecycle';
import {bulkRecordPlan,freezeBulkRecordPlan,confirmBulkReview,reviewFailedBulkRows,readBulkRecordPlan} from '../services/records-bulk-review';
import {readMasterArchive} from '../services/records-master-retention';
import {readTaskRelationships,readTaskSourceReviewQueue} from '../services/records-task-context';
import {localChangePlan,previewLocalRecordChange,commitLocalRecordChange} from '../services/records-local-change';
import {migrationPlan,previewCompanyMigration,applyCompanyMigration,rollbackCompanyMigration,readCompanyHierarchy,changeCompanyHierarchy,hierarchyChange} from '../services/records-company-migration';
import {readCompanyFacets,companyFacetNames} from '../services/company-workspace-facets';
import {ownerSelection,changeDealOwners} from "../services/bulk-deal-ownership";
import { recruitmentBoard, companyPartnerReferrals, advanceRecruit, moveRecruit } from "../services/partner-recruitment";
import { recruitmentStages } from "../../shared/partner-recruitment";
import {readOpportunityHandoff,reviewMerchantHandoff,classifyOpportunity} from "../services/records-merchant-handoff";
/** Coordinator integration: registerRecordsWorkspaceRoutes(app). No providers or background workers. */
import type {Express,Request,Response} from 'express';
import {z} from 'zod';
import {isDashboardUser} from '../replit_integrations/auth';
import {bindWorkActor,WorkCommandError} from '../services/work-item-command';
import {serverError} from '../utils/server-error';
import {ONBOARDING_STAGES,SALES_STAGES} from '../../shared/schema';
import {companySortFields,lastContactChoices,nextStepChoices,readColumnSort,type LastContactChoice,type NextStepChoice} from '../../shared/crm-list-filters';
import {localId,reviewReason,ownershipReview,accountabilityCommand} from '../../shared/crm-records-contracts';
import {readCompanyDirectory,changeCompanyOwner,readCompanyIdentity,searchCompanyInventory,proposeCompanyIdentity,decideCompanyIdentity,archiveCompanyIdentity} from '../services/records-company-workspace';
import {readWorkspaceTeamGrants,shareWorkspaceTeamView,readWorkspaceViews,createWorkspaceView,savedViewCreate,duplicateWorkspaceView,readWorkspaceViewGrants,editWorkspaceView,savedViewEdit,shareWorkspaceView} from '../services/records-saved-views';
import {deletedRequests,changeRequestTrash,requestTrashCommand} from '../services/intake-trash';
import {readIntakeAccountability,saveIntakeAccountability} from '../services/records-intake-accountability';
import {searchRecordsStaff,readOwnershipQueue,requestOwnershipReview,readOwnershipReviews,decideOwnershipReview} from '../services/records-ownership-review';
const id=(raw:unknown)=>z.coerce.number().pipe(localId).parse(raw);
const wrap=(fn:(req:Request)=>Promise<unknown>)=>async(req:Request,res:Response)=>{
 try{const result=await fn(req);res.set('Cache-Control','no-store').json(result);}
 catch(error){if(error instanceof z.ZodError)return void res.status(400).json({message:error.issues[0].message});
  if(error instanceof WorkCommandError)return void res.status(error.status).json({message:error.message});
  serverError(res,error);}
};
const actor=(r:Request)=>bindWorkActor(r.user);
const intentActor={expectedActorId:z.string().min(1),expectedAccountVersion:localId};
const bound=(r:Request,b:{expectedActorId:string;expectedAccountVersion:number})=>bindWorkActor(r.user,b.expectedActorId,b.expectedAccountVersion);
export function registerRecordsWorkspaceRoutes(app:Express){
 app.post('/api/records/bulk-review/preview',isDashboardUser,wrap(r=>{const b=bulkRecordPlan.extend(intentActor).parse(r.body);return freezeBulkRecordPlan(bound(r,b),b);}));
 app.post('/api/records/bulk-review/confirm',isDashboardUser,wrap(r=>{const b=z.object({...intentActor,runId:z.string().uuid(),fingerprint:z.string().length(64),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict().parse(r.body);return confirmBulkReview(bound(r,b),b);}));
 app.post('/api/records/bulk-review/failed',isDashboardUser,wrap(r=>{const b=z.object({...intentActor,runId:z.string().uuid(),commandId:z.string().uuid()}).strict().parse(r.body);return reviewFailedBulkRows(bound(r,b),b.runId,b.commandId);}));
 app.get('/api/records/bulk-review/:id',isDashboardUser,wrap(r=>readBulkRecordPlan(actor(r),z.string().uuid().parse(r.params.id))));
 app.get('/api/records/tasks/:id/relationships',isDashboardUser,wrap(r=>readTaskRelationships(actor(r),id(r.params.id))));
 app.get('/api/records/task-source-review',isDashboardUser,wrap(r=>readTaskSourceReviewQueue(actor(r),z.coerce.number().int().nonnegative().default(0).parse(r.query.after))));
 app.post('/api/records/local-changes/preview',isDashboardUser,wrap(r=>{
  const b=localChangePlan.extend({expectedActorId:z.string().min(1),expectedAccountVersion:localId}).parse(r.body);
  return previewLocalRecordChange(bindWorkActor(r.user,b.expectedActorId,b.expectedAccountVersion),b);
 }));
 app.post('/api/records/local-changes/confirm',isDashboardUser,wrap(r=>{
  const b=localChangePlan.extend({expectedActorId:z.string().min(1),expectedAccountVersion:localId,fingerprint:z.string().length(64),commandId:z.string().uuid(),confirmed:z.literal(true)}).parse(r.body);
  const who=bindWorkActor(r.user,b.expectedActorId,b.expectedAccountVersion);
  return commitLocalRecordChange(who,b).then(async done=>{if(b.kind==='contact'&&b.patch.status)await advanceLifecycleForStatus(done.results.map((row:{id:number})=>row.id),b.patch.status,who.id);return done;});
 }));
 app.post('/api/records/deal-owners',isDashboardUser,wrap(r=>{
  const b=ownerSelection.parse(r.body);
  return changeDealOwners(bindWorkActor(r.user,b.expectedActorId,b.expectedAccountVersion),b);
 }));
 app.get('/api/records/recruitment',isDashboardUser,wrap(r=>recruitmentBoard(actor(r),z.coerce.number().int().min(1).max(100000).default(1).parse(r.query.page),z.enum(recruitmentStages).optional().parse(r.query.stage),r.query.opportunityId===undefined?undefined:id(r.query.opportunityId))));
 app.get('/api/records/companies/:id/partner-referrals',isDashboardUser,wrap(r=>companyPartnerReferrals(actor(r),id(r.params.id))));
 app.post('/api/records/recruitment/:id',isDashboardUser,wrap(r=>advanceRecruit(actor(r),id(r.params.id),moveRecruit.parse(r.body))));
 app.get('/api/records/opportunities/:id/handoff',isDashboardUser,wrap(r=>readOpportunityHandoff(actor(r),id(r.params.id))));
 app.post('/api/records/opportunities/:id/handoff',isDashboardUser,wrap(r=>reviewMerchantHandoff(actor(r),id(r.params.id),z.object({expectedUpdatedAt:z.string().datetime(),expectedVersion:z.number().int().nonnegative(),locationBusinessId:localId,agentDisposition:z.enum(['assigned','house_account','not_applicable']),evidenceRef:z.string().regex(/^(application|account):[1-9]\d*$/),commandId:z.string().uuid()}).strict().parse(r.body))));
 app.post('/api/records/opportunities/:id/type',isDashboardUser,wrap(r=>classifyOpportunity(actor(r),id(r.params.id),z.object({expectedUpdatedAt:z.string().datetime(),type:z.enum(['merchant','partner_recruitment']),reason:reviewReason,commandId:z.string().uuid()}).strict().parse(r.body))));
 app.get('/api/records/master-retention',isDashboardUser,wrap(r=>{const b=z.object({kind:z.enum(['company','location']),state:z.enum(['archived','trashed']).default('archived'),q:z.string().max(100).default(''),after:z.coerce.number().int().nonnegative().default(0)}).parse(r.query);return readMasterArchive(actor(r),b.kind,b.q,b.after,b.state);}));
 app.get('/api/records/companies',isDashboardUser,wrap(r=>{
  const q=z.object({q:z.string().max(100).default(''),after:z.coerce.number().int().nonnegative().default(0),state:z.enum(['active','archived','all']).default('active'),includeTest:z.enum(['true','false']).default('false'),owner:z.string().trim().min(1).max(200).optional(),
   sort:z.string().max(40).refine(value=>!!readColumnSort(value,companySortFields),'Unsupported company sort').optional(),offset:z.coerce.number().int().nonnegative().max(1000000).default(0),
   stage:z.enum(['none',...SALES_STAGES,...ONBOARDING_STAGES]).optional(),nextStep:z.enum(Object.keys(nextStepChoices) as [NextStepChoice,...NextStepChoice[]]).optional(),lastContact:z.enum(Object.keys(lastContactChoices) as [LastContactChoice,...LastContactChoice[]]).optional()}).parse(r.query);
  return readCompanyDirectory(actor(r),q.q,q.after,q.state,{includeTest:q.includeTest==='true',owner:q.owner,sort:readColumnSort(q.sort,companySortFields),offset:q.offset,stage:q.stage,nextStep:q.nextStep,lastContact:q.lastContact});
 }));
 app.post('/api/records/companies/:id/owner',isDashboardUser,wrap(r=>{const b=z.object({...intentActor,ownerId:z.string().min(1).max(200),expectedVersion:localId,commandId:z.string().uuid()}).strict().parse(r.body);return changeCompanyOwner(bound(r,b),id(r.params.id),b);}));
 app.post('/api/records/company-migration/preview',isDashboardUser,wrap(r=>{const b=migrationPlan.extend(intentActor).parse(r.body);return previewCompanyMigration(bound(r,b),b);}));
 app.post('/api/records/company-migration/apply',isDashboardUser,wrap(r=>{const b=migrationPlan.extend({...intentActor,fingerprint:z.string().length(64),reason:reviewReason,commandId:z.string().uuid(),confirmed:z.boolean()}).parse(r.body);return applyCompanyMigration(bound(r,b),b);}));
 app.post('/api/records/company-migration/rollback',isDashboardUser,wrap(r=>{const b=z.object({...intentActor,migrationCommandId:z.string().uuid(),reason:reviewReason,commandId:z.string().uuid(),confirmed:z.boolean()}).strict().parse(r.body);return rollbackCompanyMigration(bound(r,b),b);}));
 app.get('/api/records/companies/:id/hierarchy',isDashboardUser,wrap(r=>readCompanyHierarchy(actor(r),id(r.params.id))));
 app.post('/api/records/company-hierarchy',isDashboardUser,wrap(r=>{const b=hierarchyChange.extend(intentActor).parse(r.body);return changeCompanyHierarchy(bound(r,b),b);}));
 app.get('/api/records/business-inventory',isDashboardUser,wrap(r=>searchCompanyInventory(actor(r),z.string().trim().max(100).parse(r.query.q??''))));
 app.get('/api/records/companies/:id/facets',isDashboardUser,wrap(r=>{const b=z.object({facet:z.enum(companyFacetNames).optional(),offset:z.coerce.number().int().nonnegative().max(100000).default(0)}).parse(r.query);return readCompanyFacets(actor(r),id(r.params.id),b);}));
 app.get('/api/records/companies/:id/identity',isDashboardUser,wrap(r=>readCompanyIdentity(actor(r),id(r.params.id))));
 app.post('/api/records/company-identity/proposals',isDashboardUser,wrap(r=>proposeCompanyIdentity(actor(r),z.object({companyId:localId,businessId:localId,
  sourceKind:z.string().trim().min(1).max(80),sourceId:z.string().trim().min(1).max(200),reason:reviewReason,commandId:z.string().uuid()}).strict().parse(r.body))));
 app.post('/api/records/company-identity/:id/decision',isDashboardUser,wrap(r=>decideCompanyIdentity(actor(r),id(r.params.id),z.object({expectedVersion:localId,accept:z.boolean(),
  relationship:z.enum(['legal_entity','dba','location']),reason:reviewReason,commandId:z.string().uuid()}).strict().parse(r.body))));
 app.post('/api/records/company-identity/:id/archive',isDashboardUser,wrap(r=>{
  const b=z.object({expectedVersion:localId,archived:z.boolean(),commandId:z.string().uuid()}).strict().parse(r.body);
  return archiveCompanyIdentity(actor(r),id(r.params.id),b.expectedVersion,b.archived,b.commandId);
 }));
 app.post('/api/records/views',isDashboardUser,wrap(r=>createWorkspaceView(actor(r),savedViewCreate.parse(r.body))));
 app.get('/api/records/views',isDashboardUser,wrap(r=>{
  const b=z.object({entityType:z.enum(['contact','task','deal','ticket']),archived:z.enum(['true','false']).optional()}).parse(r.query);
  return readWorkspaceViews(actor(r),b.entityType,b.archived==='true');
 }));
 app.post('/api/records/views/:id/duplicate',isDashboardUser,wrap(r=>{const b=z.object({name:z.string().trim().min(1).max(90),commandId:z.string().uuid()}).strict().parse(r.body);return duplicateWorkspaceView(actor(r),id(r.params.id),b.name,b.commandId);}));
 app.get('/api/records/views/:id/team-grants',isDashboardUser,wrap(r=>readWorkspaceTeamGrants(actor(r),id(r.params.id))));
 app.post('/api/records/views/:id/share-team',isDashboardUser,wrap(r=>{const b=z.object({team:z.string().trim().min(1).max(180),revoke:z.boolean(),commandId:z.string().uuid()}).strict().parse(r.body);return shareWorkspaceTeamView(actor(r),id(r.params.id),b.team,b.revoke,b.commandId)}));
 app.get('/api/records/views/:id/grants',isDashboardUser,wrap(r=>readWorkspaceViewGrants(actor(r),id(r.params.id))));
 app.patch('/api/records/views/:id',isDashboardUser,wrap(r=>editWorkspaceView(actor(r),id(r.params.id),savedViewEdit.parse(r.body))));
 app.post('/api/records/views/:id/share',isDashboardUser,wrap(r=>{
  const b=z.object({memberId:z.string().min(1).max(200),revoke:z.boolean(),commandId:z.string().uuid()}).strict().parse(r.body);
  return shareWorkspaceView(actor(r),id(r.params.id),b.memberId,b.revoke,b.commandId);
 }));
 app.get('/api/records/request-trash',isDashboardUser,wrap(r=>deletedRequests(actor(r),z.coerce.number().int().min(0).max(2147483647).parse(r.query.offset??0))));
 app.post('/api/records/request-trash',isDashboardUser,wrap(r=>changeRequestTrash(actor(r),requestTrashCommand.parse(r.body))));
 app.get('/api/records/intake/:kind/:id/accountability',isDashboardUser,wrap(r=>readIntakeAccountability(actor(r),accountabilityCommand.shape.sourceKind.parse(r.params.kind),String(r.params.id))));
 app.post('/api/records/intake/accountability',isDashboardUser,wrap(r=>saveIntakeAccountability(actor(r),accountabilityCommand.parse(r.body))));
 app.get('/api/records/staff',isDashboardUser,wrap(r=>{
  const q=z.object({q:z.string().max(100).default(''),reviewers:z.enum(['true','false']).optional()}).parse(r.query);
  return searchRecordsStaff(actor(r),q.q,q.reviewers==='true');
 }));
 app.get('/api/records/ownership-queue',isDashboardUser,wrap(r=>{const b=z.object({cohort:z.enum(['unassigned','claimable','awaiting_manager']).default('unassigned'),after:z.coerce.number().int().nonnegative().default(0)}).parse(r.query);return readOwnershipQueue(actor(r),b.cohort,b.after);}));
 app.get('/api/records/ownership-reviews',isDashboardUser,wrap(r=>readOwnershipReviews(actor(r))));
 app.post('/api/records/ownership-reviews',isDashboardUser,wrap(r=>requestOwnershipReview(actor(r),ownershipReview.parse(r.body))));
 app.post('/api/records/ownership-reviews/:id/decision',isDashboardUser,wrap(r=>decideOwnershipReview(actor(r),id(r.params.id),z.object({commandId:z.string().uuid(),expectedVersion:localId,decision:z.enum(['approved','declined','resolved']),reason:reviewReason}).strict().parse(r.body))));
}
