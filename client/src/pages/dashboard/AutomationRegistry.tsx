import { SystemVerdictLine } from "@/components/operator/SystemStatus";
import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { requestProblem } from "@/lib/request-problem";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { GhlSyncControlCard } from "@/components/dashboard/GhlSyncControlCard";

interface AutomationRow {
  id: number;
  key: string;
  title: string | null;
  triggerDescription: string | null;
  status: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunRecordsAffected: number | null;
  lastRunErrors: number | null;
  killSwitchEnabled: boolean;
  owner: string | null;
  version: string | null;
  updatedAt: string | null;
}

/** What each automation does, for someone who runs the business. A key that is not listed here shows the server's own text. */
const PLAIN: Record<string, readonly [title: string, what: string]> = {
  "abandoned-statement": ["Statement reminders", "Every day, follows up when someone asked for a review but has not uploaded a statement for 3 days."],
  "db-backup": ["Nightly backup", "Every night, saves a copy of all CRM data."],
  digests: ["Team summaries", "Every hour, sends staff their summary notifications."],
  discovery: ["Finding new leads", "Every day, looks for new businesses to add as leads."],
  enrichment: ["Filling in contact details", "Every 10 minutes, looks up missing details and scores leads."],
  "enrollment-recovery": ["Restarting held sequences", "Every morning, picks up people who were held back by the daily send limit."],
  "executive-snapshot": ["Leadership summary", "Every Monday, prepares the weekly numbers for leadership."],
  "ghl-enrollment-recovery": ["GoHighLevel workflow retries", "Every 30 minutes, retries handoffs to GoHighLevel that failed."],
  "ghl-sync": ["GoHighLevel sync (older switch)", "Copies contacts to GoHighLevel. Use the control at the bottom of this page instead."],
  "health-monitor": ["Health checks", "Every 5 minutes, checks that each part of the CRM is working."],
  "mid-ingestion": ["Merchant residual import", "Every day, brings in residual figures for each merchant account."],
  "onboarding-reminder": ["Onboarding reminders", "Every 4 hours, reminds merchants about missing documents and unfinished applications."],
  "partner-monthly-digest": ["Partner earnings email", "On the 1st of each month, emails active partners what they earned."],
  "pipeline-silence-check": ["Quiet pipeline alerts", "Every morning, flags deal stages where nothing has moved."],
  "proposal-followup": ["Proposal reminders", "Every morning, sends a proposal again if it was not opened within 3 days. At most twice."],
  "sdr-orchestrator": ["AI prospecting", "Finds prospects and plans outreach, on a schedule or when someone starts it."],
  sequences: ["Follow-up sequences", "Every 10 minutes, runs the next step for people in a sequence."],
  "sla-checks": ["Late work alerts", "Every 5 minutes, alerts the team when a reply or task is overdue."],
  "system-audit": ["Weekly system check", "Every Monday, runs the full check shown on the Weekly check page."],
};
/** A status the page does not know is shown as written rather than guessed. */
const STATUS_WORDS: Record<string, string> = { active: "On", control_disabled: "Off", disabled: "Off", not_selected: "Not used here", paused: "Paused", error: "Failing" };
const statusWord = (row: AutomationRow) => row.killSwitchEnabled ? "Stopped" : STATUS_WORDS[row.status] ?? row.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const titleOf = (row: AutomationRow) => PLAIN[row.key]?.[0] ?? row.title ?? row.key;

export default function AutomationRegistry() {
  const { user } = useAuth();
  if (user?.role !== "admin") return <CrmDataState state="denied" message="Only an administrator can see this page. Ask one if you need a change." />;
  return <AutomationList />;
}

