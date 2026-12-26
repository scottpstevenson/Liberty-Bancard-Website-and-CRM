import { Link } from "wouter";
import { PageReads } from "@/components/crm/ReadAge";
import { formatBusinessDateTime, plural, NOT_RECORDED } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { humanErrorMessage } from "@/lib/api-error";
import { useState, useRef, useCallback, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useUrlParam } from "@/hooks/use-url-param";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { DataState } from "@/components/ui/data-state";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { CheckCircle2, AlertCircle, Loader2, OctagonAlert } from "lucide-react";
import type { ProspectList } from "@shared/schema";
import type { CsvImport, MasterLeadBatch } from "@shared/schema";
import { importDispositionCompatibility, type ImportDisposition } from "@shared/import-disposition-summary";

/** Normalize opt-out counts from either camelCase or snake_case API responses. */
function normalizeOptOut(data: Record<string, unknown>): { optOutPreserved: number; optOutApplied: number } {
  return {
    optOutPreserved: Number(data.optOutPreserved ?? data.opt_out_preserved ?? 0),
    optOutApplied: Number(data.optOutApplied ?? data.opt_out_applied ?? 0),
  };
}

function formatDate(date: string | Date | null | undefined) {
  return formatBusinessDateTime(date);
}

/** Which kind of file it was, in words. */
const FORMAT_LABELS: Record<string, string> = { google_maps_outscraper: "Outscraper", apollo_lead_list: "Apollo", custom: "Other CSV" };
const formatLabel = (value: string | null | undefined) => FORMAT_LABELS[value || "custom"] ?? plainLabel(value);

function getStatusBadge(status: string | null) {
  switch (status) {
    case "completed":
      return <Badge variant="default" className="bg-green-600" data-testid="badge-status-completed"><CheckCircle2 className="h-3 w-3 mr-1" />Completed</Badge>;
    case "processing":
      return <Badge variant="default" className="bg-blue-600" data-testid="badge-status-processing"><Loader2 className="h-3 w-3 mr-1 animate-spin" />Processing</Badge>;
    case "failed":
      return <Badge variant="destructive" data-testid="badge-status-failed"><AlertCircle className="h-3 w-3 mr-1" />Failed</Badge>;
    case "interrupted":
      return <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400" data-testid="badge-status-interrupted"><OctagonAlert className="h-3 w-3 mr-1" />Interrupted</Badge>;
    case "legacy_interrupted":
      return <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400" data-testid="badge-status-legacy-interrupted"><OctagonAlert className="h-3 w-3 mr-1" />Partly finished</Badge>;
    case "stale":
      return <Badge variant="outline" className="border-orange-500 text-orange-700 dark:text-orange-400" data-testid="badge-status-stale"><OctagonAlert className="h-3 w-3 mr-1" />No recent progress</Badge>;
    default:
      return <Badge variant="outline" data-testid="badge-status-unknown">{plainLabel(status)}</Badge>;
  }
}

const INTERRUPTED_STATUSES = new Set(["interrupted", "legacy_interrupted", "stale"]);

/** Returns true when the duplicate/invalid/skipped/errors buckets cannot be
 *  trusted (they are null or the import is a legacy_interrupted record where
 *  they were never computed). Used to render "—" instead of 0. */
function hasUnknownBuckets(imp: CsvImport): boolean {
  if (imp.status === "legacy_interrupted") return true;
  if (INTERRUPTED_STATUSES.has(imp.status ?? "")) {
    return imp.duplicatesSkipped == null || imp.invalidRows == null;
  }
  return false;
}

function fmtOrUnknown(value: number | null | undefined, imp: CsvImport): string {
  if (hasUnknownBuckets(imp) && value == null) return "—";
  return (value ?? 0).toLocaleString();
}

function durableDispositionOutcomes(imp: CsvImport) {
  const row = imp as CsvImport & { dispositionCounts?: Partial<Record<ImportDisposition, number>> };
  return importDispositionCompatibility(row.dispositionCounts ?? {
    created: imp.newRecords,
    matched_noop: imp.duplicatesSkipped,
    updated: imp.updatedRecords,
    rejected: imp.invalidRows,
    deferred: imp.skippedRows,
    failed: imp.errorsCount,
  });
}

function getOutcomeSummary(imp: CsvImport): { label: string; className: string } {
  if (imp.status === "failed") {
    return { label: "The import failed. Upload the file again.", className: "text-red-600 dark:text-red-400" };
  }
  if (imp.status === "processing") {
    const processed = imp.processedRows ?? 0;
    if (processed > 0 && imp.lastProgressAt) {
      const ageSec = Math.round((Date.now() - new Date(imp.lastProgressAt).getTime()) / 1000);
      const ageText = ageSec < 60 ? "just now" : `${plural(Math.round(ageSec / 60), "minute")} ago`;
      return { label: `${plural(processed, "row")} done so far, last update ${ageText}`, className: "text-blue-600 dark:text-blue-400" };
    }
    if (processed > 0) {
      return { label: `${plural(processed, "row")} done so far`, className: "text-blue-600 dark:text-blue-400" };
    }
    return { label: "Starting", className: "text-blue-600 dark:text-blue-400" };
  }
  if (INTERRUPTED_STATUSES.has(imp.status ?? "")) {
    const created = imp.newRecords ?? 0;
    const processed = imp.processedRows ?? created;
    const total = imp.totalRows ?? 0;
    const unprocessed = total > 0 ? Math.max(0, total - processed) : null;
    const isUnknownBuckets = imp.status === "legacy_interrupted" || (imp.duplicatesSkipped == null && imp.invalidRows == null);
    let label = `${created.toLocaleString()} new`;
    if (unprocessed !== null && unprocessed > 0) {
      label += `, ${plural(unprocessed, "row")} not read before the import stopped`;
    }
    if (isUnknownBuckets) {
      label += ". Other counts were not recorded";
    }
    return { label, className: "text-amber-600 dark:text-amber-400" };
  }
  const total = imp.totalRows ?? 0;
  if (total === 0) return { label: "No rows in the file", className: "text-muted-foreground" };

  const newRecords = imp.newRecords ?? 0;
  const alreadyExists = (imp.duplicatesSkipped ?? 0) + (imp.skippedRows ?? 0);
  const invalidOrErrored = (imp.invalidRows ?? 0) + (imp.errorsCount ?? 0);

  if (newRecords === 0 && alreadyExists > 0 && invalidOrErrored === 0) {
    return {
      label: `Nothing new, ${alreadyExists.toLocaleString()} already in the CRM`,
      className: "text-blue-600 dark:text-blue-400",
    };
  }
  if (newRecords === 0 && invalidOrErrored === total) {
    return { label: "No row could be used", className: "text-amber-600 dark:text-amber-400" };
  }
  if (invalidOrErrored > 0) {
    return {
      label: `${newRecords.toLocaleString()} new, ${invalidOrErrored.toLocaleString()} could not be used`,
      className: "text-amber-600 dark:text-amber-400",
    };
  }
  return { label: `${newRecords.toLocaleString()} new`, className: "text-green-600 dark:text-green-400" };
}

