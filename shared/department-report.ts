import {z} from "zod";
export const departmentReportQuery=z.object({
 from:z.iso.datetime(),to:z.iso.datetime(),timezone:z.literal("America/New_York").default("America/New_York"),
 stage:z.string().trim().max(100).default(""),pipeline:z.string().trim().max(100).default(""),
 owner:z.string().trim().max(254).default(""),
}).strict().refine(q=>q.from<q.to&&Date.parse(q.to)-Date.parse(q.from)<=366*86400000,"Choose a period of up to one year.");
export type DepartmentReportQuery=z.infer<typeof departmentReportQuery>;
export type MovementState={stage:string|null;owner:string|null;pipeline:string|null;recordClass:string;archived:boolean};
export type Movement={id:number;dealId:number;recordedAt:string;eventKind:string;before:MovementState|null;after:MovementState};
/** Half-open event periods; current authorization is applied BEFORE this reducer.
 * Corrections and late owner edits are recorded-time movements, never invented historical events. */
export function rebuildMovementReport(events:Movement[],query:DepartmentReportQuery){
 const matches=(s:MovementState|null)=>!!s&&s.recordClass==="production"&&!s.archived&&
  (!query.stage||s.stage===query.stage)&&(!query.pipeline||s.pipeline===query.pipeline)&&(!query.owner||s.owner===query.owner);
 const opening=new Set<number>(),closing=new Set<number>();
 const movements:Array<{eventId:number;dealId:number;at:string;direction:"in"|"out";from:MovementState|null;to:MovementState}>=[];
 const state=new Map<number,MovementState>();
 const unique=new Map(events.map(event=>[event.id,event]));
 const sorted=[...unique.values()].sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt)||a.id-b.id);
 for(const e of sorted){
  if(e.recordedAt>=query.to)continue;
  if(e.recordedAt<query.from||(e.eventKind==="baseline"&&e.recordedAt===query.from)){state.set(e.dealId,e.after);continue;}
  if(e.eventKind!=="baseline"&&matches(e.before)!==matches(e.after))movements.push({eventId:e.id,dealId:e.dealId,at:e.recordedAt,direction:matches(e.after)?"in":"out",from:e.before,to:e.after});
 }
 for(const [id,s] of state)if(matches(s))opening.add(id);
 for(const e of sorted)if(e.recordedAt<query.to)state.set(e.dealId,e.after);
 for(const [id,s] of state)if(matches(s))closing.add(id);
 const entered=movements.filter(e=>e.direction==="in"),exited=movements.filter(e=>e.direction==="out");
 return {openingIds:[...opening].sort((a,b)=>a-b),closingIds:[...closing].sort((a,b)=>a-b),entered,exited,movements,
  opening:opening.size,closing:closing.size,net:entered.length-exited.length,reconciles:opening.size+entered.length-exited.length===closing.size};
}
export function reportPopulationCsv(report:{closingIds:number[];definition:unknown;asOf:string}){
 return '# '+JSON.stringify({definition:report.definition,asOf:report.asOf})+'\nDeal ID\n'+report.closingIds.join('\n')+'\n';
}
