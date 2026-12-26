import {usePortalTab} from "@/hooks/use-portal-tab";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {PortalConversation,MerchantServiceHome} from "@/components/crm/PortalConversation";
import { PageTitle } from "@/components/ui/page-header";
import { useState } from "react";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { mayDiscard } from "@/lib/discard-changes";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, getCsrfToken } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  User, ClipboardList, FileText, Headphones,
  CheckCircle, Circle, Loader2, Plus, Upload,
  Calendar, Hash, CreditCard, Activity, ArrowRight,
  PlayCircle, BookOpen, ChevronDown, ChevronUp, Shield, Clock, Zap, Star,
  Phone, Mail, AlertCircle, AlertTriangle, FileCheck, CheckCircle2, Gift, Copy, ExternalLink,
  DollarSign,
  FileSearch2, RefreshCw,
} from "lucide-react";
import { Link } from "wouter";
import type { MerchantProfile, OnboardingStep, Ticket, MerchantReferral } from "@shared/schema";
import { trackPhoneCallClick } from "@/lib/analytics";
import type { Document as DocType } from "@shared/schema";
import { HelpCenter } from "@/components/HelpCenter";
import { MERCHANT_PAYMENTS_PATH } from "@shared/merchant-access";

type TabKey = "guide" | "account" | "onboarding" | "documents" | "support" | "referrals" | "financial" | "chargebacks";

const TABS: { key: TabKey; label: string; icon: typeof User }[] = [
  { key: "guide", label: "Getting started", icon: BookOpen },
  { key: "account", label: "My account", icon: User },
  { key: "financial", label: "Payments", icon: CreditCard },
  { key: "onboarding", label: "Onboarding", icon: ClipboardList },
  { key: "documents", label: "Documents", icon: FileText },
  { key: "support", label: "Support", icon: Headphones },
  { key: "referrals", label: "Refer a business", icon: Gift },
  { key: "chargebacks", label: "Chargebacks", icon: AlertTriangle },
];

function getStatusBadgeVariant(status: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "active": return "default";
    case "pending": return "secondary";
    case "under_review": return "outline";
    case "suspended": return "destructive";
    default: return "secondary";
  }
}

function getStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "active": return "Active";
    case "pending": return "Pending review";
    case "under_review": return "Under review";
    case "suspended": return "Suspended";
    default: return "Pending";
  }
}

function getStatusColor(status: string | null | undefined): string {
  switch (status) {
    case "active": return "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800";
    case "under_review": return "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800";
    case "suspended": return "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800";
    default: return "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800";
  }
}

function getStatusTextColor(status: string | null | undefined): string {
  switch (status) {
    case "active": return "text-emerald-700 dark:text-emerald-300";
    case "under_review": return "text-blue-700 dark:text-blue-300";
    case "suspended": return "text-red-700 dark:text-red-300";
    default: return "text-amber-700 dark:text-amber-300";
  }
}

const formatDate = (date: string | Date | null | undefined) => formatBusinessDate(date);
// Chargeback dates are whole days stored at midnight UTC, so they are shown without a time zone shift.
const wholeDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (date: string | null | undefined) => date ? wholeDay.format(new Date(date)) : "Not recorded";
const todayInMiami = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const asNumber = (value: string | null | undefined) => { const n = Number(String(value ?? "").replace(/[$,\s]/g, "")); return value && Number.isFinite(n) ? n : null; };

function AccountStatusBanner({ profile, isLoading }: { profile: MerchantProfile | null | undefined; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="sticky top-14 z-20 rounded-lg border p-3 mb-2">
        <Skeleton className="h-5 w-48" />
      </div>
    );
  }

  const status = profile?.accountStatus || "pending";
  const colorClass = getStatusColor(status);
  const textColorClass = getStatusTextColor(status);

  return (
    <div
      className={`md:sticky md:top-14 z-20 rounded-lg border px-4 pt-3 pb-0 md:py-3 flex flex-wrap items-center gap-x-3 gap-y-0 ${colorClass}`}
      data-testid="account-status-banner"
    >
      <div className="flex items-center flex-wrap gap-2 flex-auto min-w-0">
        <Badge variant={getStatusBadgeVariant(status)} className="shrink-0" data-testid="banner-status-badge">
          {getStatusLabel(status)}
        </Badge>
        {profile?.merchantMid && (
          <span className="num text-sm text-muted-foreground" data-testid="banner-mid">
            Merchant ID {profile.merchantMid}
          </span>
        )}
        {!profile?.merchantMid && (
          <span className={`text-xs ${textColorClass}`} data-testid="banner-mid-pending">
            {status === "pending" ? "Your merchant ID is assigned after approval" : status === "under_review" ? "Application under review" : ""}
          </span>
        )}
      </div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground shrink-0">
        <a href="tel:7863759726" className="flex min-h-11 items-center gap-1 text-sm hover:text-foreground md:min-h-0 md:text-xs" data-testid="banner-rep-phone"
          onClick={() => trackPhoneCallClick({ sourcePage: "/dashboard/merchant-portal" })}>
          <Phone className="w-3 h-3" />
          786-375-9726
        </a>
        <a href="mailto:support@libertybancard.com" className="hidden items-center gap-1 hover:text-foreground sm:flex" data-testid="banner-rep-email">
          <Mail className="w-3 h-3" />
          support@libertybancard.com
        </a>
      </div>
    </div>
  );
}

function AdminMidEditor({ profile }: { profile: MerchantProfile }) {
  const { toast } = useToast();
  const [value, setValue] = useState(profile.merchantMid || "");
  const [editing, setEditing] = useState(false);

  const mutation = useMutation({
    mutationFn: async (mid: string) => {
      const res = await apiRequest("PATCH", `/api/merchant-profiles/${profile.id}`, { merchantMid: mid });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-profile"] });
      toast({ title: "Merchant ID saved" });
      setEditing(false);
    },
    onError: (err: any) => {
      toast({ title: "Merchant ID was not saved", description: plainError(err), variant: "destructive" });
    },
  });

  if (!editing) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => { setValue(profile.merchantMid || ""); setEditing(true); }}
        data-testid="button-admin-edit-mid"
      >
        Edit merchant ID
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2 mt-1">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Merchant ID" aria-label="Merchant ID"
        className="font-mono h-8 text-sm w-48"
        data-testid="input-admin-mid"
      />
      <Button
        size="sm"
        onClick={() => mutation.mutate(value.trim())}
        disabled={mutation.isPending}
        data-testid="button-save-admin-mid"
      >
        {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setEditing(false)} data-testid="button-cancel-admin-mid">
        Cancel
      </Button>
    </div>
  );
}

/** The step that reads statements automatically did not start. A rate review is already saved at this point; a plain upload is not. */
const READER_NOT_STARTED = "STATEMENT_COMMAND_QUEUE_UNAVAILABLE";
const SAVED_BUT_NOT_READ_TEXT = "We have your file. Our automatic check is not running right now, so the review may take longer.";

type RateReviewStatus = {
  reviews: Array<{
    id: number;
    status: string | null;
    requestNotes: string | null;
    createdAt: string | null;
    resolvedAt: string | null;
    resolution: string | null;
    document?: { id: number; fileName: string } | null;
  }>;
  eligible: boolean;
};

const RATE_REVIEW_STATUS_LABELS: Record<string, string> = {
  requested: "Submitted", analysis_pending: "Statement being read", analysis_complete: "With your representative",
  rep_viewed: "With your representative", proposal_sent: "Proposal prepared", resolved: "Finished",
};

