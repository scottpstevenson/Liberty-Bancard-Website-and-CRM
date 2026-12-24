import { Link as DashboardLink } from "wouter";
import { IntakeRecordActions } from "@/components/intake/IntakeRecordActions";
import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest, parseApiRequestError, queryClient } from "@/lib/queryClient";
import { InboundResumeAction } from "@/components/lead-ops/InboundResumeAction";
import { RequestCardFacts, RequestCells, RequestHeadCells, REQUEST_TABLE_CLASS, type RequestFactsRow } from "@/components/intake/RequestFacts";
import { refreshRequestLists } from "@/components/crm/NewRequestDecision";
import { formatBusinessDate, formatBusinessDateTime } from "@shared/crm-format";
import { NEW_REQUEST_REJECT_LABELS, NEW_REQUEST_REJECT_REASONS } from "@shared/new-requests";
import type { StaffAlertProblem } from "@shared/staff-alert";
import type { AnalysisState } from "@shared/statement-chain-state";
import { taskSelectionHref, todayDestinations } from "@/lib/crm-destination-state";
import { statementReviewHref } from "@/lib/statement-request-paths";

export interface InboundRequestRow {
  requestReceipt: string;
  shortRef: string;
  businessName: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  statedVolume?: string | null;
  /** Form and recorded campaign, for example "Terminal inquiry form · Facebook". */
  source?: string;
  staffTest?: boolean;
  /** The name reads like a staff test. Nobody has confirmed it. */
  possibleTest?: boolean;
  processingNeedsAttention: boolean;
  work: { taskId: number | null; ticketId: number | null; title: string | null; status: string | null; assignedTo?: string | null; dueAt?: string | null } | null;
  receipt: { state: string; reason: string | null } | null;
  /** The canonical partner application behind this request, when there is one. */
  application?: { reviewStatus: string } | null;
  /** The staff notification for this request, when one was recorded. */
  teamAlert?: { state: string; dispatchedAt: string | null; problem?: StaffAlertProblem | null } | null;
  sourceClass: string;
  sourceCategory: string;
  sourceType: string;
  lifecycleState: string;
  effects: Array<{
    effectKey: string;
    effectType: string;
    state: string;
    required: boolean;
    externalSideEffect: boolean;
    terminalReason: string | null;
  }>;
  assignmentStatus: string;
  assignmentReason?: string | null;
  assignedTo: string | null;
  slaDueAt: string | null;
  contactId: number | null;
  dealId: number | null;
  ticketId: number | null;
  createdAt: string;
  terminalReason: string | null;
  reviewRevision?: number | null;
  acquisition?: {
    channel: "google_ads";
    campaignId?: string | null;
    creativeId?: string | null;
    keyword: string | null;
    googleClickIdPresent: boolean;
  } | null;
  /** Frozen context of an equipment or general inquiry (null for every other source). */
  inquiry?: {
    mode: "equipment_inquiry" | "general_inquiry";
    offerId: string | null;
    businessName: string;
    businessType: string | null;
    volumeBand: string | null;
    acceptingCards?: string | null;
    currentlyLeasing: string | null;
    intent: string | null;
    phoneProvided: boolean;
    smsPermissionRequested: boolean;
    note: string | null;
  } | null;
  /** Statement rows only. `available: false` means the durable read failed, not that the analysis is held. */
  statement?: {
    available: boolean;
    analysis: AnalysisState | null;
    documentId: number | null;
    documentHref: string | null;
    autoAnalysisEnabled: boolean | null;
  } | null;
}

export const PROCESSING_NEEDS_ATTENTION = "Processing needs attention";

