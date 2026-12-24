import {normalizeViewLayout,savedViewSortFields} from './crm-records-contracts';
export type SavedLayout=ReturnType<typeof normalizeViewLayout>['layout'];
export const defaultSavedLayout:SavedLayout={version:1,columns:[],sorts:[],viewType:'table'};
/** Null slots are fixed selection, identity IDs or action cells. They cannot be hidden by preferences. */
export const workspaceColumnSlots:Record<string,Array<string|null>>={
 contact:[null,'name','company','email','phone','vertical','tags','status','lifecycle','lastActivity','lastContacted','lastTouch','owner',null],
 task:[null,'title','owner','dueDate','priority','status','related',null],
 deal:['name','stage','owner','volume','nextFollowUp','updatedAt',null],
 ticket:[null,null,'subject','category','priority','status','dueDate','comments','owner','createdAt'],
};
export const requiredViewColumns:Record<string,string[]>={contact:['name','owner'],task:['title'],deal:['name'],ticket:['subject']};
export const viewSortFields=savedViewSortFields;
export function savedColumnIndices(entity:string,columns:readonly string[]):number[]{
 const slots=workspaceColumnSlots[entity]??[];
 if(!columns.length)return slots.map((_,i)=>i);
 const wanted=[...new Set([...columns,...(requiredViewColumns[entity]??[])])].filter(k=>slots.includes(k));
 const indices=wanted.map(k=>slots.indexOf(k));
 // Fixed leading/trailing controls preserve their position; identity-bearing data columns remain selectable in order.
 const first=slots.findIndex(k=>k!==null),last=slots.length-1-[...slots].reverse().findIndex(k=>k!==null);
 return [...slots.flatMap((k,i)=>k===null&&i<first?[i]:[]),...indices,...slots.flatMap((k,i)=>k===null&&i>last?[i]:[])];
}
function valueFor(entity:string,row:any,key:string):unknown{
 const fields:Record<string,string>={company:'companyName',owner:entity==='deal'?'owner':entity==='task'?'canonicalAssignee':'assignedTo',volume:'totalVolume',comments:'commentCount',dueDate:entity==='ticket'?'slaDeadline':'dueDate',lastActivity:'lastActivityAt',lastContacted:'lastContactedAt'};
 if(key==='name')return entity==='contact'?`${row.firstName??''} ${row.lastName??''}`:row.companyName??row.name??`Deal #${row.id}`;
 if(key==='owner'&&entity==='task')return row.canonicalAssignee??row.assignedTo;
 if(key==='priority')return ({low:0,normal:1,medium:1,high:2,urgent:3,critical:4} as Record<string,number>)[String(row.priority).toLowerCase()]??null;
 const v=row[fields[key]??key];
 if(['dueDate','nextFollowUp','updatedAt','createdAt','lastActivity','lastContacted'].includes(key))return v&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
 if(['volume','comments'].includes(key))return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
 return v;
}
/** Stable, non-mutating local sort. Consumers must disclose that unloaded pages are excluded. Nulls always sort last. */
export function sortSavedRows<T>(entity:string,rows:readonly T[],layout:SavedLayout,overrides:Record<string,(row:T)=>unknown>={}):T[]{
 const sorts=layout.sorts.filter(s=>viewSortFields[entity]?.includes(s.field));
 if(!sorts.length)return [...rows];
 return rows.map((row,index)=>({row,index})).sort((a,b)=>{
  for(const s of sorts){const av=overrides[s.field]?.(a.row)??valueFor(entity,a.row,s.field),bv=overrides[s.field]?.(b.row)??valueFor(entity,b.row,s.field);
   const an=av===null||av===undefined||av==='',bn=bv===null||bv===undefined||bv==='';
   if(an||bn){if(an!==bn)return an?1:-1;continue;}
   const result=typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:'base'});
   if(result)return s.direction==='desc'?-result:result;
  }return a.index-b.index;
 }).map(v=>v.row);
}
