import { revenuePredicateSql } from "./revenue-read-authority";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { users, deals } from "@shared/schema";
import { db } from "../db";
import { auditChange } from "./audit-change";
import { workPrincipalFields, WorkCommandError, type WorkActor } from "./work-item-command";

export const dealSelection=z.object({
  expectedActorId:z.string().min(1),expectedAccountVersion:z.number().int().positive(),
  commandId:z.string().uuid(),
  items:z.array(z.object({id:z.number().int().positive().max(2147483647),updatedAt:z.string().datetime().nullable()}).strict()).min(1).max(500),
}).strict();
export async function changeLocalDeals(actor:WorkActor,operation:"archive"|"restore",body:z.infer<typeof dealSelection>,existingTx?:Parameters<Parameters<typeof db.transaction>[0]>[0]){
  const items=[...body.items].sort((a,b)=>a.id-b.id);
  const ids=items.map(item=>item.id);
  if(new Set(ids).size!==ids.length) throw new WorkCommandError("Duplicate deals in selection.",400);
  const execute=async (tx:Parameters<Parameters<typeof db.transaction>[0]>[0])=>{
    const [principal]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for("share");
    if(!principal || principal.accountState!=="active" || principal.authEpoch!==actor.authEpoch ||
        principal.accountVersion!==actor.accountVersion || !["agent","manager","admin"].includes(principal.role??""))
      throw new WorkCommandError("Reload your account.",409);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"local-deal:"+actor.id+":"+body.commandId},0))`);
    const rows=await tx.select().from(deals).where(and(inArray(deals.id,ids),principal.role==="agent"?revenuePredicateSql({role:"agent",email:principal.email},"deal",{includeArchived:true}):undefined)).orderBy(asc(deals.id)).for("update");
    if(rows.length!==ids.length || (principal.role==="agent" && (!principal.email?.trim() || rows.some(row=>row.owner?.trim().toLowerCase()!==principal.email!.trim().toLowerCase()))))
      throw new WorkCommandError("Selection unavailable.",404);
    const prior=await tx.execute(sql`SELECT operation=${operation} AND selection=${JSON.stringify(items)}::jsonb AS matches
      FROM crm_deal_changes WHERE actor_id=${actor.id} AND command_id=${body.commandId}::uuid`);
    if(prior.rows.length && !prior.rows[0].matches) throw new WorkCommandError("This command already has a different selection.",409);
    const receipt={commandId:body.commandId,operation,changed:ids.length,ids,localOnly:true};
    if(prior.rows.length) return {...receipt,replayed:true};
    if(rows.some((row,i)=>!!row.archivedAt!==(operation==="restore") || (row.updatedAt?.toISOString()??null)!==items[i].updatedAt))
      throw new WorkCommandError("A selected deal changed. Refresh and review the selection. No deals changed.",409);
    const now=new Date(Math.max(Date.now(),...rows.map(row=>(row.updatedAt?.getTime()??0)+1)));
    await tx.update(deals).set({updatedAt:now,archivedAt:operation==="archive"?now:null}).where(inArray(deals.id,ids));
    for(const row of rows) await auditChange({actorType:"user",userId:actor.id,action:operation==="archive"?"deal_archived":"deal_restored",
      entityType:"deal",entityId:row.id,before:{archivedAt:row.archivedAt},after:{archivedAt:operation==="archive"?now:null,commandId:body.commandId}},tx);
    await tx.execute(sql`INSERT INTO crm_deal_changes(actor_id,command_id,operation,selection)
      VALUES (${actor.id},${body.commandId}::uuid,${operation},${JSON.stringify(items)}::jsonb)`);
    return {...receipt,replayed:false};
  };
  return existingTx?execute(existingTx):db.transaction(execute);
}