function RateReviewCard({ profile }: { profile: MerchantProfile }) {
  const { toast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  // Idempotency key: generated once per logical submission, reused on retry, rotated on success.
  const [rateReviewIdempotencyKey, setRateReviewIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const { data, isLoading, refetch } = useQuery<RateReviewStatus>({
    queryKey: ["/api/merchant-portal/rate-review"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/rate-review", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isUploading) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (notes) formData.append("notes", notes);
      const rateReviewHeaders: Record<string, string> = {};
      const csrfRateReview = getCsrfToken();
      if (csrfRateReview) rateReviewHeaders["X-CSRF-Token"] = csrfRateReview;
      rateReviewHeaders["Idempotency-Key"] = rateReviewIdempotencyKey;
      const res = await fetch("/api/merchant-portal/rate-review", {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: rateReviewHeaders,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Upload failed" }));
        // The server keeps the file and the request before this step, so it is not a failed upload.
        if (err.error !== READER_NOT_STARTED) throw new Error(err.message || "Upload failed");
      }
      toast({ title: "Rate review requested", description: res.ok ? "Your representative will review the statement and contact you." : SAVED_BUT_NOT_READ_TEXT });
      setSelectedFile(null);
      setNotes("");
      // Rotate key after success so next submission is a new logical operation
      setRateReviewIdempotencyKey(crypto.randomUUID());
      refetch();
    } catch (err: any) {
      toast({ title: "The request was not sent", description: plainError(err), variant: "destructive" });
      // Keep same key on error so a retry is deduplicated
    } finally {
      setIsUploading(false);
    }
  };

  if (isLoading) return <Skeleton className="h-32 w-full" data-testid="rate-review-loading" />;

  const openReview = data?.reviews?.find(r => r.status !== "resolved");

  if (!data?.eligible && !openReview) {
    const goLive = profile.goLiveDate ? new Date(profile.goLiveDate) : null;
    const daysRemaining = goLive ? Math.max(0, 30 - Math.floor((Date.now() - goLive.getTime()) / 86400000)) : null;
    return (
      <Card data-testid="card-rate-review-ineligible" className="border-dashed">
        <CardContent className="flex items-start gap-3 py-4">
          <FileSearch2 className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium">Rate review</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {profile.accountStatus !== "active"
                ? "Available once your account is active."
                : daysRemaining !== null && daysRemaining > 0
                  ? `Available in ${plural(daysRemaining, "day")}, after 30 days of processing.`
                  : "Request a review of your processing rates."}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (openReview) {
    const statusLabel = RATE_REVIEW_STATUS_LABELS[openReview.status ?? "requested"] ?? "In progress";
    return (
      <Card data-testid="card-rate-review-open">
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <FileSearch2 className="w-4 h-4 text-primary" />
            Rate review in progress
          </CardTitle>
          <Badge variant="secondary" data-testid="badge-rate-review-status">{statusLabel}</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Submitted</p>
              <p className="font-medium" data-testid="text-rate-review-submitted">{openReview.createdAt ? formatDate(openReview.createdAt) : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Statement</p>
              <p className="font-medium truncate" data-testid="text-rate-review-doc">{openReview.document?.fileName || "Uploaded"}</p>
            </div>
          </div>
          {openReview.resolution && (
            <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">Resolution</p>
              <p className="text-sm mt-0.5" data-testid="text-rate-review-resolution">{openReview.resolution}</p>
            </div>
          )}
          {openReview.requestNotes && (
            <p className="text-xs text-muted-foreground">Notes: {openReview.requestNotes}</p>
          )}
          <p className="text-sm text-muted-foreground">Your representative will contact you with the result.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="card-rate-review-form">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <FileSearch2 className="w-4 h-4 text-primary" />
          Request a rate review
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Send a recent statement. Your representative reviews your rates and contacts you. Savings are not guaranteed.</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="rate-review-file">Your current statement <span className="text-red-500">*</span></label>
            <div className="relative">
              <Input
                id="rate-review-file"
                type="file"
                accept=".pdf,.csv,.xls,.xlsx,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  if (file && file.size > 10 * 1024 * 1024) {
                    e.target.value = "";
                    setSelectedFile(null);
                    toast({ title: "This file is too large", description: "Choose a file of 10 MB or less.", variant: "destructive" });
                    return;
                  }
                  setSelectedFile(file);
                }}
                className="cursor-pointer"
                required
                data-testid="input-rate-review-file"
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1">PDF, CSV, Excel or picture, 10 MB or less.</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="rate-review-notes">Notes (optional)</label>
            <Textarea
              id="rate-review-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any specific concerns about your current rates, fees, or pricing?"
              rows={3}
              data-testid="textarea-rate-review-notes"
            />
          </div>
          <Button type="submit" disabled={!selectedFile || isUploading} className="w-full" data-testid="button-submit-rate-review">
            {isUploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting…</> : <><Upload className="w-4 h-4 mr-2" /> Request a review</>}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

// ─── Boarding-status types & helpers ───────────────────────────────────────
type BoardingStatusData = {
  boardingStatus: string | null;
  processorApplicationId: string | null;
  boardingLog: { timestamp: string; event: string; message?: string; moreInfoRequest?: string }[];
  mid: string | null;
  /** REV-05A: masked MID for display; full MID never returned to client */
  midMasked: string | null;
  hasMid: boolean;
  boardingSubmittedAt: string | null;
  boardingApprovedAt: string | null;
};

const BOARDING_STATUS_META: Record<string, { label: string; color: string; textColor: string; description: string }> = {
  not_submitted: {
    label: "Not submitted",
    color: "bg-muted border-muted",
    textColor: "text-muted-foreground",
    description: "Your application has not yet been submitted to the processor.",
  },
  submitted: {
    label: "Submitted",
    color: "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800",
    textColor: "text-blue-700 dark:text-blue-300",
    description: "Your application has been submitted and is queued for review.",
  },
  under_review: {
    label: "Under review",
    color: "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800",
    textColor: "text-amber-700 dark:text-amber-300",
    description: "The processor is reviewing your application.",
  },
  more_info_needed: {
    label: "More information needed",
    color: "bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:border-orange-800",
    textColor: "text-orange-700 dark:text-orange-300",
    description: "The processor needs more information before it can decide.",
  },
  approved: {
    label: "Approved",
    color: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800",
    textColor: "text-emerald-700 dark:text-emerald-300",
    description: "Your application has been approved.",
  },
  declined: {
    label: "Declined",
    color: "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800",
    textColor: "text-red-700 dark:text-red-300",
    description: "Your application was declined. Please contact your representative for next steps.",
  },
};

const BOARDING_STEPS = [
  { key: "not_submitted", label: "Application prepared" },
  { key: "submitted", label: "Sent to processor" },
  { key: "under_review", label: "Under review" },
  { key: "approved", label: "Approved" },
] as const;

const STEP_ORDER = ["not_submitted", "submitted", "under_review", "approved"];

function ApplicationStatusCard({ accountActive }: { accountActive: boolean }) {
  const { data, isLoading, isError } = useQuery<BoardingStatusData>({
    queryKey: ["/api/merchant-portal/boarding-status"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/boarding-status", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch boarding status");
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <Card data-testid="card-boarding-status">
        <CardHeader><CardTitle className="text-base">Application status</CardTitle></CardHeader>
        <CardContent><Skeleton className="h-24 w-full" /></CardContent>
      </Card>
    );
  }

  if (isError) return <Card data-testid="card-boarding-status"><CardContent className="p-4 text-sm" role="alert">Your application status could not be loaded. Reload the page to try again.</CardContent></Card>;
  const status = data?.boardingStatus ?? "not_submitted";
  // An account that is already active needs no "not submitted" card: the application was simply not recorded here.
  if (accountActive && status === "not_submitted") return null;
  const meta = BOARDING_STATUS_META[status] ?? BOARDING_STATUS_META["not_submitted"];
  const currentStepIdx = STEP_ORDER.indexOf(status === "more_info_needed" ? "under_review" : status);
  const isDeclined = status === "declined";

  // Find the most recent more_info_needed log entry
  const moreInfoEntry = status === "more_info_needed"
    ? [...(data?.boardingLog ?? [])].reverse().find(e => e.event === "more_info_needed" || e.moreInfoRequest)
    : null;

  return (
    <Card data-testid="card-boarding-status">
      <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
        <CardTitle className="text-base">Application status</CardTitle>
        <Badge
          className={`border ${meta.color} ${meta.textColor} font-medium`}
          variant="outline"
          data-testid="badge-boarding-status"
        >
          {meta.label}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Status timeline */}
        {!isDeclined && (
          <ol className="flex items-center gap-0 w-full" aria-label="Application progress">
            {BOARDING_STEPS.map((step, idx) => {
              const done = currentStepIdx > idx;
              const active = currentStepIdx === idx;
              return (
                <li key={step.key} className="flex items-center flex-1 last:flex-none" aria-current={active ? "step" : undefined}>
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2
                        ${done ? "bg-primary border-primary text-primary-foreground"
                          : active ? "border-primary bg-background text-foreground"
                          : "bg-muted border-muted-foreground/30 text-muted-foreground"}`}
                      data-testid={`step-${step.key}`}
                    >
                      {done ? <CheckCircle className="h-4 w-4" aria-label="Done" /> : idx + 1}
                    </span>
                    <span className={`text-xs text-center leading-tight max-w-[60px] ${active ? "font-semibold text-foreground" : done ? "text-muted-foreground" : "text-muted-foreground"}`}>
                      {step.label}
                    </span>
                  </div>
                  {idx < BOARDING_STEPS.length - 1 && (
                    <div className={`h-0.5 flex-1 mx-1 ${done ? "bg-primary" : "bg-muted"}`} />
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {/* Human-readable explanation */}
        <p className="text-sm text-muted-foreground" data-testid="text-boarding-description">{meta.description}</p>

        {/* Reference number */}
        {data?.processorApplicationId && (
          <div className="flex items-center gap-2 text-sm" data-testid="text-processor-app-id">
            <Hash className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Reference:</span>
            <span className="font-mono font-medium">{data.processorApplicationId}</span>
          </div>
        )}

        {/* Date submitted */}
        {data?.boardingSubmittedAt && (
          <div className="flex items-center gap-2 text-sm" data-testid="text-boarding-submitted-at">
            <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Submitted:</span>
            <span>{formatDate(data.boardingSubmittedAt)}</span>
          </div>
        )}

        {/* MID (approved) */}
        {status === "approved" && (data?.midMasked || data?.hasMid) && (
          <div className={`rounded-lg p-3 border ${meta.color}`}>
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Your merchant ID has been assigned
            </p>
            <p className="text-sm font-mono font-bold mt-1" data-testid="text-approved-mid">{data.midMasked || data.mid}</p>
            <p className="text-xs text-muted-foreground mt-1">Keep this number for your records.</p>
          </div>
        )}

        {/* More info needed */}
        {status === "more_info_needed" && (
          <div className="rounded-lg p-3 border bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:border-orange-800">
            <p className="text-sm font-semibold text-orange-700 dark:text-orange-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              Your action is needed
            </p>
            {moreInfoEntry?.moreInfoRequest && (
              <p className="text-sm mt-1 text-orange-800 dark:text-orange-200" data-testid="text-more-info-request">
                {moreInfoEntry.moreInfoRequest}
              </p>
            )}
            <p className="text-xs text-muted-foreground mt-2">Please contact your representative or upload the documents under Documents.</p>
          </div>
        )}

        <p className="text-xs text-muted-foreground">Questions? Call 786-375-9726.</p>
      </CardContent>
    </Card>
  );
}

// ─── Chargebacks Tab ────────────────────────────────────────────────────────
type ChargebackRow = {
  id: number;
  transactionDate: string;
  amount: number;
  cardBrand: string;
  reasonCode: string;
  reasonDescription: string | null;
  status: string;
  responseDeadline: string | null;
  respondedAt: string | null;
  outcome: string | null;
  createdAt: string;
};

function getChargebackStatusBadge(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "Won": return "default";
    case "Lost": return "destructive";
    case "Responded": return "secondary";
    case "Under Review": return "outline";
    default: return "secondary";
  }
}

function ChargebacksTab() {
  const { data: chargebacks, isLoading, isError, refetch } = useQuery<ChargebackRow[]>({
    queryKey: ["/api/merchant-portal/chargebacks"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/chargebacks", { credentials: "include" });
      if (!res.ok) throw new Error("Chargebacks unavailable");
      return res.json();
    },
  });

  return (
    <div className="space-y-4" data-testid="chargebacks-tab">
      <div>
        <h2 className="text-lg font-semibold" data-testid="text-chargebacks-title">Chargebacks</h2>
        <p className="text-sm text-muted-foreground">To respond to a case, contact your representative.</p>
      </div>

      {isLoading ? (
        <Card><CardContent className="p-6"><Skeleton className="h-40 w-full" /></CardContent></Card>
      ) : isError || !chargebacks ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">Chargebacks could not be loaded. <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Try again</Button></div>
      ) : chargebacks.length === 0 ? (
        <Card data-testid="card-chargebacks-empty">
          <CardContent className="flex flex-col items-center justify-center py-12 gap-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500" />
            <p className="text-base font-semibold" data-testid="text-chargebacks-empty">No chargebacks recorded</p>
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="card-chargebacks-list">
          <CardContent className="p-0"><ul className="divide-y">
            {chargebacks.map((cb) => {
              const closed = ["Won", "Lost", "Responded"].includes(cb.status);
              const isOverdue = !!cb.responseDeadline && cb.responseDeadline.slice(0, 10) < todayInMiami() && !closed;
              return (
                <li key={cb.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm" data-testid={`row-chargeback-${cb.id}`}>
                  <span className="min-w-0"><span className="font-medium tabular-nums" data-testid={`text-chargeback-amount-${cb.id}`}>{formatMoney(cb.amount, { cents: true })}</span>, {cb.cardBrand}
                    <span className="block text-muted-foreground" data-testid={`text-chargeback-date-${cb.id}`}>Paid {formatDay(cb.transactionDate)}. {cb.reasonDescription || `Reason ${cb.reasonCode}`}</span></span>
                  <span className="sm:text-right"><Badge variant={getChargebackStatusBadge(cb.status)} data-testid={`text-chargeback-status-${cb.id}`}>{cb.status}</Badge>
                    <span className={`block ${isOverdue ? "font-medium text-destructive" : "text-muted-foreground"}`} data-testid={`text-chargeback-deadline-${cb.id}`}>{cb.outcome || (cb.responseDeadline ? `${isOverdue ? "Reply was due" : "Reply by"} ${formatDay(cb.responseDeadline)}` : "No reply date recorded")}</span></span>
                </li>
              );
            })}
          </ul></CardContent>
        </Card>
      )}
    </div>
  );
}

function AccountTab({ profile, isLoading, isAdmin }: { profile: MerchantProfile | null | undefined; isLoading: boolean; isAdmin: boolean }) {
  if (isLoading) {
    return (
      <div className="space-y-4" data-testid="account-loading">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!profile) {
    return (
      <Card data-testid="card-no-profile">
        <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <CreditCard className="w-8 h-8 text-primary" />
          </div>
          <div className="text-center space-y-2">
            <h3 className="text-lg font-semibold" data-testid="text-no-profile-title">Application in progress</h3>
            <p className="text-sm text-muted-foreground max-w-md">
              Your merchant profile hasn't been set up yet. Complete your application to get started with payment processing.
            </p>
          </div>
          <Link href="/apply">
            <Button data-testid="button-start-application">
              <ArrowRight className="w-4 h-4 mr-2" />
              Complete your application
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card data-testid="card-account-status">
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base">Your account</CardTitle>
          <Badge variant={getStatusBadgeVariant(profile.accountStatus)} data-testid="badge-account-status">
            {getStatusLabel(profile.accountStatus)}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Merchant ID</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-mid-number">
                <Hash className="w-4 h-4 text-muted-foreground" />
                {profile.merchantMid || "Not assigned yet"}
              </p>
              {isAdmin && <AdminMidEditor profile={profile} />}
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Pricing program</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-program-type">
                <CreditCard className="w-4 h-4 text-muted-foreground" />
                {profile.programType || "Not recorded"}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Go-live date</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-go-live-date">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                {formatDate(profile.goLiveDate)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Monthly card volume</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-monthly-volume">
                <Activity className="w-4 h-4 text-muted-foreground" />
                {formatMoney(asNumber(profile.currentMonthlyVolume))}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <ApplicationStatusCard accountActive={profile.accountStatus === "active"} />

      <Card data-testid="card-account-rep">
        <CardHeader>
          <CardTitle className="text-base">Your contact at Liberty Bancard</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <User className="w-6 h-6 text-primary" />
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <p className="font-semibold text-foreground" data-testid="text-rep-name">Liberty Bancard support</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a href="tel:7863759726" className="flex min-h-11 items-center gap-2 text-sm hover:text-primary sm:min-h-0" data-testid="link-rep-phone"
                  onClick={() => trackPhoneCallClick({ sourcePage: "/dashboard/merchant-portal" })}>
                  <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                  786-375-9726
                </a>
                <a href="mailto:support@libertybancard.com" className="flex min-h-11 items-center gap-2 text-sm hover:text-primary sm:min-h-0" data-testid="link-rep-email">
                  <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                  support@libertybancard.com
                </a>
              </div>
              <p className="text-xs text-muted-foreground">Monday to Friday, 9am to 6pm Eastern</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {profile.accountStatus === "active" && (
        <Card data-testid="card-processing-history">
          <CardHeader>
            <CardTitle className="text-base">Statements</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Last statement</p>
                <p className="text-sm font-medium text-foreground" data-testid="text-last-statement">
                  {formatDate(profile.lastStatementDate)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Next statement</p>
                <p className="text-sm font-medium text-foreground" data-testid="text-next-statement">
                  {formatDate(profile.nextStatementDate)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <RateReviewCard profile={profile} />
    </div>
  );
}

type PortalChecklistItem = {
  id: number;
  dealId: number;
  itemKey: string;
  status: string | null;
  documentId: number | null;
  notes: string | null;
  updatedAt: string | null;
  createdAt: string | null;
};

const CHECKLIST_ITEM_LABELS: Record<string, string> = {
  voided_check: "Voided check",
  government_id: "Government-issued ID",
  signed_agreement: "Signed merchant agreement",
  bank_letter: "Bank letter",
  business_license: "Business license",
};

const PORTAL_STATUS_MAP: Record<string, { label: string; color: string; description: string }> = {
  not_requested: { label: "Not requested yet", color: "text-muted-foreground", description: "Your rep will request this when needed." },
  requested: { label: "Please upload", color: "text-amber-600 dark:text-amber-400", description: "Upload this under Documents." },
  received: { label: "Received, being reviewed", color: "text-blue-600 dark:text-blue-400", description: "We received your document and are reviewing it." },
  approved: { label: "Approved", color: "text-emerald-600 dark:text-emerald-400", description: "This document has been approved." },
  rejected: { label: "Needs correction", color: "text-red-600 dark:text-red-400", description: "This document needs to be re-uploaded. Check the notes or contact your rep." },
};

type PortalTask = { id: number; title: string; status: string | null; isKycUploadTask?: boolean; dueDate: string | null; completedAt: string | null };

function OnboardingTasksCard({ dealId }: { dealId: number | null | undefined }) {
  const { data: portalTasks, isLoading, isError } = useQuery<PortalTask[]>({
    queryKey: ["/api/merchant-portal/onboarding-tasks", dealId],
    queryFn: async () => {
      if (!dealId) return [];
      const res = await fetch(`/api/merchant-portal/onboarding-tasks?dealId=${dealId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Milestones unavailable");
      return res.json();
    },
    enabled: !!dealId,
  });

  if (isError) return <p role="alert" className="rounded-md border p-4 text-sm">Your milestones could not be loaded. Reload the page to try again.</p>;
  if (!dealId || isLoading) return null;

  if (!portalTasks || portalTasks.length === 0) {
    return (
      <Card data-testid="card-onboarding-tasks-empty">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-primary" />
            Onboarding milestones
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4" data-testid="text-onboarding-tasks-empty">
            Your onboarding milestones will appear here once assigned.
          </p>
        </CardContent>
      </Card>
    );
  }

  const formatDue = (d: string | null) => d ? { label: formatDate(d), overdue: new Date(d) < new Date() } : null;

  return (
    <Card data-testid="card-onboarding-tasks">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-primary" />
          Onboarding milestones
        </CardTitle>
        <p className="text-xs text-muted-foreground">Key steps our team is working through to get your account live.</p>
      </CardHeader>
      <CardContent className="space-y-2">
        {portalTasks.map(task => {
          const due = formatDue(task.dueDate);
          const isDone = task.status === "completed" || task.status === "done";
          return (
            <div key={task.id} className="flex flex-col gap-1 py-1.5 border-b last:border-0" data-testid={`portal-task-${task.id}`}>
              <div className="flex items-center gap-3">
                <div className={`flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center ${isDone ? "bg-emerald-100 border-emerald-500 dark:bg-emerald-900 dark:border-emerald-400" : "border-muted-foreground/30 bg-muted"}`}>
                  {isDone && <CheckCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${isDone ? "line-through text-muted-foreground" : "text-foreground"}`} data-testid={`portal-task-title-${task.id}`}>{task.title}</p>
                </div>
                {due && !isDone && (
                  <span className={`text-xs shrink-0 ${due.overdue ? "text-red-500" : "text-muted-foreground"}`} data-testid={`portal-task-due-${task.id}`}>
                    {due.overdue ? `Was due ${due.label}` : `Due ${due.label}`}
                  </span>
                )}
                {isDone && (
                  <div className="flex flex-col items-end shrink-0 gap-0.5">
                    <Badge variant="secondary" className="text-xs" data-testid={`portal-task-done-${task.id}`}>Done</Badge>
                    {task.completedAt && (
                      <span className="text-xs text-muted-foreground" data-testid={`portal-task-completed-at-${task.id}`}>
                        {formatDate(task.completedAt)}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {/* KYC upload CTA — shown only when server explicitly flags the task as a KYC upload task */}
              {!isDone && task.isKycUploadTask === true && (
                <div className="ml-8">
                  <a
                    href="#documents"
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline"
                    data-testid={`link-kyc-upload-${task.id}`}
                    onClick={e => { e.preventDefault(); window.location.hash = "documents"; }}
                  >
                    <Upload className="w-3 h-3" />
                    Upload the document
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function OnboardingTab({ dealId, profile }: { dealId: number | null | undefined; profile: MerchantProfile | null | undefined }) {
  const { data: steps, isLoading, isError } = useQuery<OnboardingStep[]>({
    queryKey: ["/api/onboarding-steps/deal", dealId],
    queryFn: async () => {
      const res = await fetch(`/api/onboarding-steps/deal/${dealId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Onboarding steps unavailable");
      return res.json();
    },
    enabled: !!dealId,
  });

  const { data: checklistItems, isError: checklistError } = useQuery<PortalChecklistItem[]>({
    queryKey: ["/api/deals", dealId, "onboarding-checklist"],
    queryFn: async () => {
      const res = await fetch(`/api/deals/${dealId}/onboarding-checklist`, { credentials: "include" });
      if (!res.ok) throw new Error("Document checklist unavailable");
      return res.json();
    },
    enabled: !!dealId,
  });

  if (!dealId) {
    return (
      <Card data-testid="card-no-onboarding">
        <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
          <ClipboardList className="w-12 h-12 text-muted-foreground" />
          <div className="text-center space-y-2">
            <h3 className="text-lg font-semibold">No onboarding steps yet</h3>
            <p className="text-sm text-muted-foreground">Onboarding steps will appear here once your application is processed.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="onboarding-loading">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex gap-3 items-center">
            <Skeleton className="h-8 w-8 rounded-full shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const sortedSteps = steps?.sort((a, b) => a.stepOrder - b.stepOrder) || [];
  const completedCount = sortedSteps.filter(s => s.status === "completed").length;
  const currentIndex = sortedSteps.findIndex((s) => s.status !== "completed");
  const progressPct = sortedSteps.length > 0 ? Math.round((completedCount / sortedSteps.length) * 100) : 0;

  const getActionForStep = (step: OnboardingStep): string | null => {
    const name = step.stepName || "";
    if (/\b(voided check|bank|statements?|id|identification|documents?)\b/i.test(name)) return "Upload it under Documents";
    if (/\b(sign|signed|signature|agreement)\b/i.test(name)) return "Check your email";
    if (/\b(terminal|equipment)\b/i.test(name)) return "Our team will contact you";
    return null;
  };

  if (isError) return <p role="alert" className="rounded-md border p-4 text-sm">Your onboarding steps could not be loaded. Reload the page to try again.</p>;
  if (sortedSteps.length === 0) {
    return (
      <Card data-testid="card-no-steps">
        <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
          <ClipboardList className="w-12 h-12 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No onboarding steps are recorded for your account. If you are already processing, there is nothing to do here.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card data-testid="card-onboarding-progress-summary">
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-3 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-foreground">{completedCount} of {sortedSteps.length} steps complete</p>
              <p className="text-xs text-muted-foreground">Account status: {getStatusLabel(profile?.accountStatus)}</p>
            </div>
            <span className="text-lg font-bold text-primary">{progressPct}%</span>
          </div>
          <Progress label="Setup steps done" value={progressPct} className="h-2.5" data-testid="onboarding-progress-bar" />
        </CardContent>
      </Card>

      <Card data-testid="card-onboarding-steps">
        <CardHeader>
          <CardTitle className="text-base">Your onboarding steps</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-0">
            {sortedSteps.map((step, index) => {
              const isCompleted = step.status === "completed";
              const isCurrent = index === currentIndex;
              const isLast = index === sortedSteps.length - 1;
              const actionText = getActionForStep(step);

              return (
                <div key={step.id} className="relative flex gap-3 pb-5" data-testid={`onboarding-step-${step.id}`}>
                  <div className="flex flex-col items-center">
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${
                      isCompleted
                        ? "bg-green-100 border-green-500 dark:bg-green-900 dark:border-green-400"
                        : isCurrent
                          ? "bg-blue-100 border-blue-500 dark:bg-blue-900 dark:border-blue-400"
                          : "bg-muted border-muted-foreground/30"
                    }`}>
                      {isCompleted ? (
                        <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
                      ) : isCurrent ? (
                        <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Circle className="h-4 w-4 text-muted-foreground/50" />
                      )}
                    </div>
                    {!isLast && (
                      <div className={`w-0.5 flex-1 mt-1 ${isCompleted ? "bg-green-400" : "bg-border"}`} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 pt-0.5 pb-1">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <p className={`text-sm font-medium ${isCompleted ? "text-muted-foreground line-through" : isCurrent ? "text-blue-600 dark:text-blue-400" : "text-foreground"}`} data-testid={`text-step-name-${step.id}`}>
                        {step.stepName}
                      </p>
                      <Badge
                        variant={isCompleted ? "secondary" : isCurrent ? "default" : "outline"}
                        className="text-xs shrink-0"
                        data-testid={`badge-step-status-${step.id}`}
                      >
                        {isCompleted ? "Complete" : isCurrent ? "In progress" : "Pending"}
                      </Badge>
                    </div>
                    {isCompleted && step.completedAt && (
                      <p className="text-xs text-muted-foreground mt-0.5" data-testid={`text-step-date-${step.id}`}>
                        Completed {formatDate(step.completedAt)}
                      </p>
                    )}
                    {isCurrent && actionText && (
                      <p className="text-xs text-blue-600 dark:text-blue-400 mt-1 flex items-center gap-1" data-testid={`text-step-action-${step.id}`}>
                        <ArrowRight className="w-3 h-3 shrink-0" />
                        {actionText}
                      </p>
                    )}
                    {!isCompleted && !isCurrent && (
                      <p className="text-xs text-muted-foreground mt-0.5">Waiting for previous steps</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <OnboardingTasksCard dealId={dealId} />

      {checklistError && <p role="alert" className="rounded-md border p-4 text-sm">Your document checklist could not be loaded. Reload the page to try again.</p>}
      {checklistItems && checklistItems.length > 0 && (
        <Card data-testid="card-document-checklist">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-primary" />
              Document status
            </CardTitle>
            <p className="text-xs text-muted-foreground">Track the review status of each required document. Upload files under Documents.</p>
          </CardHeader>
          <CardContent className="space-y-2">
            {checklistItems.map((item) => {
              const statusInfo = PORTAL_STATUS_MAP[item.status || "not_requested"] ?? PORTAL_STATUS_MAP.not_requested;
              const label = CHECKLIST_ITEM_LABELS[item.itemKey] ?? "Document";
              const needsAction = item.status === "requested" || item.status === "rejected";
              return (
                <div
                  key={item.id}
                  className={`flex items-start gap-3 rounded-lg border p-3 ${needsAction ? "border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700" : "border-border bg-muted/30"}`}
                  data-testid={`checklist-item-${item.itemKey}`}
                >
                  <div className="mt-0.5">
                    {item.status === "approved" ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : item.status === "rejected" ? (
                      <AlertTriangle className="w-4 h-4 text-red-500" />
                    ) : item.status === "received" ? (
                      <FileText className="w-4 h-4 text-blue-500" />
                    ) : item.status === "requested" ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    ) : (
                      <Circle className="w-4 h-4 text-muted-foreground/40" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium" data-testid={`text-checklist-label-${item.itemKey}`}>{label}</p>
                    <p className={`text-xs mt-0.5 ${statusInfo.color}`} data-testid={`text-checklist-status-${item.itemKey}`}>{statusInfo.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{statusInfo.description}</p>
                    {item.notes && (
                      <p className="text-xs mt-1 italic text-muted-foreground border-l-2 border-border pl-2" data-testid={`text-checklist-notes-${item.itemKey}`}>{item.notes}</p>
                    )}
                  </div>
                  {needsAction && (
                    <Badge variant="outline" className="text-xs text-amber-600 border-amber-400 shrink-0" data-testid={`badge-action-needed-${item.itemKey}`}>
                      Action needed
                    </Badge>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const MAX_FILE_SIZE_MB = 20;
const ACCEPTED_TYPES = ".pdf, .png, .jpg, .jpeg, .csv";

const MERCHANT_DOC_CATEGORIES = [
  "Statement",
  "Voided Check",
  "Photo ID",
  "Bank Statement",
  "EIN Letter",
  "Signed Proposal",
  "KYC",
  "Other",
] as const;

// The stored category names stay as they are; only the wording on screen changes.
const MERCHANT_DOC_LABELS: Record<string, string> = {
  Statement: "Processing statement", "Voided Check": "Voided check", "Bank Statement": "Bank statement",
  "EIN Letter": "Tax ID (EIN) letter", "Signed Proposal": "Signed proposal", KYC: "Other identity document",
};

function DocumentsTab({ contactId }: { contactId: number | null | undefined }) {
  const { toast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState<string>("Statement");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  // Idempotency key: generated once per logical upload, reused on retry, rotated on success.
  const [uploadIdempotencyKey, setUploadIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const { data: documents = [], isLoading, isError:documentsError, refetch:retryDocuments } = useCrmQuery<DocType[]>({
    queryKey: ["/api/merchant-documents/contact", contactId],
    queryFn: async () => {
      if (!contactId) return [];
      const res = await fetch(`/api/merchant-documents/contact/${contactId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Documents unavailable");
      return res.json();
    },
    enabled: !!contactId,
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFileError(null);
    if (file) {
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        setFileError(`This file is too large. Choose one of ${MAX_FILE_SIZE_MB} MB or less.`);
        setSelectedFile(null);
        e.target.value = "";
        return;
      }
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (!["pdf", "png", "jpg", "jpeg", "csv"].includes(ext || "")) {
        setFileError("This kind of file cannot be used. Choose a PDF, PNG, JPG or CSV.");
        setSelectedFile(null);
        e.target.value = "";
        return;
      }
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    setUploadProgress(10);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("category", uploadCategory);
      setUploadProgress(30);
      const uploadHeaders: Record<string, string> = {};
      const csrfVal = getCsrfToken();
      if (csrfVal) uploadHeaders["X-CSRF-Token"] = csrfVal;
      uploadHeaders["Idempotency-Key"] = uploadIdempotencyKey;
      const res = await fetch("/api/merchant-portal/upload-statement", {
        method: "POST",
        credentials: "include",
        body: formData,
        headers: uploadHeaders,
      });
      setUploadProgress(80);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // The server refused this attempt for good: the next try needs a new key, or it would be answered as already in progress.
        if (err.error === READER_NOT_STARTED || err.error === "IDEMPOTENCY_KEY_RECOVERABLE_FAILED") {
          setUploadIdempotencyKey(crypto.randomUUID());
          throw new Error("Document uploads are not working right now. Try again later or email the file to support@libertybancard.com.");
        }
        throw new Error(err.message || "");
      }
      setUploadProgress(100);
      toast({ title: "Document uploaded", description: `${selectedFile.name} is with our team.` });
      setSelectedFile(null);
      setUploadProgress(0);
      const fileInput = document.querySelector('[data-testid="input-upload-file"]') as HTMLInputElement;
      if (fileInput) fileInput.value = "";
      // Rotate key after success so next upload is a new logical operation
      setUploadIdempotencyKey(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents/contact", contactId] });
    } catch (err: any) {
      setUploadProgress(0);
      toast({ title: "The document was not uploaded", description: plainError(err), variant: "destructive" });
      // Keep same key on error so a retry is deduplicated
    } finally {
      setUploading(false);
    }
  };

  if(documentsError)return <p role="alert" className="text-sm">Your documents could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={()=>retryDocuments()}>Try again</Button></p>;
  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="documents-loading">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card data-testid="card-upload-section">
        <CardHeader>
          <CardTitle className="text-base">Upload a document</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 sm:max-w-md">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="upload-category">What is it?</Label>
              <Select value={uploadCategory} onValueChange={setUploadCategory} disabled={uploading}>
                <SelectTrigger id="upload-category" className="w-full" data-testid="select-upload-category">
                  <SelectValue placeholder="Choose a type" />
                </SelectTrigger>
                <SelectContent>
                  {MERCHANT_DOC_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat} data-testid={`option-category-${cat.replace(/\s+/g, "-").toLowerCase()}`}>{MERCHANT_DOC_LABELS[cat] ?? cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Label htmlFor="upload-file">File</Label>
              <Input
                id="upload-file"
                aria-describedby="upload-file-help"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.csv"
                onChange={handleFileChange}
                disabled={uploading}
                data-testid="input-upload-file"
                className="cursor-pointer"
              />
              <p id="upload-file-help" className="text-xs text-muted-foreground">
                <span data-testid="text-accepted-types">PDF, PNG, JPG or CSV</span>, <span data-testid="text-max-size">{MAX_FILE_SIZE_MB} MB or less</span>
              </p>
              {fileError && (
                <p role="alert" className="text-sm text-destructive flex items-center gap-1" data-testid="text-file-error">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {fileError}
                </p>
              )}
            </div>
            <Button
              onClick={handleUpload}
              disabled={!selectedFile || uploading || !!fileError}
              data-testid="button-upload-statement"
              className="sm:self-start"
            >
              {uploading ? (
                <><Loader2 className="w-4 h-4 animate-spin mr-2" />Uploading…</>
              ) : (
                <><Upload className="w-4 h-4 mr-2" />Upload document</>
              )}
            </Button>
          </div>
          {uploading && (
            <div className="space-y-1" data-testid="upload-progress-container">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading {selectedFile?.name}...</span>
                <span>{uploadProgress}%</span>
              </div>
              <Progress label="Upload progress" value={uploadProgress} className="h-1.5" data-testid="upload-progress-bar" />
            </div>
          )}
        </CardContent>
      </Card>
      <Card data-testid="card-documents-list">
        <CardHeader>
          <CardTitle className="text-base">Your documents</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {documents.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground" data-testid="text-no-documents">No documents yet. Files you upload appear here.</p> : (
            <ul className="divide-y border-t">{documents.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm" data-testid={`row-document-${doc.id}`}>
                <span className="min-w-0"><span className="block truncate font-medium" title={doc.fileName} data-testid={`text-doc-name-${doc.id}`}>{doc.fileName}</span>
                  <span className="block text-muted-foreground" data-testid={`text-doc-date-${doc.id}`}>{DOCUMENT_TYPE_LABELS[doc.type ?? ""] ?? MERCHANT_DOC_LABELS[doc.category ?? ""] ?? doc.category ?? "Document"}, {formatDate(doc.createdAt)}</span></span>
                <Button
                  variant="outline"
                  className="min-h-11 shrink-0"
                  aria-label={`Open ${doc.fileName}`}
                  onClick={async () => {
                    try {
                      const res = await fetch(`/api/merchant-documents/${doc.id}/access-token`, { credentials: "include" });
                      if (!res.ok) throw new Error("Could not get download link");
                      const { url } = await res.json();
                      window.open(url, "_blank", "noopener,noreferrer");
                    } catch {
                      toast({ title: "The document could not be opened", description: "Reload the page and try again.", variant: "destructive" });
                    }
                  }}
                  data-testid={`button-download-doc-${doc.id}`}
                >Open</Button>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = { statement: "Statement", voided_check: "Voided check", photo_id: "Photo ID", bank_statement: "Bank statement", kyc: "Identity document" };

type StepMeta = { action: string; href?: string; hrefLabel?: string; tabTarget?: string };

function getStepMeta(step: OnboardingStep): StepMeta {
  const name = step.stepName?.toLowerCase() || "";
  if (name.includes("voided check") || name.includes("bank")) {
    return { action: "Upload a voided check or bank letter to verify your deposit account.", hrefLabel: "Go to Documents", href: "#documents", tabTarget: "documents" };
  }
  if (name.includes("statement")) {
    return { action: "Upload your most recent processing statement so we can complete your analysis.", hrefLabel: "Go to Documents", href: "#documents", tabTarget: "documents" };
  }
  if (/\b(id|identification)\b/.test(name)) {
    return { action: "Upload a government-issued photo ID for the primary business owner.", hrefLabel: "Go to Documents", href: "#documents", tabTarget: "documents" };
  }
  if (/\b(documents?|paperwork)\b/.test(name)) {
    return { action: "Upload the documents we asked for. The Onboarding section lists each one.", hrefLabel: "Go to Documents", href: "#documents", tabTarget: "documents" };
  }
  if (/\b(sign|signed|signature|agreement|mpa)\b/.test(name)) {
    return { action: "Check your email for the Merchant Processing Agreement and complete the e-signature." };
  }
  if (name.includes("terminal") || name.includes("equipment")) {
    return { action: "Our team will contact you to confirm your terminal or gateway setup." };
  }
  if (name.includes("review") || name.includes("underwriting") || name.includes("approval")) {
    return { action: "Our underwriting team will review your application. No action needed from you." };
  }
  if (name.includes("go-live") || name.includes("go live") || name.includes("activate")) {
    return { action: "Our team will confirm your go-live date." };
  }
  return { action: "Our team is working on this step and will update you shortly." };
}

function GettingStartedTab({ dealId, profile, onTabChange }: { dealId: number | null | undefined; profile: MerchantProfile | null | undefined; onTabChange?: (tab: string) => void }) {
  const [expandedSection, setExpandedSection] = useState<number | null>(null);

  const { data: steps, isLoading: stepsLoading } = useQuery<OnboardingStep[]>({
    queryKey: ["/api/onboarding-steps/deal", dealId],
    queryFn: async () => {
      const res = await fetch(`/api/onboarding-steps/deal/${dealId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Onboarding steps unavailable");
      return res.json();
    },
    enabled: !!dealId,
  });

  const sortedSteps = steps?.sort((a, b) => a.stepOrder - b.stepOrder) || [];
  const completedCount = sortedSteps.filter(s => s.status === "completed").length;
  const currentStep = sortedSteps.find(s => s.status !== "completed");

  const staticSections = [
    {
      icon: PlayCircle,
      title: "Welcome to Liberty Bancard",
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-100 dark:bg-blue-900",
      content: "Liberty Bancard is your payment processing partner. We specialize in finding real savings on your credit card processing costs through our proprietary statement review process. Unlike other processors, we don't just sell you a rate — we prove your real cost and fix it.\n\nThis portal is your home base to track your application, onboarding progress, uploaded documents, and get support whenever you need it.",
    },
    {
      icon: Clock,
      title: "What to expect during onboarding",
      color: "text-green-600 dark:text-green-400",
      bg: "bg-green-100 dark:bg-green-900",
      content: "Liberty reviews your application and confirms pricing and equipment. Your processor may ask for supporting documents during underwriting.\n\nOnce approved, we’ll help you set up your terminal or online checkout and access your payments dashboard. Funding timing depends on your processing agreement.",
    },
    {
      icon: FileText,
      title: "Documents you may need",
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-100 dark:bg-amber-900",
      content: "• Recent processing statement (last 3 months preferred)\n• Voided check or bank letter for deposit account\n• Government-issued ID for each business owner\n• Business license or articles of incorporation\n• Tax ID (EIN) letter\n\nYou can upload any of these under Documents. Our team will let you know if anything else is needed.",
    },
    {
      icon: Shield,
      title: "Security and compliance",
      color: "text-purple-600 dark:text-purple-400",
      bg: "bg-purple-100 dark:bg-purple-900",
      content: "Your data is protected with bank-level encryption. We never store full card numbers or sensitive authentication data. Our platform is designed to support PCI DSS compliance, and we'll guide you through a simple self-assessment to make sure your business stays compliant.\n\nAll communications are logged for your protection, and you can request copies of any documents or data at any time.",
    },
    {
      icon: Zap,
      title: "Getting the most from your account",
      color: "text-orange-600 dark:text-orange-400",
      bg: "bg-orange-100 dark:bg-orange-900",
      content: "• See where your setup stands under Onboarding.\n• Upload your processing statement early, so your savings review can start.\n• Send a request under Support when something is not working. Our team responds within 4 business hours.\n• Ask about our Cash Discount and Surcharging programs — they can eliminate processing costs entirely for qualifying merchants.\n• Refer other business owners through our referral program and earn bonuses.",
    },
    {
      icon: Star,
      title: "Why merchants choose Liberty Bancard",
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-100 dark:bg-emerald-900",
      content: "• Free statement review with transparent savings analysis — no obligation.\n• Multiple program options: Cash Discount, Interchange Plus, and Tiered Reduction.\n• Dedicated account manager for ongoing support.\n• Next-day funding available for qualifying merchants.\n• No long-term contracts or hidden fees — we earn your business every month.\n• 24/7 terminal support and rapid equipment replacement.",
    },
  ];

  return (
    <div className="space-y-4" data-testid="getting-started-tab">
      {stepsLoading && dealId && (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {sortedSteps.length > 0 && (
        <Card data-testid="card-dynamic-checklist">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-primary" />
              Your checklist
              <Badge variant="secondary" className="ml-auto" data-testid="checklist-progress-badge">
                {completedCount}/{sortedSteps.length} done
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {currentStep && (
              <div className="flex items-start gap-2 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-3 mb-3" data-testid="current-step-action">
                <AlertCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-blue-700 dark:text-blue-300">{getStepMeta(currentStep).tabTarget ? "Your next step" : "Happening now"}: {currentStep.stepName}</p>
                  <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                    {getStepMeta(currentStep).action}
                  </p>
                </div>
              </div>
            )}
            <div className="space-y-2">
              {sortedSteps.map((step, i) => {
                const isComplete = step.status === "completed";
                const isCurrent = step.id === currentStep?.id;
                const meta = getStepMeta(step);
                return (
                  <div
                    key={step.id}
                    className={`rounded-md border p-3 ${
                      isComplete
                        ? "bg-green-50/50 dark:bg-green-950/20 border-green-200 dark:border-green-800"
                        : isCurrent
                        ? "bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800"
                        : "bg-muted/30 border-muted"
                    }`}
                    data-testid={`checklist-step-${step.id}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isComplete ? "bg-green-500" : isCurrent ? "bg-blue-500" : "bg-muted-foreground/20"
                      }`}>
                        {isComplete ? (
                          <CheckCircle className="w-3 h-3 text-white" />
                        ) : isCurrent ? (
                          <Clock className="w-3 h-3 text-white" />
                        ) : (
                          <Circle className="w-3 h-3 text-muted-foreground/50" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <p className={`text-sm font-medium ${isComplete ? "line-through text-muted-foreground" : "text-foreground"}`}>
                            {step.stepName}
                          </p>
                          <Badge
                            variant={isComplete ? "secondary" : isCurrent ? "default" : "outline"}
                            className="text-xs shrink-0"
                            data-testid={`checklist-badge-${step.id}`}
                          >
                            {isComplete ? "Done" : isCurrent ? "Now" : "Pending"}
                          </Badge>
                        </div>
                        {isComplete && step.completedAt && (
                          <p className="text-xs text-muted-foreground mt-0.5">Completed {formatDate(step.completedAt)}</p>
                        )}
                        {!isComplete && (
                          <div className="mt-1.5 space-y-1.5">
                            <p className="text-xs text-muted-foreground leading-snug" data-testid={`checklist-action-${step.id}`}>
                              {meta.action}
                            </p>
                            <div className="flex items-center gap-3 flex-wrap">
                              {isCurrent && meta.tabTarget && onTabChange && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-11"
                                  onClick={() => onTabChange(meta.tabTarget!)}
                                  data-testid={`checklist-action-btn-${step.id}`}
                                >
                                  <ArrowRight className="w-3 h-3 mr-1" />
                                  {meta.hrefLabel || "Take action"}
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" />
            Guides
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {staticSections.map((section, i) => {
            const Icon = section.icon;
            const isExpanded = expandedSection === i;
            return (
              <div key={i} className="border rounded-lg overflow-hidden" data-testid={`guide-section-${i}`}>
                <button
                  className="w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors text-left"
                  onClick={() => setExpandedSection(isExpanded ? null : i)}
                  aria-expanded={isExpanded}
                  data-testid={`guide-toggle-${i}`}
                >
                  <div className={`w-9 h-9 rounded-lg ${section.bg} flex items-center justify-center shrink-0`}>
                    <Icon className={`w-4.5 h-4.5 ${section.color}`} />
                  </div>
                  <span className="text-sm font-semibold flex-1">{section.title}</span>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
                </button>
                {isExpanded && (
                  <div className="px-4 pb-4 sm:pl-16">
                    <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{section.content}</p>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <HelpCenter context="merchant" />
    </div>
  );
}

function ReferralTab({ profile }: { profile: MerchantProfile | null | undefined }) {
  const { toast } = useToast();
  const [referredEmail, setReferredEmail] = useState("");
  const [referredName, setReferredName] = useState("");
  const [referredCompany, setReferredCompany] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const { data: referralData, isLoading, isError, refetch } = useQuery<{
    profile: { referralCode: string | null; referralCredits: string | null; referralCount: number | null };
    referrals: MerchantReferral[];
  }>({
    queryKey: ["/api/merchant-portal/referrals"],
  });

  const generateCodeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/merchant-portal/referral-code", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/referrals"] });
      refetch();
    },
    onError: (err: Error) => {
      toast({ title: "Your code was not created", description: plainError(err), variant: "destructive" });
    },
  });

  const referralCode = referralData?.profile?.referralCode || null;
  const credits = parseFloat(referralData?.profile?.referralCredits || "0");
  const referralCount = referralData?.profile?.referralCount || 0;
  const referrals = referralData?.referrals || [];

  const creditedReferrals = referrals.filter(r => r.status === "credited");
  const pendingReferrals = referrals.filter(r => r.status === "pending" || r.status === "signed_up" || r.status === "activated");
  const creditedAmount = creditedReferrals.reduce((sum, r) => sum + parseFloat(r.creditAmount || "0"), 0);
  const pendingAmount = pendingReferrals.reduce((sum, r) => sum + parseFloat(r.creditAmount || "0"), 0);

  const referralLink = referralCode ? `${window.location.origin}/refer/${referralCode}` : null;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast({ title: "Copied" }),
      () => toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }),
    );
  };

  const handleSubmitReferral = async () => {
    if (!referralCode || !referredEmail) return;
    if (!/^\S+@\S+\.\S+$/.test(referredEmail.trim())) {
      toast({ title: "Check the email address", description: "It should look like name@business.com.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const referralHeaders: Record<string, string> = { "Content-Type": "application/json" };
      const csrfRef = getCsrfToken();
      if (csrfRef) referralHeaders["X-CSRF-Token"] = csrfRef;
      const res = await fetch("/api/merchant-referrals", {
        method: "POST",
        headers: referralHeaders,
        body: JSON.stringify({ referralCode, referredEmail: referredEmail.trim(), referredName, referredCompany }),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({ title: "The referral was not saved", description: plainError(new Error(err.message || "")), variant: "destructive" });
      } else {
        setSubmitted(true);
        setReferredEmail("");
        setReferredName("");
        setReferredCompany("");
        queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/referrals"] });
        toast({ title: "Referral recorded", description: "Our team can see it. No message was sent to them." });
      }
    } catch {
      toast({ title: "The referral was not saved", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const statusVariant = (s: string): "default" | "secondary" | "destructive" | "outline" => {
    if (s === "activated" || s === "credited") return "default";
    if (s === "pending") return "secondary";
    return "outline";
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError) return <div role="alert" className="rounded-md border p-4 text-sm">Your referrals could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void refetch()}>Try again</Button></div>;

  return (
    <div className="space-y-6" data-testid="referral-tab">
      <MerchantStatLine items={[
        { label: "credits earned", value: formatMoney(credits), testId: "text-credits-amount", itemTestId: "card-referral-credits" },
        { label: referralCount === 1 ? "activated referral" : "activated referrals", value: referralCount, testId: "text-referral-count", itemTestId: "card-total-referrals" },
        { label: "credit for each activated referral", value: "$50", itemTestId: "card-reward-per-referral" },
      ]} />

      <Card data-testid="card-your-earnings">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-primary" />
              Your credits
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => window.open("mailto:support@libertybancard.com?subject=Referral%20Payout%20Request&body=Hi%2C%20I%27d%20like%20to%20request%20a%20payout%20for%20my%20referral%20credits.%20My%20referral%20code%20is%3A%20" + encodeURIComponent(referralCode || ""), "_blank")}
              data-testid="button-request-payout"
            >
              <DollarSign className="w-3.5 h-3.5" />
              Ask for a payout
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mb-1">Credited</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400" data-testid="text-credited-amount">
                {formatMoney(creditedAmount)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{plural(creditedReferrals.length, "referral")}</p>
            </div>
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4">
              <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mb-1">Pending</p>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400" data-testid="text-pending-amount">
                {pendingAmount ? formatMoney(pendingAmount) : "None"}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{plural(pendingReferrals.length, "referral")} in progress</p>
            </div>
          </div>

          {creditedReferrals.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Credit history</p>
              <div>
                {[...creditedReferrals]
                  .sort((a, b) => new Date(b.creditPaidAt || b.createdAt!).getTime() - new Date(a.creditPaidAt || a.createdAt!).getTime())
                  .map((r, idx, arr) => {
                    const firstName = (r.referredName || r.referredEmail.split("@")[0]).split(" ")[0];
                    const eventDate = r.creditPaidAt || r.createdAt;
                    return (
                      <div key={r.id} className="flex items-start gap-3" data-testid={`timeline-event-${r.id}`}>
                        <div className="flex flex-col items-center">
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0" />
                          {idx < arr.length - 1 && <div className="w-px flex-1 bg-border min-h-[28px]" />}
                        </div>
                        <div className="flex-1 pb-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">{firstName} activated</span>
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400" data-testid={`timeline-amount-${r.id}`}>
                              {r.creditAmount ? `+${formatMoney(r.creditAmount)}` : "Amount not recorded"}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground" data-testid={`timeline-date-${r.id}`}>
                            {formatDate(eventDate)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div className="text-center py-4 text-muted-foreground" data-testid="earnings-empty-state">
              <p className="text-sm">No credits yet. A referral is credited when the business activates its account.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="card-your-code">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Gift className="w-4 h-4 text-primary" />
            Your referral code
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {referralCode ? (
            <>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <code className="block text-2xl font-mono font-bold tracking-widest text-primary" data-testid="text-referral-code">
                    {referralCode}
                  </code>
                </div>
                <Button variant="outline" size="sm" onClick={() => copyToClipboard(referralCode)} data-testid="button-copy-code">
                  <Copy className="w-4 h-4 mr-1" /> Copy code
                </Button>
              </div>
              {referralLink && (
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-muted-foreground truncate flex-1 min-w-0">{referralLink}</p>
                  <Button variant="outline" size="sm" onClick={() => copyToClipboard(referralLink)} data-testid="button-copy-link">
                    <ExternalLink className="w-4 h-4 mr-1" /> Copy link
                  </Button>
                </div>
              )}
              {referralLink && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 justify-start"
                    onClick={() => {
                      const text = encodeURIComponent(`I've been saving on payment processing fees with Liberty Bancard. They do a free statement review — no pressure. Check it out: ${referralLink}`);
                      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(referralLink)}&summary=${text}`, "_blank", "noopener,noreferrer,width=600,height=600");
                    }}
                    data-testid="button-share-linkedin-merchant"
                  >
                    <svg className="w-4 h-4 text-[#0A66C2]" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
                    Share on LinkedIn
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 justify-start"
                    onClick={() => {
                      const body = `Hey! I save on payment processing fees through Liberty Bancard. They do a free review — ${referralLink}`;
                      window.open(`sms:?body=${encodeURIComponent(body)}`, "_self");
                    }}
                    data-testid="button-share-sms-merchant"
                  >
                    <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                    Text it
                  </Button>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Share this code with other business owners. You earn <strong>$50 in credits</strong> for every merchant who activates their account using your code.
              </p>
            </>
          ) : (
            <div className="text-center space-y-3 py-4">
              <p className="text-sm text-muted-foreground">Create your referral code to share with other business owners.</p>
              <Button onClick={() => generateCodeMutation.mutate()} disabled={generateCodeMutation.isPending} data-testid="button-generate-code">
                {generateCodeMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Create my referral code
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {referralCode && (
        <Card data-testid="card-send-referral">
          <CardHeader>
            <CardTitle className="text-base">Tell us about a business</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {submitted ? (
              <div className="text-center py-4 space-y-2">
                <CheckCircle className="w-8 h-8 text-green-500 mx-auto" />
                <p className="text-sm font-medium">Referral recorded</p>
                <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>Add another</Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="referred-email">Their email</Label>
                    <Input id="referred-email" type="email" autoComplete="off" maxLength={254} value={referredEmail} onChange={(e) => setReferredEmail(e.target.value)} placeholder="name@business.com" data-testid="input-referred-email" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="referred-name">Their name (optional)</Label>
                    <Input id="referred-name" autoComplete="off" maxLength={200} value={referredName} onChange={(e) => setReferredName(e.target.value)} data-testid="input-referred-name" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="referred-company">Business name (optional)</Label>
                    <Input id="referred-company" autoComplete="off" maxLength={200} value={referredCompany} onChange={(e) => setReferredCompany(e.target.value)} data-testid="input-referred-company" />
                  </div>
                </div>
                <Button onClick={handleSubmitReferral} disabled={!referredEmail || submitting} className="w-full" data-testid="button-submit-referral">
                  {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Save referral
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {referrals.length > 0 && (
        <Card data-testid="card-referral-history">
          <CardHeader>
            <CardTitle className="text-base">Your referrals</CardTitle>
          </CardHeader>
          <CardContent className="p-0"><ul className="divide-y border-t">
            {referrals.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`row-referral-${r.id}`}>
                <span className="min-w-0"><span className="block truncate font-medium">{r.referredCompany || r.referredName || r.referredEmail}</span><span className="block text-muted-foreground">Added {formatDate(r.createdAt)}</span></span>
                <Badge variant={statusVariant(r.status || "pending")}>{REFERRAL_STATUS[r.status || "pending"] ?? "In progress"}{r.status === "credited" && r.creditAmount ? `, ${formatMoney(r.creditAmount)}` : ""}</Badge>
              </li>
            ))}
          </ul></CardContent>
        </Card>
      )}
    </div>
  );
}

const REFERRAL_STATUS: Record<string, string> = { pending: "Waiting", signed_up: "Signed up", activated: "Activated", credited: "Credited" };

type FinancialOverview = {
  hasData: boolean;
  latestActivityDate: string | null;
  overview: { vol30: number; tx30: number | null; chargebacks30: number | null };
};


function FinancialTab() {
  const summary = useQuery<FinancialOverview | null>({
    queryKey: ["/api/merchant/financial-overview"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/merchant/financial-overview", { credentials: "include", signal });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to load processing activity");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const data = summary.data;
  return (
    <div className="space-y-6" data-testid="financial-tab">
      <Card className="border-primary/20">
        <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="flex max-w-xl items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
              <CreditCard className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-semibold">Payarc payments dashboard</h2>
              <p className="text-sm text-muted-foreground">
                If your business processes with Payarc, use your payments dashboard login to view
                transactions, deposits, fees and statements or manage refunds and disputes.
              </p>
            </div>
          </div>
          <Button asChild>
            <a href={MERCHANT_PAYMENTS_PATH} data-testid="merchant-open-payments">
              Open payments dashboard <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <section aria-labelledby="merchant-processing-summary" className="space-y-3">
        <div>
          <h2 id="merchant-processing-summary" className="font-semibold">Processing activity</h2>
          <p className="text-sm text-muted-foreground">The last 30 days, as recorded by Liberty Bancard.</p>
        </div>
        {summary.isPending ? (
          <Skeleton className="h-24 w-full" data-testid="financial-loading" />
        ) : summary.isError ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md border p-4">
            <p role="status" className="text-sm text-muted-foreground">Processing activity could not be loaded.</p>
            <Button variant="outline" className="min-h-11" onClick={() => void summary.refetch()}>Try again</Button>
          </div>
        ) : data?.hasData ? (
          <MerchantStatLine label="Last 30 days" items={[
              { label: "processed", value: formatMoney(data.overview.vol30, { cents: true }) },
              { label: "transactions", value: data.overview.tx30?.toLocaleString("en-US") ?? "Not recorded" },
              { label: "chargebacks", value: data.overview.chargebacks30?.toLocaleString("en-US") ?? "Not recorded" },
            ]} />
        ) : (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">
            {data ? "No processing activity is recorded for this period." : "No merchant account is linked to this login yet."}
          </p>
        )}
        {data?.latestActivityDate && (
          <p className="text-xs text-muted-foreground">
            Most recent activity recorded on <time dateTime={data.latestActivityDate}>{formatDate(`${data.latestActivityDate}T12:00:00Z`)}</time>.
          </p>
        )}
      </section>
    </div>
  );
}

const TICKET_STATUS: Record<string, string> = { "New Ticket": "Received", "In Progress": "In progress", "Waiting on Merchant": "Waiting for your reply", "Resolved": "Resolved", "Closed": "Closed" };
type PortalTicket = Pick<Ticket, "id" | "subject" | "status" | "createdAt">;

function SupportTab({ contactId }: { contactId: number | null | undefined }) {
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [newTicket, setNewTicket] = useState({ subject: "", description: "", priority: "Normal" });

  const {user: viewer} = useAuth();
  const [commandId, setCommandId] = useState(() => crypto.randomUUID());
  const { data: ticketsRes, isLoading, isError, refetch } = useQuery<{ data: PortalTicket[]; total: number }>({
    queryKey: ["/api/merchant-portal/tickets", viewer?.id, contactId],
    queryFn: async () => (await apiRequest("GET", "/api/merchant-portal/tickets")).json(),
    enabled: !!contactId && viewer?.role === "merchant",
  });
  const tickets = ticketsRes?.data;

  const createMutation = useMutation({
    mutationFn: async (data: { subject: string; description: string; priority: string; contactId?: number }) => {
      const res = await apiRequest("POST", "/api/merchant-portal/tickets", {...data, commandId});
      return res.json();
    },
    onSuccess: () => {
      setCommandId(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/tickets"] });
      setCreateOpen(false);
      setNewTicket({ subject: "", description: "", priority: "Normal" });
      toast({ title: "Request sent", description: "Our support team can see it now. Replies appear here." });
    },
    onError: () => {
      toast({ title: "The request was not sent", description: "What you wrote is still here. Try again.", variant: "destructive" });
    },
  });

  const changeOpen = (open: boolean) => {
    if (!open) {
      if (!mayDiscard(!!(newTicket.subject.trim() || newTicket.description.trim()))) return;
      setNewTicket({ subject: "", description: "", priority: "Normal" });
    }
    setCreateOpen(open);
  };

  const handleCreateTicket = () => {
    if (!newTicket.subject.trim() || !newTicket.description.trim()) {
      toast({ title: "Add a subject and a description", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      subject: newTicket.subject,
      description: newTicket.description,
      priority: newTicket.priority,
    });
  };

  if (!contactId || viewer?.role !== "merchant") return <p role="status" className="text-sm">Support requests appear here once your login is linked to a merchant account. Until then, call 786-375-9726.</p>;
  if (isError) return <div role="alert" className="text-sm">Your support requests could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => refetch()}>Try again</Button></div>;
  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="support-loading">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Support requests</h2>
        <Dialog open={createOpen} onOpenChange={changeOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-ticket">
              <Plus className="w-4 h-4 mr-2" />
              New request
            </Button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0">
            <DialogHeader className="border-b p-4 pr-12">
              <DialogTitle>New support request</DialogTitle>
            </DialogHeader>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="space-y-2">
                <Label htmlFor="ticket-subject">Subject</Label>
                <Input
                  id="ticket-subject" maxLength={180}
                  value={newTicket.subject}
                  onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })}
                  placeholder="For example, the terminal will not turn on"
                  data-testid="input-ticket-subject"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-description">What do you need?</Label>
                <Textarea
                  id="ticket-description" maxLength={5000}
                  value={newTicket.description}
                  onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })}
                  data-testid="input-ticket-description"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ticket-urgency">How soon do you need help?</Label>
                <Select value={newTicket.priority} onValueChange={(v) => setNewTicket({ ...newTicket, priority: v })}>
                  <SelectTrigger id="ticket-urgency" data-testid="select-ticket-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">When you can</SelectItem>
                    <SelectItem value="Normal">In the next few days</SelectItem>
                    <SelectItem value="High">Today</SelectItem>
                    <SelectItem value="Urgent">I cannot take payments</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <Button variant="outline" className="min-h-11" onClick={() => changeOpen(false)}>Cancel</Button>
                <Button className="min-h-11" onClick={handleCreateTicket} disabled={createMutation.isPending} data-testid="button-submit-ticket">
                  {createMutation.isPending ? "Sending…" : "Send request"}
                </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <Card data-testid="card-tickets-list">
        <CardContent className="p-0">
          {!tickets?.length ? <p className="p-4 text-sm text-muted-foreground" data-testid="text-no-tickets">You have no support requests. Use New request if you need help.</p> : (
            <ul className="divide-y">{tickets.map((ticket) => (
              <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`row-ticket-${ticket.id}`}>
                <span className="min-w-0"><span className="block break-words font-medium" data-testid={`text-ticket-subject-${ticket.id}`}>{ticket.subject}</span>
                  <span className="text-muted-foreground" data-testid={`text-ticket-date-${ticket.id}`}>Sent {formatDate(ticket.createdAt)}</span></span>
                <span className="flex items-center gap-3"><Badge variant="secondary" data-testid={`badge-ticket-status-${ticket.id}`}>{TICKET_STATUS[ticket.status ?? "New Ticket"] ?? "Open"}</Badge><PortalConversation ticketId={ticket.id} merchant/></span>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function MerchantPortal() {
  const [activeTab, setActiveTab] = usePortalTab<TabKey>(TABS.map(t=>t.key),"guide");
  const { user } = useAuth();

  const { data: profile, isLoading: profileLoading, isError:profileError, refetch:retryProfile } = useCrmQuery<MerchantProfile | null>({
    queryKey: ["/api/merchant-profile"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-profile", { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to fetch profile");
      return res.json();
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <PageTitle className="text-2xl font-bold" data-testid="text-portal-title">Merchant portal</PageTitle>
        <p className="text-sm text-muted-foreground mt-1 break-all" data-testid="text-portal-subtitle">
          {user ? `Welcome, ${user.firstName || user.email}` : "Manage your merchant account"}
        </p>
      </div>

      {profileError&&<p role="alert" className="text-sm">Your account could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={()=>retryProfile()}>Try again</Button></p>}
      <AccountStatusBanner profile={profile} isLoading={profileLoading} />
      {user?.role==="merchant"&&activeTab==="guide"&&<MerchantServiceHome onNavigate={tab=>setActiveTab(tab as TabKey)}/>}

      <ViewSelect label="Section" value={activeTab} options={TABS.map((tab) => ({ value: tab.key, label: tab.label }))} onChange={(value) => setActiveTab(value as TabKey)} />
      <div className="hidden md:block"><div className="flex flex-wrap gap-0.5 border-b" data-testid="tab-navigation" role="tablist" aria-label="Merchant account sections">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <Button
              key={tab.key}
              variant="ghost"
              size="sm"
              aria-label={tab.label}
              role="tab" aria-selected={isActive} aria-controls={`merchant-panel-${tab.key}`}
              className={`rounded-b-none gap-1.5 shrink-0 min-h-11 ${isActive ? "border-b-2 border-primary font-semibold" : ""}`}
              onClick={event => {setActiveTab(tab.key);event.currentTarget.scrollIntoView({inline:"nearest",block:"nearest"})}}
              data-testid={`tab-${tab.key}`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </Button>
          );
        })}
      </div></div>

      <div role="tabpanel" id={`merchant-panel-${activeTab}`} data-testid={`tab-content-${activeTab}`}>
        {activeTab === "guide" && (
          <GettingStartedTab dealId={profile?.dealId} profile={profile} onTabChange={(tab) => setActiveTab(tab as TabKey)} />
        )}
        {activeTab === "account" && (
          <AccountTab profile={profile} isLoading={profileLoading} isAdmin={user?.role === "admin" || user?.role === "manager"} />
        )}
        {activeTab === "financial" && (
          <FinancialTab />
        )}
        {activeTab === "onboarding" && (
          <OnboardingTab dealId={profile?.dealId} profile={profile} />
        )}
        {activeTab === "documents" && (
          <DocumentsTab contactId={profile?.contactId} />
        )}
        {activeTab === "support" && (
          <SupportTab contactId={profile?.contactId} />
        )}
        {activeTab === "referrals" && (
          <ReferralTab profile={profile} />
        )}
        {activeTab === "chargebacks" && (
          <ChargebacksTab />
        )}
      </div>
    </div>
  );
}
