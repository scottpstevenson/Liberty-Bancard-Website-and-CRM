import {registerCombinedTrash} from "./combined-trash";
import {registerPermanentDelete} from "./permanent-delete";
import {registerWorkTrash} from './work-trash';
import {registerOperationsTaskContext} from "./operations-task-context";
import {registerOperationsServiceQueue} from "./operations-service-queue";
import {registerOperationsServiceBulk} from "./operations-service-bulk";
import {registerOperationsDirectories} from "./operations-directories";
import {registerAttributionOccurrences} from "./attribution-occurrences";
import {registerOperationsWorkflows} from "./operations-workflows";
import {z} from "zod";
import {bindWorkActor} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
import {registerOperationsPartners} from "./operations-partners";
import type {Express} from "express";
import {registerDepartmentReports} from "./department-report";
import {registerFinanceReview} from "./finance-review";
import {registerOperationsService} from "./operations-service";
import {registerOperationsAdmin} from "./operations-admin";
import {registerOperationsRecovery} from "./operations-recovery";
/** Integration seam: register after authentication and the CRM object guard.
 * No provider workers, timers or migrations start during registration. */
export function registerCrmOperationsExtension(app:Express){
 app.use((req,res,next)=>{
  const governed=/^\/api\/(operations\/|finance-review\/import$|attribution\/touches$|department-reports\/requests(?:\/[^/]+\/run)?$|merchant-portal\/tickets\/\d+\/replies$)/.test(req.path);
  if(!governed||["GET","HEAD","OPTIONS"].includes(req.method))return next();
  try{
   const actor=z.string().min(1).max(190).parse(req.get("X-Operations-Actor"));
   const version=z.coerce.number().int().positive().parse(req.get("X-Operations-Version"));
   bindWorkActor(req.user,actor,version);next();
  }catch(e){operationsFailure(res,e)}
 });
 registerWorkTrash(app);registerOperationsTaskContext(app);registerOperationsServiceQueue(app);registerOperationsServiceBulk(app);registerOperationsDirectories(app);registerDepartmentReports(app);registerFinanceReview(app);registerOperationsService(app);
 registerAttributionOccurrences(app);registerOperationsWorkflows(app);registerOperationsPartners(app);registerOperationsAdmin(app);registerPermanentDelete(app);registerCombinedTrash(app);registerOperationsRecovery(app);
}
