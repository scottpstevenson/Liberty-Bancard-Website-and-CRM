import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { countyName, leadSourceLabel, promotionBlockerLabel } from "@/lib/outreach-labels";
import { NOT_RECORDED, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { PageReads } from "@/components/crm/ReadAge";
import { PageTitle } from "@/components/ui/page-header";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Database, Shield, CheckCircle2, AlertCircle, Loader2, RefreshCw,
  TrendingUp, Users, BarChart3, Filter, ChevronLeft, ChevronRight,
  MessageSquareOff, ArrowUpCircle, Download, XCircle, GitMerge,
  Eye,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface MasterLeadStats {
  total: number;
  byStatus: Array<{ status: string; count: number }>;
  bySource: Array<{ source: string; count: number }>;
  byFitTier: Array<{ fit_tier: string; count: number }>;
  byVertical: Array<{ vertical: string; count: number }>;
  suppressionReport: Array<{ suppression_reason: string; count: number }>;
}

interface MasterLead {
  id: string;
  status: string;
  company: string | null;
  domain: string | null;
  email: string | null;
  phone: string | null;
  contactName: string | null;
  vertical: string | null;
  fitTier: string | null;
  qualityScore: number | null;
  source: string | null;
  emailValid: boolean | null;
  phoneValid: boolean | null;
  smsEligible: boolean | null;
  suppressionReason: string | null;
  promotedAt: string | null;
  createdAt: string;
}

interface SmsStatus {
  smsEligible: boolean;
  ghlPhoneNumberIdSet: boolean;
  a2pRegistrationIdSet: boolean;
  blockedReason: string | null;
}

// ─── Pipeline types ───────────────────────────────────────────────────────────

interface PipelineLead {
  id: string;
  status: string;
  company: string | null;
  normalizedCompany: string | null;
  domain: string | null;
  maskedEmail: string | null;
  emailType: string | null;
  phone: string | null;
  vertical: string | null;
  countyFips: string | null;
  qualityScore: number | null;
  fitTier: string | null;
  readinessReason: string | null;
  canonicalBusinessId: number | null;
  cro03GenerationId: string | null;
  openConflictCount: number;
  promotedAt: string | null;
  createdAt: string;
}

interface PipelineStats {
  staged: number;
  readyToPromote: number;
  suppressed: number;
  duplicates: number;
  promoted: number;
}

interface PromotionPreview {
  rows: Array<{ masterLeadId: string; company: string | null; blocker: string | null; eligible: boolean }>;
  eligibleCount: number;
  blockedCount: number;
}

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  staged:                    { label: "Ready for review",                  color: "text-slate-700",  bg: "bg-slate-100" },
  imported:                  { label: "Imported",                color: "text-blue-700",   bg: "bg-blue-100" },
  duplicate:                 { label: "Duplicate",               color: "text-amber-700",  bg: "bg-amber-100" },
  suppressed:                { label: "Held back",              color: "text-red-700",    bg: "bg-red-100" },
  needs_website_check:       { label: "Website to check",     color: "text-orange-700", bg: "bg-orange-100" },
  needs_mx_verification:     { label: "Email to check",         color: "text-orange-700", bg: "bg-orange-100" },
  ready_for_internal_test:   { label: "Ready for a test",   color: "text-indigo-700", bg: "bg-indigo-100" },
  ready_for_controlled_cohort: { label: "Ready for outreach",        color: "text-green-700",  bg: "bg-green-100" },
  enrolled:                  { label: "Enrolled",                color: "text-emerald-700",bg: "bg-emerald-100" },
  paused:                    { label: "Paused",                  color: "text-yellow-700", bg: "bg-yellow-100" },
  bounced:                   { label: "Bounced",                 color: "text-red-700",    bg: "bg-red-100" },
  unsubscribed:              { label: "Unsubscribed",            color: "text-gray-700",   bg: "bg-gray-100" },
  promoted:                  { label: "Added to contacts",       color: "text-emerald-700",bg: "bg-emerald-100" },
  client_customer:           { label: "Customer",       color: "text-purple-700", bg: "bg-purple-100" },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: plainLabel(status), color: "text-gray-700", bg: "bg-gray-100" };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

