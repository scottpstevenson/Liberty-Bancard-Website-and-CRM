import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { isPendingTask } from "@/lib/task-source";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { CheckCircle, Clock, AlertTriangle, FileText, RefreshCw, ClipboardList, Upload } from "lucide-react";
import { useState, useRef } from "react";
import { getCsrfToken } from "@/lib/queryClient";
import type {
  OnboardingChecklistItem,
  OnboardingChecklistItemKey,
  OnboardingChecklistItemStatus,
  MerchantOnboardingStage,
} from "@shared/schema";
import {
  ONBOARDING_CHECKLIST_ITEM_KEYS,
  ONBOARDING_CHECKLIST_ITEM_LABELS,
  MERCHANT_ONBOARDING_STAGE_KEYS,
  MERCHANT_ONBOARDING_STAGE_LABELS,
} from "@shared/schema";
import { boardingAttention, boardingNeedsAttention, boardingStatusText } from "@shared/boarding-status";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { useAuth } from "@/hooks/use-auth";
import { getDealCardIdentity } from "@/lib/deal-identity";

type BoardEntry = {
  deal: {
    id: number;
    name: string | null;
    stage: string | null;
    contactId: number | null;
    boardingStatus: string | null;
    mid: string | null;
    createdAt: string | null;
  };
  contact: {
    id: number;
    firstName: string | null;
    lastName: string | null;
    companyName: string | null;
    email: string | null;
    phone: string | null;
  } | null;
  checklistItems: OnboardingChecklistItem[];
  stats: {
    totalItems: number;
    approvedItems: number;
    pendingItems: number;
    overdueItems: number;
    progressPct: number;
  };
};

type KpiData = {
  totalActive: number;
  pendingDocs: number;
  overdueItems: number;
  completedThisMonth: number;
};

const STATUS_CONFIG: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: React.ComponentType<{ className?: string }> }> = {
  not_requested: { label: "Not requested", variant: "outline", icon: Clock },
  requested: { label: "Requested", variant: "default", icon: Clock },
  received: { label: "Received", variant: "secondary", icon: FileText },
  approved: { label: "Approved", variant: "default", icon: CheckCircle },
  rejected: { label: "Rejected", variant: "destructive", icon: AlertTriangle },
};

function ChecklistRow({
  dealId,
  itemKey,
  item,
  canApprove,
}: {
  dealId: number;
  itemKey: OnboardingChecklistItemKey;
  item: OnboardingChecklistItem | undefined;
  canApprove: boolean;
}) {
  const { toast } = useToast();
  const label = ONBOARDING_CHECKLIST_ITEM_LABELS[itemKey];
  const currentStatus = (item?.status || "not_requested") as OnboardingChecklistItemStatus;
  const config = STATUS_CONFIG[currentStatus] ?? STATUS_CONFIG.not_requested;
  const StatusIcon = config.icon;

  const mutation = useMutation({
    mutationFn: async (newStatus: string) => {
      const res = await apiRequest("PATCH", `/api/deals/${dealId}/onboarding-checklist/${itemKey}`, { status: newStatus });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/onboarding-board"] });
    },
    onError: (err: any) => {
      toast({ title: "Status not saved", description: plainError(err), variant: "destructive" });
    },
  });

  const availableStatuses = ["not_requested", "requested", "received", ...(canApprove ? ["approved", "rejected"] : [])];

  return (
    <div className="flex items-center justify-between gap-2 py-1.5" data-testid={`checklist-row-${dealId}-${itemKey}`}>
      <div className="flex items-center gap-2 min-w-0">
        <StatusIcon className={`w-4 h-4 shrink-0 ${currentStatus === "approved" ? "text-emerald-600 dark:text-emerald-400" : currentStatus === "rejected" ? "text-red-500" : currentStatus === "received" ? "text-blue-500" : "text-muted-foreground"}`} />
        <span className="text-sm">{label}</span>
      </div>
      <Select
        value={currentStatus}
        onValueChange={(val) => mutation.mutate(val)}
        disabled={mutation.isPending}
      >
        <SelectTrigger aria-label={`${label}: status`} className="min-h-11 w-[150px] shrink-0 text-base md:text-sm" data-testid={`select-status-${dealId}-${itemKey}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {availableStatuses.map((s) => (
            <SelectItem key={s} value={s} >
              {STATUS_CONFIG[s]?.label ?? s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function WorkflowStageProgress({ dealId }: { dealId: number }) {
  const { data: stages = [], isError, isLoading, refetch } = useQuery<MerchantOnboardingStage[]>({
    queryKey: [`/api/deals/${dealId}/onboarding-stages`],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/deals/${dealId}/onboarding-stages`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Workflow stages unavailable");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Invalid workflow stages");
      return rows;
    },
  });

  if (isError) return <CrmDataState state="unavailable" message="Onboarding steps could not be loaded." onRetry={()=>void refetch()}/>;
  if (isLoading) return <CrmDataState state="loading" message="Loading steps…"/>;
  if (stages.length === 0) return <p className="text-sm text-muted-foreground">No onboarding steps started.</p>;

  const complete = stages.filter(s => s.status === "complete").length;
  const total = MERCHANT_ONBOARDING_STAGE_KEYS.length;
  const pct = Math.round((complete / total) * 100);
  const inProgress = stages.find(s => s.status === "in_progress");
  const blocked = stages.filter(s => s.status === "blocked").length;

  return (
    <div className="space-y-1.5" data-testid={`workflow-stages-${dealId}`}>
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1 text-muted-foreground font-medium">
          <ClipboardList className="w-3 h-3" />
          Onboarding steps
        </span>
        <span className="text-muted-foreground">{complete} of {total} done</span>
      </div>
      <Progress label="Workflow steps done" value={pct} className="h-1" data-testid={`workflow-progress-${dealId}`} />
      <div className="flex flex-wrap gap-1.5">
        {inProgress && (
          <Badge variant="secondary" className="text-xs px-1.5">
            Now: {MERCHANT_ONBOARDING_STAGE_LABELS[inProgress.stageKey as keyof typeof MERCHANT_ONBOARDING_STAGE_LABELS] || inProgress.stageKey}
          </Badge>
        )}
        {blocked > 0 && (
          <Badge variant="destructive" className="text-xs px-1.5">
            {blocked} blocked
          </Badge>
        )}
      </div>
    </div>
  );
}

