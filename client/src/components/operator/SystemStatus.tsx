import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, PauseCircle } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { ROW_STATE_LABEL, VERDICT_LABEL, type SystemRow, type SystemRowState, type SystemStatus, type SystemVerdict } from "@shared/system-status";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { cn } from "@/lib/utils";

export const SYSTEM_STATUS_KEY = ["/api/system/status"];
export const SYSTEM_STATUS_PAGE = "/dashboard/system-health";
export const useSystemStatus = (enabled = true) => useCrmQuery<SystemStatus>({ queryKey: SYSTEM_STATUS_KEY, refetchInterval: 60_000, staleTime: 25_000, enabled });

const AMBER = "text-amber-700 dark:text-amber-400", GREEN = "text-green-700 dark:text-green-400", MUTED = "text-muted-foreground";
const LOOK: Record<SystemRowState, { icon: typeof CheckCircle2; className: string }> = {
  working: { icon: CheckCircle2, className: GREEN }, attention: { icon: AlertTriangle, className: AMBER }, not_set_up: { icon: AlertTriangle, className: AMBER },
  not_used: { icon: CircleDashed, className: MUTED }, paused: { icon: PauseCircle, className: MUTED }, unknown: { icon: CircleHelp, className: AMBER },
};
const VERDICT_STATE: Record<SystemVerdict, SystemRowState> = { working: "working", attention: "attention", not_set_up: "not_set_up" };
const ORDER: SystemRowState[] = ["attention", "not_set_up", "unknown", "paused", "working", "not_used"];
const byNeed = (rows: readonly SystemRow[]) => [...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));

function lastSuccess(row: SystemRow) {
  if (row.lastSuccessAt) return <span title={formatBusinessDateTime(row.lastSuccessAt)}>Last worked {formatRelativeTime(row.lastSuccessAt)}</span>;
  return row.state === "not_used" || row.state === "not_set_up" ? "" : row.lastSuccessNote ?? "No success recorded yet";
}