/** A check result in words: a missing check is not a failed one. */
function CheckMark({ value }: { value: boolean | null }) {
  return <span className="text-sm">{value === true ? "Valid" : value === false ? "Not valid" : <span className="text-muted-foreground">Not checked</span>}</span>;
}

// ─── Mini bar chart ───────────────────────────────────────────────────────────

function BarBreakdown({ rows, labelKey, countKey, maxRows = 10, format = plainLabel }: {
  format?: (value: string | null | undefined) => string;
  rows: Record<string, any>[];
  labelKey: string;
  countKey: string;
  maxRows?: number;
}) {
  if (!rows || rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing to show yet.</p>;
  const total = rows.reduce((s, r) => s + (Number(r[countKey]) || 0), 0);
  return (
    <div className="space-y-1.5">
      {rows.slice(0, maxRows).map((r) => {
        const pct = total > 0 ? Math.round((Number(r[countKey]) / total) * 100) : 0;
        return (
          <div key={r[labelKey]} className="space-y-0.5">
            <div className="flex justify-between text-xs">
              <span className="truncate max-w-[60%]">{format(r[labelKey])}</span>
              <span className="text-muted-foreground shrink-0">{Number(r[countKey]).toLocaleString()} ({pct}%)</span>
            </div>
            <div className="w-full bg-muted rounded-full h-1.5">
              <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      {rows.length > maxRows && (
        <p className="text-xs text-muted-foreground">+{rows.length - maxRows} more</p>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

// ─── Fit tier badge ───────────────────────────────────────────────────────────

function FitTierBadge({ tier }: { tier: string | null }) {
  const colors: Record<string, string> = {
    A: "bg-emerald-100 text-emerald-800",
    B: "bg-blue-100 text-blue-800",
    C: "bg-amber-100 text-amber-700",
  };
  const cls = colors[tier ?? ""] ?? "bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${cls}`}>
      {tier ?? "—"}
    </span>
  );
}

// ─── Pipeline Review Tab ──────────────────────────────────────────────────────
// Exported so LeadOpsCenter (MI-08 Staging tab) can embed it without
// duplicating the component. The /dashboard/master-lead-database route is
// preserved unchanged — this is a re-export, not a removal.

export function PipelineReviewTab() {
  const { toast } = useToast();
  const [pipelineStatusFilter, setPipelineStatusFilter] = useState("staged");
  const [pipelineFitTier, setPipelineFitTier] = useState("all");
  const [pipelinePage, setPipelinePage] = useState(0);
  const [bulkPreviewGenerationId, setBulkPreviewGenerationId] = useState("");
  const [showBulkPreviewDialog, setShowBulkPreviewDialog] = useState(false);
  const [bulkPreviewData, setBulkPreviewData] = useState<PromotionPreview | null>(null);
  const [promotingPipelineId, setPromotingPipelineId] = useState<string | null>(null);
  const [suppressing, setSuppressing] = useState<{ id: string; name: string } | null>(null);
  const PIPELINE_PAGE_SIZE = 50;

  const pipelineStatsRead = useQuery<PipelineStats>({
    queryKey: ["/api/master-leads/pipeline-stats"],
    queryFn: async () => {
      const r = await fetch("/api/master-leads/pipeline-stats", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
  });

  const pipelineParams = new URLSearchParams({
    status: pipelineStatusFilter,
    ...(pipelineFitTier !== "all" && { fitTier: pipelineFitTier }),
    page: String(pipelinePage),
    limit: String(PIPELINE_PAGE_SIZE),
  });

  const pipelineRead = useQuery<{
    leads: PipelineLead[]; total: number;
  }>({
    queryKey: ["/api/master-leads/pipeline", pipelineStatusFilter, pipelineFitTier, pipelinePage],
    queryFn: async () => {
      const r = await fetch(`/api/master-leads/pipeline?${pipelineParams}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
  });

  const { data: pipelineStats, refetch: refetchPipelineStats } = pipelineStatsRead;
  const { data: pipelineLeads, isLoading: pipelineLoading, refetch: refetchPipeline } = pipelineRead;

  const promotePipelineMutation = useMutation({
    mutationFn: async (masterLeadId: string) => {
      const csrf = getCsrfToken();
      const r = await fetch(`/api/master-leads/pipeline/${masterLeadId}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        credentials: "include",
        body: JSON.stringify({}),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({ message: "Failed" }));
        throw new ApiRequestError(r.status, JSON.stringify(err));
      }
      return r.json();
    },
    onSuccess: () => {
      toast({ title: "Lead added to contacts", description: "Nothing was sent, and the lead is not in any campaign." });
      setPromotingPipelineId(null);
      refetchPipeline();
      refetchPipelineStats();
    },
    onError: (err: Error) => {
      toast({ title: "Lead could not be added", description: humanErrorMessage(err), variant: "destructive" });
      setPromotingPipelineId(null);
    },
  });

  const suppressPipelineMutation = useMutation({
    mutationFn: async (masterLeadId: string) => {
      const csrf = getCsrfToken();
      const r = await fetch(`/api/master-leads/pipeline/${masterLeadId}/suppress`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        credentials: "include",
        body: JSON.stringify({ reason: "admin_suppressed" }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({ message: "Failed" }));
        throw new ApiRequestError(r.status, JSON.stringify(err));
      }
      return r.json();
    },
    onSuccess: () => {
      toast({ title: "Lead held back", description: "It will not be offered for contacts." });
      setSuppressing(null);
      refetchPipeline();
      refetchPipelineStats();
    },
    onError: (err: Error) => {
      toast({ title: "Lead could not be held back", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const bulkPreviewMutation = useMutation({
    mutationFn: async (generationId: string) => {
      const r = await fetch(`/api/master-leads/generations/${generationId}/promotion-preview`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load preview");
      return r.json() as Promise<PromotionPreview>;
    },
    onSuccess: (data) => {
      setBulkPreviewData(data);
      setShowBulkPreviewDialog(true);
    },
    onError: (err: Error) => {
      toast({ title: "Preview could not be loaded", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const bulkPromoteMutation = useMutation({
    mutationFn: async (generationId: string) => {
      const csrf = getCsrfToken();
      const r = await fetch(`/api/master-leads/generations/${generationId}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        credentials: "include",
        body: JSON.stringify({}),
      });
      if (!r.ok) throw new Error("Bulk promote failed");
      return r.json();
    },
    onSuccess: (data) => {
      toast({ title: `${plural(data.promotedCount ?? 0, "lead")} added to contacts`, description: `${data.blockedCount ? `${data.blockedCount} could not be added. ` : ""}Nothing was sent.` });
      setShowBulkPreviewDialog(false);
      refetchPipeline();
      refetchPipelineStats();
    },
    onError: (err: Error) => {
      toast({ title: "Leads could not be added", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const pipelineTotalPages = Math.ceil((pipelineLeads?.total ?? 0) / PIPELINE_PAGE_SIZE);

  return (
    <div className="space-y-4">
      <PageReads reads={[["The pipeline counts", pipelineStatsRead], ["The pipeline list", pipelineRead]]} testId="lead-pipeline" />
      {/* Pipeline leads table */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Filter className="h-4 w-4" />
              Leads to review
              {pipelineLeads && (
                <Badge variant="secondary" className="ml-1">{pipelineLeads.total.toLocaleString()}</Badge>
              )}
            </CardTitle>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <Select value={pipelineStatusFilter} onValueChange={(v) => { setPipelineStatusFilter(v); setPipelinePage(0); }}>
              <SelectTrigger className="min-h-11 w-44 max-sm:flex-1" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="staged">Ready for review</SelectItem>
                <SelectItem value="promoted">Added to contacts</SelectItem>
                <SelectItem value="suppressed">Held back</SelectItem>
                <SelectItem value="duplicate">Duplicate</SelectItem>
              </SelectContent>
            </Select>
            <Select value={pipelineFitTier} onValueChange={(v) => { setPipelineFitTier(v); setPipelinePage(0); }}>
              <SelectTrigger className="min-h-11 w-36 max-sm:flex-1" aria-label="Fit grade">
                <SelectValue placeholder="All grades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All grades</SelectItem>
                <SelectItem value="A">A</SelectItem>
                <SelectItem value="B">B</SelectItem>
                <SelectItem value="C">C</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Fit</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead className="hidden md:table-cell">Industry</TableHead>
                  <TableHead className="hidden lg:table-cell">County</TableHead>
                  <TableHead className="hidden lg:table-cell">Score</TableHead>
                  <TableHead className="hidden md:table-cell">Note</TableHead>
                  <TableHead>Conflicts</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pipelineLoading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>
                      {[...Array(9)].map((_, j) => (
                        <TableCell key={j}><div className="h-4 bg-muted rounded animate-pulse w-20" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : !pipelineLeads?.leads?.length ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      {pipelineRead.isError ? "The review list could not be loaded. Use Refresh to try again." : pipelineStatusFilter === "staged" && pipelineFitTier === "all" ? "Nothing is waiting for review. Leads appear here once an import has been checked." : "No leads match. Choose another status or grade."}
                    </TableCell>
                  </TableRow>
                ) : (
                  pipelineLeads.leads.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm truncate max-w-[180px]">{lead.company ?? "Name not recorded"}</p>
                          {lead.domain && <p className="text-xs text-muted-foreground">{lead.domain}</p>}
                        </div>
                      </TableCell>
                      <TableCell><FitTierBadge tier={lead.fitTier} /></TableCell>
                      <TableCell>
                        <div>
                          <p className="text-sm">{lead.maskedEmail ?? NOT_RECORDED}</p>
                          {lead.emailType && (
                            <span className="text-xs text-muted-foreground">{plainLabel(lead.emailType)}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{plainLabel(lead.vertical)}</TableCell>
                      <TableCell className="hidden lg:table-cell text-sm">{countyName(lead.countyFips)}</TableCell>
                      <TableCell className="hidden lg:table-cell text-xs">{lead.qualityScore != null ? lead.qualityScore.toFixed(0) : "—"}</TableCell>
                      <TableCell className="hidden md:table-cell">
                        {lead.readinessReason && (
                          <span className="text-sm">{plainLabel(lead.readinessReason)}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {lead.openConflictCount > 0 ? (
                          <Badge variant="destructive" className="text-xs">{lead.openConflictCount}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {lead.status === "staged" && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="min-h-11 md:min-h-9"
                                    disabled={lead.openConflictCount > 0 || promotePipelineMutation.isPending}
                                    onClick={() => setPromotingPipelineId(lead.id)}
                                  >
                                    Add to contacts
                                  </Button>
                                </TooltipTrigger>
                                {lead.openConflictCount > 0 && (
                                  <TooltipContent>
                                    <p>Resolve {plural(lead.openConflictCount, "conflict")} in the business details first.</p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </TooltipProvider>
                          )}
                          {lead.status === "staged" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="min-h-11 text-destructive md:min-h-9"
                              disabled={suppressPipelineMutation.isPending}
                              onClick={() => setSuppressing({ id: lead.id, name: lead.company ?? "this lead" })}
                            >
                              Hold back
                            </Button>
                          )}
                          {lead.status === "promoted" && (
                            <span className="text-xs text-emerald-600 flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Added
                            </span>
                          )}
                          {lead.status === "suppressed" && (
                            <span className="text-sm text-muted-foreground">Held back</span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {pipelineTotalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <p className="text-xs text-muted-foreground">
                Page {pipelinePage + 1} of {pipelineTotalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="min-h-11 min-w-11" aria-label="Previous page" onClick={() => setPipelinePage(p => p - 1)} disabled={pipelinePage === 0}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="outline" className="min-h-11 min-w-11" aria-label="Next page" onClick={() => setPipelinePage(p => p + 1)} disabled={pipelinePage >= pipelineTotalPages - 1}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bulk add by import batch */}
      <details className="rounded-lg border bg-card">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">Add a whole batch</summary>
        <div className="space-y-2 px-4 pb-4">
          <label htmlFor="promotion-batch-id" className="text-sm">Batch reference</label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="promotion-batch-id"
              value={bulkPreviewGenerationId}
              onChange={(e) => setBulkPreviewGenerationId(e.target.value)}
              className="min-h-11 w-full sm:w-96"
            />
            <Button
              variant="outline"
              className="min-h-11"
              disabled={!bulkPreviewGenerationId.trim() || bulkPreviewMutation.isPending}
              onClick={() => bulkPreviewMutation.mutate(bulkPreviewGenerationId.trim())}
            >
              {bulkPreviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" aria-hidden="true" /> : <Eye className="h-4 w-4 mr-1" aria-hidden="true" />}
              Check batch
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Shows which leads in the batch can become contacts before anything is added.</p>
        </div>
      </details>

      <ConfirmDialog
        open={suppressing !== null}
        title={`Hold back ${suppressing?.name ?? "this lead"}?`}
        description="It leaves the review list and will not be offered for contacts."
        confirmLabel="Hold back"
        destructive
        busy={suppressPipelineMutation.isPending}
        onConfirm={() => { if (suppressing) suppressPipelineMutation.mutate(suppressing.id); }}
        onClose={() => setSuppressing(null)}
      />
      {/* Pipeline promote confirmation */}
      <AlertDialog open={!!promotingPipelineId} onOpenChange={(open) => { if (!open) setPromotingPipelineId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Add this lead to contacts?</AlertDialogTitle>
            <AlertDialogDescription>
              A contact is created in the CRM only. Nothing is sent, no campaign or opportunity is started, and the contact has not agreed to marketing.
              The lead needs a confirmed email, no open conflicts and no matching contact. If something is missing, you will see what.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { if (promotingPipelineId) promotePipelineMutation.mutate(promotingPipelineId); }}
              disabled={promotePipelineMutation.isPending}
            >
              {promotePipelineMutation.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Adding</>
                : "Add to contacts"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk promote preview dialog */}
      <AlertDialog open={showBulkPreviewDialog} onOpenChange={setShowBulkPreviewDialog}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Add this batch to contacts?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p><strong className="text-foreground">{bulkPreviewData?.eligibleCount ?? 0}</strong> can be added. <strong className="text-foreground">{bulkPreviewData?.blockedCount ?? 0}</strong> cannot be added yet.</p>
                {(bulkPreviewData?.rows ?? []).filter(r => !r.eligible).length > 0 && (
                  <div>
                    <p className="text-sm font-medium mb-1">Cannot be added yet</p>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {(bulkPreviewData?.rows ?? []).filter(r => !r.eligible).map(r => (
                        <div key={r.masterLeadId} className="flex justify-between text-xs bg-muted px-2 py-1 rounded">
                          <span className="truncate">{r.company ?? "Name not recorded"}</span>
                          <span className="ml-2 text-right">{promotionBlockerLabel(r.blocker)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p>Contacts are created in the CRM only. Nothing is sent.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkPromoteMutation.isPending || (bulkPreviewData?.eligibleCount ?? 0) === 0}
              onClick={() => { if (bulkPreviewGenerationId) bulkPromoteMutation.mutate(bulkPreviewGenerationId.trim()); }}
            >
              {bulkPromoteMutation.isPending
                ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Adding</>
                : `Add ${plural(bulkPreviewData?.eligibleCount ?? 0, "lead")}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function MasterLeadDatabase() {
  const { toast } = useToast();

  // Filters
  const [statusFilter, setStatusFilter] = useState("all");
  const [verticalFilter, setVerticalFilter] = useState("all");
  const [fitTierFilter, setFitTierFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const [confirmBackfill, setConfirmBackfill] = useState(false);

  // Stats
  const statsRead = useQuery<MasterLeadStats>({
    queryKey: ["/api/master-leads/stats"],
    queryFn: async () => {
      const r = await fetch("/api/master-leads/stats", { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
  });

  // SMS status
  const { data: smsStatus } = useQuery<SmsStatus>({
    queryKey: ["/api/master-leads/sms-status"],
    queryFn: async () => {
      const r = await fetch("/api/master-leads/sms-status", { credentials: "include" });
      if (!r.ok) throw new Error("Failed");
      return r.json();
    },
  });

  // Lead list
  const leadsQueryParams = new URLSearchParams({
    ...(statusFilter !== "all" && { status: statusFilter }),
    ...(verticalFilter !== "all" && { vertical: verticalFilter }),
    ...(fitTierFilter !== "all" && { fitTier: fitTierFilter }),
    ...(sourceFilter !== "all" && { source: sourceFilter }),
    ...(search && { search }),
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
  });

  const leadsRead = useQuery<{
    rows: MasterLead[]; total: number;
  }>({
    queryKey: ["/api/master-leads/leads", statusFilter, verticalFilter, fitTierFilter, sourceFilter, search, page],
    queryFn: async () => {
      const r = await fetch(`/api/master-leads/leads?${leadsQueryParams}`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
  });

  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = statsRead;
  const { data: leadsData, isLoading: leadsLoading, refetch: refetchLeads } = leadsRead;

  // Backfill progress
  const { data: backfillProgress, refetch: refetchBackfill } = useQuery<any>({
    queryKey: ["/api/master-leads/backfill-progress"],
    queryFn: async () => {
      const r = await fetch("/api/master-leads/backfill-progress", { credentials: "include" });
      if (!r.ok) throw new Error("Failed");
      return r.json();
    },
    refetchInterval: (q) => q.state.data?.status === "running" ? 3000 : false,
  });

  // Backfill trigger
  const backfillMutation = useMutation({
    mutationFn: async () => {
      const csrf = getCsrfToken();
      const r = await fetch("/api/master-leads/backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        credentials: "include",
      });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json();
    },
    onSuccess: () => {
      toast({ title: "Copying contacts", description: "Existing contacts are being copied into this list." });
      setConfirmBackfill(false);
      setTimeout(() => refetchBackfill(), 2000);
    },
    onError: (err: Error) => {
      toast({ title: "Contacts could not be copied", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  /** Unknown until the totals are read; a status that is absent from a finished read is zero. */
  const statusCount = (...names: string[]) => stats && names.reduce((sum, name) => sum + (stats.byStatus.find((row) => row.status === name)?.count ?? 0), 0);
  const totalLeads = stats?.total;
  const stagedCount = statusCount("staged");
  const readyCount = statusCount("ready_for_internal_test", "ready_for_controlled_cohort");
  const suppressedCount = statusCount("suppressed");
  const duplicateCount = statusCount("duplicate");

  const totalPages = Math.ceil((leadsData?.total ?? 0) / PAGE_SIZE);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageTitle className="text-xl font-semibold">All imported leads</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Checked for duplicates and do not contact marks before they become contacts.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => {
              // Build the same filter params as the current view (#1079 — CSV export)
              const params = new URLSearchParams({
                ...(statusFilter !== "all" && { status: statusFilter }),
                ...(verticalFilter !== "all" && { vertical: verticalFilter }),
                ...(fitTierFilter !== "all" && { fitTier: fitTierFilter }),
                ...(sourceFilter !== "all" && { source: sourceFilter }),
                ...(search && { search }),
              });
              const a = document.createElement("a");
              a.href = `/api/master-leads/leads/export?${params}`;
              a.download = `master-leads-${statusFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }}
          >
            <Download className="h-4 w-4 mr-1" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setConfirmBackfill(true)}
            disabled={backfillMutation.isPending || backfillProgress?.status === "running"}
          >
            {backfillMutation.isPending || backfillProgress?.status === "running"
              ? <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              : <Download className="h-4 w-4 mr-1" />}
            Copy in existing contacts
          </Button>
        </div>
      </div>

      <PageReads reads={[["The lead totals", statsRead], ["The lead list", leadsRead]]} testId="lead-database" />

      {/* Backfill progress bar */}
      {backfillProgress?.status === "running" && (
        <Card className="border-blue-200 bg-blue-50 dark:bg-blue-950/20">
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
              <div className="flex-1 space-y-1">
                <p className="text-sm font-medium text-blue-800 dark:text-blue-300">
                  Copying contacts: {(backfillProgress.processed ?? 0).toLocaleString()} of {(backfillProgress.total ?? 0).toLocaleString()} checked
                </p>
                <Progress
                  value={backfillProgress.total > 0 ? (backfillProgress.processed / backfillProgress.total) * 100 : 0}
                  className="h-1.5"
                />
              </div>
              <span className="text-xs text-blue-700 shrink-0">
                {backfillProgress.inserted?.toLocaleString()} added
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmBackfill}
        title="Copy existing contacts into this list?"
        description="Every contact in the CRM is checked and any that are missing here are added, so new imports can be compared against them. Contacts are not changed and nothing is sent."
        confirmLabel="Copy contacts"
        busy={backfillMutation.isPending}
        onConfirm={() => backfillMutation.mutate()}
        onClose={() => setConfirmBackfill(false)}
      />

      <p className="text-sm" data-testid="master-lead-counts">
        <strong>{countText(totalLeads)}</strong> total, <strong>{countText(readyCount)}</strong> ready for outreach, <strong>{countText(suppressedCount)}</strong> held back, <strong>{countText(duplicateCount)}</strong> duplicates.
        {smsStatus && !smsStatus.smsEligible && (
          <span className="block text-muted-foreground">
            Text messages are off for these leads. {[!smsStatus.ghlPhoneNumberIdSet && "A GoHighLevel phone number", !smsStatus.a2pRegistrationIdSet && "carrier registration"].filter(Boolean).join(" and ").replace(/^carrier/, "Carrier") || "Setup"} must be in place first.
          </span>
        )}
      </p>

      {/* Lead table with filters */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              Leads
              {leadsData && (
                <Badge variant="secondary" className="ml-1">
                  {leadsData.total.toLocaleString()} total
                </Badge>
              )}
            </CardTitle>
            {(statusFilter !== "all" || fitTierFilter !== "all" || sourceFilter !== "all" || search) && (
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={() => { setStatusFilter("all"); setFitTierFilter("all"); setSourceFilter("all"); setSearch(""); setPage(0); }}
              >
                <XCircle className="h-3 w-3 mr-1" />
                Clear filters
              </Button>
            )}
          </div>

          {/* Filters row */}
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(14rem,1fr)_repeat(3,minmax(8rem,11rem))]">
            <Input
              aria-label="Search leads"
              placeholder="Search company, email or website"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              className="min-h-11 max-sm:col-span-full"
            />
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(0); }}>
              <SelectTrigger className="min-h-11" aria-label="Status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={fitTierFilter} onValueChange={(v) => { setFitTierFilter(v); setPage(0); }}>
              <SelectTrigger className="min-h-11" aria-label="Fit grade">
                <SelectValue placeholder="All fit grades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All fit grades</SelectItem>
                <SelectItem value="A">A</SelectItem>
                <SelectItem value="B">B</SelectItem>
                <SelectItem value="C">C</SelectItem>
                <SelectItem value="D">D</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sourceFilter} onValueChange={(v) => { setSourceFilter(v); setPage(0); }}>
              <SelectTrigger className="min-h-11" aria-label="Source">
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                {(stats?.bySource ?? []).filter(({ source }) => source).map(({ source }) => (
                  <SelectItem key={source} value={source}>{leadSourceLabel(source)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[200px]">Company</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Fit</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-center">Email</TableHead>
                  <TableHead className="text-center">Phone</TableHead>
                  <TableHead className="text-center">Text messages</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leadsLoading ? (
                  [...Array(8)].map((_, i) => (
                    <TableRow key={i}>
                      {[...Array(9)].map((_, j) => (
                        <TableCell key={j}>
                          <div className="h-4 bg-muted rounded animate-pulse" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (leadsData?.rows ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                      {leadsRead.isError ? "The lead list could not be loaded. Use Refresh to try again." : statusFilter !== "all" || fitTierFilter !== "all" || sourceFilter !== "all" || search ? "No leads match. Clear the filters to see all leads." : "No imported leads yet. Import a list to get started."}
                    </TableCell>
                  </TableRow>
                ) : (
                  (leadsData?.rows ?? []).map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell className="font-medium">
                        <div className="max-w-[180px]">
                          <p className="truncate text-sm" title={lead.company ?? undefined}>{lead.company || "Name not recorded"}</p>
                          {lead.domain && (
                            <p className="text-xs text-muted-foreground truncate">{lead.domain}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="max-w-[160px]">
                          {lead.contactName && (
                            <p className="text-xs truncate">{lead.contactName}</p>
                          )}
                          {lead.email && (
                            <p className="text-xs text-muted-foreground truncate">{lead.email}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={lead.status} />
                        {lead.suppressionReason && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{plainLabel(lead.suppressionReason)}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        {lead.fitTier ? (
                          <Badge variant={lead.fitTier === "A" ? "default" : "secondary"} className="text-xs">
                            {lead.fitTier}
                          </Badge>
                        ) : <span className="text-sm text-muted-foreground">Not graded</span>}
                      </TableCell>
                      <TableCell className="text-sm">
                        {plainLabel(lead.vertical)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {leadSourceLabel(lead.source)}
                      </TableCell>
                      <TableCell className="text-center">
                        <CheckMark value={lead.emailValid} />
                      </TableCell>
                      <TableCell className="text-center">
                        <CheckMark value={lead.phoneValid} />
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="text-sm">{smsStatus?.smsEligible && lead.smsEligible ? "On" : "Off"}</span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <p className="text-xs text-muted-foreground">
                Showing {(page * PAGE_SIZE) + 1} to {Math.min((page + 1) * PAGE_SIZE, leadsData?.total ?? 0)} of {(leadsData?.total ?? 0).toLocaleString()}
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="min-h-11 min-w-11" aria-label="Previous page" onClick={() => setPage(p => p - 1)} disabled={page === 0}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-xs">Page {page + 1} of {totalPages}</span>
                <Button size="sm" variant="outline" className="min-h-11 min-w-11" aria-label="Next page" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages - 1}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <details className="rounded-lg border bg-card">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">Breakdown by status, source, fit and industry</summary>
        <div className="space-y-4 p-4 pt-0">
      {/* Status breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              By status
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <div className="space-y-2">{[...Array(5)].map((_, i) => (
                <div key={i} className="h-4 bg-muted rounded animate-pulse" />
              ))}</div>
            ) : (
              <div className="space-y-1.5">
                {(stats?.byStatus ?? []).map(({ status, count }) => {
                  const pct = totalLeads ? Math.round((count / totalLeads) * 100) : 0;
                  const cfg = STATUS_CONFIG[status] ?? { label: plainLabel(status), color: "text-gray-700", bg: "bg-gray-100" };
                  return (
                    <div key={status} className="space-y-0.5">
                      <div className="flex justify-between text-xs">
                        <button
                          className={`font-medium hover:underline ${cfg.color}`}
                          onClick={() => { setStatusFilter(status); setPage(0); }}
                        >
                          {cfg.label}
                        </button>
                        <span className="text-muted-foreground">{count.toLocaleString()} ({pct}%)</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5">
                        <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              By source
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? <div className="h-32 bg-muted rounded animate-pulse" /> : (
              <BarBreakdown rows={stats?.bySource ?? []} labelKey="source" countKey="count" format={leadSourceLabel} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4" />
              By fit grade
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? <div className="h-32 bg-muted rounded animate-pulse" /> : (
              <BarBreakdown rows={stats?.byFitTier ?? []} labelKey="fit_tier" countKey="count" format={(tier) => tier ?? "Not graded"} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Vertical breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
              By industry
          </CardTitle>
        </CardHeader>
        <CardContent>
          {statsLoading ? <div className="h-24 bg-muted rounded animate-pulse" /> : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {(stats?.byVertical ?? []).slice(0, 8).map(({ vertical, count }) => (
                <div key={vertical} className="text-center p-3 bg-muted/40 rounded-lg">
                  <p className="text-lg font-bold">{count.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground ">{plainLabel(vertical)}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Suppression report */}
      {(stats?.suppressionReport ?? []).length > 0 && (
        <Card className="border-red-200 dark:border-red-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-red-700 dark:text-red-400">
              <Shield className="h-4 w-4" />
              Why leads are held back
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {(stats?.suppressionReport ?? []).map(({ suppression_reason, count }) => (
                <div key={suppression_reason} className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg p-3">
                  <p className="text-lg font-bold text-red-700 dark:text-red-400">{count.toLocaleString()}</p>
                  <p className="text-xs text-red-600 dark:text-red-500 mt-0.5">{plainLabel(suppression_reason)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

        </div>
      </details>
    </div>
  );
}
