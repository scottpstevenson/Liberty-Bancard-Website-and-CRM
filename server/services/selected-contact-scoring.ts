import {and,asc,desc,eq,inArray,isNull} from "drizzle-orm";
import {z} from "zod";
import {callLogs,contacts,deals,emailLogs,sequenceEnrollments} from "@shared/schema";
import {db} from "../db";
import {bulkAuditChange} from "./audit-change";
import {applyScoringInputs} from "./lead-scoring";
import {recordsActor,recordsCommand} from "./records-command";
import {revenuePredicateSql} from "./revenue-read-authority";
import {WorkCommandError,type WorkActor} from "./work-item-command";

export const selectedScoreRequest=z.object({
  commandId:z.string().uuid().transform(id=>id.toLowerCase()),
  expectedActorId:z.string().min(1),expectedAccountVersion:z.number().int().positive().safe(),
  contactIds:z.array(z.number().int().positive().max(2147483647)).min(1).max(100)
    .refine(ids=>new Set(ids).size===ids.length,"Select each contact only once."),
}).strict();

/** Local derived fields only. Lock the exact active cohort before scoring or
 * returning a receipt, so a mixed selection can never partially succeed. */
export function scoreSelectedContacts(actor:WorkActor,body:z.infer<typeof selectedScoreRequest>) {
  const ids=[...body.contactIds].sort((a,b)=>a-b);
  return db.transaction(async tx=>{
    const principal=await recordsActor(tx,actor,true);
    const selected=await tx.select().from(contacts).where(and(inArray(contacts.id,ids),
      revenuePredicateSql(principal,"contact",{recordClass:"production"})))
      .orderBy(asc(contacts.id)).for("update");
    if(selected.length!==ids.length)throw new WorkCommandError("Selection unavailable. Refresh and select active production contacts.",409);
    let replayed=true;
    const receipt=await recordsCommand(actor,body.commandId,"score_selected_contacts",
      {ids,accountVersion:body.expectedAccountVersion},async tx=>{
        replayed=false;
        // Transaction-owned reads avoid a second pool checkout while holding the row locks.
        const opportunities=await tx.selectDistinctOn([deals.contactId]).from(deals)
          .where(and(inArray(deals.contactId,ids),isNull(deals.archivedAt),eq(deals.recordClass,"production")))
          .orderBy(deals.contactId,desc(deals.createdAt),desc(deals.id));
        const emails=await tx.select({contactId:emailLogs.contactId,repliedAt:emailLogs.repliedAt,openedAt:emailLogs.openedAt})
          .from(emailLogs).where(inArray(emailLogs.contactId,ids));
        const calls=await tx.select({contactId:callLogs.contactId,outcome:callLogs.outcome})
          .from(callLogs).where(inArray(callLogs.contactId,ids));
        const enrollments=await tx.selectDistinct({contactId:sequenceEnrollments.contactId})
          .from(sequenceEnrollments).where(inArray(sequenceEnrollments.contactId,ids));
        const now=new Date();
        const audits=[];
        for(const contact of selected){
          const id=contact.id;
          const {tier,...scores}=applyScoringInputs({contact,deal:opportunities.find(d=>d.contactId===id)??null,
            emailLogs:emails.filter(e=>e.contactId===id),callLogs:calls.filter(c=>c.contactId===id),
            enrollments:enrollments.filter(e=>e.contactId===id)});
          const [written]=await tx.update(contacts).set({...scores,lastScoredAt:now})
            .where(eq(contacts.id,id)).returning({id:contacts.id});
          if(!written)throw new WorkCommandError("Scoring was not saved. Refresh the selection.",409);
          audits.push({userId:actor.id,actorId:actor.id,action:"contacts_selected_score",entityType:"contact",entityId:id,
            before:{leadScore:contact.leadScore},after:{leadScore:scores.leadScore,tier},details:{commandId:body.commandId}});
        }
        await bulkAuditChange(audits,tx);
        return {scored:ids.length,contactIds:ids};
      },true,tx);
    return {...receipt,replayed};
  });
}
