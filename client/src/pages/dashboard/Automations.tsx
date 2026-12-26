import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import type { Workflow } from "@shared/schema";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { AutomationHistory } from "@/components/dashboard/AutomationHistory";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { useUrlParam } from "@/hooks/use-url-param";
import { BACKGROUND_JOBS, replyKind, stepsText, triggerOrder, workflowDisplayName, workflowTriggerLabel } from "@/lib/automation-labels";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const KINDS = { workflow: "Workflow", rule: "Stage rule", job: "Background job", assignment: "Lead assignment" } as const;
const KIND_FILTERS = { workflow: "Workflows", rule: "Stage rules", job: "Background jobs", assignment: "Lead assignment" } as const;
type Kind = keyof typeof KINDS;

interface StageRule { id: number; name: string; pipeline: string; fromStage: string | null; toStage: string; actions: unknown[]; enabled: boolean }
interface Job { key: string; title: string | null; triggerDescription: string | null; status: string; lastRunAt: string | null; lastRunErrors: number | null; killSwitchEnabled: boolean }
interface Pool { version: number; enabled: boolean; reps: Array<{ paused: boolean }> }

interface Row {
  id: string; kind: Kind; name: string; what: string; group: string; on: boolean; state: string;
  href: string; edit: string; note?: string; problem?: string; locked?: boolean; scheduled?: boolean;
  save: (on: boolean) => Promise<unknown>; refresh: string;
}
/** The switch says whether a job is allowed to run. When something else keeps it from running, the row says so in words. */
const JOB_NOTES: Record<string, string> = {
  control_disabled: "Allowed here, but switched off on the server, so it is not running.", disabled: "Allowed here, but switched off on the server, so it is not running.",
  not_selected: "Allowed here, but this server does not use it.", paused: "Allowed here, but paused right now.", error: "The last run failed.",
};
/** These workflows look for records on a clock, so records that already match are picked up too. */
const TIMED_TRIGGERS = new Set(["scheduled", "application_reminder", "deal_sla_breach", "ticket_sla_breach", "go_live_milestone"]);
/** Turning a job on is not a fresh start: it works through everything that is waiting, however old. */
const turnOnText = (row: Row) => row.kind === "job"
  ? `${row.what} It can run again within 30 seconds, on its usual schedule, and it also handles what has been waiting while it was off. ${row.id === "job-proposal-followup" ? "That includes every proposal sent more than 3 days ago that is still unopened. " : ""}Messages wait while outreach is paused.`
  : row.scheduled ? `${row.what} It checks on a clock, so records that already match are picked up too.`
  : `${row.what} It starts from now on; it does not go back over earlier records.`;

