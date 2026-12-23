import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {recordsActor,recordsCommand,recordRows} from "./records-command";
import {revenuePredicateSql} from "./revenue-read-authority";
import {advanceDealStageInTx} from "./deal-stage-service";
import {WorkCommandError,type WorkActor} from "./work-item-command";
import {recruitmentOptions,recruitmentStages} from "../../shared/partner-recruitment";
export const moveRecruit=z.object({expectedUpdatedAt:z.string().datetime(),expectedStage:z.enum(recruitmentStages),stage:z.enum(recruitmentStages),commandId:z.string().uuid()}).strict();
export async function recruitmentBoard(actor:WorkActor,page:number,stage?:string){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor,true);
  const scope=sql`${revenuePredicateSql(p,'deal')} AND pipeline='partner_recruitment' AND opportunity_type='partner_recruitment' AND record_class='production' AND archived_at IS NULL`;
  const counts=recordRows(await tx.execute(sql`SELECT stage,count(*)::int AS total FROM deals WHERE ${scope} GROUP BY stage`));
  const rows=recordRows(await tx.execute(sql`SELECT id,coalesce(nullif(name,''),'Partner opportunity '||id) AS name,owner,company_id AS "companyId",stage,updated_at AS "updatedAt"
   FROM deals WHERE ${scope} ${stage?sql`AND stage=${stage}`:sql``} ORDER BY updated_at DESC,id DESC LIMIT 25 OFFSET ${(page-1)*25}`));
  return {counts,rows,page};
 },{isolationLevel:"repeatable read"});
}
export function advanceRecruit(actor:WorkActor,id:number,input:z.infer<typeof moveRecruit>){
 return recordsCommand(actor,input.commandId,"partner_stage_review",[id,input],async(tx,p)=>{
  const row=recordRows(await tx.execute(sql`SELECT stage,updated_at FROM deals WHERE id=${id} AND ${revenuePredicateSql(p,'deal')}
    AND pipeline='partner_recruitment' AND opportunity_type='partner_recruitment' AND record_class='production' AND archived_at IS NULL FOR UPDATE`))[0];
  if(!row)throw new WorkCommandError("Opportunity unavailable",404);
  if(row.stage!==input.expectedStage||new Date(row.updated_at).toISOString()!==input.expectedUpdatedAt||!recruitmentOptions(input.expectedStage).includes(input.stage))
    throw new WorkCommandError("Stage changed or unavailable. Refresh to review this opportunity.",409);
  const result=await advanceDealStageInTx(tx,id,input.stage,"partner_review",undefined,input.expectedStage);
  if(!result.applied)throw new WorkCommandError("Could not apply this stage",409);
  return {id,stage:input.stage,providerEffects:0};
 },true);
}
