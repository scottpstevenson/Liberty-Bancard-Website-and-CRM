import {businessInputToInstant,businessDayKey} from "./business-time";
import {z} from "zod";
export const departmentReportQuery=z.object({
 from:z.iso.datetime(),to:z.iso.datetime(),timezone:z.literal("America/New_York").default("America/New_York"),
 stage:z.string().trim().max(100).default(""),pipeline:z.string().trim().max(100).default(""),
 owner:z.string().trim().max(254).default(""),
}).strict().refine(q=>Date.parse(q.from)<Date.parse(q.to)&&Date.parse(q.to)-Date.parse(q.from)<=366*86400000,"Choose a period of up to one year.");
/** Calendar inputs are ET midnight, including 23/25-hour DST days. */
export function departmentReportBoundary(day:string):string|null{
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(day))return null;
 const instant=businessInputToInstant(day+"T00:00");
 return instant&&businessDayKey(instant)===day?instant.toISOString():null;
}
export type DepartmentReportQuery=z.infer<typeof departmentReportQuery>;
export type MovementState={stage:string|null;owner:string|null;pipeline:string|null;recordClass:string;archived:boolean};
export type Movement={id:number;dealId:number;recordedAt:string;eventKind:string;before:MovementState|null;after:MovementState};
/** Half-open event periods; current authorization is applied BEFORE this reducer.
 * Corrections and late owner edits are recorded-time movements, never invented historical events. */
export function rebuildMovementReport(events:Movement[],query:DepartmentReportQuery){
 const matches=(s:MovementState|null)=>!!s&&s.recordClass==="production"&&!s.archived&&
  (!query.stage||s.stage===query.stage)&&(!query.pipeline||s.pipeline===query.pipeline)&&(!query.owner||s.owner?.trim().toLowerCase()===query.owner.trim().toLowerCase());
 const opening=new Set<number>(),closing=new Set<number>();
 const movements:Array<{eventId:number;dealId:number;at:string;direction:"in"|"out";from:MovementState|null;to:MovementState}>=[];
 const state=new Map<number,MovementState>();
 const unique=new Map(events.map(event=>[event.id,event]));
 const sorted=[...unique.values()].sort((a,b)=>Date.parse(a.recordedAt)-Date.parse(b.recordedAt)||a.id-b.id);
 const from=Date.parse(query.from),to=Date.parse(query.to);
 for(const e of sorted){
  if(Date.parse(e.recordedAt)>=to)continue;
  if(Date.parse(e.recordedAt)<from||(e.eventKind==="baseline"&&Date.parse(e.recordedAt)===from)){state.set(e.dealId,e.after);continue;}
  if(e.eventKind!=="baseline"&&matches(e.before)!==matches(e.after))movements.push({eventId:e.id,dealId:e.dealId,at:e.recordedAt,direction:matches(e.after)?"in":"out",from:e.before,to:e.after});
 }
 for(const [id,s] of state)if(matches(s))opening.add(id);
 for(const e of sorted)if(Date.parse(e.recordedAt)<to)state.set(e.dealId,e.after);
 for(const [id,s] of state)if(matches(s))closing.add(id);
 const entered=movements.filter(e=>e.direction==="in"),exited=movements.filter(e=>e.direction==="out");
 return {openingIds:[...opening].sort((a,b)=>a-b),closingIds:[...closing].sort((a,b)=>a-b),entered,exited,movements,
  opening:opening.size,closing:closing.size,net:entered.length-exited.length,reconciles:opening.size+entered.length-exited.length===closing.size};
}
export function reportPopulationCsv(report:{closingIds:number[];definition:unknown;asOf:string;coverageStart?:string}){
 return '# '+JSON.stringify({definition:report.definition,asOf:report.asOf,coverageStart:report.coverageStart??null,historyBeforeCoverage:'unavailable'})+'\nDeal ID\n'+report.closingIds.join('\n')+'\n';
}
