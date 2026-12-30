import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "wouter";
import { ConditionsPanel } from "@/components/underwriting/ConditionsPanel";
import { StatementCheckSummary } from "@/components/statements/StatementCheckSummary";
import { IntakeRecordActions } from "@/components/intake/IntakeRecordActions";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select as UISelect, SelectContent as UISelectContent, SelectItem as UISelectItem, SelectTrigger as UISelectTrigger, SelectValue as UISelectValue } from "@/components/ui/select";
import {
  FileText, Building2, Mail,
  CheckCircle2, XCircle, SendHorizonal, MessageSquarePlus,
  ChevronLeft, Loader2, User, CreditCard,
  MapPin, Landmark, ClipboardCheck, Paperclip, ExternalLink, History, MailCheck,
  AlertTriangle, GitFork, Pencil, Save, X,
} from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CrmPage } from "@/components/crm/CrmPresentation";
import { formatBusinessDate, formatMoney, formatPhone } from "@shared/crm-format";
import { formatBusinessDateTime } from "@shared/business-time";
import { plainError } from "@/lib/report-error";
import type { MerchantApplication, MerchantProfile, Document as DocType, UnderwritingNoteEntry } from "@shared/schema";
import { canTransition, STATUS_TRANSITIONS, TERMINAL_APPLICATION_STATUSES } from "@shared/merchant-application-status";

export function getStatusVariant(status: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "approved": return "default";
    case "declined": return "destructive";
    case "under_review": return "outline";
    case "submitted": return "secondary";
    default: return "secondary";
  }
}

export function getStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "draft": return "Draft";
    case "in_progress": return "In progress";
    case "submitted": return "Submitted";
    case "under_review": return "Under review";
    case "approved": return "Approved";
    case "declined": return "Declined";
    case "withdrawn": return "Withdrawn";
    default: return "Status not recognized";
  }
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  return formatBusinessDate(date);
}

function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  return formatBusinessDateTime(date);
}

/** Applicants type amounts freely: format a plain number, keep anything else as written. */
const amount = (value: string | number | null | undefined) => value && /^[$\d,.\s]+$/.test(String(value)) ? formatMoney(String(value).replace(/[$,\s]/g, "")) : value;
const plainCode = (code: string | null | undefined) => { const t = (code ?? "").replace(/_/g, " "); return t ? t[0].toUpperCase() + t.slice(1) : ""; };

function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

function DetailSection({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground border-b pb-1">
        <Icon className="w-4 h-4 text-primary" />
        {title}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {children}
      </div>
    </div>
  );
}

