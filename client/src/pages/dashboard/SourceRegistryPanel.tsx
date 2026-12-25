/**
 * MI-02: Source Registry Panel
 * Displayed in the Lead Ops workspace "Data Sources" tab (admin-only).
 *
 * Import flow:
 *  1. Admin clicks "Import CSV" → file picker opens (CSV only)
 *  2. File selected → confirmation dialog appears, defaulting to partial import
 *     (isFullSnapshot=false, safe, no tombstoning)
 *  3. Admin explicitly checks "Full snapshot (enables tombstoning)" to opt in
 *  4. CSV is uploaded as multipart/form-data to POST /api/admin/source-registry/:key/import
 *     with isFullSnapshot in form body. CSV is stored in DB; not embedded in BullMQ.
 *  5. Route returns 202 with import_run_id; live polling shows progress
 */

import { humanErrorMessage } from "@/lib/api-error";
import { useRef, useState, useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { plainLabel } from "@/lib/plain-label";
import { countyName } from "@/lib/outreach-labels";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { getCsrfToken } from "@/lib/queryClient";

interface SourceAdapter {
  adapterKey: string;
  sourceName: string;
  sourceType: string;
  countyFips: string | null;
  active: boolean;
  scheduleDisabled: boolean;
  status: "active" | "unverified" | "failed" | "pending";
  termsUrl: string | null;
  recordCount: number;
  lastCompletedAt: string | null;
  lastImportStatus: string | null;
  activeRunId: string | null;
  canImport: boolean;
}

interface ImportRunStatus {
  id: string;
  status: string;
  records_processed: number;
  records_new: number;
  records_updated: number;
  records_tombstoned: number;
  started_at: string | null;
  completed_at: string | null;
  error_text: string | null;
}

const STATUS_TEXT: Record<string, string> = {
  active: "Ready to import", unverified: "Not checked yet", failed: "Failed", pending: "Being set up",
  completed: "Finished", running: "Running", queued: "Waiting to start", cancelled: "Cancelled",
};
const statusText = (status: string) => STATUS_TEXT[status] ?? plainLabel(status);

function RunProgress({ runId, onComplete }: { runId: string; onComplete: () => void }) {
  const [run, setRun] = useState<ImportRunStatus | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      if (cancelled) return;
      try {
        const csrfToken = getCsrfToken() ?? "";
        const res = await fetch(`/api/admin/source-registry/runs/${runId}`, {
          credentials: "include",
          headers: { "x-csrf-token": csrfToken },
        });
        if (!res.ok || cancelled) return;
        const data: ImportRunStatus = await res.json();
        if (cancelled) return;
        setRun(data);
        if (data.status === "completed" || data.status === "failed") {
          onCompleteRef.current();
          return; // stop polling
        }
      } catch {
        // ignore transient errors
      }
      if (!cancelled) {
        timer = window.setTimeout(poll, 2000) as unknown as number;
      }
    }

    let timer: number;
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [runId]);

  if (!run) return <span role="status">Starting</span>;
  return (
    <div role="status" className="text-sm">
      {statusText(run.status)}
      {(run.records_processed ?? 0) > 0 && <span className="text-muted-foreground">. {plural(run.records_processed, "row")} read, {run.records_new} new, {run.records_updated} updated{run.records_tombstoned > 0 && `, ${run.records_tombstoned} marked as gone`}</span>}
      {run.error_text && <TechnicalDetails testId={`source-run-${run.id}-technical`} label="Technical details" text={run.error_text} />}
    </div>
  );
}

/** Confirmation dialog shown after the admin selects a CSV file. */
function ImportConfirmDialog({ sourceName, file, onConfirm, onCancel }: {
  sourceName: string;
  file: File;
  onConfirm: (isFullSnapshot: boolean) => void;
  onCancel: () => void;
}) {
  const [isFullSnapshot, setIsFullSnapshot] = useState(false);
  return (
    <ConfirmDialog
      open title={`Import ${file.name}?`} description={`The records go into ${sourceName} and are held for review. Nobody is contacted.`}
      confirmLabel={isFullSnapshot ? "Import and mark missing records" : "Import file"} destructive={isFullSnapshot}
      onConfirm={() => onConfirm(isFullSnapshot)} onClose={onCancel}
    >
      <div className="flex items-start gap-3">
        <Checkbox id="fullSnapshot" className="mt-1" checked={isFullSnapshot} onCheckedChange={(v) => setIsFullSnapshot(v === true)} />
        <Label htmlFor="fullSnapshot" className="cursor-pointer space-y-1 font-normal leading-normal">
          <span className="block font-medium">This file is the complete list from this source</span>
          <span className="block text-sm text-muted-foreground">Any record missing from the file is marked as gone, and that cannot be undone. Leave this off for a partial or filtered file.</span>
        </Label>
      </div>
    </ConfirmDialog>
  );
}