function DealChecklistCard({ entry, canApprove }: { entry: BoardEntry; canApprove: boolean }) {
  const { deal, contact, checklistItems, stats, documentsCount } = entry as any;
  const { toast } = useToast();
  const { user } = useAuth();

  const { data: dealTasks, isLoading:tasksLoading, isError: tasksError, refetch: retryTasks } = useQuery<{ id: number; title: string; status: string | null; dueDate: string | null; effectiveState?: string; authorityState?: string }[]>({
    queryKey: ["/api/tasks", { dealId: deal.id }],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/tasks?dealId=${deal.id}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Deal tasks unavailable");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Invalid deal tasks");
      rows.forEach(isPendingTask);
      return rows;
    },
  });

  const nearestSlaDue = (() => {
    if (!dealTasks || dealTasks.length === 0) return null;
    const now = Date.now();
    const upcoming = dealTasks
      .filter(t => t.dueDate && isPendingTask(t) && new Date(t.dueDate).getTime() >= now)
      .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime());
    if (upcoming.length === 0) return null;
    return new Date(upcoming[0].dueDate!);
  })();

  const initMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/deals/${deal.id}/onboarding-checklist/init`, {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/onboarding-board"] });
      toast({ title: "Checklist started" });
    },
    onError: (err: any) => {
      toast({ title: "Checklist not started", description: plainError(err), variant: "destructive" });
    },
  });

  const { primary: cardPrimary, secondary: cardSecondary } = getDealCardIdentity(deal, contact || undefined);

  const overdueFlag = stats.overdueItems > 0;

  return (
    <Card className={`${overdueFlag ? "border-amber-400 dark:border-amber-600" : ""}`} data-testid={`deal-card-${deal.id}`}>
      {tasksError && <CrmDataState state="unavailable" message="Tasks could not be loaded." onRetry={()=>void retryTasks()}/>}
      <CardHeader className="pb-2 px-4 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-sm font-semibold truncate" data-testid={`text-merchant-name-${deal.id}`}>
              {cardPrimary}
            </CardTitle>
            {cardSecondary && (
              <p className="text-xs text-muted-foreground truncate mt-0.5" data-testid={`text-merchant-secondary-${deal.id}`}>
                {cardSecondary}
              </p>
            )}
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {deal.stage && (
                <Badge variant="secondary" className="text-xs" data-testid={`badge-stage-${deal.id}`}>
                  {deal.stage}
                </Badge>
              )}
              {deal.boardingStatus && (() => {
                const cfg = boardingStatusText(deal.boardingStatus);
                return (
                  <Badge variant={cfg.tone} className="whitespace-normal text-xs" data-testid={`badge-boarding-${deal.id}`}>
                    {cfg.label}
                  </Badge>
                );
              })()}
              {deal.mid && (() => {
                const isAdminOnly = user?.role === "admin";
                const midDisplay = isAdminOnly ? deal.mid : `****${deal.mid.slice(-4)}`;
                return (
                  <Badge variant="outline" className="text-xs font-mono text-green-700 dark:text-green-400 border-green-300" data-testid={`badge-mid-${deal.id}`}>
                    Merchant ID {midDisplay}
                  </Badge>
                );
              })()}
              {typeof documentsCount === "number" && documentsCount > 0 && (
                <Badge variant="outline" className="text-xs text-indigo-600 border-indigo-300" data-testid={`badge-docs-count-${deal.id}`}>
                  {plural(documentsCount, "file")}
                </Badge>
              )}
              {overdueFlag && (
                <Badge variant="outline" className="text-xs text-amber-600 border-amber-400" data-testid={`badge-overdue-${deal.id}`}>
                  <AlertTriangle className="w-3 h-3 mr-1" />
                  {stats.overdueItems} overdue
                </Badge>
              )}
              {!tasksLoading && !tasksError && nearestSlaDue && (
                <Badge variant="outline" className="text-xs text-blue-600 border-blue-300" data-testid={`badge-next-sla-${deal.id}`}>
                  <Clock className="w-3 h-3 mr-1" />
                  Next task due {formatBusinessDate(nearestSlaDue)}
                </Badge>
              )}
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-primary" data-testid={`text-progress-pct-${deal.id}`}>{stats.totalItems ? `${stats.progressPct}%` : "—"}</p>
            <p className="text-xs text-muted-foreground">{stats.totalItems ? `${stats.approvedItems} of ${stats.totalItems} approved` : "No checklist"}</p>
          </div>
        </div>
        {stats.totalItems > 0 && <Progress value={stats.progressPct} className="h-1.5 mt-2" aria-label={`${stats.progressPct}% of documents approved`} data-testid={`progress-bar-${deal.id}`} />}
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-4">
        {boardingNeedsAttention(deal.boardingStatus) && (() => {
          const { reason, next } = boardingAttention(deal.boardingStatus!);
          return (
            <div className="space-y-2 rounded-lg border border-destructive/40 p-3 text-sm" data-testid={`attention-boarding-${deal.id}`}>
              <p>{deal.boardingStatus === "dead_letter" ? "The application did not reach the processor." : reason} {next}</p>
              <Button variant="outline" size="sm" className="min-h-11" asChild><Link href="/dashboard/boarding">See why on Boarding</Link></Button>
            </div>
          );
        })()}
        {/* Workflow Stage Progress */}
        <WorkflowStageProgress dealId={deal.id} />

        {checklistItems.length === 0 ? (
          <div className="text-center py-2">
            <p className="text-xs text-muted-foreground mb-2">No document checklist yet.</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => initMutation.mutate()}
              disabled={initMutation.isPending}
              className="min-h-11"
              data-testid={`button-init-checklist-${deal.id}`}
            >
              {initMutation.isPending ? <RefreshCw className="w-3 h-3 mr-1 animate-spin" /> : <FileText className="w-3 h-3 mr-1" />}
              Start checklist
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {ONBOARDING_CHECKLIST_ITEM_KEYS.map((key) => {
              const item = (checklistItems as any[]).find((i: any) => i.itemKey === key);
              return (
                <ChecklistRow
                  key={key}
                  dealId={deal.id}
                  itemKey={key}
                  item={item}
                  canApprove={canApprove}
                />
              );
            })}
          </div>
        )}

        {/* Inline document upload — attaches file to this deal/contact (#441) */}
        <InlineDocUpload dealId={deal.id} contactId={deal.contactId} />
      </CardContent>
    </Card>
  );
}

/** Compact document upload widget embedded in each onboarding deal card. */
function InlineDocUpload({ dealId, contactId }: { dealId: number; contactId: number | null }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (file: File) => {
    if (!contactId) {
      toast({ title: "Link a contact first", description: "Documents are stored with the contact, and this deal has none.", variant: "destructive" });
      return;
    }
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("contactId", String(contactId));
      formData.append("dealId", String(dealId));
      formData.append("category", "Onboarding Document");

      const headers: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;

      const res = await fetch("/api/merchant-documents/upload", {
        method: "POST",
        headers,
        credentials: "include",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "" }));
        throw new Error(err.message || "The file could not be uploaded. Try again.");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/onboarding-board"] });
      toast({ title: "Document uploaded", description: file.name });
    } catch (err: any) {
      toast({ title: "Document not uploaded", description: plainError(err), variant: "destructive" });
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="pt-1">
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
        className="hidden"
        data-testid={`input-inline-upload-${dealId}`}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
      />
      <Button
        size="sm"
        variant="ghost"
        className="min-h-11 w-full text-muted-foreground hover:text-foreground"
        onClick={() => fileRef.current?.click()}
        disabled={isUploading || !contactId}
        data-testid={`button-inline-upload-${dealId}`}
      >
        {isUploading
          ? <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
          : <Upload className="w-3 h-3 mr-1" />}
        {isUploading ? "Uploading…" : "Upload document"}
      </Button>
    </div>
  );
}

export default function OnboardingBoard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [stageFilter, setStageFilter] = useState<string>("all");
  const canApprove = user?.role === "admin" || user?.role === "manager";

  const { data: boardData, isLoading: boardLoading, isError: boardError, refetch } = useQuery<BoardEntry[]>({
    queryKey: ["/api/onboarding-board"],
    queryFn: async () => {
      const res = await fetch("/api/onboarding-board", { credentials: "include" });
      if (!res.ok) throw new Error("Checklists could not be loaded");
      return res.json();
    },
    refetchInterval: 60000,
  });

  const { data: kpis, isError: kpiError, refetch: retryKpis } = useQuery<KpiData>({
    queryKey: ["/api/operator/onboarding-kpis"],
    queryFn: async () => {
      const res = await fetch("/api/operator/onboarding-kpis", { credentials: "include" });
      if (!res.ok) throw new Error("Totals could not be loaded");
      return res.json();
    },
    refetchInterval: 60000,
  });

  const stages = ["all", ...Array.from(new Set((boardData || []).map((e) => e.deal.stage || "No stage")))];

  const filtered = (boardData || []).filter(
    (e) => stageFilter === "all" || (e.deal.stage || "No stage") === stageFilter
  );

  const sortedEntries = [...filtered].sort((a, b) => {
    if (b.stats.overdueItems !== a.stats.overdueItems) return b.stats.overdueItems - a.stats.overdueItems;
    return a.stats.progressPct - b.stats.progressPct;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold" data-testid="text-board-title">Document checklists</h2>
        </div>
        <Button
          variant="outline"
          className="min-h-11"
          onClick={async () => {
            const [board,kpi]=await Promise.all([refetch(),retryKpis()]);
            toast({title:board.isError || kpi.isError ? "Not fully refreshed" : "Refreshed",
              description:board.isError || kpi.isError ? "Some figures could not be loaded. Try again in a moment." : undefined,
              variant:board.isError || kpi.isError ? "destructive" : "default"});
          }}
          data-testid="button-refresh-board"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </Button>
      </div>

      {kpiError && <CrmDataState state="unavailable" message="The totals could not be loaded. The checklists below are still correct." onRetry={()=>void retryKpis()}/>}
      {!kpiError && <MerchantStatLine label="Checklist totals" testId="kpi-grid" items={([
        ["In onboarding", kpis?.totalActive], ["Documents to collect", kpis?.pendingDocs], ["No update in 2 days", kpis?.overdueItems], ["Approved this month", kpis?.completedThisMonth],
      ] as Array<[string, number | undefined]>).map(([label, value]) => {
        const id = label.toLowerCase().replace(/\s/g, "-");
        return { label: label.charAt(0).toLowerCase() + label.slice(1), value: value ?? "—", testId: `kpi-value-${id}`, itemTestId: `kpi-card-${id}`, tone: label === "No update in 2 days" && value ? "danger" as const : undefined };
      })} />}

      <div className="flex items-center gap-3 flex-wrap">
        <Select value={stageFilter} onValueChange={setStageFilter}>
          <SelectTrigger className="w-[200px]" aria-label="Stage" data-testid="select-stage-filter">
            <SelectValue placeholder="Filter by stage" />
          </SelectTrigger>
          <SelectContent>
            {stages.map((s) => (
              <SelectItem key={s} value={s}>
                {s === "all" ? "All stages" : s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground" data-testid="text-deal-count">
          {sortedEntries.length} {sortedEntries.length === 1 ? "deal" : "deals"}
        </p>
      </div>

      {boardError ? <CrmDataState state="unavailable" message="Checklists could not be loaded." onRetry={()=>void refetch()}/> : boardLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-56" />)}
        </div>
      ) : sortedEntries.length === 0 ? (
        <Card data-testid="card-empty-board">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-4">
            <CheckCircle className="w-12 h-12 text-muted-foreground" />
            <div className="text-center space-y-1">
              <h3 className="text-lg font-semibold">No merchants in onboarding</h3>
              <p className="text-sm text-muted-foreground">
                {stageFilter !== "all" ? "Choose another stage." : "Go to By stage and use New onboarding to start one from a won deal."}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="board-grid">
          {sortedEntries.map((entry) => (
            <DealChecklistCard key={entry.deal.id} entry={entry} canApprove={canApprove} />
          ))}
        </div>
      )}
    </div>
  );
}
