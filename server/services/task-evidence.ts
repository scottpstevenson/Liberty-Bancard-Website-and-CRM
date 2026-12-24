import {proposalReady} from '../../shared/statement-review-progress';
import { and, eq, inArray, sql } from "drizzle-orm";
import { documents, inboundRequests, inboundRequestWorkLinks, statementReviews } from "@shared/schema";
import { submittedIntakeAnswers } from "@shared/intake-safe-summary";
import { submittedRequestIdentity } from "@shared/submitted-request";
import type { TaskEvidence, TaskEvidenceFile } from "@shared/task-evidence";
import { db } from "../db";
import { inboundShortRef } from "./inbound-request-authority";
import { readStatementOccurrenceTruth } from "./statement-chain-read-model";

/**
 * Read-only task evidence projection (website request and retained file behind a work task).
 *
 * Relationships come ONLY from recorded rows: `inbound_request_work_links` for request -> task, and the recorded statement
 * upload command (through readStatementOccurrenceTruth) for request -> retained document. Nothing here parses a task
 * description, matches a name/email/time, downloads a file, starts analysis or writes a row. Request and file identity is
 * limited to the roles that already manage website requests (admin, manager); the task itself must already have been
 * authorized by the caller through the actor-scoped exact task read.
 */
const REQUEST_ROLES = new Set(["admin", "manager"]);

const base = (taskId: number, state: TaskEvidence["state"], reason: string | null): TaskEvidence => ({ taskId, state, request: null, file: null, reason });

/** The exact task must already be authorized by the caller. Origin comes from
 * recorded producer/source fields; a missing legacy source is never guessed. */
export async function readTaskEvidence(input: {taskId:number;taskContactId:number|null;role:string|null|undefined}):Promise<TaskEvidence>{
 const result=await readTaskRequestEvidence(input);
 const row=(await db.execute(sql`SELECT source,producer,ghl_task_id FROM tasks WHERE id=${input.taskId}`)).rows[0];
 let typedSource:NonNullable<TaskEvidence['typedSource']>={kind:'unrecorded',label:'Source not recorded · needs review'};
 if(row?.source==='staff_test')typedSource={kind:'staff_test',label:'Staff test submission'};
 else if(row?.ghl_task_id||['ghl','ghl_sync'].includes(row?.source as string))typedSource={kind:'native',label:'GoHighLevel task'};
 else if(row?.producer==='human'||['manual','dashboard'].includes(row?.source as string))typedSource={kind:'manual',label:'Created manually by staff'};
 else if(row?.source==='inbound_request'||result.request)typedSource={kind:'request',label:'Website request'};
 else if(row?.source==='intake_center')typedSource={kind:'intake',label:'Follow-up from a request'};
 else if(row?.source)typedSource={kind:'automation',label:'Automated follow-up'};
 return {...result,typedSource};
}

async function readTaskRequestEvidence(input: { taskId: number; taskContactId: number | null; role: string | null | undefined }): Promise<TaskEvidence> {
  const { taskId } = input;
  if (!input.role || !REQUEST_ROLES.has(input.role)) return base(taskId, "restricted", "role");

  const links = await db.select({ requestId: inboundRequestWorkLinks.requestId })
    .from(inboundRequestWorkLinks)
    .where(and(eq(inboundRequestWorkLinks.taskId, taskId), eq(inboundRequestWorkLinks.workType, "task")));
  const ready = await db.execute(sql`SELECT DISTINCT request_id,source_kind,source_id FROM intake_operations
    WHERE task_id = ${taskId} AND ready AND request_id IS NOT NULL`);
  const requestIds = [...new Set([...links.map(link => link.requestId), ...ready.rows.map(row => String(row.request_id))])];
  if (requestIds.length === 0) return base(taskId, "none_recorded", "no_work_link");
  if (requestIds.length > 1) return base(taskId, "ambiguous", "multiple_requests");

  const [request] = await db.select().from(inboundRequests).where(eq(inboundRequests.id, requestIds[0])).limit(1);
  if (!request) return base(taskId, "none_recorded", "request_missing");
  if (request.contactId !== null && input.taskContactId !== null && request.contactId !== input.taskContactId) {
    return base(taskId, "mismatch", "contact_differs");
  }

  const sources = ready.rows.filter(row => String(row.request_id) === request.id);
  const identities = new Map(sources.map(row => [`${row.source_kind}:${row.source_id}`, row]));
  if (identities.size > 1) return base(taskId, "ambiguous", "multiple_sources");
  const source = [...identities.values()][0];
  if(source?.source_kind==='forms'&&String(source.source_id)!==request.id)return base(taskId,'mismatch','source_differs');
  const evidence: TaskEvidence = {
    taskId, state: "linked", reason: null, file: null,
    request: {
      requestReceipt: request.id,
      shortRef: inboundShortRef(request.id),
      sourceType: request.sourceType,
      lifecycleState: request.lifecycleState,
      createdAt: request.createdAt.toISOString(),
      contactId: request.contactId,
      person: submittedRequestIdentity({ attributionRefs: request.attributionRefs, submittedEmail: request.submittedEmail }),
      answers: submittedIntakeAnswers(request.attributionRefs),
      ...(source ? {sourceKind:String(source.source_kind),sourceId:String(source.source_id)} : {}),
    },
  };
  if (request.sourceType !== "statement_upload") return evidence;

  evidence.file = await readFile(request);
  return evidence;
}

