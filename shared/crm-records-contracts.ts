import {z} from 'zod';
export const localId=z.number().int().positive().max(2147483647);
export const reviewReason=z.string().trim().min(10).max(2000);
export const viewLayout=z.object({version:z.literal(1),columns:z.array(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/)).max(30),
 sorts:z.array(z.object({field:z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),direction:z.enum(['asc','desc'])}).strict()).max(3),
 viewType:z.enum(['table','board'])}).strict().refine(v=>new Set(v.columns).size===v.columns.length,'Columns must be unique');
export const ownershipReview=z.object({taskId:localId,expectedFence:z.number().int().nonnegative(),proposedAssignee:z.string().min(1).max(200),reviewerId:z.string().min(1).max(200),reason:reviewReason,commandId:z.string().uuid()}).strict();
export const accountabilityCommand=z.object({sourceKind:z.enum(['forms','merchants','applications','introductions','referrals','merchant_referrals']),sourceId:z.string().min(1).max(80),
 expectedVersion:z.number().int().nonnegative(),commandId:z.string().uuid(),nextAction:z.string().trim().min(3).max(1000),ownerId:z.string().min(1).max(200),
 escalationOwnerId:z.string().min(1).max(200),responseDueAt:z.string().datetime({offset:true}),waitingReason:z.string().trim().min(3).max(1000).nullable(),
 paused:z.boolean(),responded:z.boolean(),closed:z.boolean()}).strict().refine(v=>!v.paused||!!v.waitingReason,'A paused request needs a waiting reason');
export type HandoffFacts={opportunityType:string|null;stage:string;companyId:number|null;owner:string|null;contactId:number|null;reviewed:boolean;hasAccountEvidence:boolean;agentDisposition:string|null};
/** A win is a commercial state, never evidence of boarding or processing. */
export function merchantHandoffBlockers(f:HandoffFacts):string[] {
 const blockers:string[]=[];
 if(f.opportunityType!=='merchant')blockers.push('Review opportunity type');
 if(f.stage!=='Closed Won')blockers.push('Merchant opportunity is not Closed Won');
 if(!f.companyId)blockers.push('Confirm legal company');
 if(!f.owner?.trim())blockers.push('Assign accountable staff owner');
 if(!f.contactId)blockers.push('Confirm merchant contact');
 if(!f.reviewed)blockers.push('Review company, location and account relationship');
 if(!f.hasAccountEvidence)blockers.push('Retain account evidence in the authenticated record');
 if(!['assigned','house_account','not_applicable'].includes(f.agentDisposition??''))blockers.push('Record agent disposition');
 return blockers;
}
export function opportunityStageAllowed(type:'merchant'|'partner_recruitment',pipeline:string):boolean {
 return type==='partner_recruitment'?pipeline==='partner_recruitment':['sales','onboarding'].includes(pipeline);
}
export function responseClock(input:{receivedAt:string;responseDueAt:string|null;taskDueAt:string|null;respondedAt:string|null;paused:boolean;closed:boolean},now=new Date()) {
 const received=Date.parse(input.receivedAt),due=input.responseDueAt?Date.parse(input.responseDueAt):NaN;
 return {receivedAgeMinutes:Number.isFinite(received)?Math.max(0,Math.floor((now.getTime()-received)/60000)):null,
  responseOverdue:!input.respondedAt&&!input.paused&&!input.closed&&Number.isFinite(due)&&due<now.getTime(),
  responseDueAt:input.responseDueAt,taskDueAt:input.taskDueAt,state:input.closed?'closed':input.respondedAt?'responded':input.paused?'waiting':'awaiting_response'};
}
export const savedViewColumns:Record<string,Record<string,string>>={
 contact:{name:'Contact',company:'Company',email:'Email',phone:'Phone',vertical:'Industry',tags:'Tags',status:'Status',lifecycle:'Lifecycle',lastTouch:'Last touch · communications',lastActivity:'Last updated',lastContacted:'Last contacted',owner:'Assigned rep'},
 task:{title:'Task',owner:'Assigned to',dueDate:'Due date',priority:'Priority',status:'Status',related:'Related records'},
 deal:{name:'Opportunity',stage:'Stage',owner:'Owner',volume:'Volume',nextFollowUp:'Follow-up',updatedAt:'Updated'},
 ticket:{subject:'Subject',category:'Category',priority:'Priority',status:'Status',dueDate:'SLA deadline',comments:'Comments',owner:'Assigned to',createdAt:'Created'},
};

export const savedViewSortFields:Record<string,string[]>={
 contact:['name','company','email','phone','vertical','status','lastActivity','lastContacted','owner'],
 task:['title','owner','dueDate','priority','status'],deal:['name','stage','owner','volume','nextFollowUp','updatedAt'],
 ticket:['subject','category','priority','status','dueDate','comments','owner','createdAt'],
};
export function normalizeViewLayout(entityType:string,raw:unknown){
 const parsed=viewLayout.safeParse(raw),allowed=savedViewColumns[entityType]??{};
 const base=parsed.success?parsed.data:{version:1 as const,columns:[],sorts:[],viewType:'table' as const};
 const columns=base.columns.filter(k=>Object.hasOwn(allowed,k)),sorts=base.sorts.filter(s=>Object.hasOwn(allowed,s.field)&&savedViewSortFields[entityType]?.includes(s.field));
 const viewType=entityType==='deal'?base.viewType:'table';
 return {layout:{...base,columns,sorts,viewType},needsReview:!parsed.success||viewType!==base.viewType||columns.length!==base.columns.length||sorts.length!==base.sorts.length};
}