/** One row for each part, with its state, its last success and one way to fix it. */
export function SystemStatusRows({ rows, title, description, testId }: { rows: readonly SystemRow[]; title: string; description?: string; testId: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const mark = useMutation({
    mutationFn: ({ row, notUsed }: { row: SystemRow; notUsed: boolean }) => apiRequest("PUT", `/api/system/status/${encodeURIComponent(row.id)}/not-used`, { notUsed }),
    onSuccess: (_data, { row, notUsed }) => { void queryClient.invalidateQueries({ queryKey: SYSTEM_STATUS_KEY }); toast({ title: notUsed ? `${row.label} marked as not used` : `${row.label} counts again`, description: "Nothing was connected or switched off." }); },
    onError: error => toast({ title: "Nothing was changed", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });
  return <section aria-labelledby={`${testId}-title`} className="rounded-lg border bg-card" data-testid={testId}>
    <div className="px-4 py-3"><h2 id={`${testId}-title`} className="text-base font-semibold">{title}</h2>{description && <p className="text-sm text-muted-foreground">{description}</p>}</div>
    <ul className="divide-y border-t">{byNeed(rows).map(row => {
      const { icon: Icon, className } = LOOK[row.state], last = lastSuccess(row);
      return <li key={row.id} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-4 py-3 text-sm md:grid-cols-[1.25rem_minmax(0,1fr)_11rem_16rem] md:items-center" data-testid={`system-row-${row.id}`} data-state={row.state}>
        <Icon className={cn("mt-0.5 h-5 w-5 shrink-0 self-start", className)} aria-hidden="true" />
        <div className="min-w-0"><p><span className="font-medium">{row.label}</span>: <span className={className}><span className="sr-only">{ROW_STATE_LABEL[row.state]}. </span>{row.status}</span></p>{row.text && <p className="text-muted-foreground">{row.text}</p>}</div>
        <p className={cn("text-muted-foreground max-md:col-start-2", !last && "max-md:hidden")}>{last}</p>
        {(row.fix || row.canMarkNotUsed) && <div className="flex flex-wrap gap-2 max-md:col-start-2 max-md:mt-1 md:justify-end">
          {row.canMarkNotUsed && <Button variant="ghost" className="min-h-11 text-muted-foreground" disabled={mark.isPending} onClick={() => mark.mutate({ row, notUsed: !row.markedNotUsed })} aria-label={row.markedNotUsed ? `Count ${row.label} again` : `Mark ${row.label} as not used`} data-testid={`button-not-used-${row.id}`}>{row.markedNotUsed ? "Count it again" : "Mark not used"}</Button>}
          {row.fix && <Button asChild variant="outline" className="min-h-11"><Link href={row.fix.href} aria-label={`${row.fix.label}: ${row.label}`} data-testid={`link-fix-${row.id}`}>{row.fix.label}</Link></Button>}
        </div>}
      </li>;
    })}</ul>
  </section>;
}

export function SystemVerdictCard({ status }: { status: SystemStatus }) {
  const { icon: Icon, className } = LOOK[VERDICT_STATE[status.verdict]];
  return <section aria-label="Overall status" className="flex items-start gap-3 rounded-lg border bg-card p-4" data-testid="system-verdict" data-verdict={status.verdict}>
    <Icon className={cn("mt-0.5 h-7 w-7 shrink-0", className)} aria-hidden="true" />
    <div className="min-w-0" role="status"><p className="text-xl font-semibold">{VERDICT_LABEL[status.verdict]}</p><p className="text-sm">{status.summary}</p><p className="text-sm text-muted-foreground">Checked {formatBusinessDateTime(status.checkedAt)}. This updates by itself.</p></div>
  </section>;
}

/** The pages behind System status say the same verdict in one line and send people to the full list. */
export function SystemVerdictLine() {
  const { data, isLoading } = useSystemStatus();
  const { icon: Icon, className } = data ? LOOK[VERDICT_STATE[data.verdict]] : LOOK.unknown;
  return <p className="flex flex-wrap items-center gap-x-2 rounded-lg border bg-card px-4 py-2 text-sm" data-testid="system-verdict-line">
    <Icon className={cn("h-4 w-4 shrink-0", className)} aria-hidden="true" /><span>System status: <span className="font-medium">{data ? VERDICT_LABEL[data.verdict] : isLoading ? "checking" : "could not be read"}</span></span>
    <Link href={SYSTEM_STATUS_PAGE} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 md:min-h-8">See every service</Link>
  </p>;
}

const MORE: ReadonlyArray<{ href: string; label: string; what: string; adminOnly?: boolean }> = [
  { href: "/dashboard/settings/integrations", label: "Integrations", what: "Settings for each outside service" },
  { href: "/dashboard/deliverability-hub", label: "Sending", what: "Outreach status, inboxes and daily limits" },
  { href: "/dashboard/activation", label: "Go-live controls", what: "The switches for outreach" },
  { href: "/dashboard/automation-registry", label: "Automations", what: "Stop or allow each one", adminOnly: true },
  { href: "/dashboard/queue-holds", label: "Held work", what: "Work that is waiting, and why", adminOnly: true },
  { href: "/dashboard/admin-hub?tab=info-flow", label: "Information flow", what: "The path a lead takes", adminOnly: true },
  { href: "/dashboard/system-audit", label: "Weekly check", what: "Results of each Monday's check" },
  { href: "/dashboard/data-health", label: "Data health", what: "Records with missing or broken links" },
];

export function SystemStatusPanel({ isAdmin }: { isAdmin: boolean }) {
  const query = useSystemStatus();
  const [showWorking, setShowWorking] = useState(true);
  if (query.isLoading) return <CrmDataState state="loading" message="Checking every service…" />;
  if (!query.data) return <CrmDataState state="unavailable" message="The status could not be read. This does not mean everything is working." onRetry={() => void query.refetch()} />;
  const rows = query.data.rows.filter(row => showWorking || !["working", "not_used"].includes(row.state));
  const services = rows.filter(row => row.group === "services"), crm = rows.filter(row => row.group === "crm");
  return <div className="space-y-4" data-testid="system-status">
    <SystemVerdictCard status={query.data} />
    {query.isError && <p role="alert" className="text-sm text-destructive">The last check failed, so this may be out of date.</p>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" aria-pressed={!showWorking} onClick={() => setShowWorking(!showWorking)} data-testid="button-only-needs">{showWorking ? "Show only what needs someone" : "Show everything"}</Button>
      <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => void query.refetch()} data-testid="button-check-again">{query.isFetching ? "Checking…" : "Check again"}</Button></div>
    {crm.length > 0 && <SystemStatusRows rows={crm} title="Inside the CRM" testId="system-rows-crm" />}
    {services.length > 0 && <SystemStatusRows rows={services} title="Connected services" description={isAdmin ? "A service that is not connected counts as needing attention until you mark it as not used." : undefined} testId="system-rows-services" />}
    <nav aria-labelledby="system-more" className="space-y-2"><h2 id="system-more" className="text-base font-semibold">Look closer</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{MORE.filter(item => isAdmin || !item.adminOnly).map(item => <li key={item.href}><Link href={item.href} className="block h-full min-h-11 rounded-lg border bg-card px-4 py-3 text-sm hover:bg-muted/50"><span className="font-medium text-primary">{item.label}</span><span className="block text-muted-foreground">{item.what}</span></Link></li>)}</ul></nav>
  </div>;
}
