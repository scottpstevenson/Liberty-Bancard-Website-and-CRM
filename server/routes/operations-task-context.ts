import type {Express} from "express";
import {and,eq,sql} from "drizzle-orm";
import {z} from "zod";
import {tasks,contacts,deals,companies,tickets} from "@shared/schema";
import {db} from "../db";
import {requireRole} from "../replit_integrations/auth";
import {operationsPrincipal} from "../services/operations-authority";
import {taskReadPredicate} from "../services/task-read-authority";
import {companyPredicate} from "../services/company-authority";
import {activeMasterSql} from "../services/master-retention-state";
import {decisionRevisionSql} from "../services/underwriting-read-model";
import {dealExclusionReason} from "../services/deal-production-scope";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {operationsFailure} from "./department-report";
export function registerOperationsTaskContext(app:Express){
 app.get('/api/operations/tasks/:id/context',requireRole('admin','manager'),async(req,res)=>{try{
  const id=z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const {companyId}=z.object({companyId:z.coerce.number().int().positive().optional()}).strict().parse(req.query);
  const result=await db.transaction(async tx=>{
   const principal=await operationsPrincipal(tx,bindWorkActor(req.user),['admin','manager']),p={...principal,role:principal.role??undefined};
   const [task]=await tx.select().from(tasks).where(and(eq(tasks.id,id),taskReadPredicate({actor:p,asOf:new Date(),timezone:'UTC'}))).for('share');
   if(!task)throw new WorkCommandError('Task unavailable.',404);
   const empty={task,state:'relationship_unavailable',reason:'The task needs one recorded opportunity and matching contact before this handoff can be opened.',company:null,deal:null,contact:null,decision:null,accounts:[],ticket:null,asOf:new Date().toISOString()};
   if(!task.dealId||!task.contactId)return empty;
   const [deal]=await tx.select().from(deals).where(and(eq(deals.id,task.dealId),eq(deals.recordClass,'production'))).for('share');
   const [contact]=await tx.select({id:contacts.id,assignedTo:contacts.assignedTo,archivedAt:contacts.archivedAt,recordClass:contacts.recordClass}).from(contacts).where(eq(contacts.id,task.contactId)).for('share');
   if(!deal||dealExclusionReason(deal)||deal.contactId!==task.contactId||!contact||contact.archivedAt||contact.recordClass!=='production'||!deal.companyId)return empty;
   if(companyId&&companyId!==deal.companyId)throw new WorkCommandError('Task does not belong to this company.',404);
   const [company]=await tx.select({id:companies.id,name:companies.legalName,recordClass:companies.recordClass}).from(companies).where(and(eq(companies.id,deal.companyId),companyPredicate(p),activeMasterSql('company',sql`${companies.id}`))).for('share');
   if(!company)return empty;
   const decision=(await tx.execute(sql`SELECT u.id,u.deal_id AS "dealId",u.decision,u.score,u.reasons,u.decided_at AS "decidedAt",u.override_action AS "overrideAction",${sql.raw(decisionRevisionSql('u'))} AS revision FROM underwriting_decisions u WHERE u.deal_id=${deal.id} ORDER BY u.created_at DESC NULLS LAST,u.id DESC LIMIT 1`)).rows[0]??null;
   const accounts=(await tx.execute(sql`SELECT id,status,processor_name AS "processorName" FROM merchant_mids WHERE deal_id=${deal.id} AND contact_id=${contact.id} ORDER BY id`)).rows;
   const [ticket]=task.ticketId?await tx.select().from(tickets).where(and(eq(tickets.id,task.ticketId),eq(tickets.contactId,contact.id),sql`crm_work_is_active('ticket',${tickets.id})`)).for('share'):[];
   const action=ticket?(await tx.execute(sql`SELECT version,next_action FROM crm_service_actions WHERE ticket_id=${ticket.id}`)).rows[0]:null;
   return {task,state:'linked',reason:null,company,deal:{id:deal.id,name:deal.name,stage:deal.stage,contactId:deal.contactId},contact:{id:contact.id,owner:contact.assignedTo},decision,accounts,
    ticket:ticket?{...ticket,actionVersion:action?.version??0,nextAction:action?.next_action??null}:null,asOf:new Date().toISOString()};
  },{isolationLevel:'repeatable read'});
  res.set('Cache-Control','private, no-store').json(result);
 }catch(e){operationsFailure(res,e)}});
}