export function SourceRegistryPanel() {
  const qc = useQueryClient();
  const [activeRunIds, setActiveRunIds] = useState<Record<string, string>>({});
  const [uploadingKeys, setUploadingKeys] = useState<Set<string>>(new Set());
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [pendingConfirm, setPendingConfirm] = useState<{ adapterKey: string; file: File; sourceName: string } | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["/api/admin/source-registry"],
    queryFn: async () => {
      const csrfToken = getCsrfToken() ?? "";
      const res = await fetch("/api/admin/source-registry", {
        credentials: "include",
        headers: { "x-csrf-token": csrfToken },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{ adapters: SourceAdapter[] }>;
    },
    refetchInterval: 15000,
  });

  const doUpload = useCallback(async (adapterKey: string, file: File, isFullSnapshot: boolean) => {
    setPendingConfirm(null);
    setUploadingKeys((s) => new Set(s).add(adapterKey));
    setUploadErrors((e) => { const n = { ...e }; delete n[adapterKey]; return n; });

    try {
      const csrfToken = getCsrfToken() ?? "";
      const formData = new FormData();
      formData.append("csv", file);
      // Explicit opt-in only: isFullSnapshot is only true when admin checked the box
      formData.append("isFullSnapshot", isFullSnapshot ? "true" : "false");

      const res = await fetch(`/api/admin/source-registry/${adapterKey}/import`, {
        method: "POST",
        credentials: "include",
        headers: { "x-csrf-token": csrfToken },
        body: formData,
      });

      const body = await res.json();
      if (!res.ok) {
        setUploadErrors((e) => ({ ...e, [adapterKey]: body?.message ?? `HTTP ${res.status}` }));
        return;
      }
      setActiveRunIds((prev) => ({ ...prev, [adapterKey]: body.import_run_id }));
    } catch (err: any) {
      setUploadErrors((e) => ({ ...e, [adapterKey]: humanErrorMessage(err) }));
    } finally {
      setUploadingKeys((s) => { const n = new Set(s); n.delete(adapterKey); return n; });
    }
  }, []);

  const handleFileSelected = useCallback((adapterKey: string, sourceName: string, file: File) => {
    setPendingConfirm({ adapterKey, file, sourceName });
  }, []);

  const handleRunComplete = useCallback((adapterKey: string) => {
    setActiveRunIds((prev) => {
      const next = { ...prev };
      delete next[adapterKey];
      return next;
    });
    refetch();
  }, [refetch]);

  if (isLoading) return <p role="status" className="py-6 text-sm text-muted-foreground">Loading public record sources</p>;
  if (error) return (
    <div role="alert" className="space-y-2 py-6 text-sm">
      <p>The public record sources could not be loaded.</p>
      <Button variant="outline" className="min-h-11" onClick={() => refetch()}>Try again</Button>
    </div>
  );

  const adapters = data?.adapters ?? [];

  return (
    <>
      {/* Full-snapshot confirmation dialog — shown after file selection */}
      {pendingConfirm && (
        <ImportConfirmDialog
          sourceName={pendingConfirm.sourceName}
          file={pendingConfirm.file}
          onConfirm={(isFullSnapshot) => doUpload(pendingConfirm.adapterKey, pendingConfirm.file, isFullSnapshot)}
          onCancel={() => setPendingConfirm(null)}
        />
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Public records</CardTitle>
          <CardDescription>
            Government lists of operating businesses. Download the CSV from the source website, then import it here. Nothing is imported automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Source</TableHead>
                  <TableHead>County</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Records</TableHead>
                  <TableHead>Last import</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adapters.map((adapter) => {
                  const activeRunId = activeRunIds[adapter.adapterKey] ?? adapter.activeRunId;
                  const isRunning = !!activeRunId;
                  const isUploading = uploadingKeys.has(adapter.adapterKey);
                  const uploadError = uploadErrors[adapter.adapterKey];

                  return (
                    <TableRow key={adapter.adapterKey}>
                      <TableCell className="font-medium">
                        {adapter.sourceName}
                        {adapter.termsUrl && <a href={adapter.termsUrl} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-sm font-normal underline lg:min-h-0">Open the source website</a>}
                      </TableCell>
                      <TableCell>{adapter.countyFips ? countyName(adapter.countyFips) : "All of Florida"}</TableCell>
                      <TableCell>{isRunning
                        ? <RunProgress runId={activeRunId!} onComplete={() => handleRunComplete(adapter.adapterKey)} />
                        : uploadError ? <span className="text-destructive">The import failed. {uploadError}</span> : statusText(adapter.status)}</TableCell>
                      <TableCell className="text-right tabular-nums">{adapter.recordCount.toLocaleString()}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {adapter.lastCompletedAt ? formatBusinessDateTime(adapter.lastCompletedAt) : "Never"}
                        {adapter.lastImportStatus && adapter.lastImportStatus !== "completed" && !isRunning && `, ${statusText(adapter.lastImportStatus).toLowerCase()}`}
                      </TableCell>
                      <TableCell>
                        {adapter.canImport ? (
                          <>
                            {/* Hidden file input — triggered by the button below */}
                            <input
                              type="file"
                              accept=".csv,text/csv"
                              className="hidden"
                              aria-label={`CSV file for ${adapter.sourceName}`}
                              ref={(el) => { fileInputRefs.current[adapter.adapterKey] = el; }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFileSelected(adapter.adapterKey, adapter.sourceName, file);
                                // Reset so same file can be re-selected
                                e.target.value = "";
                              }}
                            />
                            <Button
                              variant="outline"
                              className="min-h-11 lg:min-h-9"
                              aria-label={`Import CSV into ${adapter.sourceName}`}
                              disabled={isRunning || isUploading}
                              onClick={() => fileInputRefs.current[adapter.adapterKey]?.click()}
                            >
                              {isRunning ? "Running" : isUploading ? "Uploading" : "Import CSV"}
                            </Button>
                          </>
                        ) : (
                          <span className="text-sm text-muted-foreground">Import opens once this source is checked</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
        </CardContent>
      </Card>
    </>
  );
}
