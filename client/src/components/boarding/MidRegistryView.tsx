import { humanErrorMessage } from "@/lib/api-error";
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { Building2, ChevronDown, ChevronUp, ExternalLink, Loader2 } from "lucide-react";

const PAGE_SIZE = 50;
const MID_STATUSES = ["all", "pending", "assigned", "scheduled", "live"] as const;
type MidStatusFilter = (typeof MID_STATUSES)[number];
const STATUS_LABEL: Record<string, string> = {
  all: "All", pending: "No merchant ID", assigned: "Has merchant ID", scheduled: "Go-live scheduled", live: "Live",
};
const CLASS_LABEL: Record<string, string> = { unknown: "Not reviewed", production: "Real merchant", merchant: "Real merchant", customer: "Real merchant" };
const classLabel = (k: string) => CLASS_LABEL[k] ?? k.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
/** Deals per plain name: several stored values can share one name. */
const byLabel = (counts: Record<string, number>) => Object.entries(Object.entries(counts).reduce<Record<string, number>>((all, [k, n]) => ({ ...all, [classLabel(k)]: (all[classLabel(k)] ?? 0) + n }), {})).sort((x, y) => y[1] - x[1]);
const MID_STATE: Record<string, string> = { pending: "Waiting", assigned: "Assigned", active: "Active", suspended: "Suspended", closed: "Closed" };

/** URL-owned list state: status, page and (optionally) the expanded deal live in the query string. */
export function registryUrl(search: string, patch: { midStatus?: MidStatusFilter; midPage?: number; midDeal?: number | null }): string {
  const p = new URLSearchParams(search);
  if (patch.midStatus !== undefined) { if (patch.midStatus === "all") p.delete("midStatus"); else p.set("midStatus", patch.midStatus); }
  if (patch.midPage !== undefined) { if (patch.midPage <= 1) p.delete("midPage"); else p.set("midPage", String(patch.midPage)); }
  if (patch.midDeal !== undefined) { if (patch.midDeal == null) p.delete("midDeal"); else p.set("midDeal", String(patch.midDeal)); }
  const q = p.toString();
  return `/dashboard/boarding${q ? `?${q}` : ""}`;
}
function readRegistryUrl(search: string): { status: MidStatusFilter | null; page: number; deal: number | null } {
  const p = new URLSearchParams(search);
  const st = p.get("midStatus");
  const status = st && (MID_STATUSES as readonly string[]).includes(st) ? (st as MidStatusFilter) : null;
  const pg = Number(p.get("midPage"));
  const dl = Number(p.get("midDeal"));
  return { status, page: Number.isInteger(pg) && pg >= 1 ? pg : 1, deal: Number.isInteger(dl) && dl > 0 ? dl : null };
}

interface MidHistoryRow {
  id: number; status: string; processorName: string; midMasked: string; isPrimaryAlias: boolean;
  assignedAt: string | null; activatedAt: string | null; suspendedAt: string | null; closedAt: string | null;
}

interface RegistryRow {
  deal_id: number;
  primary_mid_id: number | null;
  mid_masked: string | null;
  has_mid: boolean;
  mid_record_status: string | null;
  mid_count: number;
  pipeline: string | null;
  stage: string | null;
  owner: string | null;
  contact_id: number | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  mid_status: "pending" | "assigned" | "scheduled" | "live";
  updated_at: string;
}

interface RegistryResponse {
  merchants: RegistryRow[];
  unit: "deals";
  total: number;
  scopeTotal: number;
  returned: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  byStatus: Record<string, number>;
  byClass?: Record<string, number>;
  asOf: string;
  filter: string | null;
}

function merchantName(r: RegistryRow): string {
  return r.company_name?.trim() || [r.first_name, r.last_name].filter(Boolean).join(" ").trim() || `Deal #${r.deal_id}`;
}

function statusVariant(s: string): "default" | "secondary" | "outline" {
  return s === "live" ? "default" : s === "pending" ? "outline" : "secondary";
}

