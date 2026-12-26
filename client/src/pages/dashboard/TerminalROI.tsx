import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { DetailList, DisclosureRow } from "@/components/crm/DisclosureRow";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import {
  Monitor, 
  RefreshCw, Download, Settings, Plus, Pencil, Trash2, Loader2,
  ShieldCheck, ShieldAlert, ShieldX, MoreHorizontal,
} from "lucide-react";
import { formatBusinessDateTime, formatMoney } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { exportToCSV } from "@/lib/export-csv";
import type { EquipmentModel } from "@shared/schema";

interface ReportRow {
  dealId: number;
  merchantName: string;
  terminalModel: string | null;
  terminalCost: number | null;
  monthlyVolume: number | null;
  monthlyGP: number | null;
  paybackMonths: number | null;
  tier: "green" | "yellow" | "red" | "unknown";
  paybackStatus: "on_track" | "paid_off" | "at_risk" | "unknown";
  stage: string;
  terminalApprovalStatus: string;
  closedAt: string | null;
}

interface ReportSummary {
  totalRecommendations: number;
  totalDeployedTerminals: null;
  totalCost: null;
  forecastCost: number | null;
  thisMonthCount: number;
  thisMonthCost: number | null;
  atRiskCount: number;
  paidOffCount: null;
  greenCount: number;
  yellowCount: number;
  redCount: number;
}

interface RoiReport {
  meta: { total: number; page: number; pageSize: number };
  rows: ReportRow[];
  summary: ReportSummary;
  config: { greenThresholdMonths: number; yellowThresholdMonths: number };
  generatedAt: string;
}

const tierLabel: Record<string, string> = {
  green: "Quick payback",
  yellow: "Slow payback",
  red: "Very slow payback",
  unknown: "Not enough data",
};

const approvalLabel: Record<string, string> = { approved: "Approved", pending_approval: "Waiting for approval", rejected: "Rejected" };

const tierBadge = (tier: string) => {
  if (tier === "green") return <Badge className="bg-green-100 text-green-700 border-green-200 no-default-hover-elevate no-default-active-elevate">{tierLabel[tier]}</Badge>;
  if (tier === "yellow") return <Badge className="bg-amber-100 text-amber-700 border-amber-200 no-default-hover-elevate no-default-active-elevate">{tierLabel[tier]}</Badge>;
  if (tier === "red") return <Badge className="bg-red-100 text-red-700 border-red-200 no-default-hover-elevate no-default-active-elevate">{tierLabel[tier]}</Badge>;
  return <Badge variant="secondary" className="no-default-hover-elevate no-default-active-elevate">{tierLabel.unknown}</Badge>;
};

const approvalBadge = (status: string) => {
  if (status === "approved") return <span className="inline-flex items-center gap-1 text-xs text-green-700"><ShieldCheck className="w-3.5 h-3.5" /> Approved</span>;
  if (status === "pending_approval") return <span className="inline-flex items-center gap-1 text-xs text-amber-700"><ShieldAlert className="w-3.5 h-3.5" /> Waiting for approval</span>;
  if (status === "rejected") return <span className="inline-flex items-center gap-1 text-xs text-red-700"><ShieldX className="w-3.5 h-3.5" /> Rejected</span>;
  return <span className="text-xs text-muted-foreground">Not requested</span>;
};

