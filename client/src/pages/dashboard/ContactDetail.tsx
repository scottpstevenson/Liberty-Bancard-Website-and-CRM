import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { rememberOpener } from "@/lib/return-focus";
import { OriginalRequestCard } from "@/components/crm/OriginalRequestCard";
import { useIsMobile } from "@/hooks/use-mobile";
import {ContactProfileEditor} from "@/components/crm/ContactProfileEditor";
import {ContactFieldHistory} from "@/components/crm/ContactFieldHistory";
import {RecoveryActions} from "@/components/crm/RecoveryActions";
import {useRecoveryReview} from "@/hooks/use-recovery-review";
import {readSaveProblem} from "@/lib/record-save-error";
import {readableCode,recordedEmail} from "@/lib/record-text";
import {formatBusinessDate,formatBusinessDateTime,formatPhone} from "@shared/crm-format";
import {useRecoveryStates,retentionLabel} from "@/hooks/use-recovery-states";
import {companyOrigin} from "@/lib/company-return";
import { WorkflowHelp } from "@/components/crm/WorkflowHelp";
import { useTour } from "@/components/tour/TourContext";
import "@/styles/crm-domain-design.css";
import { PageTitle } from "@/components/ui/page-header";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { requestProblem } from "@/lib/request-problem";
import { useState, useEffect, useLayoutEffect, useRef, useMemo, type ReactNode } from "react";
import { useParams, useLocation, Link, useSearch } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useUpdateContact } from "@/hooks/use-contacts";
import { readReturnUrl } from "@/lib/crm-return-context";
import { readRecordOrigin } from "@/lib/record-origin";
import { businessIdentity, consentState, contactDisplayName, headerNextAction as headerNextActionFor, personName } from "@/lib/contact-header-presentation";
import { useCompanySearch, type CompanySearchItem } from "@/hooks/use-company-search";
import { apiRequest, getCsrfToken, protectedContextToken, protectedScope } from "@/lib/queryClient";
import { RetainedContactCore, projectContactCore, type ContactCoreProjection } from "@/lib/retained-contact-core";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";
import { useAuth } from "@/hooks/use-auth";
import {useRetainedLocalIntent} from "@/hooks/use-retained-local-intent";
import {useTicketCreateCommand} from "@/hooks/use-rfi-command";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { isPendingTask } from "@/lib/task-source";
import type { Contact, Deal, Ticket as TicketType, Task as TaskType, Company, ContactCompany, Document, Agent } from "@shared/schema";
import { VERTICALS, OFFER_PATHS } from "@shared/schema";
import RfiTab from "@/components/RfiTab";
import { DueText } from "@/components/crm/DueText";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Archive, ArrowLeft, Edit2, Save, X, Plus, StickyNote, TrendingUp, CheckSquare,
  Ticket, Mail, Phone, Building2,
  Activity, Link2, Trash2, Star, AlertTriangle,
  CheckCircle2, AlertCircle, Linkedin, FolderOpen, Info,
  ChevronDown, ChevronUp, ShieldCheck, GitFork, Bot, MapPin, Store,
  FileSearch2, Merge, SendHorizonal, ClipboardList, BarChart2, UserCheck,
  Zap, Clock, User, Copy, Check as CheckIcon, FileText,
  MoreHorizontal, History as HistoryIcon,
} from "lucide-react";
import {
  labelForConfirmationStatus,
  variantForConfirmationStatus,
  type ConfirmationState,
  type SubmissionStatus,
} from "@shared/confirmation-status-types";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import Comments from "@/components/Comments";
import { EmailComposer } from "@/components/EmailComposer";
import { ReadinessCard } from "@/components/ReadinessCard";
import { CrmDataState, CrmPage, RecordHeader, CrmPageHeader, CrmAreaNav, CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { contactAreaSections, contactAreas, contactSectionArea, contactSections, contactWorkspaceState, buildContactWorkspaceHref, parseLocalEntityId, registryReturnFromSearch, requestedDealIdFromSearch, workReturnFromSearch, type ContactArea, type ContactSection } from "@/lib/crm-destination-state";
import { useEmployeeCrm } from "@/components/crm/employee-crm-context";

/** Back and the person's name share one row, so the page starts with who this is. */
function ContactHeading({ label, onBack, children }: { label: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-1 lg:flex-1">
      <Button variant="ghost" className="-ml-2 min-h-11 shrink-0 px-3 max-md:w-11 max-md:px-0" onClick={onBack} aria-label={label} title={label} data-testid="button-back"><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-md:sr-only">{label}</span></Button>
      <div className="min-w-0 pt-1.5">{children}</div>
    </div>
  );
}

/** A phone gets one control for every section instead of two rows of tabs above the record. */
function ContactSectionPicker({ value, permitted, label, onChange }: { value: string; permitted: readonly ContactSection[]; label: (section: ContactSection) => string; onChange: (section: string) => void }) {
  return (
    <label className="flex items-center gap-3 text-sm text-muted-foreground">Show
      <select className="h-11 min-w-0 flex-1 rounded-md border bg-card px-3 text-base font-medium text-foreground" value={value} onChange={(event) => onChange(event.target.value)} data-testid="contact-section-picker">
        {contactAreas.map((area) => {
          const sections = contactAreaSections[area].filter((section) => permitted.includes(section));
          return sections.length > 0 && <optgroup key={area} label={contactAreaLabels[area]}>{sections.map((section) => <option key={section} value={section}>{label(section)}</option>)}</optgroup>;
        })}
      </select>
    </label>
  );
}

// #240 — One-click copy button for phone/email
function CopyButton({ value, label, menuItem = false }: { value: string; label: string; menuItem?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };
  if (menuItem) {
    return (
      <DropdownMenuItem
        className="min-h-11"
        onSelect={copy}
        data-testid={`menu-action-copy-${label}`}
      >
        {copied ? <CheckIcon className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        Copy {label}
      </DropdownMenuItem>
    );
  }
  return (
    <button
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); copy(); }}
      className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity ml-0.5 p-0.5 rounded hover:bg-muted"
      aria-label={`Copy ${label}`}
      data-testid={`button-copy-${label}`}
      title={copied ? "Copied!" : `Copy ${label}`}
      type="button"
    >
      {copied ? <CheckIcon className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3 text-muted-foreground" />}
    </button>
  );
}

function restoreFocusOnClose<T extends HTMLElement>(ref: { readonly current: T | null }) {
  return (event: Event) => {
    event.preventDefault();
    window.setTimeout(() => ref.current?.focus(), 0);
  };
}

import {
  type ActivityEvent,
  type ContactDetailData,
  Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, sectionButton,
  statusColor,
} from "./contact-detail-tabs/shared";
import { LEAVING_REASONS, leavingAdvice, leavingRisk, leavingWeight, OWN_SCORE_REASONS, surveyAnswer, surveyName } from "@/lib/contact-section-words";
import { OnboardingStagesChecklist } from "@/components/OnboardingStagesChecklist";
import { OverviewCard, OverviewTab } from "./contact-detail-tabs/OverviewTab";
import { DealsTab } from "./contact-detail-tabs/DealsTab";
import { LiveProcessingTabBody } from "./contact-detail-tabs/LiveProcessingTabBody";
import { TicketsTab } from "./contact-detail-tabs/TicketsTab";
import { TasksTab } from "./contact-detail-tabs/TasksTab";
import { NotesTab } from "./contact-detail-tabs/NotesTab";
import { ContactDocumentsTab } from "./contact-detail-tabs/DocumentsTab";
import { ContactChargebacksTab } from "./contact-detail-tabs/ChargebacksTab";
import { ActivityTimelineFull } from "./contact-detail-tabs/ActivityTab";
import { LinkedinEnrichmentSection } from "./contact-detail-tabs/LinkedinEnrichmentSection";
import { ChangeHistoryTab } from "./contact-detail-tabs/ChangeHistoryTab";
  import { CreateDialogs } from "./contact-detail-tabs/CreateDialogs";
import { GhlSyncStatus } from "./contact-detail-tabs/GhlSyncStatus";
import { RelationshipsTab } from "./contact-detail-tabs/RelationshipsTab";
import { LocationsTab } from "./contact-detail-tabs/LocationsTab";
import { CompanyIntelligenceTab } from "./contact-detail-tabs/CompanyIntelligenceTab";
import { CommunicationHealthTab } from "./contact-detail-tabs/CommunicationHealthTab";
import { OfferIntelligenceTab } from "./contact-detail-tabs/OfferIntelligenceTab";
import { SalesPrepTab } from "./contact-detail-tabs/SalesPrepTab";
import { DeliveryLogTab } from "./contact-detail-tabs/DeliveryLogTab";
import { CommunicationTimelineTab } from "./contact-detail-tabs/CommunicationTimelineTab";
import { CallLogsTab } from "./contact-detail-tabs/CallLogsTab"; // #460
import { LogCallSheet } from "./contact-detail-tabs/LogCallSheet"; // #1475
import { businessInputToInstant } from "@shared/business-time";
import { contactReach, reachReasons } from "@shared/contact-reach";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { NextStepsWidget, saveContactTask } from "./contact-detail-tabs/NextStepsWidget"; // #1475
import CallAssistPanel from "@/components/CallAssistPanel";

// ── Confirmation Status Section ───────────────────────────────────────────────
/**
 * Always renders. Shows "Not Sent" when submissions is empty.
 * Shows the latest submission prominently; when multiple exist, the history is
 * collapsible (older submissions sorted DESC, hidden until user expands).
 */
