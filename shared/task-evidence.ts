/**
 * Read-only evidence a work task can show about the website request that created it.
 *
 * The server resolves the evidence from RECORDED relationships only: `inbound_request_work_links` (request -> task) and
 * the statement upload command that recorded the retained document. A reference that happens to appear in a task's
 * description, or a name/email/time match, is never used and never authorizes anything. Every destination this
 * evidence points at (website request, statement review, contact) still authorizes its own record when it is opened.
 */
import type { SubmittedAnswer } from "./intake-safe-summary";
import type { AnalysisState } from "./statement-chain-state";
import type { SubmittedRequestIdentity } from "./submitted-request";

export const TASK_EVIDENCE_STATES = ["none_recorded", "linked", "ambiguous", "mismatch", "restricted"] as const;
export type TaskEvidenceState = typeof TASK_EVIDENCE_STATES[number];

export type TaskEvidenceFileState = "retained" | "none_recorded" | "missing" | "unavailable";
export type TaskEvidenceReviewState = "present" | "none" | "ambiguous" | "unavailable";

export interface TaskEvidenceRequest {
  requestReceipt: string;
  shortRef: string;
  sourceType: string;
  lifecycleState: string;
  createdAt: string;
  contactId: number | null;
  sourceKind?: string;
  sourceId?: string;
  /** Who asked and what they wrote, from the saved submission. Only sent to the roles that already manage requests. */
  person?: SubmittedRequestIdentity;
  answers?: SubmittedAnswer[];
}

export interface TaskEvidenceFile {
  state: TaskEvidenceFileState;
  documentId: number | null;
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  review: { state: TaskEvidenceReviewState; reviewId: number | null; status: string | null; analystName?: string | null;proposalReady?:boolean };
  /** The held/queued/failed truth of the automatic analysis; never "completed" unless durable evidence names this document. */
  analysis: AnalysisState | null;
}

export const TASK_SOURCE_KINDS=["manual","staff_test","request","intake","native","automation","unrecorded"] as const;
export interface TaskEvidence {
  typedSource?:{kind:typeof TASK_SOURCE_KINDS[number];label:string};
  taskId: number;
  state: TaskEvidenceState;
  request: TaskEvidenceRequest | null;
  /** Only statement-upload requests carry a retained file. Null means the request has no file. */
  file: TaskEvidenceFile | null;
  /** Plain reason for every state except `linked`. */
  reason: string | null;
}

const INT_MAX = 2147483647;
const isId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= INT_MAX;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strict response check: an unexpected shape is "unavailable", never a guessed link. */
export function parseTaskEvidence(raw: unknown, expectedTaskId: number): TaskEvidence | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<TaskEvidence>;
  if (value.taskId !== expectedTaskId) return null;
  if (!TASK_EVIDENCE_STATES.includes(value.state as TaskEvidenceState)) return null;
  if(value.typedSource&&(!TASK_SOURCE_KINDS.includes(value.typedSource.kind)||typeof value.typedSource.label!=="string"))return null;
  const request = value.request ?? null;
  if (value.state === "linked") {
    if (!request || typeof request !== "object") return null;
    if (typeof request.requestReceipt !== "string" || !UUID.test(request.requestReceipt)) return null;
    if (typeof request.shortRef !== "string" || !/^[0-9A-F]{4,8}$/.test(request.shortRef)) return null;
    if(request.shortRef!==request.requestReceipt.replaceAll('-','').slice(0,request.shortRef.length).toUpperCase())return null;
    if(typeof request.sourceType!=='string'||typeof request.lifecycleState!=='string'||typeof request.createdAt!=='string'||!Number.isFinite(Date.parse(request.createdAt)))return null;
    if(request.contactId!==null&&!isId(request.contactId))return null;
    if(request.answers!==undefined&&(!Array.isArray(request.answers)||!request.answers.every(a=>typeof a?.label==='string'&&typeof a?.value==='string')))return null;
    if(request.person!==undefined&&(!request.person||typeof request.person!=='object'||Object.values(request.person).some(v=>v!==null&&typeof v!=='string')))return null;
  } else if (request !== null) {
    return null;
  }
  const file = value.file ?? null;
  if (file !== null) {
    if (typeof file !== "object" || !["retained", "none_recorded", "missing", "unavailable"].includes(file.state)) return null;
    if (file.documentId !== null && !isId(file.documentId)) return null;
    if (!file.review || !["present", "none", "ambiguous", "unavailable"].includes(file.review.state)) return null;
    if (file.review.reviewId !== null && !isId(file.review.reviewId)) return null;
    if (file.review.proposalReady !== undefined && typeof file.review.proposalReady !== 'boolean') return null;
    if (file.review.analystName !== undefined && file.review.analystName !== null && typeof file.review.analystName !== 'string') return null;
  }
  return {
    taskId: expectedTaskId,
    ...(value.typedSource?{typedSource:value.typedSource}:{}),
    state: value.state as TaskEvidenceState,
    request: request as TaskEvidenceRequest | null,
    file: file as TaskEvidenceFile | null,
    reason: typeof value.reason === "string" ? value.reason : null,
  };
}

