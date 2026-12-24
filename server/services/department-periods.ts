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
export function listLocalPeriods(actor:WorkActor){
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor);
  return {running:reportTimer.isRunning(),items:(await tx.execute(sql`SELECT r.id,r.cadence,r.definition,r.paused_at AS "pausedAt",t.opening,t.closing
    FROM crm_report_requests r LEFT JOIN LATERAL (SELECT opening,closing FROM crm_report_periods WHERE request_id=r.id ORDER BY closing DESC LIMIT 1)t ON TRUE
    WHERE r.user_id=${u.id} AND r.account_version=${u.accountVersion} AND r.cadence<>'once'
    ORDER BY r.paused_at NULLS FIRST,r.created_at DESC`)).rows};
 });
}
export function changeLocalSchedule(actor:WorkActor,id:string,paused:boolean){
 return db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor);
  const changed=await tx.execute(sql`UPDATE crm_report_requests SET paused_at=CASE WHEN ${paused} THEN now() ELSE NULL END
    WHERE id=${id}::uuid AND user_id=${u.id} AND account_version=${u.accountVersion} AND cadence<>'once'
      AND (paused_at IS NULL)=${paused} RETURNING id`);
  if(!changed.rows.length)throw new WorkCommandError("Schedule has changed or is unavailable.",409);
  await auditChange({userId:u.id,action:paused?"report_paused":"report_resumed",entityType:"report",entityKey:id,details:{delivery:"in_app"}},tx);
  return {id,paused};
 });
}