function ConfirmationStatusSection({
  confirmationResult,
}: {
  confirmationResult: {
    latestStatus: SubmissionStatus | null;
    submissions: SubmissionStatus[];
    hasConfirmationRecord: boolean;
  } | null;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);

  const submissions = confirmationResult?.submissions ?? [];
  const latest = submissions[0] ?? null;
  const history = submissions.slice(1); // older submissions in DESC order

  useEffect(() => {
    if (confirmationResult === null) return;
    if (window.location.hash !== "#confirmation-status") return;
    document.getElementById("confirmation-status")?.scrollIntoView({ behavior: "smooth" });
  }, [confirmationResult]);

  return (
    <Card id="confirmation-status" data-testid="section-confirmation-status">
      <CardContent className="pt-4 pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground shrink-0">
              <SendHorizonal className="h-4 w-4" />
              <span>Confirmation:</span>
            </div>

            {!latest ? (
              <Badge variant="secondary" data-testid="badge-confirmation-not-sent">
                Not Sent
              </Badge>
            ) : (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge
                      variant={variantForConfirmationStatus(latest.state as ConfirmationState)}
                      className="gap-1 cursor-default"
                      data-testid={`badge-confirmation-${latest.submissionId}`}
                    >
                      {labelForConfirmationStatus(latest.state as ConfirmationState, latest.provider)}
                      {latest.formType && (
                        <span className="opacity-70 font-normal">· {latest.formType}</span>
                      )}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    <div className="text-xs space-y-0.5">
                      <p>{formatBusinessDateTime(latest.timestamp)}</p>
                      {latest.safeReason && (
                        <p className="text-red-400">{latest.safeReason}</p>
                      )}
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                data-testid="button-confirmation-history-toggle"
              >
                {historyOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {history.length} earlier
              </button>
            )}
          </div>

          {historyOpen && history.length > 0 && (
            <div className="flex flex-wrap gap-2 pl-6 pt-1" data-testid="section-confirmation-history">
              {history.map((sub) => (
                <TooltipProvider key={sub.submissionId}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        variant={variantForConfirmationStatus(sub.state as ConfirmationState)}
                        className="gap-1 cursor-default opacity-70"
                        data-testid={`badge-confirmation-history-${sub.submissionId}`}
                      >
                        {labelForConfirmationStatus(sub.state as ConfirmationState, sub.provider)}
                        {sub.formType && (
                          <span className="opacity-70 font-normal">· {sub.formType}</span>
                        )}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      <div className="text-xs space-y-0.5">
                        <p>{formatBusinessDateTime(sub.timestamp)}</p>
                        {sub.safeReason && (
                          <p className="text-red-400">{sub.safeReason}</p>
                        )}
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ── ZeroBounce Validation History ────────────────────────────────────────────
interface ZbHistoryEntry {
  validatedAt: string;
  status: string | null;
  subStatus: string | null;
  email: string | null;
  source: string | null;
}

const ZB_FRESHNESS_DAYS = 180; // display only; the server owns the actual freshness decision

function ZeroBounceHistorySection({ contactId, currentEmail, legacyStatus }: { contactId: number; currentEmail?: string | null; legacyStatus?: string | null }) {
  const [open, setOpen] = useState(false);

  const { data: history = [], isLoading, isError, refetch, isFetching } = useQuery<ZbHistoryEntry[]>({
    queryKey: ["/api/contacts", contactId, "zerobounce-history"],
    queryFn: async ({ signal }) => {
      const r = await fetch(`/api/contacts/${contactId}/zerobounce-history`, { signal, credentials: "include" });
      if (!r.ok) throw new Error(`Failed to load validation history (${r.status})`);
      return r.json();
    },
    staleTime: 60_000,
  });

  const latest = history[0] ?? null;
  const olderEmail = !!latest?.email && !!currentEmail && latest.email.trim().toLowerCase() !== currentEmail.trim().toLowerCase();
  const ageDays = latest ? Math.floor((Date.now() - new Date(latest.validatedAt).getTime()) / 86_400_000) : null;
  const pastWindow = ageDays !== null && ageDays > ZB_FRESHNESS_DAYS;
  const older = history.slice(1);

  const statusLabel = (s: string | null) => {
    if (!s) return "Unknown";
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  const isNegative = (s: string | null) =>
    s === "invalid" || s === "bounced" || s === "unsafe" || s === "do_not_mail";

  const statusCls = (s: string | null) =>
    isNegative(s)
      ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200"
      : s === "valid"
      ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";

  return (
    <Card data-testid="section-zerobounce-history">
      <CardContent className="pt-4 pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground shrink-0">
              <ShieldCheck className="h-4 w-4" />
              <span>Email Validation:</span>
            </div>

            {isLoading ? (
              <span className="text-xs text-muted-foreground">Loading…</span>
            ) : isError ? (
              <span className="flex items-center gap-2 text-xs text-destructive" role="alert" data-testid="zb-history-unavailable">
                Validation history unavailable (not the same as “not validated”).
                <button type="button" className="min-h-11 px-3 underline" onClick={() => void refetch()} disabled={isFetching}>Retry</button>
              </span>
            ) : !latest ? (
              <Badge variant="secondary" data-testid="badge-zb-not-validated">
                No validation receipt on record{legacyStatus ? ` · stored status “${legacyStatus}” is a legacy value, not a receipt` : ""}
              </Badge>
            ) : (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge
                      className={`border-0 gap-1 cursor-default ${statusCls(latest.status)}`}
                      data-testid="badge-zb-latest-status"
                    >
                      {isNegative(latest.status) && <AlertCircle className="h-3 w-3" />}
                      {statusLabel(latest.status)}
                      {latest.subStatus && (
                        <span className="opacity-70 font-normal">· {latest.subStatus}</span>
                      )}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    <div className="text-xs space-y-0.5">
                      <p>{formatBusinessDateTime(latest.validatedAt)}</p>
                      {latest.source && <p className="capitalize text-muted-foreground">via {latest.source}</p>}
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {latest && (olderEmail || pastWindow) && (
              <span className="text-xs text-amber-700 dark:text-amber-400" data-testid="zb-receipt-not-current">
                {olderEmail ? "This receipt is for an earlier email address, not the current one." : `Last receipt is ${ageDays} days old, past the ${ZB_FRESHNESS_DAYS}-day window.`} It is not a current validation.
              </span>
            )}
            {older.length > 0 && (
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                data-testid="button-zb-history-toggle"
              >
                {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {older.length} earlier
              </button>
            )}
          </div>

          {open && older.length > 0 && (
            <div className="flex flex-wrap gap-2 pl-6 pt-1" data-testid="section-zb-history-older">
              {older.map((entry, idx) => (
                <TooltipProvider key={idx}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        className={`border-0 gap-1 cursor-default opacity-70 ${statusCls(entry.status)}`}
                        data-testid={`badge-zb-history-${idx}`}
                      >
                        {statusLabel(entry.status)}
                        {entry.subStatus && (
                          <span className="opacity-70 font-normal">· {entry.subStatus}</span>
                        )}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      <div className="text-xs space-y-0.5">
                        <p>{formatBusinessDateTime(entry.validatedAt)}</p>
                        {entry.source && <p className="capitalize text-muted-foreground">via {entry.source}</p>}
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

interface SfpReadinessDecision {
  eligibilityId: string;
  businessId: number;
  policyStatus: string;
  zbOutcome: string | null;
  validatedAt: string | null;
  expiresAt: string | null;
  fresh: boolean;
  operationId: string | null;
  receiptId: string | null;
  linkDecisionId: string | null;
  currentLink: boolean;
  intentId: string | null;
  intentState: string | null;
  masterLeadId: string | null;
  enrollmentId: string | null;
  enrollmentStatus: string | null;
  receiptStatus: "matched" | "unresolved";
}

interface SfpReadinessResult {
  contactId: number;
  crmEmailStatus: string | null;
  separateFromCrm: true;
  decisions: SfpReadinessDecision[];
}

function SfpReadinessSection({ contactId }: { contactId: number }) {
  const readinessQuery = useQuery<SfpReadinessResult>({
    queryKey: ["/api/contacts", contactId, "sfp-readiness"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/contacts/${contactId}/sfp-readiness`, undefined, undefined, signal)).json(),
    enabled: Number.isInteger(contactId) && contactId > 0,
    staleTime: 30_000,
    retry: false,
  });
  const decisions = readinessQuery.data?.decisions ?? [];

  return (
    <Card data-testid="section-sfp-readiness">
      <CardContent className="space-y-3 pt-4 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">South Florida program (SFP) validation &amp; readiness</h3>
            <Badge variant="outline">Separate from CRM</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            This is an SFP-only decision, separate from the CRM Email Validation badge and history when present. An unvalidated CRM email
            plus a stored valid SFP outcome does not certify eligibility; a receipt is an eligible match only when it is matched,
            fresh, linked to the current employer, and the policy is eligible.
          </p>
        </div>

        {readinessQuery.isLoading ? (
          <p className="text-xs text-muted-foreground" role="status">Loading separate SFP readiness…</p>
        ) : readinessQuery.isError ? (
          <p className="text-xs text-destructive" role="alert">
            SFP readiness is unavailable; CRM email-validation history is unchanged: {humanErrorMessage(readinessQuery.error)}
          </p>
        ) : readinessQuery.data && decisions.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground" role="status">
            No SFP validation decisions were returned for this contact. This is not a CRM validation result.
          </p>
        ) : readinessQuery.data ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              CRM email status: <span className="font-medium text-foreground">{readinessQuery.data.crmEmailStatus || "Not recorded"}</span>
              {" · "}SFP decisions: {decisions.length}
            </p>
            <div className="space-y-2">
              {decisions.map((decision, index) => {
                const eligibleMatchedReceipt = decision.receiptStatus === "matched"
                  && decision.fresh
                  && decision.currentLink
                  && decision.policyStatus.trim().toLowerCase() === "eligible";
                return (
                  <article
                    key={decision.eligibilityId || `${decision.businessId}-${index}`}
                    className="space-y-2 rounded-md border bg-muted/15 p-3"
                    data-testid={`sfp-readiness-decision-${index}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={decision.receiptStatus === "unresolved" ? "secondary" : eligibleMatchedReceipt ? "default" : "outline"}>
                        {decision.receiptStatus === "unresolved"
                          ? "Retained validation receipt unresolved"
                          : eligibleMatchedReceipt
                            ? "Matched SFP receipt · current eligible link"
                            : "Matched receipt · SFP eligibility conditions not met"}
                      </Badge>
                      <Badge variant="outline">Policy: {decision.policyStatus || "unknown"}</Badge>
                      {decision.businessId > 0 && (
                        <Link
                          href={`/dashboard/lead-ops/business/${decision.businessId}`}
                          className="text-xs underline underline-offset-2"
                        >
                          Open employer record
                        </Link>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      <p>
                        Validation outcome: <span className="font-medium">{decision.receiptStatus === "unresolved"
                          ? "Retained validation receipt unresolved"
                          : decision.zbOutcome || "Not returned"}</span>
                      </p>
                      <p>Freshness: <span className="font-medium">{decision.fresh ? "Fresh" : "Expired or not fresh"}</span></p>
                      <p>Employer link: <span className="font-medium">{decision.currentLink ? "Current" : "Not current"}</span></p>
                      <p>SFP outcome timestamp: <span className="font-medium">{decision.validatedAt ? formatBusinessDateTime(decision.validatedAt) : "Not recorded"}</span></p>
                      <p>Expires: <span className="font-medium">{decision.expiresAt ? formatBusinessDateTime(decision.expiresAt) : "No expiry returned"}</span></p>
                      <p>Intent: <span className="font-medium">{decision.intentState || "None recorded"}</span></p>
                      <p>Enrollment: <span className="font-medium">{decision.enrollmentStatus || "None recorded"}</span></p>
                      <p>Master lead: <span className="font-medium">{decision.masterLeadId ? "Associated" : "None recorded"}</span></p>
                    </div>
                    {decision.receiptStatus === "unresolved" && (
                      <p className="text-xs text-muted-foreground" role="note">
                        The retained validation receipt could not be resolved to this current employer decision. This record is not represented as validated or eligible.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ── Lifecycle Stage Transition History ───────────────────────────────────────
interface LifecycleHistoryEntry {
  id: number;
  fromState: string | null;
  toState: string;
  trigger: string | null;
  actorType: string | null;
  actorId: string | null;
  source: string | null;
  reason: string | null;
  transitionedAt: string;
}

function LifecycleHistorySection({ contactId }: { contactId: number }) {
  const [open, setOpen] = useState(false);

  const { data: history = [], isLoading, isError, refetch } = useQuery<LifecycleHistoryEntry[]>({
    queryKey: ["/api/contacts", contactId, "lifecycle-history"],
    queryFn: async ({ signal }) => {
      const r = await fetch(`/api/contacts/${contactId}/lifecycle-history`, { credentials: "include", signal });
      if (!r.ok) throw new Error("Failed to load lifecycle history");
      return r.json();
    },
    staleTime: 60_000,
    enabled: open,
  });

  const formatState = (s: string | null) =>
    s ? s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : "—";

  return (
    <Card data-testid="section-lifecycle-history">
      <CardContent className="pt-4 pb-4">
        <button
          className="flex items-center justify-between w-full text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => setOpen(o => !o)}
          data-testid="button-toggle-lifecycle-history"
          aria-expanded={open}
        >
          <span className="flex items-center gap-1.5">
            <GitFork className="h-4 w-4" />
            Stage History
          </span>
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {open && (
          <div className="mt-3 space-y-0" data-testid="list-lifecycle-history">
            {isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
            {isError && <p role="alert" className="text-sm">Stage history unavailable. <button className="min-h-11 px-3" onClick={()=>void refetch()}>Retry</button></p>}
            {!isError && !isLoading && history.length === 0 && (
              <p className="text-xs text-muted-foreground">No stage transitions recorded yet.</p>
            )}
            {history.map(entry => (
              <div
                key={entry.id}
                className="flex items-start gap-2 py-1.5 border-b last:border-0 text-xs"
                data-testid={`lifecycle-history-row-${entry.id}`}
              >
                <div className="flex-1 min-w-0">
                  <span className="font-medium">
                    {entry.fromState ? `${formatState(entry.fromState)} → ` : "Entered "}
                    {formatState(entry.toState)}
                  </span>
                  {(entry.trigger || entry.reason) && (
                    <span className="text-muted-foreground ml-1">
                      · {entry.trigger ?? entry.reason}
                    </span>
                  )}
                  {entry.actorType && (
                    <span className="text-muted-foreground/60 ml-1 text-xs">
                      by {entry.actorType}
                    </span>
                  )}
                </div>
                <span className="text-muted-foreground shrink-0">
                  {formatBusinessDateTime(entry.transitionedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── NPS History Panel ─────────────────────────────────────────────────────────
interface NpsResponse {
  id: number;
  token: string;
  dayTrigger: number;
  score: number | null;
  comment: string | null;
  submittedAt: string | null;
  emailSentAt: string | null;
  createdAt: string;
  reviewRequestQueued: boolean | null;
  healthAlertCreated: boolean | null;
}

function NpsHistoryPanel({ contactId }: { contactId: number }) {
  const { data: responses, isError, refetch } = useQuery<NpsResponse[]>({
    queryKey: ["/api/contacts", contactId, "nps-responses"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/nps-responses`, { credentials: "include", signal });
      if (!res.ok) throw new Error("NPS history unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid NPS history response");
      return data;
    },
    enabled: !!contactId,
  });

  if (isError) return <LoadProblem what="Survey answers" onRetry={() => void refetch()} testId="nps-error" />;
  if (!responses) return <SectionLoading label="Loading survey answers" />;
  if (responses.length === 0) return <EmptyPanel title="No surveys sent yet" testId="nps-empty">The first survey goes out when their first card batch is marked done in onboarding.</EmptyPanel>;

  return (
    <Panel title="Survey answers" testId="nps-history">
      <ul className="divide-y">{responses.map(r => {
        const answer = r.score === null ? null : surveyAnswer(r.score);
        return (
          <li key={r.id} className="space-y-1 py-3 text-sm" data-testid={`nps-response-${r.id}`}>
            <p className="flex flex-wrap items-center gap-2">
              {answer ? <Chip tone={answer.tone}>{answer.label}</Chip> : <Chip>{r.emailSentAt ? "No answer yet" : "Not sent"}</Chip>}
              <span className="font-medium">{surveyName(r.dayTrigger)}</span>
            </p>
            {r.comment?.trim() && <p className="max-w-[70ch] whitespace-pre-line break-words">{r.comment}</p>}
            <p className="text-muted-foreground">{r.submittedAt ? `Answered ${formatBusinessDate(r.submittedAt)}` : r.emailSentAt ? `Sent ${formatBusinessDate(r.emailSentAt)}` : "The survey email did not go out."}</p>
            {r.reviewRequestQueued && <p className="text-muted-foreground">We set up a request for a public review.</p>}
            {r.healthAlertCreated && <p className="font-medium">The team was alerted about this answer.</p>}
          </li>
        );
      })}</ul>
    </Panel>
  );
}

// ── Churn Risk Panel ──────────────────────────────────────────────────────────
type MerchantHealthScore = {
  id: number;
  contactId: number;
  churnScore: number;
  riskTier: string;
  volumeTrendScore: number | null;
  chargebackTrendScore: number | null;
  ticketVelocityScore: number | null;
  npsScore: number | null;
  portalActivityScore: number | null;
  outreachResponseScore: number | null;
  overrideScore: number | null;
  overrideNote: string | null;
  overriddenAt: string | null;
  overriddenBy: string | null;
  retentionCampaignTriggered: boolean | null;
  agentNotified: boolean | null;
  computedAt: string | null;
};

function ChurnRiskPanel({ contactId, isManagerOrAdmin }: { contactId: number; isManagerOrAdmin: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [ownScoreOpen, setOwnScoreOpen] = useState(false);
  const [ownScore, setOwnScore] = useState("");
  const [ownReason, setOwnReason] = useState<string>(OWN_SCORE_REASONS[0]);
  const [ownNote, setOwnNote] = useState("");
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["/api/churn-scores/contact", contactId] }); };

  const { data: score, isPending, isError, refetch } = useQuery<MerchantHealthScore | null>({
    queryKey: ["/api/churn-scores/contact", contactId],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/churn-scores/contact/${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Contact churn score unavailable");
      return res.json();
    },
    enabled: !!contactId,
  });

  const computeMutation = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/churn-scores/contact/${contactId}/compute`); },
    onSuccess: () => { refresh(); toast({ title: "Score updated" }); },
    onError: error => toast({ title: "The score was not updated", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const overrideMutation = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/churn-scores/contact/${contactId}/override`, { overrideScore: Number(ownScore), overrideNote: [ownReason, ownNote.trim()].filter(Boolean).join(". ") }); },
    onSuccess: () => { refresh(); setOwnScoreOpen(false); toast({ title: "Your score was saved" }); },
  });
  const clearOverrideMutation = useMutation({
    mutationFn: async () => { await apiRequest("DELETE", `/api/churn-scores/contact/${contactId}/override`); },
    onSuccess: () => { refresh(); toast({ title: "Using the calculated score again" }); },
    onError: error => toast({ title: "Your score was not removed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  if (isError) return <LoadProblem what="The risk of leaving" onRetry={() => void refetch()} testId="churn-panel-error" />;
  if (isPending) return <SectionLoading label="Loading the risk of leaving" testId="churn-panel-loading" />;
  const updateButton = (first: boolean) => <Button variant={first ? "default" : "outline"} size="sm" className={sectionButton} onClick={() => computeMutation.mutate()} disabled={computeMutation.isPending} data-testid={first ? "button-compute-churn" : "button-recompute-churn"}>{computeMutation.isPending ? "Working…" : first ? "Work it out now" : "Update"}</Button>;
  if (!score) return <EmptyPanel title="No score yet" testId="churn-panel-empty" action={updateButton(true)}>Scores are worked out every night from card sales, chargebacks, tickets, survey answers, portal use and replies.</EmptyPanel>;

  const byHand = score.overrideScore !== null, shown = Math.round(score.overrideScore ?? score.churnScore), risk = leavingRisk(score.overrideScore ?? score.churnScore);
  const reasons = LEAVING_REASONS.map(reason => ({ ...reason, points: score[reason.field] }));
  const raised = reasons.filter(reason => (reason.points ?? 0) > 0).sort((a, b) => b.points! / b.most - a.points! / a.most);
  const quiet = reasons.filter(reason => reason.points === 0), unknown = reasons.filter(reason => reason.points === null);
  const list = (items: typeof reasons) => items.map(item => <span key={item.key} data-testid={`row-signal-${item.key}`}>{item.quiet}</span>).reduce<ReactNode[]>((all, item, index) => index ? [...all, ", ", item] : [item], []);
  const number = Number(ownScore), valid = ownScore.trim() !== "" && number >= 0 && number <= 100;

  return (
    <div className="space-y-4" data-testid="churn-risk-panel">
      <Panel testId="card-churn-score" title={<span data-testid="text-churn-tier">{risk.label}</span>} action={<>
        {updateButton(false)}
        {isManagerOrAdmin && (byHand ? <Button variant="outline" size="sm" className={sectionButton} onClick={() => clearOverrideMutation.mutate()} disabled={clearOverrideMutation.isPending} data-testid="button-clear-override">Use the calculated score</Button>
          : <Button variant="outline" size="sm" className={sectionButton} onClick={() => { overrideMutation.reset(); setOwnScore(""); setOwnReason(OWN_SCORE_REASONS[0]); setOwnNote(""); setOwnScoreOpen(true); }} data-testid="button-set-override">Set my own score</Button>)}
      </>}>
        <p className="text-sm font-medium" data-testid="text-churn-advice">{leavingAdvice(score.overrideScore ?? score.churnScore)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Chip tone={risk.tone}><span data-testid="text-churn-score">{shown}</span>&nbsp;out of 100</Chip>
          <span className="text-muted-foreground">Higher means more likely to leave.</span>
          {byHand && <Chip testId="badge-override-active">Set by a person</Chip>}
          {score.retentionCampaignTriggered && <Chip testId="badge-retention-triggered">Efforts to keep them have started</Chip>}
        </div>
        {byHand && <p className="mt-2 max-w-[70ch] break-words text-sm" data-testid="text-override-note">{recordedEmail(score.overriddenBy) ? "A manager" : score.overriddenBy || "A manager"} set this{score.overriddenAt ? ` on ${formatBusinessDate(score.overriddenAt)}` : ""}{score.overrideNote ? `: ${score.overrideNote}` : ""}. The calculated score is {Math.round(score.churnScore)}.</p>}
        {score.computedAt && <p className="mt-2 text-sm text-muted-foreground" data-testid="text-computed-at">Calculated {formatBusinessDateTime(score.computedAt)}</p>}
      </Panel>

      <Panel testId="card-churn-breakdown" title={byHand ? "What the calculated score is based on" : "Why"}>
        {raised.length ? <ul className="divide-y text-sm">{raised.map(reason => <li key={reason.key} className="flex items-baseline justify-between gap-4 py-3" data-testid={`row-signal-${reason.key}`}><span className="font-medium">{reason.raised}</span><span className="shrink-0 text-muted-foreground">{leavingWeight(reason.points!, reason.most)}</span></li>)}</ul>
          : <p className="text-sm">Nothing on record raises the risk.</p>}
        {quiet.length > 0 && <p className="mt-2 max-w-[70ch] text-sm text-muted-foreground">No warning sign, or nothing on record: {list(quiet)}.</p>}
        {unknown.length > 0 && <p className="mt-2 max-w-[70ch] text-sm text-muted-foreground">Not checked: {list(unknown)}.</p>}
      </Panel>

      <Dialog open={ownScoreOpen && isManagerOrAdmin} onOpenChange={open => { if (!open && !overrideMutation.isPending) setOwnScoreOpen(false); }}>
        <DialogContent data-testid="card-override-form" aria-busy={overrideMutation.isPending}>
          <DialogHeader className="text-left"><DialogTitle>Set Your Own Score</DialogTitle><DialogDescription>Your score is used instead of the calculated one until you remove it.</DialogDescription></DialogHeader>
          <form id="own-score-form" className="space-y-4" onSubmit={event => { event.preventDefault(); if (valid) overrideMutation.mutate(); }}>
            <div className="space-y-2"><Label htmlFor="own-score">Score from 0 to 100</Label><Input id="own-score" type="number" inputMode="numeric" min={0} max={100} className="min-h-11 text-base lg:text-sm" value={ownScore} onChange={event => setOwnScore(event.target.value)} aria-describedby="own-score-help" data-testid="input-override-score" />
              <p id="own-score-help" className="text-sm text-muted-foreground">{valid ? leavingRisk(number).label : "0 is sure to stay. 100 is sure to leave."}</p></div>
            <div className="space-y-2"><Label htmlFor="own-reason">Reason</Label><select id="own-reason" className="block min-h-11 w-full rounded-md border border-input bg-background px-3 text-base lg:min-h-9 lg:text-sm" value={ownReason} onChange={event => setOwnReason(event.target.value)} data-testid="select-override-reason">{OWN_SCORE_REASONS.map(reason => <option key={reason}>{reason}</option>)}</select></div>
            <div className="space-y-2"><Label htmlFor="own-note">Note (optional)</Label><Textarea id="own-note" rows={2} className="text-base lg:text-sm" value={ownNote} onChange={event => setOwnNote(event.target.value)} data-testid="input-override-note" /></div>
            {overrideMutation.isError && <p role="alert" className="text-sm text-destructive">{humanErrorMessage(overrideMutation.error, "Your score was not saved. Try again.")}</p>}
          </form>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button type="button" variant="outline" disabled={overrideMutation.isPending} onClick={() => setOwnScoreOpen(false)} data-testid="button-cancel-override">Cancel</Button>
            <Button type="submit" form="own-score-form" disabled={!valid || overrideMutation.isPending} data-testid="button-save-override">{overrideMutation.isPending ? "Saving…" : "Save score"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Next Best Action Card ─────────────────────────────────────────────────────
// Compact card shown above the tab section. Fetches NBA for the contact and
// provides Execute / Dismiss actions. Non-intrusive: only renders when there is
// an OPEN recommendation.

interface NbaData {
  id: number;
  contactId?: number;
  actionType: string | null;
  channel: string | null;
  ownerRole: string | null;
  dueAt: string | null;
  urgency: string | null;
  reasonCode: string | null;
  explanation: string | null;
  confidence: number | null;
  humanRequired: boolean | null;
  automationEligible: boolean | null;
  status: string | null;
}

function ContactNbaCard({ contactId }: { contactId: number }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading, isError, error } = useQuery<{ nba: NbaData | null }>({
    queryKey: [`/api/contacts/${contactId}/nba`],
    refetchInterval: 60_000,
    retry: false,
  });

  const executeMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/contacts/${contactId}/nba/execute`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`/api/contacts/${contactId}/nba`] });
      toast({ title: "Marked done" });
    },
  });

  const dismissMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/contacts/${contactId}/nba/dismiss`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`/api/contacts/${contactId}/nba`] });
      toast({ title: "Suggestion dismissed" });
    },
  });

  if (isLoading) return null;
  if (isError) {
    return (
      <div className="flex items-center gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert" data-testid="nba-load-error">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        The suggested action could not be loaded: {humanErrorMessage(error)}
      </div>
    );
  }
  if (!data?.nba) return null;
  const nba = data.nba;

  // Only an action someone can take. A blocked one offers nothing to do, and the header already says when sending is paused.
  if (nba.status !== "OPEN") return null;

  return (
    <section className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card p-4" aria-label="Suggested action" data-testid="card-nba">
      <div className="min-w-0 flex-1 basis-64 text-sm">
        <h3 className="text-base font-semibold">Suggested: {readableCode(nba.actionType ?? "Recommended action").toLowerCase()}</h3>
        <p className="max-w-[70ch] text-muted-foreground">{nba.explanation || readableCode(nba.reasonCode ?? "Reason not provided")}</p>
        {nba.dueAt && <p><DueText at={nba.dueAt} /></p>}
      </div>
      {/* Human workflow only; this records completion/dismissal and never sends outreach. */}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => executeMutation.mutate()} disabled={executeMutation.isPending} data-testid="button-nba-execute">{executeMutation.isPending ? "Saving…" : "Mark done"}</Button>
        <Button size="sm" variant="ghost" className="min-h-11 lg:min-h-9" onClick={() => dismissMutation.mutate()} disabled={dismissMutation.isPending} data-testid="button-nba-dismiss">Dismiss</Button>
      </div>
    </section>
  );
}

// ── Document Access History ───────────────────────────────────────────────────
// Shows which users accessed documents belonging to this contact.
interface AccessEntry {
  id: number;
  documentId: number;
  documentName: string;
  userId: string;
  ip: string | null;
  accessedAt: string;
}
function DocumentAccessHistory({ contactId }: { contactId: number }) {
  const staffName = useOwnerNames();
  const { data: logs = [], isLoading, isError, refetch } = useQuery<AccessEntry[]>({
    queryKey: [`/api/contacts/${contactId}/document-access-history`],
  });
  if (isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
  if (isError) return <CrmDataState state="unavailable" message="Who opened these documents could not be loaded." onRetry={() => void refetch()} />;
  if (!logs.length) return <p className="text-sm text-muted-foreground">Nobody has opened these documents yet.</p>;
  return (
    <ul className="divide-y text-sm">
      {logs.slice(0, 20).map(entry => <li key={entry.id} className="py-2">
        <p className="break-words font-medium">{entry.documentName}</p>
        <p className="text-muted-foreground">Opened by {staffName(entry.userId)}, {formatBusinessDateTime(entry.accessedAt)}</p>
      </li>)}
    </ul>
  );
}

const contactAreaLabels: Record<ContactArea, string> = {
  overview: "Overview",
  "sales-work": "Sales work",
  conversations: "Conversations",
  lifecycle: "Lifecycle",
  "service-performance": "Service & performance",
};

/** `/api/contacts/:id/companies` returns the authorized company row with each association. */
type ContactCompanyRow = ContactCompany & { company?: Pick<Company, "legalName" | "dba"> | null };

export default function ContactDetail() {
  const params = useParams<{ id: string }>();
  useAuth();
  const requested=contactWorkspaceState(useSearch());
  if (!parseLocalEntityId("contactId", params.id ?? "")) {
    return <div className="crm-page">
      <CrmPageHeader title="Contact unavailable" description="The Contact reference is not a valid local Contact ID." />
      <p role="alert">No record was opened. Choose a Contact from People.</p>
      <Link href="/dashboard/contacts" className="inline-flex min-h-11 items-center underline"
        data-testid="link-invalid-contact-people">Back to People</Link>
    </div>;
  }
  if(requested.issues.length) return <CrmPage>
    <CrmPageHeader title="Contact view unavailable" description="The requested area, section or drawer is invalid or conflicting." />
    <CrmDataState state="unavailable" message="No protected record or child reads were opened for this URL." />
    <Link href={`/dashboard/contacts/${params.id}`} className="inline-flex min-h-11 items-center underline">Open contact overview</Link>
  </CrmPage>;
  return <ContactDetailRecord key={`${params.id}:${protectedContextToken()}`} />;
}

const noteDrafts = new Map<string, string>();

function ContactDetailRecord() {
  const mobileHeader = useIsMobile();
  const outboundRead=useOutboundPauseObservation();
  // Some pauses were stored with a system note instead of a reason a person wrote.
  const outbound={...outboundRead,reason:/fail-closed|default/i.test(outboundRead.reason)?"Sending is paused until an administrator turns it on.":outboundRead.reason};
  const employeeCrm = useEmployeeCrm();
  const params = useParams<{ id: string }>();
  const search = useSearch();
  const contactId = Number(params.id);
  const moreActionsButtonRef = useRef<HTMLButtonElement>(null);
  const primaryActionButtonRef = useRef<HTMLButtonElement>(null);
  const newTaskActionButtonRef = useRef<HTMLButtonElement>(null);
  const requestedDrawer = contactWorkspaceState(search).drawer;
  const requestedWorkspace = contactWorkspaceState(search);
  // A link can name a section this contact does not have. The page then shows Overview, so it must read Overview too; reading the
  // named section would leave Overview without its tasks and notes and say they could not be loaded.
  const [missingSection, setMissingSection] = useState<string | null>(null);
  const namedSection = requestedWorkspace.section ?? "overview";
  const requestedSection = missingSection === `${contactId}:${namedSection}` ? "overview" : namedSection;
  const [recordPath, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateContact = useUpdateContact();
  const { user } = useAuth();
  const { openTour } = useTour();
  // Validated MID Registry return (path + list state) and requested deal, both carried in the record URL so they survive reload.
  const registryReturn = registryReturnFromSearch(search);
  const requestedDealId = requestedDealIdFromSearch(search);
  const workReturn = registryReturn ? null : workReturnFromSearch(search);
  // An explicit return carried in the URL wins; otherwise the area that opened this record (re-validated for this role), then the
  // People list the person last used.
  const recordOrigin = useMemo(
    () => (registryReturn || workReturn ? null : readRecordOrigin(user?.id ?? undefined, user?.role ?? undefined, recordPath)),
    [registryReturn, workReturn, user?.id, user?.role, recordPath],
  );
  const backTarget = registryReturn ?? workReturn ?? recordOrigin?.href ?? readReturnUrl("people", user?.id) ?? "/dashboard/contacts";
  const backLabel = registryReturn ? "Back to merchant IDs" : workReturn ? "Back to Work" : recordOrigin ? `Back to ${recordOrigin.areaLabel}` : "Back to Contacts";
  const noteIntents=useRetainedLocalIntent();
  const isManagerOrAdmin = user?.role === "admin" || user?.role === "manager";
  const [isEditing, setIsEditing] = useState(false);
  const {data:agentsList}=useQuery<Agent[]>({queryKey:['/api/agents'],enabled:isManagerOrAdmin&&requestedSection==='deals',queryFn:async({signal})=>{const r=await fetch('/api/agents',{credentials:'include',signal});if(!r.ok)throw Error('Representative choices unavailable');return r.json()}});


  const [tagInput, setTagInput] = useState("");
  // (RFI dialog state is managed inside RfiTab component)

  // An unsaved note stays with its contact while the rep looks at other pages, until it is saved or the page is reloaded.
  const noteDraftKey = `${user?.id ?? ""}:${contactId}`;
  const [noteContent, setNoteText] = useState(() => noteDrafts.get(noteDraftKey) ?? "");
  const setNoteContent = (text: string) => { if (text) noteDrafts.set(noteDraftKey, text); else noteDrafts.delete(noteDraftKey); setNoteText(text); };
  const [noteFocus, setNoteFocus] = useState(0);

  const [showLinkedinHistory, setShowLinkedinHistory] = useState(false);

  const [showDealDialog, setShowDealDialog] = useState(false);
  const [dealSaving, setDealSaving] = useState(false), [dealError, setDealError] = useState<string | null>(null);
  const [dealForm, setDealForm] = useState({ pipeline: "sales", stage: "New Lead", offerPath: "", totalVolume: "", notes: "" });

  // Retirement is not a configuration problem. Do not probe a retired
  // provider on record mount or suggest a key can restore this action.
  const proxycurlConfigured = false;

  const enrichLinkedInMutation = useMutation({
    mutationFn: async () => {
      throw new Error("LinkedIn enrichment is retired. Outside data providers are off.");
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      if (data.fieldsUpdated && data.fieldsUpdated.length > 0) {
        toast({ title: "LinkedIn enrichment complete", description: `Updated: ${data.fieldsUpdated.join(", ")}` });
      } else {
        toast({ title: "LinkedIn enrichment complete", description: "No new fields to update — all fields already populated." });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Direct LinkedIn enrichment retired", description: err.message, variant: "destructive" });
    },
  });

  const [showTicketDialog, setShowTicketDialog] = useState(false);
  const [ticketForm, setTicketForm] = useState({ subject: "", description: "", priority: "Normal", category: "Other" });
  const ticketCreation=useTicketCreateCommand(`contact:${contactId}`);
  const ticketBusy=useRef(false);
  const [ticketSaving,setTicketSaving]=useState(false);
  useEffect(()=>{
    setShowTicketDialog(false);
    setTicketForm({subject:"",description:"",priority:"Normal",category:"Other"});
  },[ticketCreation.context]);

  const [showTaskDialog, setShowTaskDialog] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: "", description: "", dueDate: "" });
  const [taskSaving,setTaskSaving]=useState(false);
  const [taskSaveError,setTaskSaveError]=useState<string|null>(null);

  const [emailComposerOpen, setEmailComposerOpen] = useState(false);
  const [logCallOpen, setLogCallOpen] = useState(false); // #1475
  const [nextStepsOpen, setNextStepsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const [showCompanyDialog, setShowCompanyDialog] = useState(false);
  const [companyMode, setCompanyMode] = useState<"existing" | "new">("existing");
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [companyRole, setCompanyRole] = useState("");
  const [companyIsPrimary, setCompanyIsPrimary] = useState(false);
  const [newCompanyForm, setNewCompanyForm] = useState({ legalName: "", dba: "", vertical: "", website: "" });
  const [companySearch, setCompanySearch] = useState("");

  const { data, isLoading, error, refetch } = useQuery<ContactDetailData>({
    queryKey: ["/api/contacts", contactId, "detail", requestedSection],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/detail?section=${encodeURIComponent(requestedSection)}`, { credentials: "include", signal });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      return res.json();
    },
    enabled: !!contactId,
    // The header's next action rides on this read. Revisiting a section or returning to this tab (after a task was completed in
    // another tab) re-reads it; the cached section is shown meanwhile, so nothing flashes.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const detailAuthorized = Boolean(data?.contact && !data.contact.archivedAt && !error);
  // Contact core retained across section reads. Keyed by actor scope + entity, so another actor or contact never reuses it.
  const recordReview=useRecoveryReview("contact",()=>void refetch());
  const {data:owner}=useQuery<{name:string|null}>({queryKey:["/api/contacts",contactId,"owner"],queryFn:async({signal})=>(await apiRequest("GET",`/api/contacts/${contactId}/owner`,undefined,undefined,signal)).json(),enabled:!!data?.contact?.assignedTo});
  const retentionStates=useRecoveryStates("contact",[contactId],isManagerOrAdmin&&!!data?.contact?.archivedAt);
  const coreKey = RetainedContactCore.key(protectedScope(user), contactId);
  // Only the projected core (contact + capability flags) is stored; section arrays, notes, deals, tickets and tasks never are.
  const coreStore = useRef(new RetainedContactCore<ContactCoreProjection<ContactDetailData["contact"], ContactDetailData["capabilities"]>>());
  const projectedCore = projectContactCore<ContactDetailData["contact"], ContactDetailData["capabilities"]>(data);
  coreStore.current.observe(coreKey, { data: projectedCore, hasCore: projectedCore !== null, error });
  const retainedCore = coreStore.current.read(coreKey);
  const namedSectionMissing = !!data?.contact && requestedSection === namedSection && (
    (namedSection === "company-intelligence" && !data.contact.isParentAccount) || (namedSection === "sales-prep" && !data.capabilities?.sdrSourced) || (namedSection === "onboarding-stages" && !data.capabilities?.hasOnboarding));
  useLayoutEffect(() => { if (namedSectionMissing) setMissingSection(`${contactId}:${namedSection}`); }, [namedSectionMissing, contactId, namedSection]);
  const sectionReadAllowed = (section: ContactSection) => {
    if (!detailAuthorized || requestedSection !== section) return false;
    if (section === "company-intelligence") return !!data?.contact?.isParentAccount;
    if (section === "call-assist") return user?.role === "agent" || user?.role === "manager" || user?.role === "admin";
    if (section === "onboarding-stages") return data?.capabilities?.hasOnboarding === true;
    return true;
  };

  const { data: activityEvents, isLoading: activityLoading, isError: activityError, refetch: retryActivity } = useQuery<ActivityEvent[]>({
    queryKey: ["/api/contacts", contactId, "activity"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/activity`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Contact activity is unavailable");
      return res.json();
    },
    enabled: detailAuthorized && requestedDrawer === "activity",
  });

  const { data: contactCompanies, isLoading: contactCompaniesLoading, isError: contactCompaniesError, refetch: retryContactCompanies } = useQuery<ContactCompanyRow[]>({
    queryKey: ["/api/contacts", contactId, "companies"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/companies`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Contact company associations unavailable");
      return res.json();
    },
    // Read for every section: the header names the business, and it must say the same thing as the company list.
    enabled: detailAuthorized,
  });

  type RateReviewEntry = {
    id: number;
    status: string | null;
    createdAt: string | null;
    repViewedAt: string | null;
    resolvedAt: string | null;
    resolution: string | null;
    dealId: number | null;
    document?: { id: number; fileName: string } | null;
  };
  const { data: rateReviews, isError: rateReviewsError, isLoading: rateReviewsLoading, refetch: refetchRateReviews } = useQuery<RateReviewEntry[]>({
    queryKey: ["/api/rate-reviews/contact", contactId],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/rate-reviews/contact/${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Rate review status unavailable");
      return res.json();
    },
    enabled: sectionReadAllowed("overview"),
  });

  const markRateReviewViewedMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/rate-reviews/${id}/mark-viewed`);
      return res.json();
    },
    onSuccess: () => {
      refetchRateReviews();
      toast({ title: "Marked as viewed" });
    },
  });

  const generateRetentionProposalMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/rate-reviews/${id}/generate-proposal`);
      return res.json();
    },
    onSuccess: () => {
      refetchRateReviews();
      toast({ title: "Writing the proposal", description: "It will appear on the deal in a minute or two." });
    },
    onError: (err: Error) => {
      toast({ title: "The proposal was not started", description: humanErrorMessage(err, "Try again."), variant: "destructive" });
    },
  });

  // Bounded, server-authorized search (25 per page); the full company list is never loaded into the browser.
  const companySearchState = useCompanySearch({
    enabled: detailAuthorized && showCompanyDialog && companyMode === "existing",
    query: companySearch,
    contactId: Number(contactId),
  });
  // The chosen company is kept as the exact authorized record that was clicked, so it survives new searches/pages.
  const [selectedCompany, setSelectedCompany] = useState<CompanySearchItem | null>(null);
  useEffect(() => {
    if (showCompanyDialog) return;
    setCompanySearch(""); setSelectedCompany(null); setSelectedCompanyId("");
  }, [showCompanyDialog]);

  const { data: confirmationResult } = useQuery<{
    latestStatus: SubmissionStatus | null;
    submissions: SubmissionStatus[];
    hasConfirmationRecord: boolean;
  }>({
    queryKey: ["/api/contacts", contactId, "confirmation-status"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/confirmation-status`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Contact confirmation status unavailable");
      return res.json();
    },
    enabled: sectionReadAllowed("overview"),
  });

  const addCompanyAssociation = useMutation({
    mutationFn: async (body: { companyId: number; role?: string; isPrimary?: boolean }) => {
      const res = await apiRequest("POST", `/api/contacts/${contactId}/companies`, body);
      return res.json();
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "companies"] });
      setShowCompanyDialog(false);
      setSelectedCompanyId("");
      setSelectedCompany(null);
      setCompanyRole("");
      setCompanyIsPrimary(false);
      setNewCompanyForm({ legalName: "", dba: "", vertical: "", website: "" });
      toast({ title: "Company linked", description: result.extractionState === "completed" ? undefined : "The link is saved. A manager may still need to check how these records are related." });
    },
    onError: () => {
      toast({ title: "Company not linked", description: "Your choice is still here. Try again.", variant: "destructive" });
    },
  });

  const removeCompanyAssociation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/contact-companies/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "companies"] });
      closeUnlink();
      toast({ title: "Company unlinked" });
    },
  });
  const [unlinking, setUnlinking] = useState<{ id: number; name: string; returnFocus: (event: Event) => void } | null>(null);
  function closeUnlink() { unlinking?.returnFocus(new Event("close")); setUnlinking(null); removeCompanyAssociation.reset(); }

  const { data: ghlSyncStatus, refetch: refetchGhlStatus } = useQuery<{
    ghlContactId: string | null;
    isSynced: boolean;
    isRecent: boolean;
    lastSyncedAt: string | null;
    syncAgeMs: number | null;
    linkEvidence?: string;
    outgoingControl?: { state: "enabled" | "paused" | "unknown"; epoch?: number | null; ownerSelected?: boolean | null };
    projection?: import("./contact-detail-tabs/GhlSyncStatus").ContactProjectionStatus | null;
  }>({
    queryKey: ["/api/ghl/sync-status/contact", contactId],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/ghl/sync-status/contact/${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to fetch sync status");
      return res.json();
    },
    refetchInterval: 60000,
    staleTime: 30000,
    enabled: sectionReadAllowed("overview"),
  });

  const { data: parentAccount } = useQuery<Contact | null>({
    queryKey: ["/api/contacts", contactId, "parent"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/contacts/${contactId}/parent`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Parent account context unavailable");
      return res.json();
    },
    enabled: sectionReadAllowed("overview"),
    staleTime: 30000,
  });

  const resyncToGhlMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/ghl/sync-contact/${contactId}`);
      return res.json();
    },
    onSuccess: (data: { success: boolean; ghlContactId?: string; error?: string }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      refetchGhlStatus();
      if (data.success) {
        toast({ title: "Synced to GoHighLevel" });
      } else {
        toast({ title: "Not synced to GoHighLevel", description: data.error || "Try again later.", variant: "destructive" });
      }
    },
    onError: () => {
      toast({ title: "Not synced to GoHighLevel", description: "Try again later.", variant: "destructive" });
    },
  });

  const createAndLinkCompany = useMutation({
    mutationFn: async () => {
      const companyRes = await apiRequest("POST", "/api/companies", {
        legalName: newCompanyForm.legalName,
        dba: newCompanyForm.dba || undefined,
        vertical: newCompanyForm.vertical || undefined,
        website: newCompanyForm.website || undefined,
      });
      const company = await companyRes.json();
      const linkRes = await apiRequest("POST", `/api/contacts/${contactId}/companies`, {
        companyId: company.id,
        role: companyRole || undefined,
        isPrimary: companyIsPrimary,
      });
      return linkRes.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "companies"] });
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      setShowCompanyDialog(false);
      setSelectedCompanyId("");
      setSelectedCompany(null);
      setCompanyRole("");
      setCompanyIsPrimary(false);
      setNewCompanyForm({ legalName: "", dba: "", vertical: "", website: "" });
      toast({ title: "Company created and linked" });
    },
    onError: () => {
      toast({ title: "The company was not created or linked", description: "What you typed is still here. Check the company list before you try again.", variant: "destructive" });
    },
  });

  if (isLoading && retainedCore) {
    // Section change for the same actor, permission generation and contact: keep the identity, owner, pause state
    // and area links in place. The retained value is the contact core only; no section payload is reused, so the
    // body below is an explicit loading state until this section's own authorized read returns.
    const core = retainedCore.contact;
    const coreSections = contactSections.filter((section) => {
      if (section === "activity" || section === "history") return true;
      if (section === "call-assist") return user?.role === "agent" || user?.role === "manager" || user?.role === "admin";
      if (section === "company-intelligence") return !!core.isParentAccount;
      if (section === "sales-prep") return retainedCore.capabilities?.sdrSourced === true;
      if (section === "onboarding-stages") return retainedCore.capabilities?.hasOnboarding === true;
      return true;
    });
    const retainedWorkspace = contactWorkspaceState(search, coreSections);
    const retainedAreaEntries = contactAreas.map((area) => {
      const first = contactAreaSections[area].find(section => coreSections.includes(section));
      return {
        label: contactAreaLabels[area],
        href: first ? buildContactWorkspaceHref(window.location.href, { area, section: first, drawer: null }) : "#",
        allowed: !!first,
        reason: "No sections are available for this Contact.",
      };
    });
    const retainedAreaFirst = retainedWorkspace.area ? contactAreaSections[retainedWorkspace.area].find(section => coreSections.includes(section)) : undefined;
    const retainedCurrentHref = retainedWorkspace.area && retainedAreaFirst
      ? buildContactWorkspaceHref(window.location.href, { area: retainedWorkspace.area, section: retainedAreaFirst, drawer: null }) : "";
    return (
      <div className={`${employeeCrm ? "crm-page" : ""} space-y-4 pb-6 crm-domain-design crm-contact-record`} data-testid="contact-detail-page" aria-busy="true">
        <RecordHeader>
          <div className="min-w-0 space-y-2 !border-b-0 !pb-0" data-testid="contact-compact-header">
            <ContactHeading label={backLabel} onBack={() => setLocation(backTarget)}><CrmPageHeader title={contactDisplayName(core)} titleTestId="text-contact-name" /></ContactHeading>
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5" data-testid="text-assigned-rep"><UserCheck className="h-4 w-4 shrink-0" />{(core as any).assignedTo ? `Owner: ${owner?.name ?? (owner ? "Name not available" : "…")}` : "No owner"}</span>
              <Badge variant={statusColor(core.status)} data-testid="badge-status">{core.status}</Badge>
            </div>
            {/* The same words the loaded page uses, so nothing changes under the reader. */}
            {!outbound.isLoading && outbound.blocked && <p className="text-sm text-muted-foreground" data-testid="outbound-pause-status" role="status">
              {outbound.isError ? "Could not check whether sending is on." : outbound.data?.state === "paused" ? "Sending is paused for everyone." : outbound.reason}
            </p>}
          </div>
        </RecordHeader>
        {!mobileHeader && <CrmAreaNav entries={retainedAreaEntries} current={retainedCurrentHref} className="crm-contact-area-nav !flex flex-wrap !py-0" />}
        <div role="status" className="rounded-md border p-4 text-sm text-muted-foreground" data-testid="contact-section-loading">Loading this section…</div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className={`${employeeCrm ? "crm-page" : "p-4 md:p-6"} space-y-6`} data-testid="contact-detail-loading">
        <PageTitle>Contact record</PageTitle>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-6 w-32" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }

  if (error || !data?.contact) {
    const refused = !error || (error instanceof ApiRequestError && (error.status === 404 || error.status === 403));
    return (
      <div className={`${employeeCrm ? "crm-page" : "p-4 md:p-6"} space-y-4`} data-testid="contact-detail-error">
        <PageTitle>{refused ? "You cannot open this contact" : "Contact not loaded"}</PageTitle>
        <Button variant="ghost" onClick={() => setLocation("/dashboard/contacts")} data-testid="button-back-error">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Contacts
        </Button>
        {refused ? <p role="alert" className="max-w-prose text-sm">It may belong to someone else, or it may have been removed. A manager can check and share it with you.</p>
          : <CrmDataState state="unavailable" message={humanErrorMessage(error)} onRetry={() => void refetch()} />}
      </div>
    );
  }

  const { contact } = data;
  if(contact.archivedAt){
    const label=[contact.firstName,contact.lastName].filter(Boolean).join(" ").trim()||contact.companyName||"Contact";
    return <section className="crm-page space-y-4" data-testid="retained-contact-summary">
      <Button variant="ghost" onClick={()=>setLocation("/dashboard/contacts")}>Back to Contacts</Button>
      <PageTitle>{label}</PageTitle>
      <div className="rounded-lg border bg-card p-5 space-y-3">
        <h2 className="font-semibold">{retentionLabel(retentionStates[contactId])}</h2>
        <p>This contact is read-only. Restore it to edit details, manage company links or start new work.</p>
        {isManagerOrAdmin&&<RecoveryActions record kind="contact" ids={[contactId]} operations={["restore"]} onChanged={()=>void refetch()}/>}
      </div>
    </section>;
  }

  const dealsLoaded = data.loaded?.deals ?? Array.isArray(data.deals);
  const ticketsLoaded = data.loaded?.tickets ?? Array.isArray(data.tickets);
  const tasksLoaded = data.loaded?.tasks ?? Array.isArray(data.tasks);
  const notesLoaded = data.loaded?.notes ?? Array.isArray(data.notes);
  const deals = data.deals ?? [];
  const tickets = data.tickets ?? [];
  const tasks = data.tasks ?? [];
  const allNotes = notesLoaded ? data.notes ?? [] : [];
  const notes = notesLoaded ? data.notes ?? [] : undefined;
  const sortedNotes = [...allNotes].sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime());

  const openTickets = ticketsLoaded ? tickets.filter(t => t.status !== "Resolved" && t.status !== "Closed") : undefined;
  const pendingTasks = tasksLoaded
    ? tasks.filter(isPendingTask)
    : undefined;
  const totalDealVolume = dealsLoaded ? (() => {
    const activeDeals = deals.filter(deal => !deal.archivedAt);
    if (!activeDeals.length) return null;
    const volumes = activeDeals.map(deal => {
      const raw = deal.totalVolume ?? (deal as any).monthlyVolume;
      if (raw == null || String(raw).trim() === "") return null;
      const value = Number.parseFloat(String(raw));
      return Number.isFinite(value) ? value : null;
    });
    return volumes.some(volume => volume === null)
      ? null
      : volumes.reduce<number>((sum, volume) => sum + (volume ?? 0), 0);
  })() : null;
  const hasHeaderActiveDealFact = !!data.headerDealFacts && Object.prototype.hasOwnProperty.call(data.headerDealFacts, "activeDeal");
  const activeHeaderDeal = hasHeaderActiveDealFact
    ? data.headerDealFacts?.activeDeal ?? null
    : dealsLoaded
      ? deals.find(deal => !deal.archivedAt && deal.stage !== "Closed Won" && deal.stage !== "Closed Lost") ?? null
      : undefined;
  const headerActiveDealKnown = hasHeaderActiveDealFact || dealsLoaded;
  const hasHeaderNextFollowUpFact = !!data.headerDealFacts && Object.prototype.hasOwnProperty.call(data.headerDealFacts, "nextFollowUp");
  const nextFollowUp = hasHeaderNextFollowUpFact
    ? data.headerDealFacts?.nextFollowUp ?? null
    : dealsLoaded
      ? deals.find(deal => deal.nextFollowUp && !deal.archivedAt)?.nextFollowUp?.toString() ?? null
      : undefined;
  const headerNextAction = headerNextActionFor({
    nextFollowUp,
    activeDealId: activeHeaderDeal?.id ?? null,
    pendingTask: pendingTasks?.[0] ?? null,
    pendingTasksLoaded: pendingTasks !== undefined,
    taskFacts: data.headerTaskFacts ?? null,
  });
  const businessView = businessIdentity(contact, data.relationshipFacts?.business);
  const linkedCompany = contactCompanies?.find(row => row.isPrimary) ?? contactCompanies?.[0] ?? null;
  const linkedName = linkedCompany?.company?.legalName?.trim() || null;
  const openCompanyDialog = (name = "") => {
    setCompanyMode("existing");
    setCompanySearch(name);
    setCompanyIsPrimary(!contactCompanies?.length);
    setShowCompanyDialog(true);
  };
  // Choosing "Create new" starts from the name already on the contact, so nobody types it twice.
  const chooseCompanyMode = (mode: "existing" | "new") => {
    if (mode === "new" && !contactCompanies?.length) setNewCompanyForm(form => form.legalName ? form : { ...form, legalName: businessView.enteredName ?? "" });
    setCompanyMode(mode);
  };
  const emailConsent = consentState(contact as any, "email");
  const smsConsent = consentState(contact as any, "sms");

  const startEdit=()=>setIsEditing(true);

  const addTag = async () => {
    const tag = tagInput.trim();
    if (!tag) return;
    const currentTags = contact.tags ?? [];
    if (currentTags.includes(tag)) { setTagInput(""); return; }
    try {
      await updateContact.mutateAsync({ id: contactId, expectedVersion:contact.editVersion, expectedValues:{tags:contact.tags??null}, tags: [...currentTags, tag] });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      setTagInput("");
    } catch (error) {
      toast({ title: "Tag not added", description: readSaveProblem(error, "contact").message, variant: "destructive" });
    }
  };

  const removeTag = async (tag: string) => {
    const currentTags = contact.tags ?? [];
    try {
      await updateContact.mutateAsync({ id: contactId, expectedVersion:contact.editVersion, expectedValues:{tags:contact.tags??null}, tags: currentTags.filter(t => t !== tag) });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
    } catch (error) {
      toast({ title: "Tag not removed", description: readSaveProblem(error, "contact").message, variant: "destructive" });
    }
  };

  const addNote = async () => {
    if (!noteContent.trim()) return;
    try {
      await apiRequest("POST", "/api/notes",noteIntents.payload(`create:${contactId}`,{
        entityType: "contact",
        entityId: contactId,
        content: noteContent.trim(),
      }));
      noteIntents.accepted(`create:${contactId}`);
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      setNoteContent("");
      toast({ title: "Note added" });
    } catch {
      toast({ title: "Note not saved", description: "Your text is still here. Try again.", variant: "destructive" });
    }
  };

  const createDeal = async () => {
    if (dealSaving) return;
    const volume = dealForm.totalVolume.replace(/[$,\s]/g, "");
    if (volume && !/^\d+(\.\d{1,2})?$/.test(volume)) { setDealError("Enter the monthly volume as a number, such as 25000."); return; }
    setDealSaving(true);
    setDealError(null);
    try {
      await apiRequest("POST", "/api/deals", {
        contactId,
        pipeline: dealForm.pipeline,
        stage: dealForm.stage,
        totalVolume: volume || undefined,
        offerPath: dealForm.offerPath || undefined,
        notes: dealForm.notes || undefined,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      setShowDealDialog(false);
      setDealForm({ pipeline: "sales", stage: "New Lead", offerPath: "", totalVolume: "", notes: "" });
      toast({ title: "Deal created" });
    } catch (error) {
      setDealError(readSaveProblem(error, "deal").message);
    } finally {
      setDealSaving(false);
    }
  };

  const createTicket = async () => {
    if (ticketBusy.current||!ticketForm.subject.trim() || !ticketForm.description.trim()) return;
    ticketBusy.current=true;setTicketSaving(true);
    try {
      const result=await ticketCreation.execute({
        contactId,
        subject: ticketForm.subject,
        description: ticketForm.description,
        priority: ticketForm.priority,
        category: ticketForm.category,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
      setShowTicketDialog(false);
      setTicketForm({ subject: "", description: "", priority: "Normal", category: "Other" });
      toast({ title: result.command.reused ? "This ticket was already open" : "Ticket created", description: "Nothing was sent to the contact." });
    } catch(error:any) {
      toast({ title: "Ticket not confirmed", description: humanErrorMessage(error, "What you typed is still here. Try again; it will not be added twice."), variant: "destructive" });
    }finally{ticketBusy.current=false;setTicketSaving(false);}
  };
  const retryTicketCreation=async()=>{
    if(ticketBusy.current)return;
    ticketBusy.current=true;setTicketSaving(true);
    try{
      const result=await ticketCreation.retry("create");
      queryClient.invalidateQueries({queryKey:["/api/contacts",contactId,"detail"]});
      setShowTicketDialog(false);
      setTicketForm({subject:"",description:"",priority:"Normal",category:"Other"});
      toast({title:result.command.reused?"This ticket was already open":"Ticket created"});
    }catch(error:any){toast({title:"Ticket still not confirmed",description:humanErrorMessage(error,"Try again; it will not be added twice."),variant:"destructive"});}
    finally{ticketBusy.current=false;setTicketSaving(false);}
  };

  const createTask = async () => {
    if(taskSaving)return;
    if (!taskForm.title.trim()) {setTaskSaveError("Task title is required.");return;}
    setTaskSaving(true);setTaskSaveError(null);
    try {
      const due = taskForm.dueDate ? businessInputToInstant(taskForm.dueDate) : null;
      const saved=await saveContactTask({
        contactId,
        title: taskForm.title.trim(),
        description: taskForm.description || undefined,
        dueDate: due?.toISOString(),
      },contact?.assignedTo,fields=>noteIntents.payload("task",fields));
      if(!Number.isSafeInteger(saved?.id)||saved.contactId!==contactId)throw new Error("Task confirmation did not match this record.");
      noteIntents.accepted("task");invalidateWorkFacts();
      setShowTaskDialog(false);
      setTaskForm({ title: "", description: "", dueDate: "" });
      toast({ title: "Task created" });
    } catch(error) {
      setTaskSaveError(requestProblem(error,"The task may not have been saved. Try again; it will not be added twice."));
    } finally {setTaskSaving(false);}
  };

  const permittedSections = contactSections.filter((section) => {
    if (section === "activity" || section === "history") return true;
    if (section === "call-assist") return user?.role === "agent" || user?.role === "manager" || user?.role === "admin";
    if (section === "company-intelligence") return !!contact?.isParentAccount;
    if (section === "sales-prep") return data.capabilities?.sdrSourced === true;
    if (section === "onboarding-stages") return data.capabilities?.hasOnboarding === true;
    return true;
  });
  const workspace = contactWorkspaceState(search, permittedSections);
  const activeTab = workspace.section ?? "";
  const setActiveTab = (section: string) => {
    if (!contactSections.includes(section as ContactSection) || section === "activity" || section === "history") return;
    const area = contactSectionArea(section as ContactSection);
    if (!area) return;
    setLocation(buildContactWorkspaceHref(window.location.href, { area, section: section as ContactSection, drawer: null }));
  };
  /** "Add note" puts the cursor in the box, on whichever section the rep was. */
  const openNotes = () => { setNoteFocus((n) => n + 1); if (activeTab !== "notes") setActiveTab("notes"); };
  const setDrawer = (drawer: "activity" | "history" | null) => {
    setLocation(buildContactWorkspaceHref(window.location.href, { drawer }));
  };
  const sectionLabels: Record<ContactSection, string> = {
    overview: "Summary", relationships: "Relationships", locations: "Locations", "company-intelligence": "Company intelligence",
    deals: "Deals", tasks: "Tasks", "call-logs": "Calls", "call-assist": "Call assist",
    "offer-intelligence": "Suggested offer", "sales-prep": "Sales prep", "comm-timeline": "Messages",
    "comm-health": "Best way to reach them", "delivery-log": "Sent messages", notes: "Notes", comments: "Comments",
    documents: "Documents", "onboarding-stages": "Onboarding stages", rfis: "Information requests", tickets: "Tickets",
    "live-processing": "Card sales", chargebacks: "Chargebacks", "churn-risk": "Risk of leaving", nps: "Survey answers",
    activity: "Activity", history: "History",
  };
  const sectionCount: Partial<Record<ContactSection, number | undefined>> = {
    deals: dealsLoaded ? deals.length : undefined, tasks: tasksLoaded ? tasks.length : undefined, tickets: ticketsLoaded ? tickets.length : undefined, notes: notesLoaded ? sortedNotes.length : undefined,
  };
  const sectionLabel = (section: ContactSection) => `${sectionLabels[section]}${sectionCount[section] === undefined ? "" : ` (${sectionCount[section]})`}`;
  const areaEntries = contactAreas.map((area) => {
    const first = contactAreaSections[area].find(section => workspace.permittedSections.includes(section));
    return {
      label: contactAreaLabels[area],
      href: first ? buildContactWorkspaceHref(window.location.href, { area, section: first, drawer: null }) : "#",
      allowed: !!first,
      reason: "No sections are available for this Contact.",
    };
  });
  const currentAreaFirst = workspace.area
    ? contactAreaSections[workspace.area].find(section => workspace.permittedSections.includes(section))
    : undefined;
  const currentAreaHref = workspace.area && currentAreaFirst
    ? buildContactWorkspaceHref(window.location.href, { area: workspace.area, section: currentAreaFirst, drawer: null })
    : "";

  /** The server keeps tasks and tickets for approved contacts only, so the page says so before anyone fills in a form. */
  const notApproved = contact.recordClass === "production" ? null
    : contact.recordClass === "unknown" ? "Not approved yet. This contact is left out of the main list, and tasks and tickets cannot be added to it. You can still log calls and add notes and deals."
    : "This is a test record. It is left out of the main list, and tasks and tickets cannot be added to it.";
  const sectionPicker = <ContactSectionPicker value={activeTab} label={sectionLabel} permitted={workspace.permittedSections} onChange={setActiveTab} />;
  const contactActions = (
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:justify-end" data-testid="contact-primary-actions">
                {!mobileHeader && <WorkflowHelp role={user?.role ?? ""} openTour={openTour} />}
                {!mobileHeader && <Button className="min-h-11" variant="outline" onClick={startEdit} data-testid="contact-edit-profile"><Edit2 className="mr-1.5 h-4 w-4" /> Edit contact</Button>}
                <Button ref={primaryActionButtonRef} className="min-h-11" onClick={() => setLogCallOpen(true)} data-testid="contact-primary-action">
                  <Phone className="mr-1.5 h-4 w-4" /> Log call
                </Button>
                {!mobileHeader && <Button className="min-h-11" variant="outline" onClick={openNotes} data-testid="contact-secondary-add-note">
                  <StickyNote className="mr-1.5 h-4 w-4" /> Add note
                </Button>}
                <Button ref={newTaskActionButtonRef} className="min-h-11" variant="outline" disabled={!!notApproved} title={notApproved ?? undefined} onClick={() => setShowTaskDialog(true)} data-testid="contact-secondary-new-task">
                  <CheckSquare className="mr-1.5 h-4 w-4" /> New task
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button ref={moreActionsButtonRef} className="min-h-11" variant="outline" aria-label="More actions" data-testid="contact-more-actions">
                      {mobileHeader ? <MoreHorizontal className="h-4 w-4" aria-hidden="true" /> : <>More actions <ChevronDown className="ml-1.5 h-4 w-4" /></>}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
                    <DropdownMenuLabel>Contact actions</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {/* A phone shows the two most used buttons; the rest of the header is here, so the record itself starts on the first screen. */}
                    {mobileHeader && <>
                      <DropdownMenuItem className="min-h-11" onSelect={() => { window.setTimeout(startEdit, 0); }} data-testid="menu-edit-contact"><Edit2 className="mr-2 h-4 w-4 shrink-0" />Edit contact</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={() => { window.setTimeout(openNotes, 0); }} data-testid="menu-add-note"><StickyNote className="mr-2 h-4 w-4 shrink-0" />Add note</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={() => { window.setTimeout(() => setDrawer("activity"), 0); }} data-testid="menu-activity"><HistoryIcon className="mr-2 h-4 w-4 shrink-0" />Activity</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={() => { window.setTimeout(() => setDrawer("history"), 0); }} data-testid="menu-history"><FileText className="mr-2 h-4 w-4 shrink-0" />History of changes</DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>}
                    {recordedEmail(contact.email) && <CopyButton value={contact.email!} label="email" menuItem />}
                    {contact.phone && <CopyButton value={contact.phone} label="phone" menuItem />}
                    {contact.phone && contactReach(contact).call ? <DropdownMenuItem className="min-h-11 whitespace-normal" disabled data-outbound-blocked="true" data-testid="menu-action-call-phone"><Phone className="mr-2 h-4 w-4 shrink-0" />Do not call: {contactReach(contact).call!.reason.toLowerCase()}</DropdownMenuItem> : contact.phone && (outbound.blocked ? (
                      <DropdownMenuItem
                        className="min-h-11 items-start whitespace-normal"
                        disabled
                        title={outbound.reason}
                        data-outbound-blocked="true"
                        data-testid="menu-action-call-phone"
                      >
                        <Phone className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block font-medium">Calling from the CRM is off</span>
                          <span className="block break-words text-xs text-muted-foreground">{outbound.reason}</span>
                        </span>
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        asChild
                        className="min-h-11"
                        data-outbound-blocked="false"
                        data-testid="menu-action-call-phone"
                      >
                        <a
                          href={`tel:${contact.phone}`}
                          title={outbound.reason}
                          onClick={() => {
                            const _csrfToken = getCsrfToken();
                            fetch("/api/analytics/phone-call-click", {
                              method: "POST",
                              headers: {
                                "Content-Type": "application/json",
                                ...(_csrfToken ? { "X-CSRF-Token": _csrfToken } : {}),
                              },
                              credentials: "include",
                              body: JSON.stringify({ contactId, sourcePage: "contact_detail" }),
                            }).catch(() => {});
                          }}
                        >
                          <Phone className="h-4 w-4" /> Call phone
                        </a>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem className="min-h-11 whitespace-normal" disabled={!recordedEmail(contact.email) || !!contactReach(contact).email} onSelect={() => { window.setTimeout(() => setEmailComposerOpen(true), 0); }} data-testid="menu-action-email">
                      <Mail className="h-4 w-4" /> {!recordedEmail(contact.email) ? "Cannot email: no email address" : contactReach(contact).email ? `Cannot email: ${contactReach(contact).email!.reason.toLowerCase()}` : "Compose email"}
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11" onSelect={() => { window.setTimeout(() => setShowDealDialog(true), 0); }} data-testid="menu-action-deal">
                      <TrendingUp className="h-4 w-4" /> Create deal
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11" disabled={!!notApproved} onSelect={() => { window.setTimeout(() => setShowTicketDialog(true), 0); }} data-testid="menu-action-ticket">
                      <Ticket className="h-4 w-4" /> Create ticket
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11" disabled={!!notApproved} onSelect={() => { window.setTimeout(() => setNextStepsOpen(true), 0); }} data-testid="menu-action-schedule-follow-up">
                      <Clock className="h-4 w-4" /> Schedule follow-up
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => {
                      const v = contact.vertical ? encodeURIComponent(contact.vertical) : null;
                      setLocation(`/dashboard/chat${v ? `?vertical=${v}` : ""}`);
                    }} className="min-h-11" data-testid="menu-action-ai">
                      <Bot className="h-4 w-4" /> Ask AI advisor
                    </DropdownMenuItem>
                    {isManagerOrAdmin && <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="min-h-11" onSelect={() => recordReview.review("archive", [contactId])} data-testid={`button-archive-contact-${contactId}`}><Archive className="h-4 w-4" /> Archive</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11 text-destructive" onSelect={() => recordReview.review("trash", [contactId])} data-testid={`button-trash-contact-${contactId}`}><Trash2 className="h-4 w-4" /> Delete to Trash</DropdownMenuItem>
                    </>}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
  );

  return (
    <div className={`${employeeCrm ? "crm-page" : ""} space-y-4 pb-6 crm-domain-design crm-contact-record`} data-testid="contact-detail-page">
      {/* Header */}
      <RecordHeader>
          <div className="min-w-0 space-y-3 !border-b-0 !pb-0" data-testid="contact-compact-header">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <ContactHeading label={backLabel} onBack={() => setLocation(backTarget)}><CrmPageHeader title={contactDisplayName(contact)} titleTestId="text-contact-name" /></ContactHeading>
              {!mobileHeader && contactActions}
            </div>
              <div className="min-w-0 space-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground" data-testid="contact-identities">
                  {/* The heading is the person's name whenever one exists; the labelled line stays for assistive technology and shows only when it adds a fact. */}
                  <span className={`inline-flex min-w-0 items-center gap-1.5${personName(contact) ? " sr-only" : ""}`} data-testid="contact-identity-person">
                    <UserCheck className="h-4 w-4 shrink-0" />
                    <span className="break-words">Person: <strong className="font-medium text-foreground">{personName(contact) ?? "No person name recorded"}</strong></span>
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="contact-identity-business">
                    <Building2 className="h-4 w-4 shrink-0" />
                    <span className="break-words" data-testid="text-company">
                      <span className="sr-only">Business: </span>
                      {linkedCompany && linkedName
                        ? <Link href={`/dashboard/companies/${linkedCompany.companyId}`} state={companyOrigin()} className="font-medium text-foreground underline-offset-4 hover:underline" data-testid="contact-business-link">{linkedName}</Link>
                        : <strong className="font-medium text-foreground">{businessView.verifiedName ?? businessView.enteredName ?? "No business recorded"}</strong>}
                      {!linkedName && !contactCompaniesLoading && !contactCompaniesError && (businessView.verifiedName || businessView.enteredName) && <span className={businessView.tone === "attention" ? "text-amber-800 dark:text-amber-300" : ""} data-testid="contact-business-relationship" data-relationship-state={data.relationshipFacts?.business?.state ?? "not_loaded"} title={businessView.relationshipTitle}>{" "}({businessView.relationshipLabel})</span>}
                    </span>
                  </span>
                  {recordedEmail(contact.email) && (
                    <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="text-email">
                      <Mail className="h-4 w-4 shrink-0" />
                        <span className="break-all">{recordedEmail(contact.email)}</span>
                    </span>
                  )}
                  {contact.phone && (
                    <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="text-phone">
                      <Phone className="h-4 w-4 shrink-0" />
                        <span>{formatPhone(contact.phone)}</span>
                    </span>
                  )}
                  <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="text-assigned-rep"><UserCheck className="h-4 w-4 shrink-0" /><span className="break-words">{contact.assignedTo ? `Owner: ${owner?.name ?? (owner ? "Name not available" : "…")}` : "No owner"}</span></span>
                  {contact.vertical && <Badge variant="outline" data-testid="badge-vertical">{readableCode(contact.vertical)}</Badge>}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="contact-authority-status">
                  <Badge variant={statusColor(contact.status)} data-testid="badge-status">{contact.status}</Badge>
                  {contact.lifecycleState && readableCode(contact.lifecycleState) !== contact.status && <Badge variant="outline" data-testid="badge-lifecycle-state">{readableCode(contact.lifecycleState)}</Badge>}
                  {/* Consent is listed under "Contact permission". Only a refusal is repeated here, because it changes what anyone may do. */}
                  {(contact.doNotContact || emailConsent.state === "denied" || smsConsent.state === "denied") && <span className="text-sm font-medium text-destructive" data-testid="contactability-status">
                    {contact.doNotContact ? `Do not contact${contact.dncReason ? `: ${contact.dncReason}` : ""}` : reachReasons(contactReach(contact)).join(". ")}
                  </span>}
                  {/* Said only when it stops someone from sending, never as a permanent status. */}
                  {!outbound.isLoading && outbound.blocked && <span className="text-sm text-muted-foreground" data-testid="outbound-pause-status" role="status">
                    {outbound.isError ? "Could not check whether sending is on." : outbound.data?.state === "paused" ? "Sending is paused for everyone." : outbound.reason}
                  </span>}
                </div>
                {notApproved && <p className="max-w-3xl text-sm" role="note" data-testid="contact-not-approved">{notApproved}</p>}
                {/* On a phone's Overview the Next steps card says this just below, so it is not said twice. */}
                {(!mobileHeader || activeTab !== "overview") && <p className="w-fit max-w-full text-sm text-muted-foreground" data-testid="contact-next-action">
                  <span className="font-medium text-foreground">Next action:</span>{" "}
                  {headerNextAction.href
                    ? <Link href={headerNextAction.href} className="text-blue-600 dark:text-blue-400 underline-offset-2 hover:underline" data-testid="contact-next-action-link">{headerNextAction.text}</Link>
                    : headerNextAction.text}
                </p>}
              </div>
            {mobileHeader && <>{contactActions}{sectionPicker}</>}
          </div>
      </RecordHeader>
      {!mobileHeader && <CrmAreaNav entries={areaEntries} current={currentAreaHref} className="crm-contact-area-nav !flex flex-wrap !py-0" />}
      {recordReview.dialog}
      <ConfirmDialog open={!!unlinking} title={`Unlink ${unlinking?.name ?? "this company"}?`} description="The company and its history stay in the CRM. You can link it again later." confirmLabel="Unlink" testId="dialog-unlink-company"
        busy={removeCompanyAssociation.isPending} problem={removeCompanyAssociation.isError ? "The company is still linked. Try again." : undefined} onClose={closeUnlink} onConfirm={() => unlinking && removeCompanyAssociation.mutate(unlinking.id)} />

      <ContactProfileEditor contact={contact} open={isEditing} onOpenChange={setIsEditing}/>
      <EmailComposer
        open={emailComposerOpen}
        onClose={() => setEmailComposerOpen(false)}
        contactId={contact.id}
        initialVertical={contact.vertical ?? undefined}
        onCloseAutoFocus={restoreFocusOnClose(moreActionsButtonRef)}
      />
      {workspace.issues.length > 0 && <div className="crm-state-panel" role="status" data-testid="contact-selection-notice">
        <p>{workspace.issues[0].kind === "forbidden" ? "This contact does not have that section, so Overview is shown." : "That link did not match a section, so this one is shown."}</p>
      </div>}
      {/* Five destination areas keep the complete authorized section set, while
          inactive interiors remain unmounted by Radix TabsContent. */}
      {/* Section selector is deliberately scoped to the current area. */}
      <Tabs value={activeTab} onValueChange={setActiveTab} data-testid="contact-tabs">
        {!mobileHeader && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <TabsList className="h-auto max-w-full flex-wrap justify-start" data-testid="contact-tabs-list">
            {(workspace.area ? contactAreaSections[workspace.area] : []).filter(section => workspace.permittedSections.includes(section)).map(section =>
              <TabsTrigger key={section} value={section} className="min-h-9" data-testid={`tab-${section}`}>{sectionLabel(section)}</TabsTrigger>)}
          </TabsList>
          <div className="crm-contact-drawer-actions">
            <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setDrawer("activity")} aria-expanded={workspace.drawer === "activity"}>Activity</Button>
            <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setDrawer("history")} aria-expanded={workspace.drawer === "history"}>History</Button>
          </div>
        </div>}

        <TabsContent value="overview" data-testid="tab-content-overview">
          <OverviewTab
            contact={contact}
            ownerName={contact.assignedTo ? owner?.name ?? null : "No owner"}
            nextFollowUp={nextFollowUp}
            activeDealId={activeHeaderDeal?.id ?? null}
            openTasks={pendingTasks}
            notes={notesLoaded ? sortedNotes : undefined}
            dealsCount={dealsLoaded ? deals.length : null}
            totalDealVolume={totalDealVolume}
            openTicketsCount={openTickets?.length ?? null}
            onFollowUp={notApproved ? undefined : () => setNextStepsOpen(true)}
            onEdit={startEdit}
            onSection={(section) => (section === "notes" && !sortedNotes.length ? openNotes() : setActiveTab(section))}
            business={<OverviewCard title="Business" testId="section-associated-companies" action={contactCompanies?.length
              ? <Button variant="outline" size="sm" className="min-h-11 lg:min-h-9" onClick={() => openCompanyDialog()} data-testid="button-add-company"><Link2 className="mr-1 h-4 w-4" /> Link another</Button> : undefined}>
              {contactCompaniesLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
                : contactCompaniesError ? <div className="text-sm" role="alert">
                  The linked business could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryContactCompanies()}>Try again</Button>
                </div>
                : !contactCompanies?.length ? (
                <div className="space-y-3 text-sm" data-testid="text-no-companies">
                  {businessView.enteredName
                    ? <><p className="break-words text-base font-medium">{businessView.enteredName}</p><p className="text-muted-foreground">This name was typed on the contact. It is not linked to a company page yet.</p></>
                    : <p className="text-muted-foreground">No business is recorded for this contact.</p>}
                  <Button size="sm" className="min-h-11 lg:min-h-9" onClick={() => openCompanyDialog(businessView.enteredName ?? "")} data-testid="button-add-company"><Link2 className="mr-1 h-4 w-4" /> {businessView.enteredName ? "Link this business" : "Link a company"}</Button>
                </div>
              ) : (
                <div className="divide-y">
              {contactCompanies.map(cc => {
                const company = cc.company;
                return (
                  <div
                    key={cc.id}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0"
                    data-testid={`company-association-${cc.id}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        className="font-medium text-left hover:text-primary hover:underline"
                        onClick={() => setLocation(`/dashboard/companies/${cc.companyId}`, {state:companyOrigin()})}
                        data-testid={`link-company-detail-${cc.id}`}
                      >
                        {company?.legalName || "Name not recorded"}
                      </button>
                      {company?.dba && (
                        <span className="text-sm text-muted-foreground" data-testid={`text-company-dba-${cc.id}`}>
                          (DBA: {company.dba})
                        </span>
                      )}
                      {cc.role && (
                        <Badge variant="outline" data-testid={`badge-company-role-${cc.id}`}>
                          {readableCode(cc.role)}
                        </Badge>
                      )}
                      {cc.isPrimary && contactCompanies.length > 1 && (
                        <Badge variant="secondary" data-testid={`badge-company-primary-${cc.id}`}>
                          Main company
                        </Badge>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-11 px-2 text-muted-foreground lg:min-h-9"
                      aria-label={`Unlink ${company?.legalName || "company"}`}
                      onClick={() => setUnlinking({ id: cc.id, name: company?.legalName || "this company", returnFocus: rememberOpener() })}
                      disabled={removeCompanyAssociation.isPending}
                      data-testid={`button-remove-company-${cc.id}`}
                    >
                      Unlink
                    </Button>
                  </div>
                );
              })}
                </div>
              )}
            </OverviewCard>}
          >
            <ContactNbaCard contactId={contactId} />
            <OriginalRequestCard contactId={contact.id} />
          </OverviewTab>
        </TabsContent>

        <TabsContent value="deals" data-testid="tab-content-deals">
          {dealsLoaded ? <DealsTab
            deals={deals}
            contactId={contactId}
            isManagerOrAdmin={isManagerOrAdmin}
            agentsList={agentsList}
            emailStop={contactReach(contact).email?.reason ?? null}
            setLocation={setLocation}
            requestedDealId={requestedDealId}
          /> : <CrmDataState state="unavailable" message="Deals could not be loaded." />}
        </TabsContent>

        <TabsContent value="live-processing" data-testid="tab-content-live-processing">
          {dealsLoaded ? <LiveProcessingTabBody deals={deals} /> : <CrmDataState state="unavailable" message="Deals could not be loaded." />}
        </TabsContent>

        <TabsContent value="tickets" data-testid="tab-content-tickets">
          {ticketsLoaded ? <TicketsTab tickets={tickets} contactId={contact.id} /> : <CrmDataState state="unavailable" message="Tickets could not be loaded." />}
        </TabsContent>

        <TabsContent value="tasks" data-testid="tab-content-tasks">
          {tasksLoaded ? <TasksTab tasks={tasks} /> : <CrmDataState state="unavailable" message="Tasks could not be loaded." />}
        </TabsContent>

        <TabsContent value="notes" data-testid="tab-content-notes">
          {!notesLoaded ? <CrmDataState state="unavailable" message="Notes could not be loaded." onRetry={() => void refetch()} /> :
          <NotesTab
            sortedNotes={sortedNotes}
            noteContent={noteContent}
            setNoteContent={setNoteContent}
            focusKey={noteFocus}
            addNote={addNote}
            onUpdateNote={async (noteId, content) => {
              // #243 — inline note editing via PATCH /api/notes/:id
              const note=notes?.find(row=>row.id===noteId);
              if(!note) throw new Error("Note version unavailable. Reload notes.");
              const res = await apiRequest("PATCH", `/api/notes/${noteId}`,noteIntents.payload(`edit:${noteId}`,{content,expectedVersion:note.version}));
              if (!res.ok) throw new Error("Failed to update note");
              noteIntents.accepted(`edit:${noteId}`);
              queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
              toast({ title: "Note updated" });
            }}
            onPinNote={async (noteId, pinned) => {
              // #1475 — pin/unpin note
              const note=notes?.find(row=>row.id===noteId);
              if(!note) throw new Error("Note version unavailable. Reload notes.");
              const res = await apiRequest("PATCH", `/api/contacts/${contactId}/notes/${noteId}/pin`,noteIntents.payload(`pin:${noteId}`,{pinned,expectedVersion:note.version}));
              if (!res.ok) throw new Error("Failed to update pin state");
              noteIntents.accepted(`pin:${noteId}`);
              queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "detail"] });
            }}
            onDeleteNote={async noteId=>{
              const note=notes?.find(row=>row.id===noteId);
              if(!note) throw new Error("Note version unavailable. Reload notes.");
              await apiRequest("DELETE",`/api/notes/${noteId}`,noteIntents.payload(`delete:${noteId}`,{expectedVersion:note.version}));
              noteIntents.accepted(`delete:${noteId}`);
              void queryClient.invalidateQueries({queryKey:["/api/contacts",contactId,"detail"]});
            }}
          />}
        </TabsContent>

        <TabsContent value="documents" data-testid="tab-content-documents">
          <div className="space-y-4">
            <ContactDocumentsTab contactId={contactId} userRole={user?.role ?? undefined} isPartnerContact={!!contact?.partnerOrgId} lifecycleState={(contact as any)?.lifecycleState ?? null} />
            <Card data-testid="section-document-access-history">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <FolderOpen className="h-4 w-4" /> Who opened their documents
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DocumentAccessHistory contactId={contactId} />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="chargebacks" data-testid="tab-content-chargebacks">
          <ContactChargebacksTab contactId={contactId} />
        </TabsContent>

        {/* #1475 — Calls & Voicemails tab */}
        <TabsContent value="call-logs" data-testid="tab-content-call-logs">
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setLogCallOpen(true)} data-testid="button-log-call-in-tab">
                <Phone className="h-3.5 w-3.5 mr-1.5" /> Log call
              </Button>
            </div>
            <CallLogsTab contactId={contactId} />
          </div>
        </TabsContent>
        {(user?.role === "agent" || user?.role === "manager" || user?.role === "admin") && (
          <TabsContent value="call-assist" data-testid="tab-content-call-assist">
            <CallAssistPanel key={contact.id} contactId={contact.id} />
          </TabsContent>
        )}

        <TabsContent value="relationships" data-testid="tab-content-relationships">
          <RelationshipsTab contactId={contactId} />
        </TabsContent>

        <TabsContent value="locations" data-testid="tab-content-locations">
          <LocationsTab contact={contact} />
        </TabsContent>

        <TabsContent value="comments" data-testid="tab-content-comments">
          <Card>
            <CardContent className="pt-4">
              <Comments entityType="contact" entityId={contactId} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="churn-risk" data-testid="tab-content-churn-risk">
          <ChurnRiskPanel contactId={contactId} isManagerOrAdmin={isManagerOrAdmin} />
        </TabsContent>

        <TabsContent value="delivery-log" data-testid="tab-content-delivery-log">
          <DeliveryLogTab contactId={contactId} />
        </TabsContent>

        <TabsContent value="comm-timeline" data-testid="tab-content-comm-timeline">
          <CommunicationTimelineTab contactId={contactId} />
        </TabsContent>

        <TabsContent value="comm-health" data-testid="tab-content-comm-health">
          <CommunicationHealthTab contactId={contactId} />
        </TabsContent>

        <TabsContent value="offer-intelligence" data-testid="tab-content-offer-intelligence">
          <OfferIntelligenceTab contact={contact} isManagerOrAdmin={isManagerOrAdmin} />
        </TabsContent>

        {contact.isParentAccount && (
          <TabsContent value="company-intelligence" data-testid="tab-content-company-intelligence">
            <CompanyIntelligenceTab contact={contact} />
          </TabsContent>
        )}

        {data.capabilities?.sdrSourced === true && (
          <TabsContent value="sales-prep" data-testid="tab-content-sales-prep">
            <SalesPrepTab contactId={contactId} />
          </TabsContent>
        )}
        {data.capabilities?.hasOnboarding === true && (
          <TabsContent value="onboarding-stages" data-testid="tab-content-onboarding-stages">
            {!dealsLoaded ? <CrmDataState state="unavailable" message="Onboarding stages could not be loaded." /> :
              deals.filter(d => d.pipeline === "onboarding" && !d.archivedAt).map(deal => (
                <OnboardingStagesChecklist key={deal.id} dealId={deal.id} />
              ))}
          </TabsContent>
        )}

        {/* ── RFIs Tab ───────────────────────────────────────────────── */}
        <TabsContent value="rfis" data-testid="tab-content-rfis">
          <RfiTab contactId={contactId} />
        </TabsContent>

        <TabsContent value="nps" data-testid="tab-content-nps">
          <NpsHistoryPanel contactId={contactId} />
        </TabsContent>
      </Tabs>

      <details
        className="rounded-lg border border-border bg-card"
        open={diagnosticsOpen}
        onToggle={(event) => setDiagnosticsOpen(event.currentTarget.open)}
        data-testid="contact-context-details"
      >
        <summary
          className="min-h-11 cursor-pointer select-none px-4 py-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          data-testid="contact-context-details-toggle"
        >
          Data checks and record details
        </summary>
        {diagnosticsOpen && <div className="space-y-4 border-t p-4" data-testid="contact-context-details-content">
      <ContactFieldHistory contactId={contactId}/>
      {/* GHL Sync Status */}
        <GhlSyncStatus
          contact={contact}
          ghlSyncStatus={ghlSyncStatus}
          resyncToGhlMutation={resyncToGhlMutation}
        />

      {/* #248 — View in GHL direct link */}
      {ghlSyncStatus?.ghlContactId && (
        <div className="flex items-center gap-2 px-1">
          <a
            href={`https://app.gohighlevel.com/contacts/${ghlSyncStatus.ghlContactId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
            data-testid="link-view-in-ghl"
          >
            <Link2 className="h-3 w-3" />
            Open in GoHighLevel
          </a>
        </div>
      )}

      {/* Rate Review Banner */}
      {requestedSection === "overview" && rateReviewsError && <div className="rounded-md border border-destructive/40 p-3 text-sm" role="alert">
        Rate review status is unavailable.
        <Button size="sm" variant="outline" className="ml-2" onClick={() => void refetchRateReviews()}>Retry</Button>
      </div>}
      {requestedSection === "overview" && rateReviewsLoading && <div className="h-12 animate-pulse rounded bg-muted" role="status" aria-label="Loading rate review status" />}
      {(rateReviews ?? []).filter(r => r.status !== "resolved").map((review) => {
        const statusLabels: Record<string, string> = {
          requested: "Submitted — Awaiting Review",
          analysis_pending: "Analyzing Statement…",
          analysis_complete: "Analysis Complete",
          rep_viewed: "Under Review",
          proposal_sent: "Proposal Sent",
        };
        const statusLabel = statusLabels[review.status ?? "requested"] ?? review.status;
        return (
          <Card key={review.id} className="border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30" data-testid={`card-rate-review-banner-${review.id}`}>
            <CardContent className="py-3 px-4">
              <div className="flex flex-wrap items-start gap-3">
                <FileSearch2 className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-amber-800 dark:text-amber-200">Rate Review Requested</span>
                    <Badge variant="outline" className="text-xs border-amber-400 text-amber-700 dark:text-amber-300" data-testid={`badge-rate-review-status-${review.id}`}>
                      {statusLabel}
                    </Badge>
                    {review.repViewedAt && (
                      <Badge variant="secondary" className="text-xs" data-testid={`badge-rate-review-viewed-${review.id}`}>Viewed</Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-amber-700 dark:text-amber-400">
                    <span>Submitted: {review.createdAt ? formatBusinessDate(review.createdAt) : "—"}</span>
                    {review.document && (
                      <span>Statement: <span className="font-medium" data-testid={`text-rate-review-doc-${review.id}`}>{review.document.fileName}</span></span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!review.repViewedAt && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        onClick={() => markRateReviewViewedMutation.mutate(review.id)}
                        disabled={markRateReviewViewedMutation.isPending}
                        data-testid={`button-mark-reviewed-${review.id}`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                        Mark Reviewed
                      </Button>
                    )}
                    {review.dealId && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        onClick={() => generateRetentionProposalMutation.mutate(review.id)}
                        disabled={generateRetentionProposalMutation.isPending}
                        data-testid={`button-generate-retention-proposal-${review.id}`}
                      >
                        <TrendingUp className="w-3.5 h-3.5 mr-1" />
                        {generateRetentionProposalMutation.isPending ? "Generating…" : "Generate Retention Proposal"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                      onClick={() => setActiveTab("documents")}
                      data-testid={`button-view-rate-review-doc-${review.id}`}
                    >
                      <FolderOpen className="w-3.5 h-3.5 mr-1" />
                      View Statement
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}

      {/* LinkedIn Enrichment */}
        <LinkedinEnrichmentSection
          contact={contact}
          proxycurlConfigured={proxycurlConfigured}
          showLinkedinHistory={showLinkedinHistory}
          setShowLinkedinHistory={setShowLinkedinHistory}
          enrichLinkedInMutation={enrichLinkedInMutation}
        />


      {/* Confirmation Status — always rendered; shows "Not Sent" when no record exists */}
      {confirmationResult !== undefined && (
        <ConfirmationStatusSection confirmationResult={confirmationResult} />
      )}

      {/* ZeroBounce Validation History */}
      {contact.email && <ZeroBounceHistorySection contactId={contactId} currentEmail={contact.email} legacyStatus={(contact as any).emailStatus ?? null} />}
      <SfpReadinessSection contactId={contactId} />

      {/* Lifecycle Stage Transition History */}
      <LifecycleHistorySection contactId={contactId} />

      {/* Tags */}
      <Card data-testid="section-tags">
        <CardContent className="pt-4 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-muted-foreground mr-1">Tags:</span>
            {(contact.tags ?? []).map(tag => (
              <Badge key={tag} variant="secondary" className="gap-1" data-testid={`badge-tag-${tag}`}>
                {tag}
                <button
                  onClick={() => removeTag(tag)}
                  className="ml-0.5 hover:text-destructive"
                  data-testid={`button-remove-tag-${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
            <form
              className="flex gap-1"
              onSubmit={e => { e.preventDefault(); addTag(); }}
            >
              <Input
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                placeholder="Add tag..."
                className="w-28"
                data-testid="input-add-tag"
              />
              <Button type="submit" size="sm" variant="outline" aria-label="Add contact tag" data-testid="button-add-tag">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {/* Data Readiness */}
      <div className="space-y-2">
        <ReadinessCard
          score={contact.dataReadinessScore ?? null}
          grade={contact.dataReadinessGrade ?? null}
          breakdown={contact.readinessBreakdown ?? null}
          readinessUpdatedAt={contact.readinessUpdatedAt ? String(contact.readinessUpdatedAt) : null}
          readinessModelVersion={contact.readinessModelVersion ?? null}
          lastMeaningfulContactMutationAt={contact.lastMeaningfulContactMutationAt ? String(contact.lastMeaningfulContactMutationAt) : null}
        />
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            className="min-h-11 text-muted-foreground lg:min-h-9"
            data-testid="button-trigger-rescore"
            onClick={async () => {
              try {
                await apiRequest("POST", `/api/contacts/${contact.id}/trigger-rescore`, {});
                toast({ title: "Updating the readiness score", description: "It will change within a minute." });
              } catch {
                toast({ title: "The readiness score was not updated", description: "Try again.", variant: "destructive" });
              }
            }}
          >
            Update readiness score
          </Button>
        </div>
      </div>
        </div>}
      </details>

      <CrmDetailDrawer open={workspace.drawer === "activity"} onOpenChange={(open) => setDrawer(open ? "activity" : null)}
        title="Activity" description={"Calls, messages, notes and changes, newest first."}>
        {activityLoading ? <div role="status" className="space-y-2"><div className="h-12 animate-pulse rounded bg-muted" /><div className="h-12 animate-pulse rounded bg-muted" /></div>
          : activityError ? <div role="alert" className="space-y-3 rounded-md border p-4 text-sm">
            <p>Contact activity could not be read. No events are assumed absent.</p>
            <Button variant="outline" onClick={() => void retryActivity()}>Retry activity</Button>
          </div>
            : <ActivityTimelineFull events={activityEvents ?? []} />}
      </CrmDetailDrawer>
      <CrmDetailDrawer open={workspace.drawer === "history"} onOpenChange={(open) => setDrawer(open ? "history" : null)}
        title="Change history" description={"What was changed, when, and by whom."}>
        {workspace.drawer === "history" && <ChangeHistoryTab entityType="contact" entityId={contactId} />}
      </CrmDetailDrawer>

      <CreateDialogs
          showDealDialog={showDealDialog}
          setShowDealDialog={setShowDealDialog}
          dealForm={dealForm}
          setDealForm={setDealForm}
          createDeal={createDeal}
          dealSaving={dealSaving}
          dealError={dealError}
          showTicketDialog={showTicketDialog}
          setShowTicketDialog={setShowTicketDialog}
          ticketForm={ticketForm}
          setTicketForm={setTicketForm}
          createTicket={createTicket}
          ticketSaving={ticketSaving}
          ticketUnconfirmed={ticketCreation.uncertain.includes("create")}
          retryTicketCreation={retryTicketCreation}
          onDealCloseAutoFocus={restoreFocusOnClose(moreActionsButtonRef)}
          onTicketCloseAutoFocus={restoreFocusOnClose(moreActionsButtonRef)}
          onTaskCloseAutoFocus={restoreFocusOnClose(newTaskActionButtonRef)}
          showTaskDialog={showTaskDialog}
          setShowTaskDialog={setShowTaskDialog}
          taskForm={taskForm}
          taskSaving={taskSaving}
          taskSaveError={taskSaveError}
          setTaskForm={setTaskForm}
          createTask={createTask}
          showCompanyDialog={showCompanyDialog}
          setShowCompanyDialog={setShowCompanyDialog}
          companyMode={companyMode}
          setCompanyMode={chooseCompanyMode}
          companySearch={companySearch}
          setCompanySearch={setCompanySearch}
          selectedCompanyId={selectedCompanyId}
          setSelectedCompanyId={setSelectedCompanyId}
          newCompanyForm={newCompanyForm}
          setNewCompanyForm={setNewCompanyForm}
          companyRole={companyRole}
          setCompanyRole={setCompanyRole}
          companyIsPrimary={companyIsPrimary}
          setCompanyIsPrimary={setCompanyIsPrimary}
          companySearchState={companySearchState}
          selectedCompany={selectedCompany}
          selectCompany={(c: CompanySearchItem | null) => { setSelectedCompany(c); setSelectedCompanyId(c ? String(c.id) : ""); }}
          contactCompanies={contactCompanies ?? []}
          addCompanyAssociation={addCompanyAssociation}
          createAndLinkCompany={createAndLinkCompany}
        />

      {/* #1475 — Log Call Sheet */}
      <LogCallSheet
        open={logCallOpen}
        onClose={() => setLogCallOpen(false)}
        contactId={contactId}
        canAddTask={!notApproved}
        dealId={deals.find(d => !d.archivedAt)?.id ?? null}
        owner={contact.assignedTo}
        onCloseAutoFocus={restoreFocusOnClose(primaryActionButtonRef)}
      />

      {/* #1475 — Next Steps scheduler, opened from the compact record actions */}
      <NextStepsWidget
        contactId={contactId}
        dealId={activeHeaderDeal?.id}
        owner={contact.assignedTo}
        ownerName={owner?.name}
        open={nextStepsOpen}
        onOpenChange={setNextStepsOpen}
        onCloseAutoFocus={restoreFocusOnClose(moreActionsButtonRef)}
      />
    </div>
  );
}