export interface TaskEvidenceAction { kind: "request" | "review"; label: string; href: string }

const WORK_RETURN = /^\/dashboard\/tasks-appointments(?:\?[A-Za-z0-9_%=&.,:+~-]{0,1500})?$/;
/** The Work list URL (with its filters) that a destination may offer as "Back to Work". Anything else is dropped. */
export function safeWorkReturn(url: string | null | undefined): string | null {
  return typeof url === "string" && WORK_RETURN.test(url) ? url : null;
}

/** Appends the safe Work return as `from` so it survives reload and the browser Back button. */
export function withWorkReturn(href: string, workReturn: string | null): string {
  const safe = safeWorkReturn(workReturn);
  if (!safe) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("from", safe);
  return `${path}?${params.toString()}`;
}

export function taskSourceLabel(sourceType: string): string {
  return ({appointment_booked:"booking",general_inquiry:"inquiry",equipment_inquiry:"equipment inquiry",statement_upload:"statement request",
    merchant_application:"merchant application",referral_submission:"referral"} as Record<string,string>)[sourceType] ?? "request";
}
/** Typed source IDs are independent of request receipt IDs. Never infer a merchant/application ID from a request UUID. */
export function taskRequestHref(request: TaskEvidenceRequest): string {
  const kind=request.sourceKind, id=request.sourceId;
  if (kind && id && ["merchants","applications","introductions","referrals","merchant_referrals"].includes(kind) &&
      (/^[1-9]\d{0,9}$/.test(id) || UUID.test(id))) {
    const p=new URLSearchParams({tab:kind==="merchant_referrals"?"referrals":kind,sourceKind:kind,sourceId:id,reviewKind:kind,reviewId:id});
    if(kind==="applications") p.set("application",id);
    if(kind==="introductions") p.set("introduction",id);
    return `/dashboard/intake?${p}`;
  }
  return `/dashboard/intake?tab=forms&ref=${request.shortRef}&reviewKind=forms&reviewId=${request.requestReceipt}`;
}

/**
 * Actions the evidence authorizes the operator to attempt. Only recorded identities become links; a held, missing
 * or ambiguous state produces no link, and the panel says why instead.
 */
export function taskEvidenceActions(evidence: TaskEvidence, workReturn: string | null): TaskEvidenceAction[] {
  if (evidence.state !== "linked" || !evidence.request) return [];
  const actions: TaskEvidenceAction[] = [{
    kind: "request", label: `Open the ${taskSourceLabel(evidence.request.sourceType)}`,
    href: withWorkReturn(taskRequestHref(evidence.request), workReturn),
  }];
  const review = evidence.file?.review;
  if (evidence.file?.state === "retained" && evidence.file.documentId && review?.state === "present") {
    actions.push({
      kind: "review", label: "Open the statement review",
      href: withWorkReturn(`/dashboard/statement-review?documentId=${evidence.file.documentId}`, workReturn),
    });
  }
  return actions;
}

/** One plain sentence per non-linked state and per file state, so an operator is never left with a blank. */
export function taskEvidenceNotice(evidence: TaskEvidence): string | null {
  switch (evidence.state) {
    case "none_recorded": return "No website request is recorded for this task.";
    case "ambiguous": return "More than one website request is recorded for this task, so none is opened automatically.";
    case "mismatch": return "The recorded request belongs to a different contact than this task, so no request or file is shown.";
    case "restricted": return "Request and file details are available to administrators and managers.";
    case "linked": break;
  }
  const file = evidence.file;
  if (!file) return null;
  if (file.state === "unavailable") return "The file details could not be loaded. Try again, or open the request.";
  if (file.state === "missing") return "This request came with a file, but its record is missing.";
  if (file.state === "none_recorded") return "No file came with this request.";
  if (file.review.state === "none") return "The statement is saved. Nobody has reviewed it yet.";
  if (file.review.state === "ambiguous") return "This statement has more than one review. Open the request to choose one.";
  if (file.review.state === "unavailable") return "The statement review could not be loaded. Try again.";
  return null;
}