const SOURCE_CLASS_LABEL: Record<string, string> = {
  sales_request: "Sales request",
  support_request: "Support request",
  fulfillment_request: "Equipment order",
  partner_application_request: "Partner application",
  privacy_request: "Privacy request",
  content_reputation: "Content and reputation",
  marketing_opt_in: "Marketing opt-in",
  imported_provider_event: "Imported provider event",
};
const SOURCE_TYPE_LABEL: Record<string, string> = {
  statement_upload: "Statement upload",
  estimate_form: "Estimate request",
  get_started_form: "Get-started request",
  equipment_inquiry: "Equipment inquiry",
  general_inquiry: "General inquiry",
  callback_form: "Callback request",
  free_analysis: "Free analysis request",
  integration_request: "Integration request",
  support_form: "Support request",
  equipment_request: "Equipment order",
  partner_application: "Partner application",
  privacy_request: "Privacy request",
};
const LIFECYCLE_LABEL: Record<string, string> = {
  claimed: "Received", processing: "Processing", accepted: "Accepted", completed: "Completed", failed: "Failed",
  cancelled: "Cancelled", review_required: "Needs review",
};
const ASSIGNMENT_LABEL: Record<string, string> = {
  assigned: "Assigned", pending: "Waiting for an owner", unassigned_policy_missing: "No owner policy", review_required: "Needs review",
};
const RECEIPT_LABEL: Record<string, string> = {
  prepared: "Prepared", sent: "Sent (accepted by the mail server)", blocked: "Held, not sent", failed: "Failed",
  suppressed: "Not sent (suppressed)", pending: "Waiting to send", sending: "Sending",
};
const EFFECT_LABEL: Record<string, string> = {
  assignment: "Owner assignment", sales_work: "Review task", sales_sla: "Response deadline", statement_review: "Statement processing",
  transactional_ack: "Confirmation email", ghl_projection: "GoHighLevel sync", sales_notification: "Team notification",
};

export const inboundSourceLabel = (row: Pick<InboundRequestRow, "sourceClass" | "sourceType">) =>
  SOURCE_TYPE_LABEL[row.sourceType] ?? SOURCE_CLASS_LABEL[row.sourceClass] ?? "Request";
const label = (map: Record<string, string>, key: string | null | undefined) => (key ? map[key] ?? key.replace(/_/g, " ") : "—");

function statusClass(status: string | null | undefined) {
  if (status === "accepted" || status === "completed" || status === "sent" || status === "assigned") return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300";
  if (status === "failed" || status === "cancelled" || status === "suppressed" || status === "blocked" || status === "unassigned_policy_missing") return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300";
  if (status === "review_required" || status === "pending" || status === "held" || status === "prepared") return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300";
  return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300";
}

function when(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : formatBusinessDateTime(date);
}