function AutomationList() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [change, setChange] = useState<{ row: AutomationRow; stop: boolean } | null>(null);
  const { data: automations, isLoading, isError, refetch } = useQuery<AutomationRow[]>({
    queryKey: ["/api/admin/automations"],
    queryFn: () => apiRequest("GET", "/api/admin/automations").then((r) => r.json()),
    refetchInterval: 30_000,
  });
  const toggle = useMutation({
    mutationFn: async ({ row, stop }: { row: AutomationRow; stop: boolean }) =>
      (await apiRequest("PATCH", `/api/admin/automations/${encodeURIComponent(row.key)}`, { killSwitchEnabled: stop })).json(),
    onSuccess: (_data, { row, stop }) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/automations"] });
      setChange(null);
      toast({ title: stop ? `${titleOf(row)} stopped` : `${titleOf(row)} turned on`, description: "This takes effect within 30 seconds." });
    },
  });

  const stopped = automations?.filter((row) => row.killSwitchEnabled).length ?? 0;
  const failing = automations?.filter((row) => !row.killSwitchEnabled && ((row.lastRunErrors ?? 0) > 0 || row.status === "error")).length ?? 0;
  return (
    <div className="space-y-4" data-testid="page-automation-registry">
      <CrmPageHeader title="Automation registry" description="Everything the CRM does on its own. Turn one off here and it stops within 30 seconds." />
      <SystemVerdictLine />
      {isError && !automations ? <CrmDataState state="unavailable" message="The list of automations did not load. Nothing was changed." onRetry={() => void refetch()} />
        : isLoading || !automations ? <div className="space-y-2" role="status" aria-label="Loading automations">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        : <section className="rounded-lg border bg-card" aria-label="Automations">
          <p className="px-4 py-3 text-sm" data-testid="text-automation-counts"><strong>{plural(automations.length - stopped, "automation")} on</strong>, {stopped} stopped{failing > 0 && <span className="text-destructive">, {failing} with errors in the last run</span>}. On means it is allowed to run; the outreach pause still blocks messages.</p>
          <ul className="divide-y border-t">{automations.map((row) => {
            const title = titleOf(row), errors = row.lastRunErrors ?? 0;
            return <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_14rem_auto]" data-testid={`row-automation-${row.key}`}>
              <div className="min-w-0"><p className="font-medium">{title}</p><p className="text-muted-foreground">{PLAIN[row.key]?.[1] ?? row.triggerDescription ?? "No description recorded."}</p></div>
              <div className="text-muted-foreground max-md:col-span-2 max-md:row-start-2" title={row.lastRunAt ? formatBusinessDateTime(row.lastRunAt) : undefined}>
                {row.lastRunAt ? `Last ran ${formatRelativeTime(row.lastRunAt)}` : "No run recorded"}
                {row.lastRunAt && row.lastRunRecordsAffected != null && <span className="block">{plural(row.lastRunRecordsAffected, "record")} handled</span>}
                {errors > 0 && <span className="block text-destructive">{plural(errors, "error")}</span>}
              </div>
              <label className="flex min-h-11 items-center gap-2"><span className={`w-16 text-right ${row.killSwitchEnabled ? "font-medium text-destructive" : ""}`} data-testid={row.key === "ghl-sync" ? "badge-ghl-sync-registry-status" : undefined}>{row.key === "ghl-sync" && !row.killSwitchEnabled ? "Allowed" : statusWord(row)}</span>
                <Switch checked={!row.killSwitchEnabled} disabled={toggle.isPending} onCheckedChange={(on) => { toggle.reset(); setChange({ row, stop: !on }); }} aria-label={`${title} is allowed to run`} data-testid={`switch-automation-${row.key}`} /></label>
            </li>;
          })}</ul>
        </section>}
      <GhlSyncControlCard canControl summaryOnly />
      <p className="text-sm text-muted-foreground">To turn GoHighLevel sync on or off, use its own page. <Link href="/dashboard/ghl-integration?tab=settings&section=sync" className="font-medium text-primary underline underline-offset-4">Open GoHighLevel sync</Link></p>
      <ConfirmDialog open={!!change} title={change ? `${change.stop ? "Stop" : "Turn on"} ${titleOf(change.row)}?` : ""}
        description={change?.stop ? "It stops within 30 seconds and stays off until someone turns it back on. Work already done stays as it is." : "It can run again within 30 seconds, on its usual schedule."}
        confirmLabel={change?.stop ? "Stop it" : "Turn it on"} destructive={!!change?.stop} busy={toggle.isPending} problem={toggle.error ? requestProblem(toggle.error, "Nothing was changed. Check your connection, then try again.") : undefined}
        onClose={() => setChange(null)} onConfirm={() => change && toggle.mutate(change)} testId="dialog-automation" />
    </div>
  );
}