function UnderwritingNotesTimeline({
  log,
  legacyNote,
}: {
  log: UnderwritingNoteEntry[];
  legacyNote: string | null | undefined;
}) {
  const entries = Array.isArray(log) ? [...log] : [];
  const hasLegacyOnly = entries.length === 0 && legacyNote && legacyNote.trim().length > 0;
  const sorted = entries.sort((a, b) => {
    const ad = new Date(a.createdAt).getTime();
    const bd = new Date(b.createdAt).getTime();
    return ad - bd;
  });

  return (
    <div className="space-y-3" data-testid="section-underwriting-notes-history">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground border-b pb-1">
        <History className="w-4 h-4 text-primary" />
        Underwriting notes
      </div>
      {sorted.length === 0 && !hasLegacyOnly ? (
        <p className="text-sm text-muted-foreground" data-testid="text-no-uw-notes">
          No underwriting notes yet. Notes are added when someone asks for more information in Underwriting.
        </p>
      ) : (
        <div className="space-y-2" data-testid="list-uw-notes">
          {sorted.map((entry, idx) => (
            <div
              key={`${entry.createdAt}-${idx}`}
              className="rounded-md border bg-muted/30 p-3 space-y-1"
              data-testid={`uw-note-${idx}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground" data-testid={`uw-note-author-${idx}`}>
                  {entry.author || "Unknown"}
                </span>
                <span data-testid={`uw-note-date-${idx}`}>{formatDateTime(entry.createdAt)}</span>
              </div>
              <p className="text-sm text-foreground whitespace-pre-wrap" data-testid={`uw-note-text-${idx}`}>
                {entry.note}
              </p>
            </div>
          ))}
          {hasLegacyOnly && (
            <div
              className="rounded-md border bg-muted/30 p-3 space-y-1"
              data-testid="uw-note-legacy"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Older note</span>
                <span>Date not recorded</span>
              </div>
              <p className="text-sm text-foreground whitespace-pre-wrap">{legacyNote}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ApplicationDetailView({
  application,
  onClose,
  onUpdated,
  mode = "application",
}: {
  application: MerchantApplication;
  onClose: () => void;
  onUpdated: (app: MerchantApplication) => void;
  /** "underwriting" is where Liberty decides. "application" shows the answers, the result and the next step. */
  mode?: "application" | "underwriting";
}) {
  const deciding = mode === "underwriting";
  const { toast } = useToast();
  const [requestInfoNote, setRequestInfoNote] = useState("");
  const [showRequestInfo, setShowRequestInfo] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [showDecline, setShowDecline] = useState(false);
  const [showApprove, setShowApprove] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editFields, setEditFieldsApp] = useState({
    legalBusinessName: application.legalBusinessName || "",
    dba: (application as any).dba || "",
    ownerFirstName: application.ownerFirstName || "",
    ownerLastName: application.ownerLastName || "",
    ownerEmail: application.ownerEmail || "",
    businessEmail: application.businessEmail || "",
    status: application.status || "submitted",
  });

  const { data: riskRelationships } = useQuery<Array<{
    id: number;
    relationshipType: string;
    confidence: number;
    riskFlag: boolean;
    riskReason: string | null;
    counterpartyType: string;
    counterpartyId: number;
    counterpartyName: string;
    source: string;
    note: string | null;
  }>>({
    queryKey: ["/api/contacts", application.contactId, "relationships"],
    enabled: !!application.contactId,
    select: (data) => data.filter((r) => r.riskFlag),
  });

  // Scoped, role-filtered merchant-document reader (not the legacy all-documents list).
  const {
    data: documents = [],
    isLoading: documentsLoading,
    isError: documentsUnavailable,
    refetch: refetchDocuments,
  } = useQuery<DocType[]>({
    queryKey: ["/api/merchant-documents/contact", application.contactId],
    queryFn: async () => {
      const res = await fetch(`/api/merchant-documents/contact/${application.contactId}`, { credentials: "include" });
      if (!res.ok) throw new Error(`documents_${res.status}`);
      return res.json();
    },
    enabled: !!application.contactId,
    refetchOnWindowFocus: false,
  });

  const openDocument = async (docId: number) => {
    try {
      const res = await fetch(`/api/merchant-documents/${docId}/access-token`, { credentials: "include" });
      if (!res.ok) throw new Error(String(res.status));
      const { url } = await res.json();
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast({ title: "Document unavailable", description: "A secure link could not be issued for this document.", variant: "destructive" });
    }
  };

  const copyDocumentLink = useMutation({
    mutationFn: async () => {
      const { url } = await (await apiRequest("POST", `/api/merchant-applications/${application.id}/document-link`)).json() as { url: string };
      await navigator.clipboard.writeText(url);
    },
    onSuccess: () => toast({ title: "Upload link copied", description: "Send it to the applicant yourself. It works for 14 days and only adds files to this application." }),
    onError: (error) => toast({ title: "The link was not copied", description: plainError(error), variant: "destructive" }),
  });

  const { data: allProfiles } = useQuery<MerchantProfile[]>({
    queryKey: ["/api/merchant-profiles"],
    enabled: application.status === "approved",
  });

  const merchantProfile = allProfiles?.find(
    (p) => p.applicationId === application.id
  );

  const { data: welcomeStatus, refetch: refetchWelcomeStatus } = useQuery<{
    lastSentAt: string | null;
    cooldownRemaining: number;
  }>({
    queryKey: ["/api/merchant-profiles", merchantProfile?.id, "welcome-email-status"],
    queryFn: async () => {
      const res = await fetch(`/api/merchant-profiles/${merchantProfile!.id}/welcome-email-status`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!merchantProfile?.id,
    refetchOnWindowFocus: false,
  });

  const { data: esignStatus, isError: esignStatusUnavailable } = useQuery<{
    status: string;
    sendState: "idle" | "queued" | "sending" | "sent" | "failed";
    esignedAt: string | null;
    providerDocumentRecorded: boolean;
  }>({
    queryKey: ["/api/merchant-applications", application.id, "esign-status"],
    queryFn: async () => {
      const res = await fetch(`/api/merchant-applications/${application.id}/esign-status`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch e-sign status");
      return res.json();
    },
    refetchOnWindowFocus: false,
  });

  const [welcomeHistoryOffset, setWelcomeHistoryOffset] = useState(0);
  const WELCOME_HISTORY_LIMIT = 10;

  const { data: welcomeEmailHistoryData, isLoading: isLoadingWelcomeHistory } = useQuery<{
    logs: Array<{
      id: number;
      action: string;
      createdAt: string | null;
      details: {
        contactId?: number;
        mid?: string | null;
        method?: string;
        triggeredBy?: string | null;
        triggeredByRole?: string | null;
        recipientEmail?: string | null;
      } | null;
    }>;
    total: number;
    offset: number;
    limit: number;
  } | Array<{
    id: number;
    action: string;
    createdAt: string | null;
    details: { contactId?: number; mid?: string | null; method?: string } | null;
  }>>({
    queryKey: ["/api/merchant-profiles", merchantProfile?.id, "welcome-email-history", welcomeHistoryOffset],
    queryFn: async () => {
      const res = await fetch(
        `/api/merchant-profiles/${merchantProfile!.id}/welcome-email-history?limit=${WELCOME_HISTORY_LIMIT}&offset=${welcomeHistoryOffset}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Failed to fetch welcome email history");
      return res.json();
    },
    enabled: !!merchantProfile?.id,
  });

  // Support both old array shape and new paginated shape
  const welcomeEmailHistory = Array.isArray(welcomeEmailHistoryData)
    ? welcomeEmailHistoryData
    : (welcomeEmailHistoryData as any)?.logs ?? [];
  const welcomeHistoryTotal = Array.isArray(welcomeEmailHistoryData)
    ? welcomeEmailHistoryData.length
    : (welcomeEmailHistoryData as any)?.total ?? 0;

  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (welcomeStatus?.cooldownRemaining && welcomeStatus.cooldownRemaining > 0) {
      setCooldownSeconds(welcomeStatus.cooldownRemaining);
    }
  }, [welcomeStatus]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const formatCooldown = useCallback((seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }, []);


  const resendWelcomeMutation = useMutation({
    mutationFn: async (profileId: number) => {
      const res = await apiRequest("POST", `/api/merchant-profiles/${profileId}/send-welcome`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Welcome email sent", description: "The merchant was sent the portal welcome email again." });
      setCooldownSeconds(300);
      refetchWelcomeStatus();
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-profiles", merchantProfile?.id, "welcome-email-history"] });
    },
    onError: (err: any) => {
      const msg: string = err.message || "";
      if (msg.startsWith("429:")) {
        try {
          const body = JSON.parse(msg.slice(4).trim());
          if (body.retryAfter) {
            setCooldownSeconds(body.retryAfter);
            toast({ title: "Sent recently", description: "Wait for the timer to finish before sending it again.", variant: "destructive" });
            return;
          }
        } catch { /* fall through */ }
      }
      if (msg.includes("wait") || msg.includes("minute")) {
        toast({ title: "Sent recently", description: "Wait a few minutes before sending it again.", variant: "destructive" });
        refetchWelcomeStatus();
      } else {
        toast({ title: "The email was not sent", description: plainError(err), variant: "destructive" });
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: Partial<MerchantApplication>) => {
      // Stale-edit guard: the server applies this only at the version this view loaded.
      const res = await apiRequest("PATCH", `/api/merchant-applications/${application.id}`, {
        ...updates,
        expectedStateVersion: (application as any).stateVersion ?? 0,
      });
      return (await res.json()) as MerchantApplication;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-applications"] });
      onUpdated(updated);
    },
  });

  const askedFor = useRef("");
  const askMutation = useMutation({
    mutationFn: (text: string) => apiRequest("POST", `/api/underwriting/deals/${application.dealId}/conditions`, { conditionType: "More information", description: text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [`/api/underwriting/deals/${application.dealId}/conditions`] }),
  });

  const esignMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/merchant-applications/${application.id}/send-esign`, {}),
    onSuccess: () => {
      // The request is queued; the provider send happens in the background and may fail or be held.
      toast({ title: "Signature request waiting to send", description: "The line under the button changes when it has been sent." });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-applications", application.id, "esign-status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-applications"] });
    },
    onError: (err: any) => {
      toast({ title: "The signature request was not saved", description: plainError(err), variant: "destructive" });
    },
  });

  const esignRefreshMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/merchant-applications/${application.id}/esign-status/refresh`, {
        method: "POST", credentials: "include",
        headers: { "X-CSRF-Token": getCsrfToken() ?? "" },
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, body };
    },
    onSuccess: ({ ok, body }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-applications", application.id, "esign-status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-applications"] });
      if (!ok) {
        toast({ title: "Signing status could not be checked", description: "The signing service could not be reached. Nothing here was changed.", variant: "destructive" });
      } else if (body.reason === "no_provider_document") {
        toast({ title: "Nothing to refresh", description: "No signature request has been sent for this application yet." });
      } else if (body.status === "signed") {
        toast({ title: "Signed", description: "The signing service says the document is signed." });
      } else {
        toast({ title: "Not signed yet", description: "The signing service says the document is still waiting for a signature." });
      }
    },
    onError: () => toast({ title: "Signing status could not be checked", description: "Try again in a moment.", variant: "destructive" }),
  });

  const esignInFlight = !!esignStatus && ["queued", "sending", "sent"].includes(esignStatus.sendState);
  const esignSigned = esignStatus?.status === "signed";
  const esignStateLabel = esignStatusUnavailable
    ? "Signature status could not be loaded"
    : !esignStatus ? "Loading signature status…"
    : esignSigned ? "Signed"
    : esignStatus.sendState === "queued" ? "Waiting to send"
    : esignStatus.sendState === "sending" ? "Sending, not confirmed yet"
    : esignStatus.sendState === "sent" ? "Sent, waiting for signature"
    : esignStatus.sendState === "failed" ? "The last request was not sent"
    : "Not asked yet";

  const handleStartReview = async () => {
    try {
      await updateMutation.mutateAsync({ status: "under_review" });
      toast({ title: "Review started", description: "The application is now under review." });
    } catch {
      toast({ title: "The review was not started", description: "Someone may have changed this application. Reload and try again.", variant: "destructive" });
    }
  };

  const handleApprove = async () => {
    try {
      await updateMutation.mutateAsync({ status: "approved" });
      toast({ title: "Merchant approved", description: "The application can now go to the processor. An approval email to the merchant is waiting to send." });
      onClose();
    } catch {
      toast({ title: "The application was not approved", description: "Someone may have changed it. Reload and try again.", variant: "destructive" });
    }
  };

  const handleDecline = async () => {
    if (declineReason.trim().length < 3) return;
    try {
      await updateMutation.mutateAsync({
        status: "declined",
        declineReason: declineReason.trim(),
      });
      toast({ title: "Merchant declined", description: "A decline email to the merchant is waiting to send." });
      setShowDecline(false);
      setDeclineReason("");
      onClose();
    } catch {
      toast({ title: "The application was not declined", description: "Someone may have changed it. Reload and try again.", variant: "destructive" });
    }
  };

  const handleRequestInfo = async () => {
    if (askMutation.isPending) return;
    const trimmed = requestInfoNote.trim();
    if (!trimmed) {
      toast({ title: "Write a note first", description: "Say what is missing.", variant: "destructive" });
      return;
    }
    try {
      // The request goes on the merchant's own list first, so the history never says it was asked when it was not.
      if (application.dealId && askedFor.current !== trimmed) {
        await askMutation.mutateAsync(trimmed);
        askedFor.current = trimmed;
      }
    } catch (error) {
      toast({ title: "The request was not saved", description: plainError(error), variant: "destructive" });
      return;
    }
    try {
      await updateMutation.mutateAsync({
        ...(canStartReview ? { status: "under_review" as const } : {}),
        underwritingStatus: "documents_needed",
        underwritingNotes: trimmed,
      });
      askedFor.current = "";
      toast({ title: "Request saved", description: application.dealId ? "The merchant sees it in the next reminder email." : "This application has no deal, so contact the merchant yourself. The request is in the notes below." });
      setRequestInfoNote("");
      setShowRequestInfo(false);
    } catch {
      toast({ title: application.dealId ? "The request was added, but the note was not saved" : "The note was not saved", description: "Someone may have changed this application. Reload and try again.", variant: "destructive" });
    }
  };

  const handleSaveEditFields = async () => {
    const badEmail = [["owner email", editFields.ownerEmail], ["business email", editFields.businessEmail]].find(([, v]) => v.trim() && !/^\S+@\S+\.\S+$/.test(v.trim()));
    if (badEmail) {
      toast({ title: `Check the ${badEmail[0]}`, description: "It should look like name@business.com.", variant: "destructive" });
      return;
    }
    try {
      // Send null for cleared optional fields so storage persists the clear.
      const payload: Record<string, unknown> = {
        legalBusinessName: editFields.legalBusinessName.trim() || null,
        ownerFirstName: editFields.ownerFirstName.trim() || null,
        ownerLastName: editFields.ownerLastName.trim() || null,
        ownerEmail: editFields.ownerEmail.trim() || null,
        businessEmail: editFields.businessEmail.trim() || null,
        dba: editFields.dba.trim() || null,
      };
      // Only send a status when it actually changes (and only legal moves are offered).
      if (editFields.status && editFields.status !== application.status) payload.status = editFields.status;
      await updateMutation.mutateAsync(payload as Partial<MerchantApplication>);
      toast({ title: "Changes saved" });
      setIsEditMode(false);
    } catch {
      toast({ title: "The changes were not saved", description: "Someone may have changed this application. Reload and try again.", variant: "destructive" });
    }
  };

  const businessName = application.legalBusinessName || (application as any).dba || "Business name not recorded";
  const contactName = [application.ownerFirstName, application.ownerLastName].filter(Boolean).join(" ") || "—";
  const contactEmail = application.ownerEmail || application.businessEmail || "—";

  // Operator actions come from the shared transition graph; terminal applications are read-only.
  const currentStatus = String(application.status ?? "");
  const isTerminal = TERMINAL_APPLICATION_STATUSES.has(currentStatus);
  const canStartReview = canTransition(currentStatus, "under_review");
  const canDecide = canTransition(currentStatus, "approved");
  const canDeclineNow = canTransition(currentStatus, "declined");
  const canRequestInfo = canStartReview || currentStatus === "under_review";
  // Approving and declining happen in Underwriting, never by changing a status here.
  const statusOptions = [currentStatus, ...Array.from(STATUS_TRANSITIONS[currentStatus] ?? [])].filter((s) => s === currentStatus || !["approved", "declined"].includes(s));

  return (
    <CrmPage className="space-y-5" data-testid="application-detail-view">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Button variant="ghost" size="sm" onClick={onClose} className="mb-2 -ml-2" data-testid="button-back-to-list">
            <ChevronLeft className="w-4 h-4 mr-1" />
            {deciding ? "Back to Underwriting" : "Back to applications"}
          </Button>
          <h2 className="text-xl font-bold text-foreground" data-testid="text-app-business-name">{businessName}</h2>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <Badge variant={getStatusVariant(application.status)} data-testid="badge-app-status">
              {getStatusLabel(application.status)}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {application.submittedAt
                ? `Submitted ${formatDate(application.submittedAt)}`
                : `Draft started ${formatDate(application.createdAt)} and not submitted`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isTerminal && (
            <>
              {deciding && <>
              {canStartReview && (
                <Button
                  size="sm"
                  onClick={handleStartReview}
                  disabled={updateMutation.isPending}
                  data-testid="button-start-review"
                >
                  Start review
                </Button>
              )}
              {canRequestInfo && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowRequestInfo(!showRequestInfo)}
                data-testid="button-request-info"
              >
                <MessageSquarePlus className="w-4 h-4 mr-2" />
                Ask for more information
              </Button>
              )}
              </>}
              {!deciding && (
              <div className="flex flex-col items-start gap-1">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => esignMutation.mutate()}
                    disabled={esignMutation.isPending || esignInFlight || esignSigned || !esignStatus || application.status === "draft"}
                    title={application.status === "draft" ? "The merchant must submit the application first." : undefined}
                    data-testid="button-send-esign"
                  >
                    {esignMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <SendHorizonal className="w-4 h-4 mr-2" />
                    )}
                    {esignStatus?.sendState === "failed" ? "Ask for signature again" : "Ask for signature"}
                  </Button>
                  {esignStatus?.providerDocumentRecorded && !esignSigned && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => esignRefreshMutation.mutate()}
                      disabled={esignRefreshMutation.isPending}
                      data-testid="button-refresh-esign"
                    >
                      {esignRefreshMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Check signature"}
                    </Button>
                  )}
                </div>
                <span className="text-xs text-muted-foreground" data-testid="text-esign-state">
                  {esignStateLabel}
                </span>
              </div>
              )}
              {deciding && <>
              {canDeclineNow && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setShowDecline(!showDecline)}
                disabled={updateMutation.isPending}
                data-testid="button-decline-application"
              >
                <XCircle className="w-4 h-4 mr-2" />
                Decline
              </Button>
              )}
              {canDecide && (
              <Button
                size="sm"
                onClick={() => setShowApprove(true)}
                disabled={updateMutation.isPending}
                data-testid="button-approve-application"
              >
                {updateMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                )}
                Approve
              </Button>
              )}
              </>}
            </>
          )}
          {!deciding && <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditFieldsApp({
                legalBusinessName: application.legalBusinessName || "",
                dba: (application as any).dba || "",
                ownerFirstName: application.ownerFirstName || "",
                ownerLastName: application.ownerLastName || "",
                ownerEmail: application.ownerEmail || "",
                businessEmail: application.businessEmail || "",
                status: application.status || "submitted",
              });
              setIsEditMode(!isEditMode);
            }}
            data-testid="button-edit-application"
          >
            {isEditMode ? <><X className="w-4 h-4 mr-2" />Cancel edit</> : <><Pencil className="w-4 h-4 mr-2" />Edit details</>}
          </Button>}
          {!deciding && application.status === "approved" && merchantProfile?.accountStatus === "active" && (
            <div className="flex flex-col items-start gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => resendWelcomeMutation.mutate(merchantProfile.id)}
                disabled={resendWelcomeMutation.isPending || cooldownSeconds > 0}
                data-testid="button-resend-welcome-email"
              >
                {resendWelcomeMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <MailCheck className="w-4 h-4 mr-2" />
                )}
                {cooldownSeconds > 0
                  ? `Wait ${formatCooldown(cooldownSeconds)}`
                  : "Send welcome email again"}
              </Button>
              {welcomeStatus?.lastSentAt && (
                <span className="text-xs text-muted-foreground" data-testid="text-last-welcome-sent">
                  Last sent: {formatDateTime(welcomeStatus.lastSentAt)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={showApprove} onOpenChange={setShowApprove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve this merchant?</AlertDialogTitle>
            <AlertDialogDescription>Liberty approves {businessName}. The application can then go to the processor, and an approval email to the merchant is prepared. This cannot be undone here.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleApprove} data-testid="button-confirm-approve">Approve merchant</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Inline Field Edit Form ─────────────────────────────────────────── */}
      {isEditMode && (
        <Card data-testid="card-edit-application-fields">
          <CardContent className="p-4 space-y-4">
            <p className="text-sm font-semibold text-foreground">Edit details</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-legal-name">Legal business name</Label>
                <Input
                  id="edit-legal-name"
                  value={editFields.legalBusinessName}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, legalBusinessName: e.target.value }))}
                  placeholder="Legal business name"
                  data-testid="input-edit-app-legal-name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-dba">Trade name (DBA)</Label>
                <Input
                  id="edit-dba"
                  value={editFields.dba}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, dba: e.target.value }))}
                  placeholder="Name customers see"
                  data-testid="input-edit-app-dba"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-first">Owner first name</Label>
                <Input
                  id="edit-owner-first"
                  value={editFields.ownerFirstName}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, ownerFirstName: e.target.value }))}
                  placeholder="First name"
                  data-testid="input-edit-app-owner-first"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-last">Owner last name</Label>
                <Input
                  id="edit-owner-last"
                  value={editFields.ownerLastName}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, ownerLastName: e.target.value }))}
                  placeholder="Last name"
                  data-testid="input-edit-app-owner-last"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-owner-email">Owner email</Label>
                <Input
                  id="edit-owner-email"
                  type="email"
                  value={editFields.ownerEmail}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, ownerEmail: e.target.value }))}
                  placeholder="owner@example.com"
                  data-testid="input-edit-app-owner-email"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-business-email">Business email</Label>
                <Input
                  id="edit-business-email"
                  type="email"
                  value={editFields.businessEmail}
                  onChange={(e) => setEditFieldsApp((p) => ({ ...p, businessEmail: e.target.value }))}
                  placeholder="info@business.com"
                  data-testid="input-edit-app-business-email"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-app-status">Status</Label>
                <UISelect
                  value={editFields.status}
                  onValueChange={(v) => setEditFieldsApp((p) => ({ ...p, status: v }))}
                >
                  <UISelectTrigger id="edit-app-status" data-testid="select-edit-app-status">
                    <UISelectValue />
                  </UISelectTrigger>
                  <UISelectContent>
                    {statusOptions.map((s) => (
                      <UISelectItem key={s} value={s}>{getStatusLabel(s)}</UISelectItem>
                    ))}
                  </UISelectContent>
                </UISelect>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                size="sm"
                onClick={handleSaveEditFields}
                disabled={updateMutation.isPending}
                data-testid="button-save-edit-app-fields"
              >
                {updateMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</>
                ) : (
                  <><Save className="w-4 h-4 mr-2" />Save changes</>
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsEditMode(false)}
                data-testid="button-cancel-edit-app-fields"
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {showDecline && (
        <Card data-testid="card-decline-reason">
          <CardContent className="p-4 space-y-3">
            <Label htmlFor="decline-reason">Reason. The merchant sees it in the decline email.</Label>
            <Textarea
              id="decline-reason"
              placeholder="For example, we could not verify the business documents"
              autoFocus
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              data-testid="input-decline-reason"
              rows={3}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={handleDecline}
                disabled={updateMutation.isPending || declineReason.trim().length < 3}
                data-testid="button-confirm-decline"
              >
                {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Decline merchant
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowDecline(false)} data-testid="button-cancel-decline">
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {showRequestInfo && (
        <Card data-testid="card-request-info">
          <CardContent className="p-4 space-y-3">
            <Label htmlFor="request-info-note">{application.dealId ? "What do you need from the merchant? They see these words." : "What do you need from the merchant? This application has no deal, so this is saved as a note and nothing is sent."}</Label>
            <Textarea
              id="request-info-note"
              placeholder="For example, a voided check"
              autoFocus
              value={requestInfoNote}
              onChange={(e) => setRequestInfoNote(e.target.value)}
              data-testid="input-request-info-note"
              rows={3}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleRequestInfo} disabled={updateMutation.isPending || askMutation.isPending} data-testid="button-submit-request-info">
                {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save request
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowRequestInfo(false)} data-testid="button-cancel-request-info">
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <NextStep application={application} deciding={deciding} />

      <div className="space-y-6">
        {deciding && application.dealId && <StatementCheckSummary dealId={application.dealId} />}
        <DetailSection title="Business" icon={Building2}>
          <DetailField label="Legal name" value={application.legalBusinessName} />
          <DetailField label="DBA" value={application.dba} />
          <DetailField label="EIN" value={application.ein} />
          <DetailField label="Business type" value={application.businessType} />
          <DetailField label="Started" value={application.businessStartDate} />
          <DetailField label="Industry" value={application.vertical} />
        </DetailSection>

        <DetailSection title="Contact" icon={User}>
          <DetailField label="Owner" value={contactName} />
          <DetailField label="Owner email" value={contactEmail} />
          <DetailField label="Owner phone" value={application.ownerPhone && formatPhone(application.ownerPhone)} />
          <DetailField label="Business phone" value={application.businessPhone && formatPhone(application.businessPhone)} />
          <DetailField label="Business email" value={application.businessEmail} />
          <DetailField label="Website" value={application.website} />
        </DetailSection>

        <DetailSection title="Address" icon={MapPin}>
          <DetailField label="Street" value={application.businessAddress} />
          <DetailField label="City" value={application.businessCity} />
          <DetailField label="State" value={application.businessState} />
          <DetailField label="ZIP" value={application.businessZip} />
        </DetailSection>

        <DetailSection title="Processing" icon={CreditCard}>
          <DetailField label="Monthly card volume" value={amount(application.estimatedMonthlyVolume)} />
          <DetailField label="Average sale" value={amount(application.estimatedAvgTicket)} />
          <DetailField label="Highest sale" value={amount(application.highestTicket)} />
          <DetailField label="Current processor" value={application.currentProcessor} />
          <DetailField label="Current rate" value={application.currentRate} />
          <DetailField label="Preferred program" value={application.preferredProgram} />
        </DetailSection>

        <DetailSection title="Banking" icon={Landmark}>
          <DetailField label="Bank" value={application.bankName} />
          <DetailField label="Account type" value={application.bankAccountType} />
        </DetailSection>

        {riskRelationships && riskRelationships.length > 0 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3" data-testid="section-risk-relationships">
            <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Linked to a risky record ({riskRelationships.length})
            </div>
            <div className="space-y-2">
              {riskRelationships.map((rel) => (
                <div key={rel.id} className="rounded-md border border-destructive/20 bg-background px-3 py-2 space-y-0.5" data-testid={`risk-rel-${rel.id}`}>
                  <div className="flex items-center gap-2">
                    <GitFork className="w-3 h-3 text-destructive shrink-0" />
                    <span className="text-xs font-semibold text-foreground capitalize">
                      {rel.relationshipType.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-muted-foreground">{rel.counterpartyName}</span>
                    <Badge variant="destructive" className="text-xs ml-auto">{Math.round(rel.confidence * 100)}% sure</Badge>
                  </div>
                  {rel.riskReason && (
                    <p className="text-xs text-muted-foreground pl-5">{rel.riskReason}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <DetailSection title="Signature and underwriting" icon={ClipboardCheck}>
          <DetailField label="Signature" value={esignStateLabel} />
          <DetailField label="Signed" value={application.esignedAt && formatDate(application.esignedAt)} />
          <DetailField label="Underwriting" value={application.underwritingStatus && plainCode(application.underwritingStatus)} />
          <DetailField label="Latest note" value={application.underwritingNotes} />
          <DetailField label="Approved" value={application.approvedAt && formatDate(application.approvedAt)} />
          <DetailField label="Declined" value={application.declinedAt && formatDate(application.declinedAt)} />
          {application.declineReason && (
            <DetailField label="Decline reason" value={application.declineReason} />
          )}
        </DetailSection>

        <UnderwritingNotesTimeline
          log={(application.underwritingNotesLog as UnderwritingNoteEntry[] | null) ?? []}
          legacyNote={application.underwritingNotes}
        />

        {application.status === "approved" && merchantProfile && (
          <div className="space-y-3" data-testid="section-welcome-email-history">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground border-b pb-1">
              <Mail className="w-4 h-4 text-primary" />
              Welcome emails
            </div>
            {isLoadingWelcomeHistory ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !welcomeEmailHistory || welcomeEmailHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="text-no-welcome-emails">
                No welcome emails have been sent yet.
              </p>
            ) : (
              <div className="space-y-2" data-testid="list-welcome-emails">
                {(welcomeEmailHistory as any[]).map((log: any, idx: number) => {
                  const details = log.details as {
                    contactId?: number;
                    mid?: string | null;
                    method?: string;
                    triggeredBy?: string | null;
                    triggeredByRole?: string | null;
                    recipientEmail?: string | null;
                  } | null;
                  const methodLabel = details?.method === "ghl_workflow" ? "HighLevel workflow"
                    : details?.method === "ghl_direct_email" ? "HighLevel email"
                    : details?.method === "smtp" ? "email"
                    : "a method that was not recorded";
                  return (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2"
                      data-testid={`welcome-email-entry-${idx}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MailCheck className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium" data-testid={`welcome-email-date-${idx}`}>
                            {formatDateTime(log.createdAt)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Sent via {methodLabel}
                            {details?.triggeredBy && (
                              <> by <span className="font-medium">{details.triggeredBy}</span>
                              {details.triggeredByRole && ` (${details.triggeredByRole})`}</>
                            )}
                          </p>
                          {details?.recipientEmail && (
                            <p className="text-xs text-muted-foreground">To: {details.recipientEmail}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {/* #226 — Load More button */}
                {welcomeHistoryTotal > welcomeHistoryOffset + WELCOME_HISTORY_LIMIT && (
                  <button
                    className="w-full text-xs text-primary hover:underline py-1"
                    onClick={() => setWelcomeHistoryOffset(welcomeHistoryOffset + WELCOME_HISTORY_LIMIT)}
                    data-testid="button-load-more-welcome-history"
                  >
                    Load older emails ({welcomeHistoryTotal - welcomeHistoryOffset - WELCOME_HISTORY_LIMIT} more)
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground border-b pb-1">
            <Paperclip className="w-4 h-4 text-primary" />
            Documents
            {!["declined", "withdrawn"].includes(application.status ?? "") && (
              <Button variant="outline" size="sm" className="ml-auto" onClick={() => copyDocumentLink.mutate()} disabled={copyDocumentLink.isPending} data-testid="button-copy-document-link">
                Copy upload link
              </Button>
            )}
          </div>
          {!application.contactId ? (
            <p className="text-sm text-muted-foreground" data-testid="text-documents-no-contact">
              This application is not linked to a contact yet, so no documents can be shown.
            </p>
          ) : documentsLoading ? (
            <p className="text-sm text-muted-foreground" data-testid="text-documents-loading">Loading documents…</p>
          ) : documentsUnavailable ? (
            <div className="flex items-center gap-2 text-sm text-destructive" data-testid="text-documents-unavailable">
              Documents could not be loaded.
              <Button variant="outline" size="sm" onClick={() => refetchDocuments()} data-testid="button-retry-documents">Retry</Button>
            </div>
          ) : documents.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-no-documents">
              No documents you can view are on file for this merchant's contact record.
            </p>
          ) : (
            <div className="space-y-2" data-testid="list-documents">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                  data-testid={`row-document-${doc.id}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" data-testid={`text-doc-name-${doc.id}`}>{doc.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.category || plainCode(doc.type)}, {formatDate(doc.createdAt)}
                      </p>
                    </div>
                  </div>
                  {doc.storageKey && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0"
                      onClick={() => openDocument(doc.id)}
                      aria-label={`Open ${doc.fileName}`}
                      data-testid={`link-doc-download-${doc.id}`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {deciding && application.dealId && !isTerminal && <ConditionsPanel dealId={application.dealId} />}
      </div>
    </CrmPage>
  );
}

/** One sentence on where the application stands, and the one thing to do next. */
function NextStep({ application, deciding }: { application: MerchantApplication; deciding: boolean }) {
  const waiting = application.status === "submitted" || application.status === "under_review";
  const business = application.legalBusinessName || application.dba || "This merchant";
  const text = waiting
    ? deciding
      ? application.status === "submitted"
        ? "Next: start the review, then check the risk, the business details, the documents and any request below."
        : "Next: approve, decline or ask for more information. Nothing goes to the processor until Liberty approves."
      : "Next: Liberty decides in Underwriting. Nothing goes to the processor until then."
    : application.status === "approved" ? `Liberty approved ${business}${application.approvedAt ? ` on ${formatDate(application.approvedAt)}` : ""}. Next: send the application to the processor.`
    : application.status === "declined" ? `Liberty declined ${business}${application.declinedAt ? ` on ${formatDate(application.declinedAt)}` : ""}.${application.declineReason ? ` Reason: ${application.declineReason}` : ""}`
    : application.status === "withdrawn" ? "This application was withdrawn. There is nothing to do."
    : "Next: the merchant finishes and submits the application.";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-4" data-testid="application-next-step">
      <p className="min-w-0 flex-1 basis-64 text-sm">{text}</p>
      <div className="flex flex-wrap gap-2">
        {waiting && !deciding && <Button asChild size="sm" className="min-h-11"><Link href={`/dashboard/underwriting?applicationId=${application.id}`} data-testid="link-open-underwriting">Review in Underwriting</Link></Button>}
        {application.status === "approved" && <Button asChild size="sm" className="min-h-11"><Link href="/dashboard/boarding" data-testid="link-open-boarding">Open Boarding</Link></Button>}
        {deciding
          ? <Button asChild size="sm" variant="outline" className="min-h-11"><Link href={`/dashboard/merchant-applications?applicationId=${application.id}`}>Open the application</Link></Button>
          : <IntakeRecordActions kind="merchants" id={String(application.id)} label="Messages and follow-up" />}
      </div>
    </div>
  );
}