export default function MidRegistryView({
  status: _statusProp, onStatusChange,
}: { status: MidStatusFilter; onStatusChange: (s: MidStatusFilter) => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const search = useSearch();
  const [, navigate] = useLocation();
  const fromUrl = readRegistryUrl(search);
  // The URL owns status, page and the expanded deal (no URL value means "all"), so reload and Back restore the exact list.
  const status: MidStatusFilter = fromUrl.status ?? "all";
  const offset = (fromUrl.page - 1) * PAGE_SIZE;
  const expandedDeal = fromUrl.deal;
  const setOffset = (o: number) => navigate(registryUrl(search, { midPage: Math.floor(o / PAGE_SIZE) + 1, midDeal: null }));
  const [closing, setClosing] = useState<RegistryRow | null>(null);
  const canClose = user?.role === "admin" || user?.role === "manager";

  const query = useQuery<RegistryResponse>({
    queryKey: ["/api/boarding/mid-registry", status, offset],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
      if (status !== "all") params.set("midStatus", status);
      const res = await fetch(`/api/boarding/mid-registry?${params}`, { credentials: "include", signal });
      if (res.status === 401 || res.status === 403) throw new Error(`${res.status}: You do not have access to merchant IDs`);
      if (!res.ok) throw new Error(`${res.status}: Merchant IDs could not be loaded`);
      const body = await res.json();
      if (!Array.isArray(body?.merchants) || !Number.isInteger(body?.total) || typeof body?.asOf !== "string" || body?.unit !== "deals" || !body?.byStatus) {
        throw new Error("Merchant IDs could not be loaded");
      }
      return body as RegistryResponse;
    },
  });

  const denied = /^40[13]:/.test((query.error as Error | null)?.message ?? "");

  const closeMutation = useMutation({
    mutationFn: async (row: RegistryRow) => {
      if (!row.primary_mid_id) throw new Error("This deal has no merchant ID record to close.");
      const res = await apiRequest("PATCH", `/api/admin/mids/${row.primary_mid_id}`, { status: "closed" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Close failed" }));
        throw new Error(err.message || "Try again in a moment.");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Merchant ID closed", description: "It stays in the history. Nothing changed at the processor." });
      setClosing(null);
      queryClient.invalidateQueries({ queryKey: ["/api/boarding/mid-registry"] });
      queryClient.invalidateQueries({ queryKey: ["/api/boarding/mid-registry-history"] });
    },
    onError: (err: Error) => {
      toast({ title: "The merchant ID was not closed", description: humanErrorMessage(err), variant: "destructive" });
      setClosing(null);
    },
  });

  const data = query.isLoading || query.isError ? undefined : query.data;
  const rows = data?.merchants ?? [];
  const from = data && data.returned > 0 ? data.offset + 1 : 0;
  const to = data ? data.offset + data.returned : 0;

  const closeButton = (r: RegistryRow) =>
    canClose && r.primary_mid_id ? (
      <Button variant="outline" size="sm" className="min-h-11 lg:min-h-9" onClick={() => setClosing(r)} data-testid={`button-close-mid-${r.deal_id}`}
        aria-label={`Close the merchant ID for ${merchantName(r)}`}>
        Close ID
      </Button>
    ) : null;
  const openLink = (r: RegistryRow, full = false) =>
    r.contact_id ? (
      <Button variant={full ? "outline" : "ghost"} size="sm" className="min-h-11 lg:min-h-9" aria-label={`Open ${merchantName(r)}`} data-testid={`button-open-reg-${r.deal_id}`} asChild>
        <Link href={`/dashboard/contacts/${r.contact_id}?area=sales-work&section=deals&dealId=${r.deal_id}&from=${encodeURIComponent(registryUrl(search, {}))}`}>
          <ExternalLink className="w-4 h-4 mr-1" />Open
        </Link>
      </Button>
    ) : null;

  const historyToggle = (r: RegistryRow) => (
    <Button variant="ghost" size="sm" className="min-h-11 lg:min-h-9" aria-expanded={expandedDeal === r.deal_id} aria-controls={`mid-history-${r.deal_id}`}
      onClick={() => navigate(registryUrl(search, { midDeal: expandedDeal === r.deal_id ? null : r.deal_id }))}
      aria-label={`Merchant ID history for ${merchantName(r)}`} data-testid={`button-mid-history-${r.deal_id}`}>
      {expandedDeal === r.deal_id ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}History
    </Button>
  );
  const historyRail = (r: RegistryRow) => expandedDeal === r.deal_id ? <MidHistoryRail dealId={r.deal_id} /> : null;

  return (
    <div className="space-y-4" data-testid="view-mid-registry">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by merchant ID status" data-testid="filter-mid-status">
        {MID_STATUSES.map((s) => (
          <Button key={s} variant={status === s ? "default" : "outline"} size="sm" className="min-h-11 lg:min-h-9" aria-pressed={status === s}
            onClick={() => { onStatusChange(s); navigate(registryUrl(search, { midStatus: s, midPage: 1, midDeal: null })); }} data-testid={`filter-mid-${s}`}>
            {STATUS_LABEL[s]}
            <span className="num ml-1.5" data-testid={`kpi-mid-${s}`}>{!data ? "—" : s === "all" ? data.scopeTotal : data.byStatus[s] ?? 0}</span>
          </Button>
        ))}
      </div>

      {data && (
        <div className="text-sm text-muted-foreground" data-testid="text-mid-registry-scope">
          <p>One row for each deal. Merchant IDs show only their last characters.</p>
          <details data-testid="details-mid-registry-classes">
            <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">What is counted here</summary>
            <div className="space-y-1 pb-2">
              <p data-testid="text-mid-registry-scope-rule">
                Lost, archived and test deals are left out. Deals nobody has reviewed yet are counted. Scheduled and Live come from the stage of the deal; they do not confirm that the processor account works.
              </p>
              {data.byClass && Object.keys(data.byClass).length > 0 && (
                <ul className="list-disc pl-5" data-testid="list-mid-registry-classes">
                  {byLabel(data.byClass).map(([label, n]) => <li key={label}>{label}: {plural(n, "deal")}</li>)}
                </ul>
              )}
            </div>
          </details>
        </div>
      )}

      <DataState
        query={{ isLoading: query.isLoading, isError: query.isError, error: query.error, refetch: query.refetch, data: rows }}
        emptyTitle="No deals match"
        emptyMessage={status === "all" ? "A deal appears here once it reaches boarding." : "Choose another status to see more."}
        errorTitle={denied ? "You do not have access to merchant IDs" : "Merchant IDs could not be loaded"}
        errorMessage={denied ? "Ask a manager if you need a merchant's ID." : undefined}
        testId="mid-registry"
      >
        <Card>
          <CardContent className="p-0">
            <ResponsiveTable
              data={rows}
              keyExtractor={(r) => r.deal_id}
              testId="mid-registry"
              columns={[
                { header: "Merchant", cell: (r) => (
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium truncate" data-testid={`text-reg-merchant-${r.deal_id}`}>{merchantName(r)}</p>
                      <p className="text-xs text-muted-foreground">{r.stage ? r.stage : "Stage not recorded"}</p>
                    </div>
                  </div>
                ) },
                { header: "Merchant ID", cell: (r) => (
                  <span className="font-mono text-xs" data-testid={`text-reg-mid-${r.deal_id}`}>{r.mid_masked ?? "—"}</span>
                ) },
                { header: "Open IDs", cell: (r) => <span className="text-sm" data-testid={`text-reg-count-${r.deal_id}`}>{r.mid_count}</span> },
                { header: "Status", cell: (r) => (
                  <Badge variant={statusVariant(r.mid_status)} data-testid={`badge-mid-status-${r.deal_id}`}>{STATUS_LABEL[r.mid_status]}</Badge>
                ) },
                { header: "Actions", className: "text-right", cell: (r) => (
                  <div className="flex flex-col items-end gap-2">
                    <div className="flex flex-wrap justify-end gap-1">{historyToggle(r)}{openLink(r)}{closeButton(r)}</div>
                    {historyRail(r)}
                  </div>
                ) },
              ]}
              mobileCard={(r) => (
                <Card className="rounded-none border-0 shadow-none" data-testid={`card-mid-${r.deal_id}`}>
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{merchantName(r)}</p>
                        <p className="text-xs text-muted-foreground">{r.stage ? r.stage : "Stage not recorded"}</p>
                      </div>
                      <Badge variant={statusVariant(r.mid_status)}>{STATUS_LABEL[r.mid_status]}</Badge>
                    </div>
                    <p className="text-xs"><span className="text-muted-foreground">Merchant ID: </span><span className="font-mono">{r.mid_masked ?? "—"}</span>
                      {r.mid_count > 1 ? <span className="text-muted-foreground"> ({r.mid_count} open IDs)</span> : null}</p>
                    <div className="flex gap-2 flex-wrap">{historyToggle(r)}{openLink(r, true)}{closeButton(r)}</div>
                    {historyRail(r)}
                  </CardContent>
                </Card>
              )}
            />
          </CardContent>
        </Card>
        <div className="flex items-center justify-between gap-3 pt-3">
          <Button variant="outline" disabled={offset === 0 || query.isFetching} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} data-testid="button-mid-prev">
            Previous
          </Button>
          <span className="text-xs text-muted-foreground" aria-live="polite" data-testid="text-mid-page">
            {query.isFetching ? "Loading…" : `${from} to ${to} of ${data?.total ?? 0}`}
          </span>
          <Button variant="outline" disabled={!data?.hasMore || query.isFetching} onClick={() => setOffset(offset + PAGE_SIZE)} data-testid="button-mid-next">
            Next
          </Button>
        </div>
      </DataState>

      <AlertDialog open={!!closing} onOpenChange={(o) => { if (!o && !closeMutation.isPending) setClosing(null); }}>
        <AlertDialogContent data-testid="dialog-close-mid">
          <AlertDialogHeader>
            <AlertDialogTitle>Close this merchant ID?</AlertDialogTitle>
            <AlertDialogDescription>
              {closing ? `${merchantName(closing)}, ${closing.mid_masked ?? ""}. ` : ""}
              This closes it in the CRM only, not at the processor. It stays in the history and cannot be opened or used again. If the deal has another open ID, that one becomes the main ID.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closeMutation.isPending} data-testid="button-close-mid-cancel">Keep it open</AlertDialogCancel>
            <AlertDialogAction
              disabled={closeMutation.isPending}
              onClick={(e) => { e.preventDefault(); if (closing) closeMutation.mutate(closing); }}
              data-testid="button-close-mid-confirm"
            >
              {closeMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}Close merchant ID
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Masked, read-only history of every merchant ID record for one deal (closed included). */
function MidHistoryRail({ dealId }: { dealId: number }) {
  const q = useQuery<{ dealId: number; mids: MidHistoryRow[] }>({
    queryKey: ["/api/boarding/mid-registry-history", dealId],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/boarding/mid-registry/${dealId}/mids`, { credentials: "include", signal });
      if (!res.ok) throw new Error("The history could not be loaded. Try again in a moment.");
      const body = await res.json();
      if (!Array.isArray(body?.mids)) throw new Error("The history could not be loaded. Try again in a moment.");
      return body;
    },
  });
  const fmt = (t: string | null) => (t ? formatBusinessDate(t) : null);
  return (
    <div id={`mid-history-${dealId}`} className="w-full text-xs rounded border p-2 text-left space-y-1" role="region" aria-label="Merchant ID history" data-testid={`rail-mid-history-${dealId}`}>
      {q.isLoading ? <p>Loading history…</p>
        : q.isError ? <p role="alert" className="text-[hsl(var(--crm-danger-text))]">{humanErrorMessage(q.error)}</p>
        : q.data!.mids.length === 0 ? <p>This deal has never had a merchant ID.</p>
        : (
          <ul className="space-y-1">
            {q.data!.mids.map((m) => (
              <li key={m.id} data-testid={`history-mid-${m.id}`}>
                <span className="font-mono">{m.midMasked}</span>, {(MID_STATE[m.status] ?? m.status.replace(/_/g, " ")).toLowerCase()}{m.isPrimaryAlias ? ", main ID" : ""}, {m.processorName}
                {fmt(m.closedAt) ? `, closed ${fmt(m.closedAt)}` : fmt(m.suspendedAt) ? `, suspended ${fmt(m.suspendedAt)}` : fmt(m.activatedAt) ? `, activated ${fmt(m.activatedAt)}` : fmt(m.assignedAt) ? `, assigned ${fmt(m.assignedAt)}` : ""}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

export { MID_STATUSES };
export type { MidStatusFilter };