async function readFile(request: typeof inboundRequests.$inferSelect): Promise<TaskEvidenceFile> {
  const unavailable = (state: "unavailable" = "unavailable"): TaskEvidenceFile => ({
    state, documentId: null, fileName: null, fileSize: null, mimeType: null,
    review: { state: "unavailable", reviewId: null, status: null }, analysis: null,
  });
  try {
    const truth = await readStatementOccurrenceTruth([{
      id: request.id, idempotencyKey: request.idempotencyKey, dealId: request.dealId,
      lifecycleState: request.lifecycleState, terminalReason: request.terminalReason,
    }]);
    const occurrence = truth.byRequest.get(request.id);
    if (!occurrence) return unavailable();
    const documentId = occurrence.documentId;
    if (documentId === null) {
      return { state: "none_recorded", documentId: null, fileName: null, fileSize: null, mimeType: null,
        review: { state: "none", reviewId: null, status: null }, analysis: occurrence.analysis };
    }
    const [document] = await db.select({ type:documents.type,category:documents.category,status:documents.status,storageKey:documents.storageKey,contactId:documents.contactId,dealId:documents.dealId,id: documents.id, fileName: documents.fileName, fileSize: documents.fileSize, mimeType: documents.mimeType })
      .from(documents).where(eq(documents.id, documentId)).limit(1);
    if (document && (!request.contactId || document.contactId!==request.contactId ||
      (document.dealId && request.dealId && document.dealId!==request.dealId))) return unavailable();
    if (document && !await retainedStatement(document)) return unavailable();
    if (!document) {
      return { state: "missing", documentId, fileName: null, fileSize: null, mimeType: null,
        review: { state: "none", reviewId: null, status: null }, analysis: occurrence.analysis };
    }
    const reviews = await db.select({ id: statementReviews.id, status: statementReviews.status,analystName:statementReviews.analystName,analystId:statementReviews.analystId,documentId:statementReviews.documentId,reviewedAt:statementReviews.reviewedAt,savingsEvidence:statementReviews.savingsEvidence })
      .from(statementReviews).where(inArray(statementReviews.documentId, [documentId]));
    const review = reviews.length === 0 ? { state: "none" as const, reviewId: null, status: null }
      : reviews.length > 1 ? { state: "ambiguous" as const, reviewId: null, status: null }
        : { state: "present" as const, reviewId: reviews[0].id, status: reviews[0].status ?? null,analystName:reviews[0].analystName ?? null,proposalReady:proposalReady(reviews[0]) };
    return {
      state: "retained", documentId, fileName: document.fileName, fileSize: document.fileSize ?? null,
      mimeType: document.mimeType ?? null, review, analysis: occurrence.analysis,
    };
  } catch (error) {
    console.error("[TaskEvidence] retained file read failed:", error instanceof Error ? error.name : "unknown");
    return unavailable();
  }
}

export async function retainedStatement(doc:{type:string;category:string|null;status:string|null;contactId:number|null;storageKey:string|null;fileSize:number|null},verifyBytes=false){
  const statement=["merchant_statement","processing_statement","statement"].includes(doc.type) ||
    (doc.type==="other" && ["Processing Statement","Rate Review Statement"].includes(doc.category??""));
  if (!statement || ["archived","rejected","deleted"].includes(doc.status?.toLowerCase()??"")) return false;
  if (!doc.contactId || !doc.storageKey || !/^[a-f0-9-]{36}$/i.test(doc.storageKey)) return false;
  const {getProtectedObjectMetadata,getProtectedObject}=await import("./protected-object");
  const scope={tenantScope:"contact:"+doc.contactId,environmentScope:process.env.NODE_ENV||"development"};
  const info=await getProtectedObjectMetadata(doc.storageKey,scope);
  if (!info || info.validationState!=="validated" || info.retentionState!=="active" ||
      info.sizeBytes<1 || (doc.fileSize!==null && doc.fileSize!==info.sizeBytes)) return false;
  if (verifyBytes) {
    try { return (await getProtectedObject(doc.storageKey,scope,info.checksumSha256)).length===info.sizeBytes; }
    catch { return false; }
  }
  return true;
}
