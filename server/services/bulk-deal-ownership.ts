import {and,asc,eq,inArray,sql} from "drizzle-orm";
import {z} from "zod";
import {deals} from "@shared/schema";
import {recordsCommand,type RecordsTx} from "./records-command";
import {auditChange} from "./audit-change";
import {resolveWorkAssignee,WorkCommandError,type WorkActor} from "./work-item-command";
import {revenuePredicateSql} from "./revenue-read-authority";
export const ownerSelection=z.object({
 commandId:z.string().uuid(),expectedActorId:z.string().min(1).max(200),expectedAccountVersion:z.number().int().positive(),
 owner:z.string().email(),items:z.array(z.object({id:z.number().int().positive().max(2147483647),updatedAt:z.string().datetime().nullable(),owner:z.string().nullable()}).strict()).min(1).max(500)
}).strict().refine(b=>new Set(b.items.map(i=>i.id)).size===b.items.length);
export function changeDealOwners(actor:WorkActor,b:z.infer<typeof ownerSelection>,existingTx?:RecordsTx){
 return recordsCommand(actor,b.commandId,"sales_owner_review",b,async(tx,p)=>{
  const rep=await resolveWorkAssignee(b.owner,tx,undefined,true);
  const items=[...b.items].sort((a,b)=>a.id-b.id);
  const rows=await tx.select().from(deals).where(and(inArray(deals.id,items.map(i=>i.id)),eq(deals.pipeline,"sales"),revenuePredicateSql(p,"deal"))).orderBy(asc(deals.id)).for("update");
  if(rows.length!==items.length)throw new WorkCommandError("One or more opportunities are unavailable.",404);
  if(rows.some((r,i)=>r.archivedAt||r.recordClass!=="production"||r.owner!==items[i].owner||(r.updatedAt?.toISOString()??null)!==items[i].updatedAt))
    throw new WorkCommandError("The selection changed. Refresh before assigning. No deals changed.",409);
  const changes=rows.filter(r=>r.owner!==rep.email);
  if(changes.length){
    await tx.update(deals).set({owner:rep.email,updatedAt:sql`greatest(clock_timestamp(),updated_at+interval '1 millisecond')`}).where(inArray(deals.id,changes.map(r=>r.id)));
    for(const row of changes)await auditChange({userId:p.id,actorType:"user",action:"deal_updated",entityType:"deal",entityId:row.id,before:{owner:row.owner},after:{owner:rep.email,commandId:b.commandId}},tx);
  }
  return {changed:changes.length,unchanged:rows.length-changes.length,providerEffects:0};
 },true,existingTx);
}