function VerticalBreakdownChart({ breakdown }: { breakdown: Record<string, number> | null }) {
  if (!breakdown || Object.keys(breakdown).length === 0) return null;

  const sorted = Object.entries(breakdown).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, count]) => sum + count, 0);

  return (
    <div className="space-y-2" data-testid="vertical-breakdown">
      {sorted.slice(0, 10).map(([vertical, count]) => {
        const pct = Math.round((count / total) * 100);
        return (
          <div key={vertical} className="space-y-1" data-testid={`vertical-item-${vertical.toLowerCase().replace(/[/ ]/g, "-")}`}>
            <div className="flex justify-between text-xs">
              <span className="font-medium">{plainLabel(vertical)}</span>
              <span className="text-muted-foreground">{count.toLocaleString()} ({pct}%)</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div className={`h-2 rounded-full bg-primary`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
      {sorted.length > 10 && (
        <p className="text-xs text-muted-foreground">{sorted.length - 10} more industries</p>
      )}
    </div>
  );
}

const LEAD_SOURCES = [
  { value: "google_ads", label: "Google Ads" },
  { value: "sunbiz", label: "Florida business registry (Sunbiz)" },
  { value: "imported_list", label: "Bought or imported list" },
  { value: "referral", label: "Referral" },
  { value: "outbound", label: "Our own prospecting" },
] as const;

const READINESS_STAGES = [
  { key: "uploaded", label: "Uploaded", description: "The file was received" },
  { key: "mapped", label: "Mapped", description: "Columns were matched to contact fields" },
  { key: "validated", label: "Validated", description: "Emails and phones were checked" },
  { key: "scored", label: "Scored", description: "Leads were scored" },
  { key: "suppressed", label: "Blocked contacts removed", description: "Do-not-contact, duplicate and unsubscribed people were removed" },
  { key: "ready", label: "Ready", description: "Approved for outreach" },
] as const;

type ReadinessState = typeof READINESS_STAGES[number]["key"];

function ReadinessPipeline({ list, onAdvance, isPending, canAdvance }: {
  list: ProspectList;
  canAdvance: boolean;
  onAdvance: (state: ReadinessState) => void;
  isPending: boolean;
}) {
  const currentIdx = READINESS_STAGES.findIndex(s => s.key === (list as any).readinessState);
  const effectiveIdx = currentIdx >= 0 ? currentIdx : 0;

  return (
    <div className="space-y-2" data-testid={`pipeline-${list.id}`}>
      <p className="text-sm" data-testid={`stage-${READINESS_STAGES[effectiveIdx].key}-${list.id}`}>
        <span className="font-medium">{READINESS_STAGES[effectiveIdx].label}</span>
        <span className="text-muted-foreground">, step {effectiveIdx + 1} of {READINESS_STAGES.length}. {READINESS_STAGES[effectiveIdx].description}.</span>
      </p>
      {canAdvance && effectiveIdx < READINESS_STAGES.length - 1 && (
        <Button
          variant="outline"
          className="min-h-11 lg:min-h-9"
          onClick={() => onAdvance(READINESS_STAGES[effectiveIdx + 1].key)}
          disabled={isPending}
          data-testid={`btn-advance-${list.id}`}
        >
          Mark as {READINESS_STAGES[effectiveIdx + 1].label.toLowerCase()}
        </Button>
      )}
      {effectiveIdx === READINESS_STAGES.length - 1 && (
        <Badge variant="outline" data-testid={`badge-ready-${list.id}`}>
          Ready, but outreach is paused
        </Badge>
      )}
    </div>
  );
}

// ─── Master Lead Import Component ───────────────────────────────────────────

const fileSize = (file: File) => file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024)).toLocaleString()} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`;

type WizardStep = "choose" | "review" | "result";
const HEADER_TARGETS: Array<{ label: string; match: RegExp }> = [
  { label: "Business name", match: /^(company|company name|business|business name|name|organization)$/ },
  { label: "Email", match: /^(email|e-mail|email address|owner email)$/ },
  { label: "Phone", match: /^(phone|telephone|phone number|mobile)$/ },
  { label: "Industry", match: /^(category|type|industry|vertical|subtypes)$/ },
  { label: "Address", match: /^(address|full address|street|city|state|zip|postal code)$/ },
  { label: "Website", match: /^(website|site|domain|url)$/ },
  { label: "Person’s name", match: /^(first name|last name|owner name|full name)$/ },
];
/** Header-only preview of a CSV (first 64 KB). Returns null when the file cannot be read as text. */
export function parseCsvHeader(text: string): string[] | null {
  const line = text.split(/\r?\n/, 1)[0] ?? "";
  if (!line.trim()) return null;
  const cells: string[] = [];
  let cell = ""; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { cells.push(cell.trim()); cell = ""; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells.filter(Boolean);
}
export function describeHeader(header: string): string {
  const key = header.toLowerCase().trim();
  return HEADER_TARGETS.find(t => t.match.test(key))?.label ?? "Kept only in the original row";
}

function MasterLeadImportSection() {
  const { toast } = useToast();
  const [sheetId, setSheetId] = useState("");
  const [tabName, setTabName] = useState("CRM Staging");
  const [apiTestResult, setApiTestResult] = useState<{
    success?: boolean;
    apiError?: string;
    rowCount?: number;
    headers?: string[];
  } | null>(null);
  const [testingApi, setTestingApi] = useState(false);
  const [csvDragging, setCsvDragging] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  // Poll active batch
  const { data: activeBatch } = useCrmQuery<MasterLeadBatch>({
    queryKey: ["/api/master-leads/batches", activeBatchId],
    queryFn: async ({ signal }) => {
      if (!activeBatchId) throw new Error("no batch");
      const r = await fetch(`/api/master-leads/batches/${activeBatchId}`, { credentials: "include", signal });
      if (!r.ok) throw new Error("failed");
      return r.json();
    },
    enabled: !!activeBatchId,
    refetchInterval: (q) => {
      const data = q.state.data as MasterLeadBatch | undefined;
      return data?.status === "processing" ? 2000 : false;
    },
  });

  // All batches list
  const batchesRead = useCrmQuery<MasterLeadBatch[]>({
    queryKey: ["/api/master-leads/batches"],
  });
  const { data: batches = [], refetch: refetchBatches } = batchesRead;

  useEffect(() => {
    if (activeBatch && activeBatch.status !== "processing") {
      refetchBatches();
    }
  }, [activeBatch?.status]);

  // Test Sheets API
  async function testSheetsApi() {
    if (!sheetId.trim()) {
      toast({ title: "Enter the Google Sheet ID", variant: "destructive" });
      return;
    }
    setTestingApi(true);
    setApiTestResult(null);
    try {
      const csrf = getCsrfToken();
      const r = await fetch("/api/master-leads/try-sheets-api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ sheetId: sheetId.trim(), tabName }),
      });
      const data = await r.json();
      setApiTestResult(data);
    } catch (err: any) {
      setApiTestResult({ success: false, apiError: humanErrorMessage(err) });
    } finally {
      setTestingApi(false);
    }
  }

  // Import from Sheets API
  const sheetImportMutation = useMutation({
    mutationFn: async () => {
      const csrf = getCsrfToken();
      const r = await fetch("/api/master-leads/import-from-sheet", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          sheetId: sheetId.trim(),
          tabName,
          sheetName: "Liberty Bancard Priority Domain Enrichment - 2026-07-20",
        }),
      });
      if (!r.ok) throw new Error((await r.json()).message);
      return r.json() as Promise<{ batchId: string }>;
    },
    onSuccess: (data) => {
      setActiveBatchId(data.batchId);
      toast({ title: "Import started", description: "It runs in the background. Progress shows below." });
    },
    onError: (err: Error) => {
      toast({ title: "Import failed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  // CSV upload mutation
  const csvImportMutation = useMutation({
    mutationFn: async (file: File) => {
      const csrf = getCsrfToken();
      const fd = new FormData();
      fd.append("file", file);
      fd.append("sheetName", "Liberty Bancard Priority Domain Enrichment - 2026-07-20");
      fd.append("tabName", "CRM Staging");
      const r = await fetch("/api/master-leads/import-csv", {
        method: "POST",
        headers: csrf ? { "X-CSRF-Token": csrf } : {},
        credentials: "include",
        body: fd,
      });
      if (!r.ok) throw new Error((await r.json()).message);
      return r.json() as Promise<{ batchId: string; totalRows: number }>;
    },
    onSuccess: (data) => {
      setActiveBatchId(data.batchId);
      setCsvFile(null);
      toast({ title: "CSV import started", description: `${plural(data.totalRows, "row")} to read. Progress shows below.` });
    },
    onError: (err: Error) => {
      toast({ title: "CSV import failed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const handleCsvFile = (f: File | null) => {
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) {
      toast({ title: "Choose a CSV file", description: "This import reads CSV files only.", variant: "destructive" });
      return;
    }
    setCsvFile(f);
  };

  return (
    <div data-testid="card-master-lead-import" className="space-y-5">
        <p className="text-sm text-muted-foreground">
          For the priority sheet of July 20, 2026. Rows are held for review. Nobody is enrolled or contacted, and duplicates and do-not-contact records are checked first.
        </p>
        <div className="space-y-3">
          <h3 className="font-semibold">Read the Google Sheet</h3>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <label className="text-sm">Google Sheet ID, from its web address
              <Input value={sheetId} onChange={(e) => setSheetId(e.target.value)} className="mt-1 min-h-11" data-testid="input-sheet-id" />
            </label>
            <label className="text-sm">Tab name
              <Input value={tabName} onChange={(e) => setTabName(e.target.value)} className="mt-1 min-h-11" data-testid="input-tab-name" />
            </label>
            <Button onClick={testSheetsApi} disabled={testingApi || !sheetId.trim()} variant="outline" className="min-h-11" data-testid="btn-test-sheets-api">
              {testingApi ? "Checking" : "Check the sheet"}
            </Button>
          </div>
          {!sheetId.trim() && <p className="text-xs text-muted-foreground">Enter the sheet ID to check it.</p>}
          {apiTestResult && (apiTestResult.success ? (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <p>The sheet can be read. It has {plural(apiTestResult.rowCount ?? 0, "row")}.</p>
              <p className="text-xs text-muted-foreground break-words">Columns: {apiTestResult.headers?.join(", ")}</p>
              <Button onClick={() => sheetImportMutation.mutate()} disabled={sheetImportMutation.isPending} className="min-h-11" data-testid="btn-import-from-sheet">
                {sheetImportMutation.isPending ? "Starting" : `Import ${plural(apiTestResult.rowCount ?? 0, "row")}`}
              </Button>
            </div>
          ) : (
            <div role="alert" className="space-y-2 rounded-lg border p-3 text-sm">
              <p>The CRM could not read this sheet. Download it from Google Sheets as a CSV file and upload it below.</p>
              <TechnicalDetails testId="sheet-check-technical" label="Technical details" text={apiTestResult.apiError} />
            </div>
          ))}
        </div>

        <div className="space-y-3 border-t pt-4">
          <h3 className="font-semibold">Or upload the sheet as a CSV</h3>
          <p className="text-sm text-muted-foreground">In Google Sheets, open the CRM Staging tab, then choose File, Download, Comma Separated Values.</p>
          <button
            type="button"
            className={`w-full rounded-lg border-2 border-dashed p-6 text-center ${csvDragging ? "border-primary bg-muted" : "border-border hover:border-muted-foreground/50"}`}
            onDragOver={(e) => { e.preventDefault(); setCsvDragging(true); }}
            onDragLeave={(e) => { e.preventDefault(); setCsvDragging(false); }}
            onDrop={(e) => { e.preventDefault(); setCsvDragging(false); handleCsvFile(e.dataTransfer.files[0] || null); }}
            onClick={() => csvRef.current?.click()}
            data-testid="dropzone-master-leads-csv"
          >
            {csvFile ? (
              <span><span className="block font-medium break-all" data-testid="text-master-leads-filename">{csvFile.name}</span><span className="block text-sm text-muted-foreground">{fileSize(csvFile)}</span></span>
            ) : <span className="font-medium">Choose a CSV file</span>}
          </button>
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" aria-label="Priority sheet CSV file"
            onChange={(e) => { handleCsvFile(e.target.files?.[0] || null); e.target.value = ""; }} />
          <div className="flex gap-2">
            <Button className="min-h-11" onClick={() => csvFile && csvImportMutation.mutate(csvFile)} disabled={!csvFile || csvImportMutation.isPending} data-testid="btn-import-master-leads-csv">
              {csvImportMutation.isPending ? "Importing" : "Import CSV"}
            </Button>
            {csvFile && <Button variant="outline" className="min-h-11" onClick={() => setCsvFile(null)}>Remove file</Button>}
          </div>
        </div>

        {/* Active batch progress */}
        {activeBatch && (
          <div className="border-t pt-4 space-y-3" data-testid="card-active-batch-progress">
            <h3 className="font-semibold">{activeBatch.batchName}</h3>
            <p className="text-sm" role="status">
              {activeBatch.status === "processing" ? "Import running." : activeBatch.status === "completed" ? "Import finished." : "The import failed. Upload the file again."}{" "}
              {activeBatch.stagedCount ?? 0} ready to review, {activeBatch.duplicateCount ?? 0} duplicates, {activeBatch.suppressedCount ?? 0} blocked, {activeBatch.invalidCount ?? 0} could not be used, of {plural(activeBatch.totalRows ?? 0, "row")}.
            </p>
            {!!activeBatch.totalRows && activeBatch.totalRows > 0 && (
              <Progress aria-label="Rows read" value={((activeBatch.stagedCount ?? 0) + (activeBatch.duplicateCount ?? 0) + (activeBatch.suppressedCount ?? 0) + (activeBatch.invalidCount ?? 0)) / activeBatch.totalRows * 100} />
            )}
            <TechnicalDetails testId="batch-technical" label="Technical details" text={[`Batch ${activeBatch.id}`, `Sheet ${activeBatch.sheetName ?? NOT_RECORDED}, tab ${activeBatch.tabName ?? NOT_RECORDED}`, activeBatch.errorMessage].filter(Boolean).join("\n")} />
          </div>
        )}

        {/* Batch history */}
        {batchesRead.isError && <PageReads reads={[["The import batch history", batchesRead]]} testId="lead-batches" />}
        {batches.length > 0 && (
          <div className="border-t pt-4 space-y-3" data-testid="card-master-lead-batches">
            <h3 className="font-semibold">Earlier priority imports</h3>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Import</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>To review</TableHead>
                    <TableHead>Duplicates</TableHead>
                    <TableHead>Blocked</TableHead>
                    <TableHead>Not usable</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium"><button type="button" className="min-h-11 text-left underline-offset-2 hover:underline lg:min-h-0" onClick={() => setActiveBatchId(b.id)}>{b.batchName}</button></TableCell>
                      <TableCell>
                        {plainLabel(b.sourceMethod ?? "csv_upload")}
                      </TableCell>
                      <TableCell>{(b.totalRows ?? 0).toLocaleString()}</TableCell>
                      <TableCell>{(b.stagedCount ?? 0).toLocaleString()}</TableCell>
                      <TableCell>{(b.duplicateCount ?? 0).toLocaleString()}</TableCell>
                      <TableCell>{(b.suppressedCount ?? 0).toLocaleString()}</TableCell>
                      <TableCell>{(b.invalidCount ?? 0).toLocaleString()}</TableCell>
                      <TableCell>
                        {plainLabel(b.status ?? "processing")}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatBusinessDateTime(b.importedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
    </div>
  );
}

// ─── Main LeadImports Page ───────────────────────────────────────────────────

/** An unavailable statistic is shown as a dash, never as zero. */
const fmtStat = (v: number | undefined) => (typeof v === "number" ? v.toLocaleString() : "—");

export default function LeadImports() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedLeadSource, setSelectedLeadSource] = useState<string>("");
  const [wizardStep, setWizardStep] = useState<WizardStep>("choose");
  const [headerPreview, setHeaderPreview] = useState<{ state: "none" | "reading" | "xlsx" | "unreadable" | "ready"; columns: string[] }>({ state: "none", columns: [] });
  const [lastResult, setLastResult] = useState<{ fileName: string; source: string; status: string | null; totalRows: number | null; summary: string } | null>(null);
  const [importHistory,setImportHistory]=useUrlParam("importHistory","",v=>/^\d+$/.test(v)?v:undefined);
  const expandedImport=importHistory?Number(importHistory):null;
  const setExpandedImport=(id:number|null)=>setImportHistory(id===null?"":String(id));
  const [showArchivedLists, setShowArchivedLists] = useState(false);
  const [archiving, setArchiving] = useState<ProspectList | null>(null);
  const [stopping, setStopping] = useState<CsvImport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const importsRead = useCrmQuery<CsvImport[]>({
    queryKey: ["/api/csv-imports"],
    refetchInterval: (query) => query.state.data?.some(imp => imp.status === "processing") ? 15_000 : false,
  });
  const { data: importsRaw, isLoading: importsLoading, error: importsErrorObj, refetch: refetchImports } = importsRead;
  // A failed refresh keeps the last history on screen, with its age.
  const importsError = importsRead.isError && !importsRaw;
  const imports = Array.isArray(importsRaw) ? importsRaw : [];

  const { data: importStats, isError: statsError, refetch: refetchStats, isFetching: statsFetching } = useCrmQuery<{
    totalImports: number;
    totalRowsProcessed: number;
    totalRecordsImported: number;
    totalUpdatedRows: number;
    totalDuplicatesSkipped: number;
    totalSkippedRows: number;
    totalAlreadyExists: number;
    totalInvalidRows: number;
    totalErrors: number;
    totalDealsCreated: number;
    totalHot: number;
    totalWarm: number;
    verticalBreakdown: Record<string, number>;
  }>({
    queryKey: ["/api/csv-imports/stats"],
  });

  const prospectListsRead = useCrmQuery<ProspectList[]>({
    queryKey: ["/api/prospect-lists", showArchivedLists ? "archived" : "active"],
    queryFn: async ({ signal }) => {
      const url = showArchivedLists ? "/api/prospect-lists?includeArchived=true" : "/api/prospect-lists";
      const res = await fetch(url, { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res.json();
    },
  });
  const { data: prospectListsRaw, isLoading: prospectListsLoading } = prospectListsRead;
  const prospectLists = Array.isArray(prospectListsRaw) ? prospectListsRaw : [];

  const advanceReadinessMutation = useMutation({
    mutationFn: async ({ listId, state }: { listId: number; state: string }) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch(`/api/prospect-lists/${listId}/readiness`, {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ state }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Request failed" }));
        throw new Error(err.message);
      }
      return res.json();
    },
    onSuccess: (_, { state }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospect-lists"] });
      const stage = READINESS_STAGES.find(s => s.key === state);
      toast({ title: `List marked as ${(stage?.label ?? plainLabel(state)).toLowerCase()}` });
    },
    onError: (err: Error) => {
      toast({ title: "The list was not updated", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const archiveListMutation = useMutation({
    mutationFn: async (listId: number) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch(`/api/prospect-lists/${listId}/archive`, {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ reason: "manual_archive" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Request failed" }));
        throw new Error(err.message);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospect-lists"] });
      setArchiving(null);
      toast({ title: "List archived" });
    },
    onError: (err: Error) => {
      toast({ title: "The list was not archived", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const markInterruptedMutation = useMutation({
    mutationFn: async (importId: number) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch(`/api/csv-imports/${importId}/mark-interrupted`, {
        method: "POST",
        headers,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Request failed" }));
        throw new Error(err.message);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/csv-imports"] });
      setStopping(null);
      toast({ title: "Import marked as stopped" });
    },
    onError: (err: Error) => {
      toast({ title: "The import was not updated", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const headers: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch("/api/leads/import-csv", {
        method: "POST",
        body: formData,
        headers,
        credentials: "include",
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ message: "Upload failed" }));
        throw new Error(error.message);
      }
      return res.json();
    },
    onSuccess: (data, formData) => {
      queryClient.invalidateQueries({ queryKey: ["/api/csv-imports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/csv-imports/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      const accepted = formData.get("file");
      setLastResult({
        fileName: accepted instanceof File ? accepted.name : "uploaded file",
        source: String(formData.get("leadSource") ?? ""),
        status: typeof data.status === "string" ? data.status : null,
        totalRows: Number.isFinite(Number(data.totalRows)) ? Number(data.totalRows) : null,
        summary: data.status === "processing"
          ? "The rows are being read in the background. Accepted is not completed."
          : "The import has finished.",
      });
      setWizardStep("result");
      setHeaderPreview({ state: "none", columns: [] });
      setSelectedFile(null);
      setSelectedLeadSource("");
      if (fileInputRef.current) fileInputRef.current.value = "";

      if (data.status === "processing") {
        toast({
          title: "Import started",
          description: `${plural(Number(data.totalRows), "row")} accepted. Reading continues in the background. Progress shows under Import history.`,
        });
        return;
      }
      const inserted = data.inserted || 0;
      const alreadyExists = (data.duplicatesSkipped || 0) + (data.skippedRows || 0);
      const invalidOrErrored = (data.invalidRows || 0) + (data.errors || 0);
      const { optOutPreserved, optOutApplied } = normalizeOptOut(data as Record<string, unknown>);

      const deferredToStaging = data.deferredToStaging || 0;

      let title = "Import finished";
      let description = `${plural(inserted, "new row")}, ${plural(data.dealsCreated || 0, "deal")} created.`;

      if (deferredToStaging > 0 && inserted === 0) {
        // Outscraper / Apollo rows wait for review and do not become contacts directly
        title = "Rows are waiting for review";
        description = `${plural(deferredToStaging, "row")} from this ${formatLabel(data.sourceFormat)} file ${deferredToStaging === 1 ? "needs" : "need"} a review before becoming contacts. Open Lead Ops, Imported leads.`;
      } else if (deferredToStaging > 0) {
        description += ` ${plural(deferredToStaging, "row")} waiting for review in Lead Ops.`;
      } else if (inserted === 0 && alreadyExists > 0) {
        title = "Import finished, nothing new";
        description = `${plural(alreadyExists, "row")} already in the CRM.`;
        if (invalidOrErrored > 0) {
          description += ` ${plural(invalidOrErrored, "row")} could not be used.`;
        }
      } else if (invalidOrErrored > 0) {
        description += ` ${plural(invalidOrErrored, "row")} could not be used.`;
      }

      if (optOutPreserved > 0 || optOutApplied > 0) {
        const parts: string[] = [];
        if (optOutPreserved > 0) parts.push(`${plural(optOutPreserved, "earlier opt-out")} kept`);
        if (optOutApplied > 0) parts.push(`${plural(optOutApplied, "new opt-out")} recorded`);
        description += ` ${parts.join(", ")}.`;
      }

      toast({ title, description });
    },
    onError: (err: Error) => {
      toast({ title: "The file was not imported", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    const isValid = /\.(csv|xlsx)$/i.test(file.name);
    if (!isValid) {
      toast({ title: "Choose a CSV or Excel file", description: `${file.name} is a different type of file.`, variant: "destructive" });
      return;
    }
    setSelectedFile(file);
    setWizardStep("choose");
    setLastResult(null);
    if (/\.xlsx$/i.test(file.name)) { setHeaderPreview({ state: "xlsx", columns: [] }); return; }
    setHeaderPreview({ state: "reading", columns: [] });
    file.slice(0, 65536).text().then(text => {
      const columns = parseCsvHeader(text);
      setHeaderPreview(columns ? { state: "ready", columns } : { state: "unreadable", columns: [] });
    }).catch(() => setHeaderPreview({ state: "unreadable", columns: [] }));
  };

  const handleUpload = () => {
    if (!selectedFile) return;
    if (!selectedLeadSource) {
      toast({ title: "Choose the lead source", description: "Say where this list came from before importing.", variant: "destructive" });
      return;
    }
    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("leadSource", selectedLeadSource);
    uploadMutation.mutate(formData);
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    handleFileSelect(file || null);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Import a list</h2>
        <p className="text-sm text-muted-foreground mt-1" data-testid="text-page-description">
          Upload a CSV or Excel file of leads. Importing does not check emails, enroll anyone or send anything.
        </p>
        <p className="mt-1 flex flex-wrap gap-x-6 text-sm">
          <Link href="/dashboard/lead-gen" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4" data-testid="link-list-cleaner">Clean a messy list first</Link>
          <Link href="/dashboard/prospects/import" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4" data-testid="link-prospect-import">Import prospects to look up</Link>
        </p>
      </div>

      <ol className="flex flex-wrap gap-x-6 gap-y-1 text-sm sm:grid sm:grid-cols-3 sm:gap-2" aria-label="Import steps" data-testid="import-steps">
        {[
          { id: "choose" as const, n: 1, title: "Choose source and file", detail: "Nothing is uploaded yet." },
          { id: "review" as const, n: 2, title: "Review and upload", detail: "Check the columns, then upload." },
          { id: "result" as const, n: 3, title: "Read the result", detail: "Accepted is not complete. Import history shows when it finishes." },
        ].map(step => {
          const order = ["choose", "review", "result"];
          const state = order.indexOf(step.id) < order.indexOf(wizardStep) ? "done" : step.id === wizardStep ? "current" : "upcoming";
          return (
            <li key={step.id} className={state === "current" ? "w-full" : "text-muted-foreground"} aria-current={state === "current" ? "step" : undefined} data-testid={`import-step-${step.id}`} data-state={state}>
              <p className="font-medium">{step.n}. {step.title}{state === "done" ? " (done)" : state === "current" && step.id === "review" && uploadMutation.isPending ? " (uploading)" : ""}</p>
              <p className={state === "current" ? "text-sm text-muted-foreground" : "hidden text-sm sm:block"}>{step.detail}</p>
            </li>
          );
        })}
      </ol>

      <Card data-testid="card-upload-section">
        <CardContent className="space-y-4 pt-5">
          {wizardStep === "choose" && (
            <>
          {/* Required: lead source selection */}
          <div>
            <label className="text-sm font-medium mb-1.5 block" htmlFor="lead-source-select">
              Where did this list come from?
            </label>
            <Select value={selectedLeadSource} onValueChange={setSelectedLeadSource}>
              <SelectTrigger id="lead-source-select" className="min-h-11 w-full md:w-80" data-testid="select-lead-source">
                <SelectValue placeholder="Choose a source" />
              </SelectTrigger>
              <SelectContent>
                {LEAD_SOURCES.map(s => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <button
            type="button"
            className={`w-full rounded-lg border-2 border-dashed p-6 text-center ${isDragging ? "border-primary bg-muted" : "border-border hover:border-muted-foreground/50"}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            data-testid="dropzone-csv-upload"
          >
            {selectedFile ? (
              <span>
                <span className="block font-medium break-all" data-testid="text-selected-filename">{selectedFile.name}</span>
                <span className="block text-sm text-muted-foreground">{fileSize(selectedFile)}. Choose another file</span>
              </span>
            ) : (
              <span>
                <span className="block font-medium">Choose a CSV or Excel file</span>
                <span className="block text-sm text-muted-foreground">Up to 300 MB. On a computer you can also drop it here.</span>
              </span>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            aria-label="Lead list file"
            onChange={(e) => { handleFileSelect(e.target.files?.[0] || null); }}
            data-testid="input-csv-file"
          />
            </>
          )}

          {wizardStep === "choose" && (
            <div className="flex items-center gap-3 flex-wrap">
              <Button
                onClick={() => setWizardStep("review")}
                disabled={!selectedFile || !selectedLeadSource}
                data-testid="button-import-continue"
              >
                Continue to review
              </Button>
              {selectedFile && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedFile(null);
                    setHeaderPreview({ state: "none", columns: [] });
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  data-testid="button-clear-file"
                >
                  Remove file
                </Button>
              )}
              {!selectedFile && <span className="text-sm text-muted-foreground">Choose a source and a file to continue.</span>}
              {selectedFile && !selectedLeadSource && (
                <span className="text-sm text-muted-foreground" data-testid="text-continue-blocked">Select the lead source to continue.</span>
              )}
            </div>
          )}

          {wizardStep === "review" && selectedFile && (
            <div className="space-y-4" data-testid="import-review-step">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">File</dt><dd className="font-medium break-all" data-testid="review-filename">{selectedFile.name}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Size</dt><dd className="font-medium">{fileSize(selectedFile)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Lead source</dt><dd className="font-medium" data-testid="review-source">{LEAD_SOURCES.find(x => x.value === selectedLeadSource)?.label ?? selectedLeadSource}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Format</dt><dd className="font-medium">{/\.xlsx$/i.test(selectedFile.name) ? "Excel" : "CSV"}</dd></div>
              </dl>
              <div data-testid="import-column-preview">
                <p className="text-sm font-medium">Columns found</p>
                {headerPreview.state === "reading" && <p className="text-xs text-muted-foreground">Reading the columns</p>}
                {headerPreview.state === "xlsx" && (
                  <p className="text-xs text-muted-foreground">Excel columns are read after you upload.</p>
                )}
                {headerPreview.state === "unreadable" && (
                  <p role="alert" className="text-xs text-destructive">The column names could not be read. You can still upload the file. Problem rows are listed in Import history.</p>
                )}
                {headerPreview.state === "ready" && (
                  <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-sm">
                    {headerPreview.columns.map((column, index) => (
                      <li key={`${column}-${index}`} className="flex justify-between gap-3 border-b py-1.5">
                        <span className="min-w-0 break-words">{column}</span>
                        <span className="text-right text-muted-foreground">{describeHeader(column)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted-foreground">This is a header-only preview. Rows are checked after you upload.</p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <Button variant="outline" onClick={() => setWizardStep("choose")} disabled={uploadMutation.isPending} data-testid="button-import-back">Back</Button>
                <Button onClick={handleUpload} disabled={!selectedFile || !selectedLeadSource || uploadMutation.isPending} data-testid="button-import-csv">
                  {uploadMutation.isPending ? ("Uploading") : ("Upload file")}
                </Button>
              </div>
            </div>
          )}

          {wizardStep === "result" && lastResult && (
            <div className="space-y-3" role="status" data-testid="import-result-step">
              <p className="text-sm font-medium">
                {lastResult.fileName} was {lastResult.status === "processing" ? "accepted" : "processed"}
                {lastResult.totalRows !== null ? ` (${plural(lastResult.totalRows, "row")})` : ""}.
              </p>
              <p className="text-sm text-muted-foreground">{lastResult.summary} See Import history below for the counts and any problem rows.</p>
              <Button variant="outline" onClick={() => { setWizardStep("choose"); setLastResult(null); }} data-testid="button-import-another">Start another import</Button>
            </div>
          )}

          {wizardStep === "choose" && <details className="border-t pt-1">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Columns the CRM understands</summary>
            <ul className="space-y-1 pb-2 text-sm text-muted-foreground">
              <li>Outscraper: name, telephone, category, rating, reviews, address</li>
              <li>Apollo: first name, last name, company, email, phone, industry</li>
              <li>Any other file: at least a company, email or phone column</li>
            </ul>
          </details>}
        </CardContent>
      </Card>

      <Card data-testid="card-import-history">
        <CardHeader>
          <CardTitle>Import history</CardTitle>
          {importsRaw && <PageReads reads={[["The import history", importsRead]]} testId="lead-imports" />}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead className="text-right">New</TableHead>
                <TableHead className="text-right">Already in CRM</TableHead>
                <TableHead className="text-right">Not usable</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {importsLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={9}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                ))
              ) : importsError ? (
                <TableRow>
                  <TableCell colSpan={9} className="p-0">
                    <DataState
                      query={{ isLoading: false, isError: true, error: importsErrorObj, refetch: refetchImports }}
                      errorTitle="Import history could not be loaded"
                      testId="lead-imports"
                    >
                      <></>
                    </DataState>
                  </TableCell>
                </TableRow>
              ) : imports.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center h-24 text-muted-foreground" data-testid="text-no-imports">
                    No imports yet. Choose a file above to start.
                  </TableCell>
                </TableRow>
              ) : (
                imports.map((imp) => {
                  const outcome = getOutcomeSummary(imp);
                  const notUsable = hasUnknownBuckets(imp) && imp.invalidRows == null ? "—" : ((imp.invalidRows ?? 0) + (imp.errorsCount ?? 0)).toLocaleString();
                  const known = hasUnknownBuckets(imp) && imp.duplicatesSkipped == null ? "—" : ((imp.duplicatesSkipped ?? 0) + (imp.skippedRows ?? 0)).toLocaleString();
                  return (
                  <TableRow key={imp.id} data-testid={`row-import-${imp.id}`}>
                    <TableCell className="max-w-[16rem] break-words font-medium" data-testid={`text-filename-${imp.id}`}>{imp.fileName}</TableCell>
                    <TableCell>{getStatusBadge(imp.status)}</TableCell>
                    <TableCell className={`text-sm ${outcome.className}`} data-testid={`text-result-${imp.id}`}>{outcome.label}</TableCell>
                    <TableCell className="text-right tabular-nums" data-testid={`text-total-rows-${imp.id}`}>{(imp.totalRows ?? 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums" data-testid={`text-new-records-${imp.id}`}>{(imp.newRecords ?? 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums" data-testid={`text-already-exists-${imp.id}`}>{known}</TableCell>
                    <TableCell className="text-right tabular-nums" data-testid={`text-invalid-${imp.id}`}>{notUsable}</TableCell>
                    <TableCell className="text-sm text-muted-foreground" data-testid={`text-date-${imp.id}`}>{formatDate(imp.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" className="min-h-11 lg:min-h-9" aria-expanded={expandedImport === imp.id} aria-label={`${expandedImport === imp.id ? "Hide" : "Show"} details for ${imp.fileName}`} onClick={() => setExpandedImport(expandedImport === imp.id ? null : imp.id)} data-testid={`button-import-details-${imp.id}`}>
                          {expandedImport === imp.id ? "Hide details" : "Details"}
                        </Button>
                        {imp.status === "processing" && isAdmin && (
                          <Button variant="outline" className="min-h-11 lg:min-h-9" data-testid={`btn-mark-interrupted-${imp.id}`} onClick={() => setStopping(imp)} disabled={markInterruptedMutation.isPending}>
                            Mark as stopped
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {expandedImport && (() => {
        const imp = imports.find(i => i.id === expandedImport);
        if (!imp) return null;
        const breakdown = imp.verticalBreakdown as Record<string, number> | null;
        return (
          <Card data-testid={`card-import-detail-${imp.id}`}>
            <CardHeader>
              <CardTitle className="text-lg break-words">{imp.fileName}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Type of file</p>
                  <p className="font-medium" data-testid={`badge-format-${imp.id}`}>{formatLabel(imp.sourceFormat)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Rows</p>
                  <p className="font-medium">{(imp.totalRows ?? 0).toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">New</p>
                  <p className="font-medium">{(imp.newRecords ?? 0).toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Repeated in the file</p>
                  <p className="font-medium">{fmtOrUnknown(imp.duplicatesSkipped, imp)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Not usable</p>
                  <p className="font-medium" data-testid={`text-detail-invalid-${imp.id}`}>{fmtOrUnknown(imp.invalidRows, imp)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">
                    {imp.sourceFormat === "google_maps_outscraper" || imp.sourceFormat === "apollo_lead_list"
                      ? "Waiting for review"
                      : "Already in the CRM"}
                  </p>
                  <p className="font-medium" data-testid={`text-detail-skipped-${imp.id}`}>{fmtOrUnknown(imp.skippedRows, imp)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Rows with an error</p>
                  <p className="font-medium" data-testid={`text-detail-errors-${imp.id}`}>{fmtOrUnknown(imp.errorsCount, imp)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Deals created</p>
                  <p className="font-medium" data-testid={`text-deals-${imp.id}`}>{(imp.dealsCreated ?? 0).toLocaleString()}</p>
                </div>
                {((imp.hotLeads ?? 0) + (imp.warmLeads ?? 0) + (imp.coldLeads ?? 0)) > 0 && <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Lead temperature</p>
                  <p className="font-medium">{imp.hotLeads ?? 0} hot, {imp.warmLeads ?? 0} warm, {imp.coldLeads ?? 0} cold</p>
                </div>}
                {/* #266 — CSV error row summary download */}
                {((imp.invalidRows ?? 0) + (imp.errorsCount ?? 0)) > 0 && (
                  <div className="col-span-2 md:col-span-4 flex justify-end">
                    <Button
                      variant="outline"
                      className="min-h-11"
                      data-testid={`button-download-error-rows-${imp.id}`}
                      onClick={() => {
                        const rows = [
                          ["Import ID", "Filename", "Invalid Rows", "Errors", "Duplicates"],
                          [
                            String(imp.id),
                            imp.fileName ?? NOT_RECORDED,
                            String(imp.invalidRows ?? 0),
                            String(imp.errorsCount ?? 0),
                            String(imp.duplicatesSkipped ?? 0),
                          ]
                        ];
                        const csv = rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
                        const blob = new Blob([csv], { type: "text/csv" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `import-errors-${imp.id}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      Download these counts
                    </Button>
                  </div>
                )}
                {hasUnknownBuckets(imp) && (
                  <div className="col-span-2 md:col-span-4">
                    <p className="text-xs text-amber-600 dark:text-amber-400" data-testid={`text-unknown-buckets-${imp.id}`}>
                      The import stopped before every row was counted. Counts that are missing show a dash.
                    </p>
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-3 lg:grid-cols-6" data-testid={`import-disposition-ledger-${imp.id}`}>
                {([["created", "Added"], ["matched_noop", "Matched, no change"], ["updated", "Updated"], ["rejected", "Rejected"], ["deferred", "Waiting for review"], ["failed", "Failed"]] as Array<[ImportDisposition, string]>).map(([key, label]) => (
                  <div key={key}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums" data-testid={`import-${key}-${imp.id}`}>{durableDispositionOutcomes(imp)[key].toLocaleString()}</dd></div>
                ))}
              </dl>

              {(() => {
                const { optOutPreserved, optOutApplied } = normalizeOptOut(imp as unknown as Record<string, unknown>);
                if (optOutPreserved === 0 && optOutApplied === 0) return null;
                const parts: string[] = [];
                if (optOutPreserved > 0) parts.push(`${plural(optOutPreserved, "earlier opt-out")} kept`);
                if (optOutApplied > 0) parts.push(`${plural(optOutApplied, "new opt-out")} recorded`);
                return (
                  <p className="text-sm" data-testid={`card-optout-detail-${imp.id}`}>{parts.join(", ")}. These people will not be contacted.</p>
                );
              })()}

              {(imp.totalRows ?? 0) > 0 && (() => {
                const outcomes = durableDispositionOutcomes(imp);
                const reconciled = outcomes.total;
                const mismatch = reconciled !== (imp.totalRows ?? 0);
                return mismatch ? (
                  <p className="text-xs text-destructive" data-testid={`text-reconciliation-mismatch-${imp.id}`}>
                    The counts add up to {reconciled.toLocaleString()}, but the file has {plural(imp.totalRows ?? 0, "row")}. Ask support to check this import.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground" data-testid={`text-reconciliation-ok-${imp.id}`}>
                    Every row in the file is accounted for.
                  </p>
                );
              })()}

              {(imp.totalRows ?? 0) > 0 && (() => {
                const outcome = getOutcomeSummary(imp);
                return (
                  <p className={`text-sm font-medium ${outcome.className}`} data-testid={`text-detail-outcome-${imp.id}`}>
                    {outcome.label}
                  </p>
                );
              })()}

              {(imp.totalRows ?? 0) > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>Share of rows that were new</span>
                    <span>{Math.round(((imp.newRecords ?? 0) / (imp.totalRows ?? 1)) * 100)}%</span>
                  </div>
                  <Progress label="Share of rows that were new" value={((imp.newRecords ?? 0) / (imp.totalRows ?? 1)) * 100} />
                </div>
              )}

              {breakdown && Object.keys(breakdown).length > 0 && (
                <div>
                  <h4 className="font-medium mb-3">Industries</h4>
                  <VerticalBreakdownChart breakdown={breakdown} />
                </div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      <section aria-labelledby="intake-accounting-title" className="space-y-3" data-testid="section-intake-accounting">
        <h3 id="intake-accounting-title" className="text-lg font-semibold">All imports together</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="import-totals">
          {([
            ["total-imports", "Files", fmtStat(importStats?.totalImports)],
            ["total-rows-processed", "Rows read", fmtStat(importStats?.totalRowsProcessed)],
            ["total-records", "New", fmtStat(importStats?.totalRecordsImported)],
            ["total-already-exists", "Already in the CRM", fmtStat(importStats?.totalAlreadyExists)],
            ["total-invalid", "Not usable", importStats ? (importStats.totalInvalidRows + importStats.totalErrors).toLocaleString() : "—"],
            ["total-deals", "Deals created", fmtStat(importStats?.totalDealsCreated)],
          ] as const).map(([id, label, value]) => (
            <div key={id} data-testid={`card-stat-${id}`}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={`text-${id}`}>{value}</dd></div>
          ))}
        </dl>
        {statsError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive" data-testid="import-stats-unavailable">
            The totals could not be loaded.
            <Button variant="outline" className="min-h-11" onClick={() => refetchStats()} disabled={statsFetching}>Try again</Button>
          </div>
        )}
        {importStats && (
          <p className="text-sm text-muted-foreground" data-testid="text-stats-reconciliation">
            These count rows in files, not people or businesses. {plural(importStats.totalUpdatedRows ?? 0, "row")} updated a record that was already there.
          </p>
        )}
        {importStats?.verticalBreakdown && Object.keys(importStats.verticalBreakdown).length > 0 && (
          <details data-testid="card-overall-vertical-breakdown">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Industries in these files</summary>
            <div className="max-w-xl pb-3"><VerticalBreakdownChart breakdown={importStats.verticalBreakdown} /></div>
          </details>
        )}
      </section>

      {/* ===== STAGED LEAD PIPELINE ===== */}
      <Card data-testid="card-staged-pipeline">
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle>Prospect lists</CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => setShowArchivedLists(!showArchivedLists)}
                data-testid="button-toggle-archived-lists"
              >
                {showArchivedLists ? "Hide archived lists" : "Show archived lists"}
              </Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            An admin moves each list forward one step at a time. Marking a list as ready does not enroll or contact anyone.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {prospectListsLoading ? (
            <div className="p-6 space-y-4">
              {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : prospectListsRead.isError && !prospectListsRaw ? (
            <PageReads reads={[["The prospect lists", prospectListsRead]]} className="p-4" testId="prospect-lists" />
          ) : prospectLists.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground text-sm" data-testid="text-no-prospect-lists">
              {showArchivedLists ? "No prospect lists yet. A list appears here after you import a file." : "No active prospect lists. A list appears here after you import a file."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>List</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Records</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {prospectLists.map(list => {
                  const isArchived = !!(list as any).archivedAt;
                  const leadSource = (list as any).leadSource as string | null;
                  return (
                    <TableRow key={list.id} data-testid={`row-pl-${list.id}`} className={isArchived ? "opacity-60" : ""}>
                      <TableCell className="font-medium" data-testid={`text-pl-name-${list.id}`}>
                        {list.name}
                        {isArchived && (
                          <Badge variant="outline" className="ml-2 text-xs border-amber-500 text-amber-700 dark:text-amber-400">Archived</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {leadSource ? (
                          <Badge variant="outline" className="text-xs" data-testid={`badge-source-${list.id}`}>
                            {LEAD_SOURCES.find(s => s.value === leadSource)?.label ?? plainLabel(leadSource)}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">{NOT_RECORDED}</span>
                        )}
                      </TableCell>
                      <TableCell data-testid={`text-pl-records-${list.id}`}>
                        {(list.totalRecords ?? 0).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        {isArchived ? (
                          <span className="text-xs text-muted-foreground">Archived</span>
                        ) : (
                          <ReadinessPipeline
                            list={list}
                            onAdvance={(state) => advanceReadinessMutation.mutate({ listId: list.id, state })}
                            isPending={advanceReadinessMutation.isPending}
                            canAdvance={isAdmin}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-xs ${list.status === "completed" ? "border-green-500 text-green-700 dark:text-green-400" : "border-muted"}`}
                          data-testid={`badge-pl-status-${list.id}`}
                        >
                          {plainLabel(list.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {!isArchived && isAdmin && (
                          <Button
                            variant="outline"
                            className="min-h-11 lg:min-h-9"
                            aria-label={`Archive ${list.name}`}
                            onClick={() => setArchiving(list)}
                            disabled={archiveListMutation.isPending}
                            data-testid={`btn-archive-pl-${list.id}`}
                          >
                            Archive
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <details className="rounded-lg border px-3" data-testid="card-outscraper-reference">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Example Outscraper searches</summary>
        <div className="space-y-4 pb-3">
          <p className="text-sm text-muted-foreground">Older examples from across Florida. Some are outside the current South Florida program, and importing a result does not add it to the program.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { vertical: "Auto Repair", searches: ["auto repair in Miami, FL", "auto body shop in Orlando, FL", "mechanic in Tampa, FL", "tire shop in Jacksonville, FL", "oil change in Fort Lauderdale, FL"] },
              { vertical: "Med Spa / Aesthetics", searches: ["med spa in Miami, FL", "medical spa in Boca Raton, FL", "aesthetics clinic in Tampa, FL", "botox in Fort Lauderdale, FL", "laser hair removal in Orlando, FL"] },
              { vertical: "Dentist", searches: ["dentist in Miami, FL", "dental office in Orlando, FL", "cosmetic dentist in Tampa, FL", "orthodontist in Jacksonville, FL", "family dentist in Fort Lauderdale, FL"] },
              { vertical: "Restaurant", searches: ["restaurant in Miami, FL", "restaurant in Orlando, FL", "restaurant in Tampa, FL", "restaurant in Jacksonville, FL", "restaurant in Fort Lauderdale, FL"] },
              { vertical: "Salon / Spa", searches: ["hair salon in Miami, FL", "nail salon in Orlando, FL", "beauty salon in Tampa, FL", "barber shop in Jacksonville, FL", "day spa in Boca Raton, FL"] },
              { vertical: "Fitness", searches: ["gym in Miami, FL", "fitness center in Orlando, FL", "yoga studio in Tampa, FL", "crossfit in Fort Lauderdale, FL", "personal trainer in Jacksonville, FL"] },
            ].map((item) => (
              <div key={item.vertical} className="space-y-1" data-testid={`card-vertical-ref-${item.vertical.toLowerCase().replace(/[/ ]/g, "-")}`}>
                <h4 className="font-medium text-sm">{item.vertical}</h4>
                <ul className="space-y-1 text-sm text-muted-foreground">{item.searches.map((search) => <li key={search}>{search}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </details>

      {/* Historical privileged operation. Staged, no outbound; collapsed so ordinary upload and history come first. */}
      {isAdmin && <details className="rounded-lg border px-3" data-testid="section-historical-priority-import">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Priority sheet import from July 2026 (admins only)</summary>
        <div className="py-3"><MasterLeadImportSection /></div>
      </details>}
      <ConfirmDialog open={!!archiving} title="Archive this list?" description={`${archiving?.name ?? "The list"} leaves the active lists. Nothing is deleted, and you can still see it under Show archived lists.`} confirmLabel="Archive list" busy={archiveListMutation.isPending} onConfirm={() => archiving && archiveListMutation.mutate(archiving.id)} onClose={() => setArchiving(null)} testId="dialog-archive-list" />
      <ConfirmDialog open={!!stopping} title="Mark this import as stopped?" description={`Use this only when ${stopping?.fileName ?? "the import"} has stopped making progress. Rows that were already read stay in the CRM.`} confirmLabel="Mark as stopped" busy={markInterruptedMutation.isPending} onConfirm={() => stopping && markInterruptedMutation.mutate(stopping.id)} onClose={() => setStopping(null)} testId="dialog-stop-import" />
    </div>
  );
}
