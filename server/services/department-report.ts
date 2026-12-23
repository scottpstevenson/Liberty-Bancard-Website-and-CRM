import {sql} from "drizzle-orm";
import {db} from "../db";
import {dealReadPredicate} from "./revenue-read-authority";
import {operationsPrincipal,type OperationsTx} from "./operations-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";
import {rebuildMovementReport,type Movement,type DepartmentReportQuery} from "@shared/department-report";
async function read(tx:OperationsTx,actor:WorkActor,q:DepartmentReportQuery){
 const u=await operationsPrincipal(tx,actor);
 const values:unknown[]=[];
 // Current authorization always wins, including delayed exports. Sharing grants
 // intentionally cannot authorize full deal reports or financial information.
 const predicate=dealReadPredicate({...u,role:u.role??undefined},{includeArchived:true},values,"d");
 const chunks:ReturnType<typeof sql>[]=[];let end=0;
 for(const m of predicate.matchAll(/\$(\d+)/g)){chunks.push(sql.raw(predicate.slice(end,m.index)),sql`${values[Number(m[1])-1]}`);end=m.index!+m[0].length;}
 chunks.push(sql.raw(predicate.slice(end)));
 const coverage=(await tx.execute(sql`SELECT started_at FROM crm_movement_coverage`)).rows[0];
 if(!coverage||Date.parse(q.from)<new Date(coverage.started_at as string).getTime())throw new WorkCommandError("History before movement capture began is unavailable. Choose a later opening date.",409);
 const rows=await tx.execute(sql`SELECT m.id,m.deal_id AS "dealId",m.recorded_at AS "recordedAt",m.event_kind AS "eventKind",m.before_state AS before,m.after_state AS after
  FROM crm_deal_movements m JOIN deals d ON d.id=m.deal_id WHERE ${sql.join(chunks,sql``)} AND m.recorded_at<${q.to}::timestamptz ORDER BY m.recorded_at,m.id`);
 const events=rows.rows.map(r=>({...r,id:Number(r.id),recordedAt:new Date(r.recordedAt as string).toISOString()})) as unknown as Movement[];
 const asOf=new Date().toISOString();
 return {...rebuildMovementReport(events,q),sourceRecordIds:[...new Set(events.map(e=>e.dealId))].sort((a,b)=>a-b),asOf,coverageStart:new Date(coverage.started_at as string).toISOString(),definition:{version:1,name:"Company opportunity movement",object:"deal",inclusions:"production, currently authorized records",exclusions:"test, archived at the measured instant, unavailable current records",ownerScope:u.role==="agent"?"currently owned":"staff",eventDate:"recorded transition time",source:"crm_deal_movements",...q},sampleSize:new Set(events.map(e=>e.dealId)).size};
}
export async function readDepartmentReport(actor:WorkActor,q:DepartmentReportQuery){return db.transaction(async tx=>{
 const report=await read(tx,actor,q);
 const companyLinks:Record<number,{id:number;name:string}>={};
 // Only provide direct, current, staff-authorized relationships. Never infer
 // a company from a contact's name or include these labels in saved snapshots.
 if(report.definition.ownerScope==="staff"&&report.movements.length){
  const deals=[...new Set(report.movements.map(m=>m.dealId))];
  const rows=await tx.execute(sql`SELECT d.id AS deal,c.id,c.legal_name AS name FROM deals d
    JOIN companies c ON c.id=d.company_id AND c.record_class='production'
    WHERE d.id IN (SELECT value::integer FROM jsonb_array_elements_text(${JSON.stringify(deals)}::jsonb)) AND d.record_class='production' AND d.archived_at IS NULL`);
  for(const row of rows.rows)companyLinks[Number(row.deal)]={id:Number(row.id),name:String(row.name)};
 }
 return {...report,companyLinks};
},{isolationLevel:"repeatable read"});}
export async function readRequestedReport(actor:WorkActor,id:string,existingTx?:OperationsTx){
 const execute=async(tx:OperationsTx)=>{
  const u=await operationsPrincipal(tx,actor);
  const row=(await tx.execute(sql`SELECT * FROM crm_report_requests WHERE id=${id}::uuid AND user_id=${u.id} FOR SHARE`)).rows[0];
  if(!row||row.account_version!==u.accountVersion)throw new WorkCommandError("The saved report's account access changed. Create a new request.",404);
  const {departmentReportQuery}=await import("@shared/department-report");
  return read(tx,actor,departmentReportQuery.parse(row.definition));
 };
 return existingTx?execute(existingTx):db.transaction(execute,{isolationLevel:"repeatable read"});
}