export default function TerminalROI() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isManagerOrAdmin = user?.role === "admin" || user?.role === "manager";

  const [configOpen, setConfigOpen] = useState(false);
  const moreActionButtonRef = useRef<HTMLButtonElement>(null);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [deletingModel, setDeletingModel] = useState<EquipmentModel | null>(null);
  const [editModel, setEditModel] = useState<EquipmentModel | null>(null);
  const [newModelForm, setNewModelForm] = useState({ name: "", category: "Terminal", description: "", msrp: "", libertyCost: "", isActive: true });
  const [greenThreshold, setGreenThreshold] = useState("");
  const [yellowThreshold, setYellowThreshold] = useState("");
  const [filterTier, setFilterTier] = useState<string>("all");
  const [reportPage, setReportPage] = useState(0);

  const { data: report, isLoading, isError, refetch, isFetching } = useQuery<RoiReport>({
    queryKey: ["/api/admin/terminal-roi-report", reportPage],
    queryFn: async () => {
      const response = await fetch(`/api/admin/terminal-roi-report?page=${reportPage}`, { credentials: "include" });
      if (!response.ok) throw new Error("Terminal recommendation report unavailable");
      return response.json();
    },
    enabled: isManagerOrAdmin,
  });

  const { data: config, refetch: refetchConfig } = useQuery<{ greenThresholdMonths: number; yellowThresholdMonths: number }>({
    queryKey: ["/api/admin/terminal-economics-config"],
    enabled: isManagerOrAdmin,
  });
  // Opening the form shows the limits in use.
  useEffect(() => {
    if (!configOpen || !config) return;
    setGreenThreshold(String(config.greenThresholdMonths));
    setYellowThreshold(String(config.yellowThresholdMonths));
  }, [configOpen, config]);

  const { data: models, refetch: refetchModels } = useQuery<EquipmentModel[]>({
    queryKey: ["/api/equipment-models"],
  });

  const saveConfigMutation = useMutation({
    mutationFn: (data: { greenThresholdMonths: number; yellowThresholdMonths: number }) =>
      apiRequest("POST", "/api/admin/terminal-economics-config", data),
    onSuccess: () => {
      toast({ title: "Payback limits saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/terminal-economics-config"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/terminal-roi-report"] });
      setConfigOpen(false);
    },
    onError: (e: any) => toast({ title: "Payback limits were not saved", description: plainError(e), variant: "destructive" }),
  });

  const createModelMutation = useMutation({
    mutationFn: (data: typeof newModelForm) =>
      apiRequest("POST", "/api/equipment-models", {
        name: data.name,
        category: data.category,
        description: data.description || null,
        msrp: Number(data.msrp),
        libertyCost: Number(data.libertyCost),
        isActive: data.isActive,
      }),
    onSuccess: () => {
      toast({ title: "Model added" });
      queryClient.invalidateQueries({ queryKey: ["/api/equipment-models"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/terminal-roi-report"] });
      setNewModelForm({ name: "", category: "Terminal", description: "", msrp: "", libertyCost: "", isActive: true });
    },
    onError: (e: any) => toast({ title: "The model was not added", description: plainError(e), variant: "destructive" }),
  });

  const updateModelMutation = useMutation({
    mutationFn: ({ id, ...data }: Partial<EquipmentModel> & { id: number }) =>
      apiRequest("PUT", `/api/equipment-models/${id}`, data),
    onSuccess: () => {
      toast({ title: "Model saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/equipment-models"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/terminal-roi-report"] });
      setEditModel(null);
    },
    onError: (e: any) => toast({ title: "The model was not saved", description: plainError(e), variant: "destructive" }),
  });

  const deleteModelMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/equipment-models/${id}`),
    onSuccess: () => {
      setDeletingModel(null);
      toast({ title: "Model deleted" });
      queryClient.invalidateQueries({ queryKey: ["/api/equipment-models"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/terminal-roi-report"] });
    },
    onError: (e: any) => { setDeletingModel(null); return toast({ title: "The model was not deleted", description: plainError(e), variant: "destructive" }); },
  });

  const rows = report?.rows ?? [];
  const filteredRows = filterTier === "all" ? rows : rows.filter((r) => r.tier === filterTier);
  const summary = report?.summary;
  const measured = summary ? summary.greenCount + summary.yellowCount + summary.redCount : 0;

  const handleExport = () => {
    if (!report || isFetching || isError) return;
    exportToCSV(
      filteredRows.map((r) => ({
        dealId: r.dealId,
        merchant: r.merchantName,
        model: r.terminalModel,
        cost: r.terminalCost?.toFixed(2) ?? "Not recorded",
        monthlyGP: r.monthlyGP?.toFixed(2) ?? "Not recorded",
        paybackMonths: r.paybackMonths ?? "Not enough data",
        tier: tierLabel[r.tier] ?? tierLabel.unknown,
        stage: r.stage,
        approval: approvalLabel[r.terminalApprovalStatus] ?? "Not requested",
        asOf: formatBusinessDateTime(report.generatedAt),
      })),
      "terminal-payback",
      [
        { key: "dealId", label: "Deal ID" },
        { key: "merchant", label: "Merchant" },
        { key: "model", label: "Terminal" },
        { key: "cost", label: "Terminal Cost ($)" },
        { key: "monthlyGP", label: "Estimated monthly profit ($)" },
        { key: "paybackMonths", label: "Payback (months)" },
        { key: "tier", label: "Payback speed" },
        { key: "stage", label: "Stage" },
        { key: "approval", label: "Approval" },
        { key: "asOf", label: "As of" },
      ]
    );
  };

  if (!isManagerOrAdmin) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <p>Only managers and admins can open this report.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="terminal-roi-page">
      <CrmPageHeader
        headingLevel={2}
        title="Terminal payback"
        description="How long a recommended terminal takes to pay for itself, from the estimates on each deal"
        primaryAction={
          <Button variant="outline" onClick={handleExport} disabled={!report || isFetching || isError} className="gap-2" data-testid="button-export-report">
            <Download className="w-4 h-4" /> Export CSV
          </Button>
        }
        secondaryActions={
          <>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching} className="gap-2" data-testid="button-refresh-report">
              {isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Refresh
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={moreActionButtonRef} variant="outline" aria-label="More terminal report actions" className="gap-2" data-testid="button-terminal-report-more">
                  <MoreHorizontal className="w-4 h-4" />
                  <span className="hidden sm:inline">More</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                if (configOpen || modelsOpen) event.preventDefault();
              }}>
                <DropdownMenuItem onClick={() => setModelsOpen(true)} data-testid="button-manage-models">
                  <Monitor className="mr-2 h-4 w-4" /> Terminal models
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { setConfigOpen(true); refetchConfig(); }} data-testid="button-configure-thresholds">
                  <Settings className="mr-2 h-4 w-4" /> Payback limits
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
      ) : !isError && summary && (
        <dl className="grid grid-cols-2 gap-4 rounded-xl border bg-card p-4 sm:grid-cols-4">
          {([
            ["stat-total-terminals", "Terminals recommended", summary.totalRecommendations, !summary.totalRecommendations ? "" : summary.forecastCost === null ? "Cost not recorded on every deal" : `${formatMoney(Math.round(summary.forecastCost))} estimated cost`],
            ["stat-this-month", "Won this month", summary.thisMonthCount, !summary.thisMonthCount ? "" : summary.thisMonthCost === null ? "Cost not recorded on every deal" : `${formatMoney(Math.round(summary.thisMonthCost))} estimated cost`],
            ["stat-paid-off", "Quick or slow payback", measured ? summary.greenCount + summary.yellowCount : "—", measured ? `${summary.greenCount} quick, ${summary.yellowCount} slow` : "Needs a cost and a profit estimate"],
            ["stat-at-risk", "Very slow payback", measured ? summary.atRiskCount : "—", [report?.config && `Over ${report.config.yellowThresholdMonths} months`, measured < summary.totalRecommendations && measured > 0 && `${summary.totalRecommendations - measured} without enough data`].filter(Boolean).join(" · ")],
          ] as const).map(([id, label, value, note]) => <div key={id} data-testid={id}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className={`text-2xl font-semibold tabular-nums ${id === "stat-at-risk" && Number(value) > 0 ? "text-destructive" : ""}`}>{value}</dd>
            <dd className="text-xs text-muted-foreground">{note}</dd>
          </div>)}
        </dl>
      )}

      <Card data-testid="card-roi-table">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base">By deal</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {["all", "green", "yellow", "red"].map((t) => (
                <button
                  key={t}
                  onClick={() => setFilterTier(t)}
                  aria-pressed={filterTier === t}
                  className={`min-h-11 min-w-11 text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    filterTier === t
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border text-muted-foreground hover:border-primary/50"
                  }`}
                  data-testid={`filter-tier-${t}`}
                >
                  {t === "all" ? "All" : tierLabel[t]}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isError ? (
            <div role="alert" className="p-4 text-sm text-destructive" data-testid="terminal-report-error">
              The terminal report could not be loaded. Select Refresh to try again.
            </div>
          ) : isLoading ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="px-4 text-center py-12 text-muted-foreground text-sm" data-testid="text-no-terminal-data">
              <Monitor className="w-8 h-8 mx-auto mb-2 opacity-40" />
              {filterTier === "all" ? "No deal has a recommended terminal yet. Add one on the deal to see its payback." : "No deals on this page match this filter."}
            </div>
          ) : (
            <>
            <ul className="divide-y px-4 md:hidden">
              {filteredRows.map((row) => (
                <DisclosureRow key={row.dealId} testId={`card-terminal-${row.dealId}`} title={row.merchantName} meta={row.terminalModel || "Terminal not recorded"}
                  value={row.paybackMonths != null ? `${row.paybackMonths} ${row.paybackMonths === 1 ? "month" : "months"}` : "—"} valueNote={tierLabel[row.tier] ?? tierLabel.unknown}>
                  <DetailList items={[["Terminal cost", formatMoney(row.terminalCost)], ["Monthly profit", formatMoney(row.monthlyGP)], ["Approval", approvalLabel[row.terminalApprovalStatus] ?? "Not requested"], ["Stage", row.stage]]} />
                </DisclosureRow>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground">Merchant</th>
                    <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground">Terminal</th>
                    <th className="text-right py-3 px-4 text-xs font-medium text-muted-foreground">Cost</th>
                    <th className="text-right py-3 px-4 text-xs font-medium text-muted-foreground">Monthly profit</th>
                    <th className="text-center py-3 px-4 text-xs font-medium text-muted-foreground">Payback</th>
                    <th className="text-center py-3 px-4 text-xs font-medium text-muted-foreground">Payback speed</th>
                    <th className="text-center py-3 px-4 text-xs font-medium text-muted-foreground">Approval</th>
                    <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground">Stage</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.dealId} className="border-b last:border-0 hover:bg-muted/30 transition-colors" data-testid={`row-terminal-${row.dealId}`}>
                      <td className="py-3 px-4 font-medium">{row.merchantName}</td>
                      <td className="py-3 px-4 text-muted-foreground">{row.terminalModel || "Not recorded"}</td>
                      <td className="py-3 px-4 text-right">{formatMoney(row.terminalCost)}</td>
                      <td className="py-3 px-4 text-right">{formatMoney(row.monthlyGP)}</td>
                      <td className="py-3 px-4 text-center">
                        {row.paybackMonths != null ? (
                          <span className="inline-flex items-center gap-1 text-xs">
                                                        {row.paybackMonths} {row.paybackMonths === 1 ? "month" : "months"}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="py-3 px-4 text-center">{tierBadge(row.tier)}</td>
                      <td className="whitespace-nowrap py-3 px-4 text-center">{approvalBadge(row.terminalApprovalStatus)}</td>
                      <td className="py-3 px-4 text-xs text-muted-foreground">{row.stage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {report && (
        <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground" data-testid="text-report-generated-at">
          <span>As of {formatBusinessDateTime(report.generatedAt)}.{report.config && <> Quick is up to {report.config.greenThresholdMonths} months, slow is up to {report.config.yellowThresholdMonths}.</>} Estimates only; actual money recovered is not recorded.</span>
          {report.meta.total > report.meta.pageSize && <span className="flex items-center gap-2">Page {reportPage + 1} of {Math.ceil(report.meta.total / report.meta.pageSize)}. The filter and export cover this page.
            <Button variant="outline" className="min-h-11" disabled={reportPage === 0 || isFetching} onClick={() => setReportPage(page => page - 1)}>Previous</Button>
            <Button variant="outline" className="min-h-11" disabled={(reportPage + 1) * report.meta.pageSize >= report.meta.total || isFetching} onClick={() => setReportPage(page => page + 1)}>Next</Button></span>}
        </footer>
      )}

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent data-testid="dialog-threshold-config" onCloseAutoFocus={(event) => {
          event.preventDefault();
          moreActionButtonRef.current?.focus();
        }}>
          <DialogHeader>
            <DialogTitle>Payback limits</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              A terminal that takes longer than the second limit to pay for itself needs manager approval.
            </p>
            <div className="space-y-2">
              <Label htmlFor="quick-limit">Quick payback, up to (months)</Label>
              <Input
                id="quick-limit"
                type="number"
                min={1}
                value={greenThreshold}
                onChange={(e) => setGreenThreshold(e.target.value)}
                placeholder="e.g. 6"
                data-testid="input-green-threshold"
              />
              <p className="text-xs text-muted-foreground">Terminals that pay for themselves within this time.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="slow-limit">Slow payback, up to (months)</Label>
              <Input
                id="slow-limit"
                type="number"
                min={1}
                value={yellowThreshold}
                onChange={(e) => setYellowThreshold(e.target.value)}
                placeholder="e.g. 12"
                data-testid="input-yellow-threshold"
              />
              <p className="text-xs text-muted-foreground">Anything longer is “very slow” and needs approval.</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setConfigOpen(false)}>Cancel</Button>
              <Button
                disabled={saveConfigMutation.isPending}
                onClick={() => {
                  const g = parseInt(greenThreshold);
                  const y = parseInt(yellowThreshold);
                  if (!g || !y || g <= 0 || y <= g) {
                    toast({ title: "The slow limit must be longer than the quick limit", variant: "destructive" });
                    return;
                  }
                  saveConfigMutation.mutate({ greenThresholdMonths: g, yellowThresholdMonths: y });
                }}
                data-testid="button-save-thresholds"
              >
                {saveConfigMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={modelsOpen} onOpenChange={(o) => { setModelsOpen(o); if (!o) setEditModel(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" data-testid="dialog-equipment-models" onCloseAutoFocus={(event) => {
          event.preventDefault();
          moreActionButtonRef.current?.focus();
        }}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Monitor className="w-5 h-5" />
              Terminal models
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="border rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/40 border-b">
                    <th className="text-left py-2.5 px-3 text-xs font-medium text-muted-foreground">Name</th>
                    <th className="text-left py-2.5 px-3 text-xs font-medium text-muted-foreground">Category</th>
                    <th className="text-right py-2.5 px-3 text-xs font-medium text-muted-foreground">List price</th>
                    <th className="text-right py-2.5 px-3 text-xs font-medium text-muted-foreground">Our cost</th>
                    <th className="text-center py-2.5 px-3 text-xs font-medium text-muted-foreground">Active</th>
                    <th className="py-2.5 px-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {models?.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No models yet. Add one below so payback can be worked out.</td></tr>}
                  {(models || []).map((m) => (
                    <tr key={m.id} className="border-b last:border-0" data-testid={`row-model-${m.id}`}>
                      {editModel?.id === m.id ? (
                        <td colSpan={6} className="py-3 px-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                              <Label htmlFor="input-edit-model-name">Name</Label>
                              <Input id="input-edit-model-name" value={editModel.name} onChange={(e) => setEditModel({ ...editModel, name: e.target.value })} data-testid="input-edit-model-name" />
                            </div>
                            <div>
                              <Label htmlFor="input-edit-model-category">Category</Label>
                              <Input id="input-edit-model-category" value={editModel.category || ""} onChange={(e) => setEditModel({ ...editModel, category: e.target.value })} data-testid="input-edit-model-category" />
                            </div>
                            <div>
                              <Label className="text-xs">Active</Label>
                              <div className="flex items-center gap-2 mt-1.5">
                                <Switch aria-label="Active" checked={editModel.isActive} onCheckedChange={(v) => setEditModel({ ...editModel, isActive: v })} data-testid="switch-edit-model-active" />
                                <span className="text-sm">{editModel.isActive ? "Yes" : "No"}</span>
                              </div>
                            </div>
                            <div>
                              <Label htmlFor="input-edit-model-msrp">List price ($)</Label>
                              <Input id="input-edit-model-msrp" type="number" value={editModel.msrp} onChange={(e) => setEditModel({ ...editModel, msrp: Number(e.target.value) })} data-testid="input-edit-model-msrp" />
                            </div>
                            <div>
                              <Label htmlFor="input-edit-model-cost">Our cost ($)</Label>
                              <Input id="input-edit-model-cost" type="number" value={editModel.libertyCost} onChange={(e) => setEditModel({ ...editModel, libertyCost: Number(e.target.value) })} data-testid="input-edit-model-cost" />
                            </div>
                            <div className="sm:col-span-2 flex gap-2 justify-end pt-1">
                              <Button size="sm" variant="outline" onClick={() => setEditModel(null)}>Cancel</Button>
                              <Button
                                size="sm"
                                disabled={updateModelMutation.isPending}
                                onClick={() => updateModelMutation.mutate({
                                  id: editModel.id,
                                  name: editModel.name,
                                  category: editModel.category || "Terminal",
                                  msrp: editModel.msrp,
                                  libertyCost: editModel.libertyCost,
                                  isActive: editModel.isActive,
                                })}
                                data-testid="button-save-model"
                              >
                                {updateModelMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                              </Button>
                            </div>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 font-medium">{m.name}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{m.category}</td>
                          <td className="py-2.5 px-3 text-right">{formatMoney(m.msrp)}</td>
                          <td className="py-2.5 px-3 text-right text-primary">{formatMoney(m.libertyCost)}</td>
                          <td className="py-2.5 px-3 text-center">
                            {m.isActive ? "On" : <span className="text-muted-foreground">Off</span>}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1 justify-end">
                              <Button size="icon" variant="ghost" aria-label={`Edit ${m.name}`} onClick={() => setEditModel(m)} data-testid={`button-edit-model-${m.id}`}>
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button size="icon" variant="ghost" aria-label={`Delete ${m.name}`} onClick={() => setDeletingModel(m)} data-testid={`button-delete-model-${m.id}`}>
                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              </Button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border rounded-lg p-4 space-y-3 bg-muted/20">
              <h3 className="text-sm font-semibold flex items-center gap-1.5"><Plus className="w-4 h-4" /> Add a model</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <Label htmlFor="input-new-model-name">Name</Label>
                  <Input id="input-new-model-name" value={newModelForm.name} onChange={(e) => setNewModelForm({ ...newModelForm, name: e.target.value })} placeholder="e.g. Clover Flex 3" data-testid="input-new-model-name" />
                </div>
                <div>
                  <Label htmlFor="input-new-model-category">Category</Label>
                  <Input id="input-new-model-category" value={newModelForm.category} onChange={(e) => setNewModelForm({ ...newModelForm, category: e.target.value })} data-testid="input-new-model-category" />
                </div>
                <div>
                  <Label htmlFor="input-new-model-description">Description</Label>
                  <Input id="input-new-model-description" value={newModelForm.description} onChange={(e) => setNewModelForm({ ...newModelForm, description: e.target.value })} data-testid="input-new-model-description" />
                </div>
                <div>
                  <Label htmlFor="input-new-model-msrp">List price ($)</Label>
                  <Input id="input-new-model-msrp" type="number" value={newModelForm.msrp} onChange={(e) => setNewModelForm({ ...newModelForm, msrp: e.target.value })} data-testid="input-new-model-msrp" />
                </div>
                <div>
                  <Label htmlFor="input-new-model-cost">Our cost ($)</Label>
                  <Input id="input-new-model-cost" type="number" value={newModelForm.libertyCost} onChange={(e) => setNewModelForm({ ...newModelForm, libertyCost: e.target.value })} data-testid="input-new-model-cost" />
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!newModelForm.name.trim() || !(Number(newModelForm.msrp) >= 0 && newModelForm.msrp) || !(Number(newModelForm.libertyCost) >= 0 && newModelForm.libertyCost) || createModelMutation.isPending}
                  onClick={() => createModelMutation.mutate(newModelForm)}
                  className="gap-1.5"
                  data-testid="button-add-model"
                >
                  {createModelMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Add model
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={!!deletingModel} testId="dialog-delete-model" title={`Delete ${deletingModel?.name ?? "this model"}?`} description="Deals that recommend it will lose its price."
        confirmLabel="Delete model" destructive busy={deleteModelMutation.isPending} onConfirm={() => deletingModel && deleteModelMutation.mutate(deletingModel.id)} onClose={() => setDeletingModel(null)} />
    </div>
  );
}