/** Due-today and overdue are different states: a deadline earlier today is "due today" until it has actually passed. */
function dueState(value: string | null | undefined): { text: string; tone: "overdue" | "today" | "later" | "none" } {
  if (!value) return { text: "No deadline set", tone: "none" };
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return { text: "No deadline set", tone: "none" };
  const now = new Date();
  const sameDay = due.toDateString() === now.toDateString();
  if (due.getTime() < now.getTime()) return { text: sameDay ? `Past due today, ${due.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : `Overdue since ${formatBusinessDate(due)}`, tone: "overdue" };
  if (sameDay) return { text: `Due today, ${due.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, tone: "today" };
  return { text: `Due ${formatBusinessDate(due)}`, tone: "later" };
}
const dueToneClass = { overdue: "text-red-700 dark:text-red-400 font-medium", today: "text-amber-700 dark:text-amber-400 font-medium", later: "text-muted-foreground", none: "text-muted-foreground" } as const;

/** Admin-only: re-drive ONE retained statement that never reached a processor. Never resends the confirmation email. */
function StatementRecoveryAction({ requestReceipt }: { requestReceipt: string }) {
  const [message, setMessage] = useState<{ tone: "ok" | "blocked"; text: string } | null>(null);
  const mutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/lead-ops/inbound-requests/${requestReceipt}/statement-recovery`, {})).json() as Promise<{ queued: boolean; queueCode: string | null }>,
    onSuccess: (result) => {
      setMessage({
        tone: result.queued ? "ok" : "blocked",
        text: result.queued
          ? "Statement handed to processing. The confirmation email was not touched and no new submission was created."
          : "The file is still safely retained, but processing is not available yet. Nothing was sent.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/inbound-requests"] });
    },
    onError: (error: Error) => {
      const parsed = parseApiRequestError(error.message);
      setMessage({ tone: "blocked", text: parsed.reason ? `Not retried: ${parsed.reason}` : "Not retried. Reload the request and check its current state." });
    },
  });
  return (
    <div className="flex flex-col items-start gap-1" data-testid={`inbound-statement-recovery-${requestReceipt}`}>
      <Button size="sm" variant="outline" className="min-h-11 lg:min-h-8" disabled={mutation.isPending}
        onClick={() => { setMessage(null); mutation.mutate(); }} data-testid="button-statement-recovery">
        {mutation.isPending ? "Retrying…" : "Retry statement processing"}
      </Button>
      {message && (
        <p role="status" data-testid="text-statement-recovery-result"
          className={`max-w-[18rem] break-words text-xs ${message.tone === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

function Links({ row }: { row: InboundRequestRow }) {
  return (
    <div className="flex flex-col items-start gap-1.5 text-sm">
      {row.work?.taskId != null && (
        <Button asChild size="sm" className="min-h-11 whitespace-normal lg:min-h-8">
          <a href={taskSelectionHref(row.work.taskId)} data-testid={`link-work-${row.shortRef}`}>
            Open review task{row.work.status ? ` (${row.work.status.replace(/_/g, " ")})` : ""}
          </a>
        </Button>
      )}
      {row.statement?.documentId != null && (
        <a className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={statementReviewHref(row.statement.documentId)} data-testid={`link-statement-review-${row.shortRef}`}>
          Open statement review
        </a>
      )}
      {row.contactId && <DashboardLink className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={`/dashboard/contacts/${row.contactId}`}>Open contact</DashboardLink>}
      {row.dealId && <DashboardLink className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={`/dashboard/pipeline?id=${row.dealId}`}>Open deal</DashboardLink>}
      {row.ticketId && <DashboardLink className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={`/dashboard/tickets?id=${row.ticketId}`}>Open ticket</DashboardLink>}
      {!row.work?.taskId && !row.contactId && !row.dealId && !row.ticketId && <span className="text-muted-foreground">No linked records</span>}
    </div>
  );
}

/** A person confirms what the name suggests. The request keeps its history and moves to Staff tests. */
function MarkStaffTest({ row }: { row: InboundRequestRow }) {
  const commandId = useRef(crypto.randomUUID());
  const mark = useMutation({
    mutationFn: () => apiRequest("POST", `/api/crm/new-requests/${row.requestReceipt}/staff-test`, { idempotencyKey: commandId.current }),
    onSuccess: () => refreshRequestLists(),
  });
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="sm" variant="outline" className="min-h-11 whitespace-nowrap lg:min-h-9" disabled={mark.isPending} onClick={() => mark.mutate()} data-testid={`button-mark-staff-test-${row.shortRef}`}>
        {mark.isPending ? "Saving…" : "Mark as staff test"}
      </Button>
      {mark.isError && <p role="alert" className="text-xs text-destructive">{parseApiRequestError(mark.error.message).reason ?? "This request could not be updated. Try again."}</p>}
    </div>
  );
}

/** Work that only some requests need. The everyday step is the one Review button on the row. */
function SecondaryActions({ row, isAdmin }: { row: InboundRequestRow; isAdmin: boolean }) {
  const resumable = !row.staffTest && row.sourceClass === "sales_request" && row.lifecycleState === "review_required" && !!row.contactId;
  return (
    <div className="flex flex-col items-start gap-2">
      {isAdmin && row.sourceType === "statement_upload" && row.processingNeedsAttention && <StatementRecoveryAction requestReceipt={row.requestReceipt} />}
      {resumable && (
        <InboundResumeAction
          requestReceipt={row.requestReceipt}
          reviewRevision={row.reviewRevision ?? null}
          classifiableDealId={isAdmin && row.sourceCategory === "website_form" ? row.dealId : null}
        />
      )}
      {row.possibleTest && !row.staffTest && <MarkStaffTest row={row} />}
    </div>
  );
}

function Diagnostics({ row }: { row: InboundRequestRow }) {
  return (
    <details className="text-xs" data-testid={`diagnostics-${row.shortRef}`}>
      <summary className="cursor-pointer min-h-11 lg:min-h-0 inline-flex items-center text-muted-foreground hover:text-foreground">Diagnostics</summary>
      <div className="mt-2 space-y-2 rounded-md border bg-muted/30 p-3">
        <div className="break-all"><span className="text-muted-foreground">Full reference: </span><span className="font-mono">{row.requestReceipt}</span></div>
        <div><span className="text-muted-foreground">Source: </span>{row.sourceCategory} / {row.sourceType}</div>
        {row.acquisition?.channel === "google_ads" && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 break-words">
            <dt className="text-muted-foreground">Campaign ID</dt><dd>{row.acquisition.campaignId ?? "Unavailable"}</dd>
            <dt className="text-muted-foreground">Creative ID</dt><dd>{row.acquisition.creativeId ?? "Unavailable"}</dd>
            <dt className="text-muted-foreground">Keyword</dt><dd>{row.acquisition.keyword ?? "Unavailable"}</dd>
            <dt className="text-muted-foreground">Google click ID</dt><dd>{row.acquisition.googleClickIdPresent ? "Captured" : "Unavailable"}</dd>
          </dl>
        )}
        {row.terminalReason && <div className="break-words"><span className="text-muted-foreground">Reason on record: </span>{row.terminalReason}</div>}
        <div className="space-y-1">
          {row.effects.length === 0 ? <div className="text-muted-foreground">No steps reported</div> : row.effects.map((effect) => (
            <div key={effect.effectKey} className="flex flex-wrap items-center gap-1.5">
              <span>{label(EFFECT_LABEL, effect.effectKey)}</span>
              <Badge variant="outline" className={`px-1.5 py-0 text-xs ${statusClass(effect.state)}`}>{effect.state}</Badge>
              {effect.externalSideEffect && <span className="text-muted-foreground">(external effect)</span>}
              {effect.terminalReason && <span className="text-muted-foreground break-words">{effect.terminalReason}</span>}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

/**
 * The owner badge never says "waiting" over recorded facts: an owned review task or a decided application is shown as
 * what it is. With no such evidence it keeps the stored assignment state (including an explicit "no owner policy").
 */
export function ownerBadgeFor(row: Pick<InboundRequestRow, "assignmentStatus" | "assignedTo" | "work" | "application">): { text: string; tone: string } {
  if (row.assignedTo) return { text: label(ASSIGNMENT_LABEL, row.assignmentStatus), tone: row.assignmentStatus };
  if (row.application && row.application.reviewStatus !== "pending_review") {
    return { text: `Review decided (${row.application.reviewStatus.replace(/_/g, " ")})`, tone: "completed" };
  }
  if (row.assignmentStatus === "pending" && row.work?.assignedTo) return { text: "Owned through its review task", tone: "assigned" };
  return { text: label(ASSIGNMENT_LABEL, row.assignmentStatus), tone: row.assignmentStatus };
}

/**
 * The deadline a row shows: the request's own recorded deadline, else the due date of the review task already recorded
 * for it, so a row never says "No deadline set" over a review task that has one.
 */
export function rowDueFor(row: Pick<InboundRequestRow, "slaDueAt" | "work">): string | null {
  return row.slaDueAt || row.work?.dueAt || null;
}

/** Confirmation-email wording for a request with no CRM receipt row; never "waiting" when the provider path owns the confirmation. */
export function receiptEvidenceFor(row: Pick<InboundRequestRow, "receipt" | "sourceType" | "teamAlert">): string | null {
  if (row.receipt) return null;
  if (row.sourceType === "appointment_booked") {
    return "No CRM confirmation email: the booking confirmation and reminders come from GoHighLevel's own booking notifications, which this page does not track."
      + (row.teamAlert?.state === "sent" ? " The staff alert was sent." : "");
  }
  return row.teamAlert?.state === "sent" ? "No confirmation email on record. The staff alert was sent." : null;
}

function StatusBadges({ row }: { row: InboundRequestRow }) {
  const dueValue = rowDueFor(row);
  const reviewClosed = !dueValue && !!row.application && row.application.reviewStatus !== "pending_review" && row.application.reviewStatus !== "needs_info";
  const taskClosed = ["completed", "canceled", "cancelled"].includes(row.work?.status ?? "");
  const due = taskClosed
    ? { text: "Review task closed", tone: "none" as const }
    : reviewClosed ? { text: "Review closed", tone: "none" as const } : dueState(dueValue);
  const ownerBadge = ownerBadgeFor(row);
  const reason = row.assignmentReason ?? row.terminalReason;
  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={`text-xs px-2 py-0.5 ${statusClass(row.lifecycleState)}`}>{label(LIFECYCLE_LABEL, row.lifecycleState)}</Badge>
        {row.processingNeedsAttention && (
          <Badge variant="outline" className="text-xs px-2 py-0.5 bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/30 dark:text-amber-200" data-testid={`badge-needs-attention-${row.shortRef}`}>
            {PROCESSING_NEEDS_ATTENTION}
          </Badge>
        )}
      </div>
      <div className="text-xs">
        <Badge variant="outline" className={`px-1.5 py-0 text-xs ${statusClass(ownerBadge.tone)}`} title="Owner assignment" data-testid={`badge-owner-${row.shortRef}`}>{ownerBadge.text}</Badge>
        {row.assignedTo && <div className="mt-1 text-muted-foreground break-words">Sales owner: {row.assignedTo}</div>}
        {row.work?.assignedTo && (
          <div className="mt-1 text-muted-foreground">Review task assigned to {row.work.assignedTo}.</div>
        )}
        {reason === "CONTACT_CLASS_REVIEW_REQUIRED" && row.assignmentStatus === "review_required" && (
          <p className="mt-1 text-muted-foreground">Verify the contact before assigning a sales owner.</p>
        )}
        {!row.assignedTo && !row.work?.assignedTo && row.work?.taskId != null && (
          <div className="mt-1 text-muted-foreground" data-testid={`text-unassigned-review-${row.shortRef}`}>
            Review owner: none recorded. The review task is in the unassigned queue;{" "}
            <a className="text-blue-600 hover:underline" href={todayDestinations.unassignedTasks} data-testid={`link-unassigned-queue-${row.shortRef}`}>open the unassigned queue</a>.
          </div>
        )}
      </div>
      <div className={`text-xs ${dueToneClass[due.tone]}`}>{due.text}</div>
    </div>
  );
}

const ALERT_PROBLEM: Record<StaffAlertProblem, string> = {
  not_confirmed: "Staff alert not confirmed", waiting: "Staff alert not sent yet", late: "Staff alert went out late",
};

function EmailStatus({ row }: { row: InboundRequestRow }) {
  const alert = row.teamAlert;
  const alertText = !alert ? "No staff alert on record" : alert.problem ? ALERT_PROBLEM[alert.problem]
    : alert.state === "sent" || alert.state === "accepted" ? "Accepted by the mail server" : alert.state.replaceAll("_", " ");
  return (
    <dl className="space-y-2 text-sm">
      <div><dt className="text-xs text-muted-foreground">Confirmation email</dt>
        <dd>{row.receipt ? (
          <><Badge variant="outline" className={`px-1.5 py-0 text-xs ${statusClass(row.receipt.state)}`}>{label(RECEIPT_LABEL, row.receipt.state)}</Badge>
            {row.receipt.reason && <span className="mt-1 block break-words text-muted-foreground">{row.receipt.reason}</span>}</>
        ) : <span data-testid={`text-receipt-evidence-${row.shortRef}`}>{receiptEvidenceFor(row) ?? "No confirmation email on record"}</span>}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Staff alert</dt>
        <dd className={alert?.problem ? "text-amber-800 dark:text-amber-300" : undefined} data-testid={`text-staff-alert-${row.shortRef}`}>{alertText}{alert?.dispatchedAt ? `, ${when(alert.dispatchedAt)}` : ""}</dd></div>
    </dl>
  );
}

const ANALYSIS_TEXT: Record<AnalysisState, string> = {
  completed: "Analysis completed",
  queued: "Analysis queued",
  failed: "Analysis failed",
  held: "Automatic analysis held — review the statement manually",
  not_started: "Analysis not started",
  not_queued: "Analysis could not be queued — review the statement manually",
  not_recorded: "Analysis result not recorded for this statement",
};

/** What the requester told us, and where the retained file can be opened. Authorized staff only; no figures are shown. */
function RequestDetails({ row }: { row: InboundRequestRow }) {
  const inquiry = row.inquiry;
  const statement = row.statement;
  if (!inquiry && !statement) return null;
  return (
    <div className="mt-1.5 space-y-0.5 text-xs" data-testid={`request-details-${row.shortRef}`}>
      {inquiry && (
        <>
          {inquiry.intent && <div><span className="text-muted-foreground">Discuss: </span>{inquiry.intent}</div>}
          {inquiry.businessType && <div><span className="text-muted-foreground">Business type: </span>{inquiry.businessType}</div>}
          {inquiry.volumeBand && <div><span className="text-muted-foreground">Monthly card volume: </span>{inquiry.volumeBand}</div>}
          {inquiry.acceptingCards && <div><span className="text-muted-foreground">Currently accepting cards: </span>{inquiry.acceptingCards}</div>}
          {inquiry.currentlyLeasing && <div><span className="text-muted-foreground">Currently leasing a terminal: </span>{inquiry.currentlyLeasing}</div>}
          <div className="text-muted-foreground">{inquiry.phoneProvided ? "Phone provided" : "No phone provided"}{inquiry.smsPermissionRequested ? " · text-message permission given" : ""}</div>
          {inquiry.note && <div className="break-words"><span className="text-muted-foreground">Note: </span>{inquiry.note}</div>}
        </>
      )}
      {statement && (
        statement.available ? (
          <>
            <div data-testid={`statement-analysis-${row.shortRef}`}>{statement.analysis ? ANALYSIS_TEXT[statement.analysis] : "Analysis state unavailable"}</div>
            {statement.documentHref ? (
              <a className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={statement.documentHref} data-testid={`link-statement-file-${row.shortRef}`}>
                Open retained statement file
              </a>
            ) : (
              <div className="text-muted-foreground">No retained file linked to this request</div>
            )}
          </>
        ) : (
          <div className="text-amber-700 dark:text-amber-400" data-testid={`statement-unavailable-${row.shortRef}`}>Statement detail is unavailable right now. Reload to try again.</div>
        )
      )}
    </div>
  );
}

const factsOf = (row: InboundRequestRow): RequestFactsRow => ({
  contactName: row.contactName ?? null, businessName: row.businessName, phone: row.phone ?? null, email: row.email ?? null, statedVolume: row.statedVolume ?? null,
  source: row.source ?? inboundSourceLabel(row), owner: row.assignedTo ?? row.work?.assignedTo ?? null, createdAt: row.createdAt,
});

function RowBadges({ row }: { row: InboundRequestRow }) {
  return (
    <>
      {row.staffTest && <Badge variant="secondary" className="shrink-0 text-xs">Staff test</Badge>}
      {row.possibleTest && !row.staffTest && <Badge variant="secondary" className="shrink-0 text-xs">Possible staff test</Badge>}
      {row.acquisition?.channel === "google_ads" && <Badge variant="outline" className="shrink-0 text-xs">Google Ads</Badge>}
    </>
  );
}

/** A lead a reviewer turned down says so, with the reason; every other request keeps its plain state. */
function stateText(row: InboundRequestRow) {
  const reason = NEW_REQUEST_REJECT_REASONS.find((value) => row.terminalReason === `REVIEW_REJECTED_${value.toUpperCase()}`);
  return reason ? `Rejected: ${NEW_REQUEST_REJECT_LABELS[reason].toLowerCase()}` : label(LIFECYCLE_LABEL, row.lifecycleState);
}

/** Where the request stands, and the one thing about it that needs a look. */
function RowStatus({ row }: { row: InboundRequestRow }) {
  const problem = row.teamAlert?.problem;
  const attention = row.processingNeedsAttention ? PROCESSING_NEEDS_ATTENTION : problem && problem !== "late" ? ALERT_PROBLEM[problem] : null;
  const due = dueState(["completed", "canceled", "cancelled"].includes(row.work?.status ?? "") ? null : rowDueFor(row));
  return (
    <div className="min-w-0 space-y-0.5">
      <Badge variant="outline" className={`whitespace-normal px-1.5 py-0 text-xs leading-4 ${statusClass(row.lifecycleState)}`}>{stateText(row)}</Badge>
      {attention ? <span className="block text-xs text-amber-800 dark:text-amber-300" data-testid={`badge-needs-attention-${row.shortRef}`}>{attention}</span>
        : (due.tone === "overdue" || due.tone === "today") && <span className={`block text-xs ${dueToneClass[due.tone]}`}>{due.text}</span>}
    </div>
  );
}

function RowDetails({ row, isAdmin }: { row: InboundRequestRow; isAdmin: boolean }) {
  return (
    <div className="grid gap-x-6 gap-y-4 whitespace-normal py-2 text-sm md:grid-cols-2 xl:grid-cols-4" data-testid={`request-expanded-${row.shortRef}`}>
      <section className="min-w-0 space-y-1"><h4 className="font-medium">What they sent</h4>
        <p className="text-muted-foreground">Ref <span className="font-mono">{row.shortRef}</span>, received {when(row.createdAt)}</p>
        <p className="text-muted-foreground">{row.source ?? inboundSourceLabel(row)}</p>
        <RequestDetails row={row} />
      </section>
      <section className="min-w-0 space-y-2"><h4 className="font-medium">Status and owner</h4><StatusBadges row={row} /></section>
      <section className="min-w-0 space-y-2"><h4 className="font-medium">Emails</h4><EmailStatus row={row} /></section>
      <section className="min-w-0 space-y-2"><h4 className="font-medium">Records and work</h4><Links row={row} /><SecondaryActions row={row} isAdmin={isAdmin} /></section>
      <div className="md:col-span-2 xl:col-span-4"><Diagnostics row={row} /></div>
    </div>
  );
}

const DetailsToggle = ({ row, open, onToggle }: { row: InboundRequestRow; open: boolean; onToggle: () => void }) => (
  <Button type="button" size="icon" variant="ghost" className="h-11 w-11 shrink-0 lg:h-9 lg:w-9" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} details for ${row.businessName ?? row.shortRef}`} onClick={onToggle} data-testid={`button-details-${row.shortRef}`}>
    <ChevronDown className={`h-4 w-4 ${open ? "rotate-180" : ""}`} aria-hidden />
  </Button>
);

/** `confirmTests` puts the staff-test decision on the row itself. `expanded` opens the details at once, for a lookup that was made to see exactly one request. */
export function InboundRequestList({ requests, isLoading, isAdmin, expanded = false, confirmTests = false, emptyText = "No requests match the current filters." }: {
  requests: InboundRequestRow[]; isLoading: boolean; isAdmin: boolean; expanded?: boolean; confirmTests?: boolean; emptyText?: string;
}) {
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  if (isLoading) {
    return (
      <div className="space-y-3 p-4" aria-busy="true" data-testid="inbound-loading">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
      </div>
    );
  }
  if (requests.length === 0) {
    return <div className="px-6 py-10 text-center text-sm text-muted-foreground" data-testid="inbound-empty">{emptyText}</div>;
  }
  const isOpen = (row: InboundRequestRow) => expanded !== toggled.has(row.requestReceipt);
  const toggle = (row: InboundRequestRow) => setToggled((current) => { const next = new Set(current); if (!next.delete(row.requestReceipt)) next.add(row.requestReceipt); return next; });
  return (
    <>
      {/* Narrow screens: one readable card per request, no sideways scrolling. */}
      <div className="lg:hidden divide-y" data-testid="inbound-cards">
        {requests.map((row) => (
          <article key={row.requestReceipt} className="space-y-3 p-4" data-testid={`inbound-card-${row.shortRef}`}>
            <RequestCardFacts row={factsOf(row)} badges={row.staffTest || row.possibleTest || row.acquisition ? <RowBadges row={row} /> : undefined} />
            <RowStatus row={row} />
            <div className="flex items-center gap-2"><IntakeRecordActions kind="forms" id={row.requestReceipt} label="Review" />{confirmTests && <MarkStaffTest row={row} />}<DetailsToggle row={row} open={isOpen(row)} onToggle={() => toggle(row)} /></div>
            {isOpen(row) && <RowDetails row={row} isAdmin={isAdmin} />}
          </article>
        ))}
      </div>

      {/* Wide screens: two lines per request; everything else opens below the row. */}
      <div className="crm-dense-worklist hidden lg:block" data-testid="inbound-table">
        <Table className={REQUEST_TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              <RequestHeadCells />
              {!confirmTests && <TableHead>Status</TableHead>}
              <TableHead className={confirmTests ? "w-[290px]" : "w-[140px]"}><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          {requests.map((row) => (
            <TableBody key={row.requestReceipt} className="border-b" data-testid={`inbound-row-${row.shortRef}`}>
              <TableRow className={isOpen(row) ? "border-b-0" : undefined}>
                <RequestCells row={factsOf(row)} badges={<RowBadges row={row} />} />
                {!confirmTests && <TableCell><RowStatus row={row} /></TableCell>}
                <TableCell><div className="flex items-center justify-end gap-1"><IntakeRecordActions kind="forms" id={row.requestReceipt} label="Review" />{confirmTests && <MarkStaffTest row={row} />}<DetailsToggle row={row} open={isOpen(row)} onToggle={() => toggle(row)} /></div></TableCell>
              </TableRow>
              {isOpen(row) && <TableRow><TableCell colSpan={confirmTests ? 7 : 8}><RowDetails row={row} isAdmin={isAdmin} /></TableCell></TableRow>}
            </TableBody>
          ))}
        </Table>
      </div>
    </>
  );
}
