import {sql} from "drizzle-orm";
import {easternDate,easternDayStart} from "@shared/conversion-funnel";
import {createDailyTimer} from "@shared/daily-schedule";
import {db} from "../db";
import {operationsPrincipal} from "./operations-authority";
import {type WorkActor,WorkCommandError} from "./work-item-command";
import {auditChange} from "./audit-change";

/** One completed Eastern business day, or the last full Monday through Sunday.
 * The current full period is recoverable after restart, including on DST weekends. */
export function completedPeriod(now:Date,weekly:boolean){
 const day=new Date(easternDate(now)+"T00:00:00Z");
 if(weekly)day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
 const closing=easternDayStart(day.toISOString().slice(0,10));
 day.setUTCDate(day.getUTCDate()-(weekly?7:1));
 return {opening:easternDayStart(day.toISOString().slice(0,10)),closing};
}
/** When a new saved report first has a full period to show. */
function firstReady(now:Date,weekly:boolean,createdAt:Date,coverage:Date){
 for(let i=1;i<=60;i++){const at=new Date(now.getTime()+i*6*3600000),p=completedPeriod(at,weekly);if(createdAt<p.closing&&p.opening>=coverage&&p.closing>now)return p.closing;}
 return completedPeriod(new Date(now.getTime()+14*86400000),weekly).closing;
}
export async function publishLocalPeriods(now=new Date()){
 const daily=completedPeriod(now,false),weekly=completedPeriod(now,true);
 return db.transaction(async tx=>{
  let created=0;
  for(const [cadence,window] of [["daily",daily],["weekly",weekly]] as const){
   const rows=await tx.execute(sql`INSERT INTO crm_report_periods(request_id,opening,closing)
     SELECT r.id,${window.opening},${window.closing} FROM crm_report_requests r
     JOIN users u ON u.id=r.user_id AND u.account_version=r.account_version AND u.account_state='active'
     WHERE u.role IN ('admin','manager','agent') AND r.paused_at IS NULL AND r.cadence=${cadence}
       AND r.created_at<${window.closing} AND ${window.opening}::timestamptz >=(SELECT started_at FROM crm_movement_coverage)
     ON CONFLICT DO NOTHING RETURNING request_id`);
   created+=rows.rows.length;
  }
  return created;
 });
}
export const reportTimer=createDailyTimer(()=>publishLocalPeriods(),{onError:()=>console.error("In-app reporting period generation failed")});
/** The newest finished period of each saved report. It is worked out when the list is read, so a saved
 * report is ready after midnight Eastern whether or not the background publisher runs on this server. */
export function listLocalPeriods(actor:WorkActor,now=new Date()){
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor);
  const coverage=(await tx.execute(sql`SELECT started_at FROM crm_movement_coverage`)).rows[0]?.started_at as string|undefined;
  const items=(await tx.execute(sql`SELECT r.id,r.cadence,r.definition,r.paused_at AS "pausedAt",r.created_at AS "createdAt",t.opening,t.closing
    FROM crm_report_requests r LEFT JOIN LATERAL (SELECT opening,closing FROM crm_report_periods WHERE request_id=r.id ORDER BY closing DESC LIMIT 1)t ON TRUE
    WHERE r.user_id=${u.id} AND r.account_version=${u.accountVersion} AND r.cadence<>'once'
    ORDER BY r.paused_at NULLS FIRST,r.created_at DESC`)).rows as Array<{id:string;cadence:string;definition:unknown;pausedAt:string|null;createdAt:string;opening:string|null;closing:string|null}>;
  return {items:items.map(({createdAt,...item})=>{
   const period=completedPeriod(now,item.cadence==="weekly");
   const ready=!item.pausedAt&&coverage&&new Date(createdAt)<period.closing&&period.opening>=new Date(coverage);
   if(ready&&(!item.closing||new Date(item.closing)<period.closing))return {...item,opening:period.opening.toISOString(),closing:period.closing.toISOString(),nextReady:null};
   return {...item,nextReady:item.closing||item.pausedAt?null:firstReady(now,item.cadence==="weekly",new Date(createdAt),coverage?new Date(coverage):now).toISOString()};
  })};
 });
}
export function changeLocalSchedule(actor:WorkActor,id:string,paused:boolean){
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor);
  const changed=await tx.execute(sql`UPDATE crm_report_requests SET paused_at=CASE WHEN ${paused} THEN now() ELSE NULL END
    WHERE id=${id}::uuid AND user_id=${u.id} AND account_version=${u.accountVersion} AND cadence<>'once'
      AND (paused_at IS NULL)=${paused} RETURNING id`);
  if(!changed.rows.length)throw new WorkCommandError("This saved report has changed. Refresh the page and try again.",409);
  await auditChange({userId:u.id,action:paused?"report_paused":"report_resumed",entityType:"report",entityKey:id,details:{delivery:"in_app"}},tx);
  return {id,paused};
 });
}
