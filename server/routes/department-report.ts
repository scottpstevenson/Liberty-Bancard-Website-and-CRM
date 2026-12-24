import {listLocalPeriods,changeLocalSchedule} from "../services/department-periods";
import {executeScheduledReportRequest,readReportRun} from "../services/report-summary-runs";
import type {Express,Response} from "express";
import {randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import {z} from "zod";
import {departmentReportQuery,reportPopulationCsv} from "@shared/department-report";
import {db} from "../db";
import {isDashboardUser} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {dealLabelsForExport,readClosedOutcomes,readDepartmentReport,readRequestedReport} from "../services/department-report";
import {auditChange} from "../services/audit-change";
import {serverError} from "../utils/server-error";
export function operationsFailure(res:Response,e:unknown){
 if(e instanceof z.ZodError)return res.status(400).json({message:e.issues[0]?.message??"Invalid input"});
 if(e instanceof WorkCommandError)return res.status(e.status).json({message:e.message});
 serverError(res,e);
}
export function registerDepartmentReports(app:Express){
 app.get('/api/department-reports/outcomes',isDashboardUser,async(req,res)=>{try{
  const q=z.object({after:z.coerce.number().int().min(0).max(2147483647).default(0),limit:z.coerce.number().int().min(1).max(100).default(25)}).strict().parse(req.query);
  res.set('Cache-Control','private, no-store').json(await readClosedOutcomes(bindWorkActor(req.user),q.after,q.limit));
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/department-reports/schedules",isDashboardUser,async(req,res)=>{try{
  res.set("Cache-Control","private, no-store").json(await listLocalPeriods(bindWorkActor(req.user)));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/operations/report-schedule",isDashboardUser,async(req,res)=>{try{
  const b=z.object({id:z.string().uuid(),paused:z.boolean()}).strict().parse(req.body);
  res.json(await changeLocalSchedule(bindWorkActor(req.user),b.id,b.paused));
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/department-reports/coverage",isDashboardUser,async(req,res)=>{try{
  const result=await db.transaction(async tx=>{
   await operationsPrincipal(tx,bindWorkActor(req.user));
   const row=(await tx.execute(sql`SELECT started_at FROM crm_movement_coverage`)).rows[0];
   if(!row)throw new WorkCommandError("The CRM is not recording deal changes yet.",409);
   return {coverageStart:new Date(row.started_at as string).toISOString(),timezone:"America/New_York"};
  });res.set("Cache-Control","private, no-store").json(result);
 }catch(e){operationsFailure(res,e)}});
 app.get("/api/department-reports/movement",isDashboardUser,async(req,res)=>{try{
  res.set("Cache-Control","private, no-store").json(await readDepartmentReport(bindWorkActor(req.user),departmentReportQuery.parse(req.query)));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/department-reports/requests",isDashboardUser,async(req,res)=>{try{
  const b=z.object({definition:departmentReportQuery,cadence:z.enum(["once","daily","weekly"])}).strict().parse(req.body);
  const actor=bindWorkActor(req.user);
  // Validate the exact query before persisting an in-app request. No email schedule is released.
  await readDepartmentReport(actor,b.definition);
  const id=await db.transaction(async tx=>{
   const u=await operationsPrincipal(tx,actor),id=randomUUID();
   await tx.execute(sql`INSERT INTO crm_report_requests(id,user_id,account_version,definition,cadence) VALUES(${id}::uuid,${u.id},${u.accountVersion},${JSON.stringify(b.definition)}::jsonb,${b.cadence})`);
   await auditChange({userId:u.id,action:"report_request_saved",entityType:"report",entityKey:id,details:{cadence:b.cadence,delivery:"in_app",providerEffects:false}},tx);return id;
  });
  res.status(201).json({id,delivery:"in_app",schedulerEnabled:b.cadence!=="once",downloadUrl:`/api/department-reports/requests/${id}/export`});
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/department-reports/requests/:id/run",isDashboardUser,async(req,res)=>{try{
  const requestId=z.string().uuid().parse(req.params.id),b=z.object({scheduledFor:z.iso.datetime().optional()}).strict().parse(req.body);
  const result=await executeScheduledReportRequest(requestId,b.scheduledFor??new Date().toISOString(),bindWorkActor(req.user));
  res.status(201).json({...result,summaryUrl:`/api/department-reports/runs/${result.id}`,downloadUrl:`/api/department-reports/runs/${result.id}/export`});
 }catch(e){operationsFailure(res,e)}});
 for(const suffix of ["","/export"])app.get(`/api/department-reports/runs/:id${suffix}`,isDashboardUser,async(req,res)=>{try{
  const result=await readReportRun(bindWorkActor(req.user),z.string().uuid().parse(req.params.id));
  res.set("Cache-Control","private, no-store");
  if(suffix)return res.type("text/csv").attachment("opportunity-movement-saved-copy.csv").send(reportPopulationCsv(result.report,await dealLabelsForExport(result.report.closingIds)));
  res.json(result);
 }catch(e){operationsFailure(res,e)}});
 for(const suffix of ["","/export"])app.get(`/api/department-reports/requests/:id${suffix}`,isDashboardUser,async(req,res)=>{try{
  const report=await readRequestedReport(bindWorkActor(req.user),z.string().uuid().parse(req.params.id));
  res.set("Cache-Control","private, no-store");
  if(suffix)return res.type("text/csv").attachment("opportunity-movement.csv").send(reportPopulationCsv(report,await dealLabelsForExport(report.closingIds)));
  res.json(report);
 }catch(e){operationsFailure(res,e)}});
}
