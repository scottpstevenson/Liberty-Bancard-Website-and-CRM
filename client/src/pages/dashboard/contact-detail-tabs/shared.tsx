import { workflowDisplayName } from "@/lib/automation-labels";
import { callOutcomeLabel } from "@shared/call-outcomes";
import type { ReactNode } from "react";
import { formatBusinessDate } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { readableCode } from "@/lib/record-text";
import { cn } from "@/lib/utils";
import { File, FileImage, FileText, Activity, Mail, MessageSquare, UserPlus, TrendingUp, ArrowRight, Pencil, Phone, StickyNote, Ticket, AlertTriangle, Zap, PhoneIncoming } from "lucide-react";
import type { Contact, Deal, Ticket as TicketType, Task as TaskType, Note } from "@shared/schema";

/* One look for every contact section: a titled card, divided rows, one line when it is empty, one way to say it did not load. */
export const sectionButton = "min-h-11 gap-2 lg:min-h-9";
export const textLink = "text-blue-700 underline-offset-4 hover:underline dark:text-blue-400";

export function Panel({ title, note, action, children, testId, className }: { title?: ReactNode; note?: ReactNode; action?: ReactNode; children?: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card p-4", className)} aria-label={typeof title === "string" ? title : undefined} data-testid={testId}>
      {(title || action) && <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">{title && <h3 className="text-base font-semibold">{title}</h3>}{note && <p className="text-sm text-muted-foreground">{note}</p>}</div>
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
      </div>}
      {children}
    </section>
  );
}