export default function Automations() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isAdmin = useAuth().user?.role === "admin";
  const ai = useToolCapability("ai");
  const [kind, setKind] = useUrlParam<string>("type", "all", (raw) => (raw in KINDS ? raw : undefined));
  const [state, setState] = useUrlParam<string>("state", "all", (raw) => (["on", "off"].includes(raw) ? raw : undefined));
  const [search, setSearch] = useUrlParam<string>("q", "", (raw) => (raw.length <= 120 ? raw : undefined), { history: "replace" });
  const [asking, setAsking] = useState<{ row: Row; on: boolean } | null>(null);

  const workflows = useCrmQuery<Workflow[]>({ queryKey: ["/api/workflows"] });
  const rules = useCrmQuery<StageRule[]>({ queryKey: ["/api/stage-rules"] });
  const jobs = useCrmQuery<Job[]>({ queryKey: ["/api/admin/automations"], enabled: isAdmin, refetchInterval: 30_000 });
  const pool = useCrmQuery<Pool>({ queryKey: ["/api/admin/round-robin"] });
  const sources = [
    { kind: "workflow" as Kind, query: workflows }, { kind: "rule" as Kind, query: rules },
    ...(isAdmin ? [{ kind: "job" as Kind, query: jobs }] : []), { kind: "assignment" as Kind, query: pool },
  ];

  const rows = useMemo<Row[]>(() => {
    const put = async (method: string, url: string, body: object) => (await apiRequest(method, url, body)).json();
    const all: Row[] = [];
    for (const w of Array.isArray(workflows.data) ? workflows.data : []) {
      const conditions = w.triggerConditions as Record<string, unknown> | null, config = w.triggerConfig as Record<string, unknown> | null;
      const only = replyKind(conditions?.classification) ?? (typeof config?.toStage === "string" ? `To ${config.toStage}` : null);
      all.push({
        id: `workflow-${w.id}`, kind: "workflow", name: workflowDisplayName(w.name), what: `${only ? `${only}: ` : ""}${only ? stepsText(w.actions).replace(/^./, (c) => c.toLowerCase()) : stepsText(w.actions)}`,
        group: workflowTriggerLabel(w.triggerType), scheduled: TIMED_TRIGGERS.has(w.triggerType), on: !!w.enabled && !w.retiredAt, state: w.retiredAt ? "Retired" : w.enabled ? "On" : "Off", locked: !!w.retiredAt,
        href: `/dashboard/workflows?wf_open=${w.id}`, edit: w.retiredAt ? "View" : "Edit", refresh: "/api/workflows",
        save: (enabled) => put("PUT", `/api/workflows/${w.id}`, { enabled, expectedVersion: w.version }),
      });
    }
    for (const r of Array.isArray(rules.data) ? rules.data : []) all.push({
      id: `rule-${r.id}`, kind: "rule", name: r.name, what: `${r.fromStage ? `From ${r.fromStage} to` : "To"} ${r.toStage}: ${stepsText(r.actions).replace(/^./, (c) => c.toLowerCase())}`,
      group: workflowTriggerLabel("deal_stage_changed"), on: r.enabled, state: r.enabled ? "On" : "Off", href: `/dashboard/stage-rules?rule=${r.id}`, edit: "Edit", refresh: "/api/stage-rules",
      locked: ai.blocked, note: ai.blocked ? "Automation is paused, so stage rules cannot be changed right now." : undefined,
      save: (enabled) => put("PUT", `/api/stage-rules/${r.id}`, { enabled }),
    });
    for (const j of isAdmin && Array.isArray(jobs.data) ? jobs.data : []) all.push({
      id: `job-${j.key}`, kind: "job", name: BACKGROUND_JOBS[j.key]?.[0] ?? j.title ?? j.key, what: BACKGROUND_JOBS[j.key]?.[1] ?? j.triggerDescription ?? "No description recorded.",
      group: workflowTriggerLabel("scheduled"), on: !j.killSwitchEnabled, state: j.killSwitchEnabled ? "Off" : "On", note: j.killSwitchEnabled ? undefined : JOB_NOTES[j.status],
      href: j.key === "ghl-sync" ? "/dashboard/ghl-integration?tab=settings&section=sync" : `/dashboard/automation-registry#job-${j.key}`, edit: "Details", refresh: "/api/admin/automations",
      problem: (j.lastRunErrors ?? 0) > 0 && !j.killSwitchEnabled ? `${plural(j.lastRunErrors ?? 0, "error")} in the last run${j.lastRunAt ? `, ${formatBusinessDateTime(j.lastRunAt)}` : ""}` : undefined,
      save: (enabled) => put("PATCH", `/api/admin/automations/${encodeURIComponent(j.key)}`, { killSwitchEnabled: !enabled }),
    });
    if (pool.data && Array.isArray(pool.data.reps)) {
      const { enabled, version, reps } = pool.data, active = reps.filter((rep) => !rep.paused).length;
      all.push({
        id: "assignment", kind: "assignment", name: "Lead assignment", what: active ? `Shares new leads in turn between ${plural(active, "rep")}.` : "Nobody is in the rotation yet, so no leads are shared out.",
        group: workflowTriggerLabel("contact_created"), on: enabled, state: enabled ? "On" : "Off", href: "/dashboard/round-robin", edit: "Edit", refresh: "/api/admin/round-robin",
        save: (on) => put("PUT", "/api/admin/round-robin", { enabled: on, expectedVersion: version }),
      });
    }
    return all;
  }, [workflows.data, rules.data, jobs.data, pool.data, isAdmin, ai.blocked]);

  const change = useMutation({
    mutationFn: ({ row, on }: { row: Row; on: boolean }) => row.save(on),
    onSuccess: (_saved, { row, on }) => { setAsking(null); toast({ title: `${row.name} is ${on ? "on" : "off"}`, description: row.kind === "job" ? "This takes effect within 30 seconds." : undefined }); },
    onError: (error, { row }) => { if (!asking) toast({ title: `${row.name} was not changed`, description: requestProblem(error, "The list was reloaded. Check it, then try again."), variant: "destructive" }); },
    onSettled: (_data, _error, { row }) => queryClient.invalidateQueries({ queryKey: [row.refresh] }),
  });
  /** Turning something on, or stopping a background job, can affect customers or data straight away, so both ask first. */
  const ask = (row: Row, on: boolean) => { change.reset(); if (on || row.kind === "job") setAsking({ row, on }); else change.mutate({ row, on }); };

  const words = search.trim().toLowerCase();
  const shown = rows.filter((row) => (kind === "all" || row.kind === kind) && (state === "all" || row.on === (state === "on")) && (!words || `${row.name} ${row.what} ${row.group}`.toLowerCase().includes(words)));
  const groups = [...new Set(shown.map((row) => row.group))].sort((a, b) => triggerOrder(a) - triggerOrder(b));
  const wanted = sources.filter((source) => kind === "all" || source.kind === kind);
  const failed = wanted.filter((source) => source.query.isError && !source.query.data), loading = wanted.some((source) => source.query.isLoading);
  const filtered = kind !== "all" || state !== "all" || !!words;
  const clear = () => { setKind("all"); setState("all"); setSearch(""); };

  return <CrmPage className="space-y-5" data-testid="page-automations">
    <CrmPageHeader title="Automations" titleTestId="text-automations-title" description="Everything the CRM does by itself, grouped by what starts it. Messages still wait while outreach is paused."
      primaryAction={<DropdownMenu>
        <DropdownMenuTrigger asChild><Button className="min-h-11 gap-2" data-testid="button-new-automation"><Plus className="h-4 w-4" aria-hidden="true" />New automation</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuItem asChild className="min-h-11"><Link href="/dashboard/workflows?wf_new=1"><span><span className="block font-medium">Workflow</span><span className="block text-xs text-muted-foreground">Starts from a form, message, ticket or date</span></span></Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><Link href="/dashboard/stage-rules?rule=new"><span><span className="block font-medium">Stage rule</span><span className="block text-xs text-muted-foreground">Starts when a deal moves to a stage</span></span></Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>} />

    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter automations">
      <div className="relative min-w-0 flex-1 basis-full sm:basis-56 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" className="min-h-11 pl-9 text-base sm:text-sm" aria-label="Find an automation" placeholder="Find an automation" maxLength={120} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="input-automation-search" /></div>
      <select aria-label="Type" className={`${directorySelectClass} min-w-0 max-sm:flex-1`} value={kind} onChange={(e) => setKind(e.target.value)} data-testid="select-automation-type">
        <option value="all">All types</option>{sources.map((source) => <option key={source.kind} value={source.kind}>{KIND_FILTERS[source.kind]}</option>)}
      </select>
      <select aria-label="On or off" className={`${directorySelectClass} min-w-0 max-sm:flex-1`} value={state} onChange={(e) => setState(e.target.value)} data-testid="select-automation-state">
        <option value="all">On and off</option><option value="on">On</option><option value="off">Off</option>
      </select>
      {filtered && <Button variant="ghost" className="min-h-11" onClick={clear}>Clear filters</Button>}
    </div>

    {failed.map((source) => <CrmDataState key={source.kind} state="unavailable" message={`${KIND_FILTERS[source.kind]} did not load, so they are missing from this list. Nothing was changed.`} onRetry={() => void source.query.refetch()} />)}
    {loading && <div role="status" aria-label="Loading automations" className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}
    {!loading && !shown.length && !failed.length && <div className="rounded-lg border bg-card p-6 text-sm" role="status" data-testid="automations-empty">
      <p className="font-medium">{filtered ? "No automations match" : "No automations yet"}</p><p className="mt-1 text-muted-foreground">{filtered ? "Clear the filters to see all of them." : "Choose New automation to have the CRM do something by itself."}</p></div>}
    {shown.length > 0 && <p className="text-sm text-muted-foreground" data-testid="text-automation-counts">{plural(shown.length, "automation")}, {shown.filter((row) => row.on).length} on</p>}
    {groups.map((group, index) => <section key={group} aria-labelledby={`automation-group-${index}`} className="space-y-2">
      <h2 id={`automation-group-${index}`} className="text-base font-semibold">{group}</h2>
      <ul className="divide-y rounded-lg border bg-card">{shown.filter((row) => row.group === group).map((row) => <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm" data-testid={`row-automation-${row.id}`}>
        <div className="min-w-0 flex-1 basis-64">
          <p className="break-words font-medium">{row.name}</p>
          <p className="break-words text-muted-foreground">{row.what}</p>
          {row.problem && <p className="text-destructive">{row.problem}</p>}{row.note && <p className="text-muted-foreground">{row.note}</p>}
        </div>
        <span className="text-xs text-muted-foreground sm:w-28">{KINDS[row.kind]}</span>
        <div className="flex items-center gap-1 max-sm:ml-auto">
          <Button asChild variant="ghost" className="min-h-11"><Link href={row.href} aria-label={`${row.edit} ${row.name}`}>{row.edit}</Link></Button>
          <label className="flex min-h-11 items-center gap-2"><span className="min-w-8 text-right">{row.state}</span>
            <Switch checked={row.on} disabled={row.locked || change.isPending} aria-label={`${row.name} is on`} onCheckedChange={(on) => ask(row, on)} data-testid={`switch-automation-${row.id}`} /></label>
        </div>
      </li>)}</ul>
    </section>)}

    <AutomationHistory workflows={workflows} />
    <p className="text-sm text-muted-foreground">When two automations want to message the same person, one waits. <Link href="/dashboard/settings/arbitration" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4" data-testid="link-waiting-times">Waiting times</Link></p>

    <ConfirmDialog open={!!asking} title={asking ? `Turn ${asking.on ? "on" : "off"} ${asking.row.name}?` : ""}
      description={!asking ? "" : asking.on ? turnOnText(asking.row) : "It stops within 30 seconds and stays off until someone turns it back on. Work already done stays as it is."}
      confirmLabel={asking?.on ? "Turn on" : "Turn off"} destructive={asking?.on === false} busy={change.isPending}
      problem={change.isError ? requestProblem(change.error, "Nothing was changed. The list was reloaded; try again.") : undefined}
      onClose={() => setAsking(null)} onConfirm={() => asking && change.mutate(asking)} testId="dialog-change-automation" />
  </CrmPage>;
}
