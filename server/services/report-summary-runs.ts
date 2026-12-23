import {randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import {db} from "../db";
import {auditChange} from "./audit-change";
import {operationsPrincipal} from "./operations-authority";
import {readRequestedReport,readDepartmentReport} from "./department-report";
import {departmentReportQuery} from "@shared/department-report";
import {WorkCommandError,type WorkActor} from "./work-item-command";
type Report=Awaited<ReturnType<typeof readDepartmentReport>>;
const unavailable=()=>new WorkCommandError("This report execution is unavailable or its access changed. Create a new run from an authorized definition.",404);
/** Existing schedulers may call this explicit executor. Registration starts no
 * background worker. The saved owner/version is revalidated at execution. */
export async function executeScheduledReportRequest(requestId:string,scheduledFor:string,caller?:WorkActor){
 if(!Number.isFinite(Date.parse(scheduledFor))||Date.parse(scheduledFor)>Date.now())throw new WorkCommandError("Choose a due execution time.",400);
 return db.transaction(async tx=>{
  const request=(await tx.execute(sql`SELECT * FROM crm_report_requests WHERE id=${requestId}::uuid FOR SHARE`)).rows[0];
  if(!request||request.paused_at||(caller&&request.user_id!==caller.id))throw unavailable();
  const owner=(await tx.execute(sql`SELECT id,auth_epoch AS "authEpoch",account_version AS "accountVersion" FROM users WHERE id=${request.user_id} FOR SHARE`)).rows[0];
  if(!owner||owner.accountVersion!==request.account_version)throw unavailable();
  const actor=caller??{id:String(owner.id),authEpoch:Number(owner.authEpoch),accountVersion:Number(owner.accountVersion)};
  await operationsPrincipal(tx,actor);
  if(Date.parse(scheduledFor)<new Date(request.created_at as string).getTime())throw new WorkCommandError("Execution cannot precede this report request.",400);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${requestId+":"+new Date(scheduledFor).toISOString()},0))`);
  const previous=(await tx.execute(sql`SELECT id,report FROM crm_report_runs WHERE request_id=${requestId}::uuid AND scheduled_for=${scheduledFor}::timestamptz`)).rows[0];
  // Recheck current authority even when replaying a due slot.
  const report=await readRequestedReport(actor,requestId,tx);
  if(previous){
   const allowed=new Set(report.sourceRecordIds);
   if(!(previous.report as Report).sourceRecordIds.every(id=>allowed.has(id)))throw unavailable();
   return {id:String(previous.id),requestId,replayed:true,delivery:"in_app",automaticDeliveryEnabled:false};
  }
  const id=randomUUID();
  await tx.execute(sql`INSERT INTO crm_report_runs(id,request_id,user_id,account_version,scheduled_for,report) VALUES(${id}::uuid,${requestId}::uuid,${actor.id},${owner.accountVersion},${scheduledFor}::timestamptz,${JSON.stringify(report)}::jsonb)`);
  await auditChange({userId:actor.id,action:"scheduled_report_snapshot_created",entityType:"report_run",entityKey:id,details:{requestId,cadence:request.cadence,scheduledFor,delivery:"in_app",recordIds:report.closingIds,externalEffects:false}},tx);
  return {id,requestId,replayed:false,delivery:"in_app",automaticDeliveryEnabled:false};
 });
}
export async function readReportRun(actor:WorkActor,id:string){
 const snapshot=await db.transaction(async tx=>{
  const u=await operationsPrincipal(tx,actor);
  const row=(await tx.execute(sql`SELECT * FROM crm_report_runs WHERE id=${id}::uuid AND user_id=${u.id} AND account_version=${u.accountVersion} FOR SHARE`)).rows[0];
  if(!row)throw unavailable();
  return row;
 });
 const report=snapshot.report as Report;
 // A stored snapshot never becomes a grant. Any lost source record denies the
 // whole snapshot, keeping its summary counts and CSV membership consistent.
 const current=await readDepartmentReport(actor,departmentReportQuery.parse({from:report.definition.from,to:report.definition.to,timezone:report.definition.timezone,stage:report.definition.stage,pipeline:report.definition.pipeline,owner:report.definition.owner}));
 const allowed=new Set(current.sourceRecordIds);
 if(!report.sourceRecordIds.every(id=>allowed.has(id)))throw unavailable();
 return {id,requestId:String(snapshot.request_id),scheduledFor:new Date(snapshot.scheduled_for as string).toISOString(),delivery:"in_app",report,
  summary:{opening:report.opening,entered:report.entered.length,exited:report.exited.length,closing:report.closing,recordIds:report.closingIds,asOf:report.asOf,coverageStart:report.coverageStart}};
}