export function EmptyPanel({ title, children, action, testId }: { title: string; children?: ReactNode; action?: ReactNode; testId?: string }) {
  return (
    <section className="rounded-lg border bg-card p-4" data-testid={testId}>
      <p className="text-base font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}

/** A section that did not load never looks like an empty one. */
export function LoadProblem({ what, onRetry, testId, retryTestId }: { what: string; onRetry: () => void; testId?: string; retryTestId?: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card p-4 text-sm" data-testid={testId}>
      <p>{what} could not be loaded. There may be some you cannot see here.</p>
      <Button size="sm" variant="outline" className={sectionButton} onClick={onRetry} data-testid={retryTestId}>Try again</Button>
    </div>
  );
}

export function SectionLoading({ label, testId }: { label: string; testId?: string }) {
  return (
    <div role="status" className="space-y-3 rounded-lg border bg-card p-4" data-testid={testId}>
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map(row => <div key={row} className="space-y-2" aria-hidden="true"><div className="h-4 w-2/5 animate-pulse rounded bg-muted" /><div className="h-3 w-3/5 animate-pulse rounded bg-muted" /></div>)}
    </div>
  );
}

export type Tone = "good" | "warn" | "bad" | "plain";
const chipTone: Record<Tone, string> = {
  good: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200", warn: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  bad: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200", plain: "bg-muted text-foreground",
};
export function Chip({ tone = "plain", children, testId }: { tone?: Tone; children: ReactNode; testId?: string }) {
  return <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-xs font-medium", chipTone[tone])} data-testid={testId}>{children}</span>;
}

export function Facts({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:gap-x-6 lg:grid-cols-4", className)}>{children}</dl>;
}
export function FactItem({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return <div className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium" data-testid={testId}>{children}</dd></div>;
}

/** Stored codes such as "in_progress" as words; nothing recorded stays null. */
export const words = (value: string | null | undefined): string | null => value?.trim() ? readableCode(value.trim()) : null;

/** 312 seconds as "5 min 12 sec". */
export const durationText = (seconds: number) => { const minutes = Math.floor(seconds / 60), rest = Math.round(seconds % 60); return [minutes ? `${minutes} min` : null, rest || !minutes ? `${rest} sec` : null].filter(Boolean).join(" "); };

export interface ActivityEvent {
  id: string;
  type: string;
  action: string;
  entityType: string;
  entityId: number;
  details: Record<string, any>;
  createdAt: string;
}

export type FollowUp = { dealId: number; name: string | null; at: string };

export interface ContactDetailData {
  contact: Contact;
  /** Interior arrays are projected only when requested by the active section. */
  deals?: Deal[];
  tickets?: TicketType[];
  tasks?: TaskType[];
  notes?: Note[];
  capabilities?: {
    hasOnboarding?: boolean;
    sdrSourced?: boolean;
  };
  loaded?: {
    deals?: boolean;
    tickets?: boolean;
    tasks?: boolean;
    notes?: boolean;
    documents?: boolean;
  };
  /** What the business-link authority has recorded for this person. Absent means the projection did not ask for it. */
  relationshipFacts?: {
    business?: {
      state: "verified" | "conflicted" | "rejected" | "legacy_unknown" | "missing" | "none" | "unavailable";
      businessId: number | null;
      businessName: string | null;
      decidedAt: string | null;
    };
  };
  /** Small, non-interior deal facts retained for the always-visible contact header. */
  headerDealFacts?: {
    activeDeal?: Pick<Deal, "id" | "stage" | "pipeline" | "nextFollowUp" | "archivedAt"> | null;
    nextFollowUp?: string | null;
    /** Every open deal with a follow-up date, soonest first. */
    followUps?: FollowUp[];
    /** Open sales deals, newest change first. Onboarding is counted on its own, as it is on the Pipeline. */
    openDeals?: Array<Pick<Deal, "id" | "name" | "stage" | "totalVolume">>;
    onboarding?: number;
  };
  /** Open support tickets, for the tab. */
  headerTicketCount?: number;
  /** The header's next task, read on every section: known (a task or none) or unavailable. Not a task list. */
  headerTaskFacts?: { state: "known"; task: { id: number; title: string } | null } | { state: "unavailable" };
}

export function formatDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "—";
  return formatBusinessDate(dateStr);
}

const INTENT_DISPLAY: Record<string, string> = {
  booking_intent: "Wants to book",
  positive_reply: "Positive reply",
  interested: "Interested",
  meeting_intent: "Wants to meet",
  unsubscribe: "Asked to unsubscribe",
  stop: "Asked us to stop",
  opt_out: "Asked us to stop",
  not_interested: "Not interested",
  angry: "Upset",
  objection: "Objection",
  question: "Question",
  later: "Not now",
  unclear: "Unclear",
  support: "Needs support",
  pricing_question: "Pricing question",
};

const intentTone = (intent: string): Tone => ["booking_intent", "positive_reply", "interested", "meeting_intent"].includes(intent) ? "good"
  : ["unsubscribe", "stop", "opt_out", "not_interested", "angry"].includes(intent) ? "bad" : "warn";

export function getIntentFromEvent(event: ActivityEvent): string | null {
  if (!event.details) return null;
  if (event.action === "inbound_message_processed") {
    const cls = event.details.classification;
    if (cls && typeof cls === "object" && cls.intent) return cls.intent as string;
    if (typeof cls === "string") return cls;
  }
  if (event.action === "workflow_auto_triggered" && event.details.classification) {
    return event.details.classification as string;
  }
  return null;
}

export function intentLabel(intent: string): string { return INTENT_DISPLAY[intent] ?? words(intent) ?? "Unclear"; }
export function ClassificationBadge({ intent }: { intent: string }) {
  return <Chip tone={intentTone(intent)} testId={`classification-badge-${intent}`}>{intentLabel(intent)}</Chip>;
}

const messageKind = (channel: unknown) => channel === "sms" ? "Text" : channel === "email" ? "Email" : "Message";
const actionNames: Record<string, string> = {
  local_record_metadata_changed: "Contact details changed", contact_assigned: "Owner changed", contact_bulk_assigned: "Owner changed", contact_initial_assignment: "Owner set",
  contact_marked_dnc: "Marked do not contact", contact_dnd_set: "Marked do not contact", contact_intake_matched: "New request matched to this contact", prospect_converted: "Added from a prospect",
  contact_company_linked: "Company linked", contact_company_unlinked: "Company unlinked", contact_snoozed: "Snoozed",
  contact_unsubscribed: "Unsubscribed from email", contact_email_unsubscribed_via_link: "Unsubscribed from email", contact_unsubscribed_inbox: "Unsubscribed from email", contact_email_bounced: "Email bounced",
  recovery_archive: "Archived", contact_archived: "Archived", recovery_trash: "Moved to Trash", recovery_restore: "Restored", contact_restored: "Restored",
  inbound_email_received: "Email received", email_logged: "Email logged", statement_uploaded: "Statement uploaded",
  sequence_enrolled: "Added to an email or text series", sequence_stopped_contact_replied: "Series stopped because they replied",
};
/** An event as a person would say it. An action added later still reads as words, never as its code. */
export function getActionMeta(event: ActivityEvent): { icon: typeof Activity; label: string } {
  const inbound = event.details?.direction === "inbound";
  if (event.type === "ghl" && event.action === "email") return { icon: Mail, label: inbound ? "Email received" : event.details?.status === "failed" ? "Email not sent" : event.details?.status === "bounced" ? "Email bounced" : "Email sent" };
  if (event.type === "ghl" && event.action === "sms") return { icon: MessageSquare, label: inbound ? "Text received" : "Text sent" };
  switch (event.action) {
    case "contact_created": return { icon: UserPlus, label: "Contact added" };
    case "contact_updated": return { icon: Pencil, label: "Contact details changed" };
    case "note_added": case "note_create": return { icon: StickyNote, label: "Note added" };
    case "note_edit": case "note_update": return { icon: StickyNote, label: "Note changed" };
    case "note_pin": return { icon: StickyNote, label: "Note pinned or unpinned" };
    case "note_delete": return { icon: StickyNote, label: "Note removed" };
    case "call_logged": return { icon: Phone, label: "Call logged" };
    case "lifecycle_transition": return { icon: ArrowRight, label: "Relationship stage changed" };
    case "deal_created": return { icon: TrendingUp, label: "Deal added" };
    case "deal_updated": return { icon: ArrowRight, label: "Deal changed" };
    case "deal_auto_progressed": return { icon: ArrowRight, label: "Deal moved forward automatically" };
    case "ticket_created": return { icon: Ticket, label: "Support ticket opened" };
    case "ticket_ai_classified": return { icon: Ticket, label: "Support ticket sorted automatically" };
    case "sla_breach": return { icon: AlertTriangle, label: "Support ticket passed its deadline" };
    case "workflow_triggered":
    case "workflow_auto_triggered": return { icon: Zap, label: "Automatic steps started" };
    case "inbound_message_processed": return { icon: PhoneIncoming, label: `${messageKind(event.details?.channel)} received` };
    default: return { icon: Activity, label: actionNames[event.action] ?? words(event.action) ?? "Change recorded" };
  }
}

export function getDetailText(event: ActivityEvent): string | null {
  const details = event.details;
  if (!details) return null;
  switch (event.action) {
    case "inbound_message_processed": return details.messagePreview ? String(details.messagePreview) : null;
    case "workflow_auto_triggered": return details.workflowName ? workflowDisplayName(String(details.workflowName)) : null;
    case "note_added": return details.content ? String(details.content) : null;
    case "call_logged": return [callOutcomeLabel(details.outcome), details.notes].filter(Boolean).join(". ") || null;
    case "lifecycle_transition": return details.toState ? (details.fromState ? `${words(details.fromState)} to ${words(details.toState)}` : `Now ${words(details.toState)}`) : null;
  }
  return details.subject || details.name || (details.stageName && `Stage: ${details.stageName}`) || words(details.category) || null;
}

export function statusColor(status: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
  switch (status?.toLowerCase()) {
    case "new": return "default";
    case "active":
    case "qualified": return "default";
    case "won":
    case "closed": return "default";
    default: return "secondary";
  }
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocFileIcon({ mimeType }: { mimeType: string | null | undefined }) {
  if (!mimeType) return <File className="h-5 w-5 text-muted-foreground" />;
  if (mimeType.startsWith("image/")) return <FileImage className="h-5 w-5 text-purple-500" />;
  if (mimeType === "application/pdf") return <FileText className="h-5 w-5 text-red-500" />;
  return <File className="h-5 w-5 text-muted-foreground" />;
}

/** The saved reason for a suggested offer. Two of them are written for the system rather than for the person reading. */
export function offerReason(text: string): string {
  if (/^AI unavailable/i.test(text)) return "There was not enough on this contact to be sure, so this is the usual first offer.";
  const industry = /^Contact is in the (.+) vertical with no stronger routing signal\.?$/i.exec(text);
  return industry ? `This business is in ${industry[1]}, and nothing else points to a different offer.` : text;
}
