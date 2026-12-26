import { RoleGate } from "@/components/crm/RoleGate";
import {WorkflowOwner,WorkflowReplay} from "@/components/crm/WorkflowEvidence";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { DealPicker } from "@/components/crm/DealPicker";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { plainLabel } from "@/lib/plain-label";
import { stepsText, triggerOrder, workflowDisplayName, workflowTriggerLabel } from "@/lib/automation-labels";
import { requestProblem } from "@/lib/request-problem";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useUrlParam } from "@/hooks/use-url-param";
import { Plus, Trash2, Clock, CheckCircle2, XCircle, AlertTriangle, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import type { Workflow, WorkflowRun } from "@shared/schema";
import { WORKFLOW_TRIGGERS, INBOUND_CLASSIFICATIONS, INBOUND_CLASSIFICATION_LABELS } from "@shared/schema";
import DashboardErrorState from "@/components/DashboardErrorState";
import { formatBusinessDateTime, plural } from "@shared/crm-format";

const actionTypeLabels: Record<string, string> = {
  create_task: "Create a task",
  send_notification: "Notify staff",
  update_deal: "Update the deal",
  create_audit_log: "Write to the audit log",
  wait: "Wait",
};
const RUN_STATUS_LABELS: Record<string, string> = { running: "Running", waiting: "Waiting for its next step", completed: "Finished", failed: "Did not finish", blocked: "Blocked" };
/** What the server saw of the program that runs these steps, in plain words. */
const RUNTIME_LABELS: Record<string, string> = { "Never recorded": "Has not run yet", Healthy: "Running normally", Failed: "Its last run had a problem", Stale: "Steps have not run lately", Unknown: "Not known", "Watched, steps not running": "Checked, but its steps are not running here" };

interface ActionDef {
  type: string;
  title?: string;
  message?: string;
  channel?: string;
  assignedTo?: string;
  priority?: string;
  dueHours?: number;
  notificationType?: string;
  logAction?: string;
}

const RUN_PAGE_SIZE = 25;
const RUN_STATUS_FILTERS = ["running", "waiting", "completed", "failed", "blocked"] as const;
interface RunsPage { data: WorkflowRun[]; total: number; limit: number; offset: number }

async function readRunsPage(
  params: { limit: number; offset: number; search?: string; status?: string; workflowId?: number }, signal?: AbortSignal,
): Promise<RunsPage> {
  const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
  if (params.search) query.set("search", params.search);
  if (params.status) query.set("status", params.status);
  if (params.workflowId !== undefined) query.set("workflowId", String(params.workflowId));
  const response = await fetch(`/api/workflow-runs?${query}`, { credentials: "include", signal });
  if (!response.ok) throw new Error("Run history is unavailable.");
  const body = await response.json();
  if (!body || !Array.isArray(body.data) || !Number.isSafeInteger(body.total)) throw new Error("Run history response was not a page.");
  return body as RunsPage;
}

function getClassification(wf: Workflow): string | null {
  const cond = wf.triggerConditions as Record<string, any> | null;
  return cond?.classification ?? null;
}

export default function Workflows() {
  return <RoleGate roles={["admin", "manager"]} page="workflow automation"><WorkflowsPage /></RoleGate>;
}

function WorkflowsPage() {
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailWorkflow, setDetailWorkflow] = useState<Workflow | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [retiring, setRetiring] = useState<Workflow | null>(null);
  const [formProblem, setFormProblem] = useState("");
  const [running, setRunning] = useState<Workflow | null>(null);
  const [runFor, setRunFor] = useState<"contact" | "deal">("contact");
  const [runContact, setRunContact] = useState<ContactChoice | null>(null);
  const [runDeal, setRunDeal] = useState<number | null>(null);

  const [newName, setNewName] = useState("");
  const [newTrigger, setNewTrigger] = useState("");
  const [newClassification, setNewClassification] = useState("");
  const [newActions, setNewActions] = useState<ActionDef[]>([]);

  const [editName, setEditName] = useState("");
  const [editClassification, setEditClassification] = useState("");
  const [editActions, setEditActions] = useState<ActionDef[]>([]);

  const { data: workflows, isLoading, isError, refetch } = useQuery<Array<Workflow & {observation?:{runtime:string;lastSuccessAt:string|null;reason:string;owner:string;heartbeatAt:string|null;watchedAt?:string|null;credentials:string;credentialSource:string;configured:string;blockedSteps?:Array<{step:number|null;action:string;state:string;fix:string;href:string|null}>}}>>({ queryKey: ["/api/workflows"] });
  // Run history is server-paged and searchable: one bounded page is read at a time, never the whole table.
  // Tab, search, status, page and the opened run are validated URL parameters (reload and Back/Forward keep them).
  const [activeTab, setActiveTab] = useUrlParam<string>("wf_tab", "workflows", raw => (["workflows", "runs"].includes(raw) ? raw : undefined));
  const [runSearch, setRunSearch] = useUrlParam<string>("wf_q", "", raw => (raw.length <= 120 ? raw : undefined), { history: "replace" });
  const [runSearchInput, setRunSearchInput] = useState(runSearch);
  const [runStatus, setRunStatus] = useUrlParam<string>("wf_status", "all", raw => (raw === "all" || (RUN_STATUS_FILTERS as readonly string[]).includes(raw) ? raw : undefined));
  const [runPage, setRunPage] = useUrlParam<number>("wf_page", 1, raw => (/^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : undefined));
  const runTrigger = useRef<HTMLButtonElement | null>(null);
  const [openRunParam, setOpenRunParam] = useUrlParam<number>("wf_run", 0, raw => (/^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : undefined));
  // Links from the Automations list open one workflow, or the form for a new one.
  const [openParam, setOpenParam] = useUrlParam<number>("wf_open", 0, raw => (/^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : undefined), { history: "replace" });
  const [newParam, setNewParam] = useUrlParam<string>("wf_new", "", raw => (raw === "1" ? raw : undefined), { history: "replace" });
  useEffect(() => { if (newParam) { setFormProblem(""); setCreateOpen(true); } }, [newParam]);
  const linked = openParam ? workflows?.find(w => w.id === openParam) : undefined;
  useEffect(() => { if (linked && !linked.retiredAt) openEdit(linked); }, [linked?.id]);
  const runOffset = (runPage - 1) * RUN_PAGE_SIZE;
  const setRunOffset = (offset: number) => setRunPage(Math.floor(offset / RUN_PAGE_SIZE) + 1);
  useEffect(() => { setRunSearchInput(runSearch); }, [runSearch]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = runSearchInput.trim();
      if (trimmed !== runSearch) { setRunSearch(trimmed); setRunPage(1); }
    }, 300);
    return () => clearTimeout(timer);
  }, [runSearchInput]);
  const runsParams = { limit: RUN_PAGE_SIZE, offset: runOffset, search: runSearch, status: runStatus === "all" ? "" : runStatus };
  const { data: runsPage, isError: runsError, isFetching: runsFetching, refetch: refetchRuns } = useQuery<RunsPage>({
    queryKey: ["/api/workflow-runs", runsParams],
    queryFn: async ({ signal }) => readRunsPage(runsParams, signal),
  });
  const runs = runsPage?.data;
  const openRun = openRunParam > 0 ? (runs?.find((r) => r.id === openRunParam) ?? null) : null;
  const runWorkflow = openRun ? workflows?.find((w) => w.id === openRun.workflowId) : undefined;
  const groups = [...new Set(workflows?.map((w) => workflowTriggerLabel(w.triggerType)))].sort((a, b) => triggerOrder(a) - triggerOrder(b));
  const runsFetchedAt = runsPage ? formatBusinessDateTime(new Date()) : undefined;

  const createMutation = useMutation({
    mutationFn: async (body: any) => {
      const res = await apiRequest("POST", "/api/workflows", body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      toast({ title: "Workflow created", description: "It is off. Turn it on in the list when it is ready." });
      closeCreate();
    },
    onError: (err: Error) => {
      setFormProblem(requestProblem(err, "The workflow was not created. Try again."));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: any }) => {
      const res = await apiRequest("PUT", `/api/workflows/${id}`, body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      toast({ title: "Workflow saved" });
      closeEdit();
    },
    onError: (err: Error) => {
      setFormProblem(requestProblem(err, "The changes were not saved. Try again."));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: number; enabled: boolean }) => {
      const expectedVersion = workflows?.find(w => w.id === id)?.version;
      if (!expectedVersion) throw new Error("Refresh the page, then change it");
      const res = await apiRequest("PUT", `/api/workflows/${id}`, { enabled, expectedVersion });
      return res.json();
    },
    onSuccess: (_result, { enabled }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      toast({ title: enabled ? "Workflow turned on" : "Workflow turned off" });
    },
    onError: (err: Error) => {
      toast({ title: "The workflow was not changed", description: requestProblem(err, "Refresh the page, then try again."), variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const expectedVersion = workflows?.find(w => w.id === id)?.version;
      if (!expectedVersion) throw new Error("Refresh the page, then retire it");
      await apiRequest("DELETE", `/api/workflows/${id}`, { expectedVersion });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      queryClient.invalidateQueries({ queryKey: ["/api/workflow-runs"] });
      setRetiring(null);
      toast({ title: "Workflow retired", description: "Its history is kept. You can restore it, paused, at any time." });
    },
    onError: (err: Error) => {
      toast({ title: "The workflow was not retired", description: requestProblem(err, "Refresh the page, then try again."), variant: "destructive" });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (wf: Workflow) => { await apiRequest("POST", `/api/workflows/${wf.id}/restore`, { expectedVersion: wf.version }); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      toast({ title: "Workflow restored", description: "It is paused. Turn it on when you are ready." });
    },
    onError: (err: Error) => toast({ title: "The workflow was not restored", description: requestProblem(err, "Refresh the page, then try again."), variant: "destructive" }),
  });

  const runMutation = useMutation({
    // The server runs a workflow for one contact or deal; without it every run is refused.
    mutationFn: async ({ id, entityType, entityId }: { id: number; entityType: "contact" | "deal"; entityId: number }) => {
      const res = await apiRequest("POST", `/api/workflows/${id}/run`, { entityType, entityId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflow-runs"] });
      setRunning(null);
      toast({ title: "Workflow ran", description: "See the result under Run history." });
    },
    onError: (err: Error) => {
      setFormProblem(requestProblem(err, "The workflow did not run. Try again."));
    },
  });

  function closeCreate() { setCreateOpen(false); setNewParam(""); resetCreateForm(); }
  function closeEdit() { setEditOpen(false); setDetailWorkflow(null); setOpenParam(0); }
  function resetCreateForm() {
    setNewName("");
    setNewTrigger("");
    setNewClassification("");
    setNewActions([]);
  }

  const createDirty = !!(newName || newTrigger || newActions.length);
  const editDirty = !!detailWorkflow && (editName !== workflowDisplayName(detailWorkflow.name) || editClassification !== (getClassification(detailWorkflow) ?? "") || JSON.stringify(editActions) !== JSON.stringify(detailWorkflow.actions ?? []));

  function handleCreate() {
    const problem = !newName.trim() ? "Enter a name." : !newTrigger ? "Choose what starts it." : newTrigger === "inbound_message" && !newClassification ? "Choose the kind of message." : !newActions.length ? "Add at least one step." : actionProblem(newActions);
    setFormProblem(problem);
    if (problem) return;
    const body: any = {
      name: newName.trim(),
      triggerType: newTrigger,
      actions: newActions,
      enabled: false,
    };
    if (newTrigger === "inbound_message") {
      body.triggerConditions = { classification: newClassification };
    }
    createMutation.mutate(body);
  }

  function openEdit(wf: Workflow) {
    setFormProblem("");
    setDetailWorkflow(wf);
    setEditName(workflowDisplayName(wf.name));
    setEditClassification(getClassification(wf) ?? "");
    setEditActions((wf.actions as ActionDef[]) || []);
    setEditOpen(true);
  }

  function handleUpdate() {
    if (!detailWorkflow) return;
    const problem = !editName.trim() ? "Enter a name." : detailWorkflow.triggerType === "inbound_message" && !editClassification ? "Choose the kind of message." : actionProblem(editActions);
    setFormProblem(problem);
    if (problem) return;
    const body: any = {
      // An unchanged plain name keeps the stored one, which wording updates look for.
      name: editName.trim() === workflowDisplayName(detailWorkflow.name) ? detailWorkflow.name : editName.trim(),
      actions: editActions,
      expectedVersion: detailWorkflow.version,
    };
    if (detailWorkflow.triggerType === "inbound_message" && editClassification) {
      body.triggerConditions = { classification: editClassification };
    }
    updateMutation.mutate({ id: detailWorkflow.id, body });
  }

  // A recorded "completed" status is shown as recorded; older runs whose log has failed, blocked, unknown or locally
  // queued steps additionally show that the outcome was incomplete. History is never rewritten.
  const runStepProblems = (run: { log?: unknown }) => {
    const entries = Array.isArray(run.log) ? run.log as Array<{ step?: number; action?: string; status?: string }> : [];
    const last = new Map<string, number>();
    entries.forEach((e, i) => { if (typeof e?.step === "number" && e.step > 0) last.set(`${e.step}:${e.action}`, i); });
    // After a controlled retry the latest entry per step is its outcome.
    return entries.filter((e, i) => !(typeof e?.step === "number" && e.step > 0 && last.get(`${e.step}:${e.action}`) !== i))
      .filter((e) => ["failed", "queued_no_ghl", "unknown_outcome", "blocked"].includes(e?.status ?? "")).length;
  };
  const runStatusLabel = (run: { status: string | null; log?: unknown }) => {
    const problems = runStepProblems(run);
    return run.status === "completed" && problems > 0
      ? `Finished, but ${problems === 1 ? "1 step needs" : `${problems} steps need`} a check`
      : RUN_STATUS_LABELS[run.status ?? ""] ?? "Not known";
  };
  const statusIcon = (status: string | null, problems = 0) => {
    if (status === "completed" && problems > 0) return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />;
    if (status === "blocked") return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />;
    if (status === "completed") return <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" aria-hidden="true" />;
    if (status === "failed") return <XCircle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />;
    if (status === "running") return <Clock className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />;
    return <AlertTriangle className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />;
  };

  const detailRunsParams = { workflowId: detailWorkflow?.id, limit: 5, offset: 0 };
  const { data: detailRunsPage } = useQuery<RunsPage>({
    queryKey: ["/api/workflow-runs", detailRunsParams],
    enabled: !!detailWorkflow && !editOpen,
    queryFn: async ({ signal }) => readRunsPage(detailRunsParams, signal),
  });
  const detailRuns = detailWorkflow && !editOpen ? (detailRunsPage?.data ?? []) : [];

  if (isError) {
    return <DashboardErrorState title="Workflows could not be loaded" onRetry={() => refetch()} />;
  }

  return (
    <div className="space-y-6" data-testid="page-workflows">
      <CrmPageHeader title="Workflows" titleTestId="text-workflows-title" description="Work the CRM does by itself when something happens, such as creating a task for a new ticket."
        primaryAction={<Button className="min-h-11 gap-2" onClick={() => { setFormProblem(""); setCreateOpen(true); }} data-testid="button-create-workflow"><Plus className="w-4 h-4" aria-hidden="true" />New workflow</Button>} />

      <RecordEditDrawer open={createOpen} onOpenChange={(open) => { if (open) setCreateOpen(true); else closeCreate(); }} title="New workflow"
        description="It stays off until you turn it on in the list." dirty={createDirty} saving={createMutation.isPending}
        onSubmit={handleCreate} submitLabel="Create workflow" submitTestId="button-submit-workflow">
        <div className="space-y-2">
          <Label htmlFor="workflow-name">Name</Label>
          <Input id="workflow-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New ticket follow-up" className="min-h-11" data-testid="input-workflow-name" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="workflow-trigger">Starts when</Label>
          <Select value={newTrigger} onValueChange={(v) => { setNewTrigger(v); setNewClassification(""); }}>
            <SelectTrigger id="workflow-trigger" className="min-h-11" data-testid="select-workflow-trigger"><SelectValue placeholder="Choose what starts it" /></SelectTrigger>
            <SelectContent>{WORKFLOW_TRIGGERS.map((t) => <SelectItem key={t} value={t}>{workflowTriggerLabel(t)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {newTrigger === "inbound_message" && <MessageKind id="workflow-kind" value={newClassification} onChange={setNewClassification} testId="select-workflow-classification" />}
        <ActionList actions={newActions} onChange={setNewActions} addTestId="button-add-action" />
        {formProblem && <p role="alert" className="text-sm text-destructive" data-testid="workflow-form-problem">{formProblem}</p>}
      </RecordEditDrawer>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <PageTabsRow label="Workflow view" testId="tabs-workflows" value={activeTab} onChange={setActiveTab} tabs={[
          { value: "workflows", label: `Workflows (${workflows?.length ?? "…"})`, testId: "tab-workflows" },
          { value: "runs", label: `Run history (${runsPage ? runsPage.total : "…"})`, testId: "tab-runs" },
        ]} />

        <TabsContent value="workflows" className="mt-4">
          {isLoading ? (
            <p role="status" className="p-8 text-center text-muted-foreground">Loading workflows…</p>
          ) : !workflows?.length ? (
            <div className="rounded-lg border bg-card p-6 text-sm" data-testid="workflows-empty">
              <h3 className="font-semibold">No workflows yet</h3>
              <p className="mt-1 text-muted-foreground">Choose New workflow to have the CRM create a task or notify staff when something happens.</p>
            </div>
          ) : (
            <div className="space-y-5">
            {openParam > 0 && !linked && <p role="status" className="rounded-lg border bg-card p-4 text-sm">That workflow was not found. Choose one below.</p>}
            {groups.map((group, index) => <section key={group} aria-labelledby={`workflow-group-${index}`} className="space-y-2">
            <h2 id={`workflow-group-${index}`} className="text-base font-semibold">{group}</h2>
            <ul className="divide-y rounded-lg border bg-card">
              {workflows.filter((wf) => workflowTriggerLabel(wf.triggerType) === group).map((wf) => {
                const wfActions = (wf.actions as ActionDef[]) || [];
                const classification = getClassification(wf);
                const seen = wf.observation, name = workflowDisplayName(wf.name);
                return (
                  <li key={wf.id} className="space-y-3 p-4" data-testid={`card-workflow-${wf.id}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-60">
                        <h3 className="break-words font-medium" data-testid={`text-workflow-name-${wf.id}`}>{name}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {classification && <span data-testid={`badge-classification-${wf.id}`}>{INBOUND_CLASSIFICATION_LABELS[classification] || plainLabel(classification)}: </span>}{stepsText(wf.actions)}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">Last finished: {seen?.lastSuccessAt ? formatBusinessDateTime(seen.lastSuccessAt) : "never"}</p>
                      </div>
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <Switch checked={!!wf.enabled} disabled={!!wf.retiredAt || toggleMutation.isPending} aria-label={`${name} is on`} onCheckedChange={(checked) => toggleMutation.mutate({ id: wf.id, enabled: checked })} data-testid={`switch-workflow-${wf.id}`} />
                        {wf.retiredAt ? "Retired" : wf.enabled ? "On" : "Off"}
                      </label>
                    </div>
                    {!!seen?.blockedSteps?.length && <ul className="space-y-1 rounded-md border border-amber-500 p-3 text-sm" aria-label="Steps that need a fix">{seen.blockedSteps.map((step, index) => <li key={index}><strong>{step.step ? `Step ${step.step}` : plainLabel(step.action)}</strong>: {step.fix}</li>)}</ul>}
                    <div className="flex flex-wrap gap-2">
                      {!wf.retiredAt && <Button variant="outline" className="min-h-11" onClick={() => openEdit(wf)} aria-label={`Edit ${name}`} data-testid={`button-detail-workflow-${wf.id}`}>Edit</Button>}
                      {wf.triggerType === "manual" && !wf.retiredAt && wfActions.every((a) => a.type in actionTypeLabels) && <Button variant="outline" className="min-h-11" disabled={!wf.enabled} onClick={() => { setFormProblem(""); setRunContact(null); setRunDeal(null); setRunning(wf); }} aria-label={`Run ${name}`} data-testid={`button-run-workflow-${wf.id}`}>Run</Button>}
                      <Button variant="ghost" className="min-h-11" disabled={deleteMutation.isPending || restoreMutation.isPending} aria-label={`${wf.retiredAt ? "Restore" : "Retire"} ${name}`}
                        onClick={() => wf.retiredAt ? restoreMutation.mutate(wf) : setRetiring(wf)} data-testid={`button-delete-workflow-${wf.id}`}>{wf.retiredAt ? "Restore" : "Retire"}</Button>
                    </div>
                    <TechnicalSection title="Owner and last checks" className="border-0 bg-transparent [&>summary]:px-0">
                      <p className="text-sm text-muted-foreground">Owner: {seen?.owner ?? "Not recorded"}</p>
                      <p className="text-sm text-muted-foreground">State: {RUNTIME_LABELS[seen?.runtime ?? ""] ?? seen?.runtime ?? "Not recorded"}. Steps last ran: {seen?.heartbeatAt ? formatBusinessDateTime(seen.heartbeatAt) : "not recorded"}.{seen?.watchedAt && <> Last checked: {formatBusinessDateTime(seen.watchedAt)}.</>}</p>
                      <p className="text-sm text-muted-foreground">{seen?.credentials === "not_required" ? "Runs inside the CRM only. No outside account is needed." : "The outside accounts this workflow uses have not been checked here."}</p>
                      <WorkflowOwner id={wf.id} version={wf.version} />
                    </TechnicalSection>
                  </li>
                );
              })}
            </ul></section>)}
            </div>
          )}
          <RecordEditDrawer open={running !== null} onOpenChange={(open) => { if (!open) setRunning(null); }} title={`Run ${running ? workflowDisplayName(running.name) : "workflow"}`} description="Choose who or what to run it for." saving={runMutation.isPending}
            submitLabel="Run workflow" submitTestId="button-confirm-run-workflow" onSubmit={() => {
              const entityId = runFor === "contact" ? runContact?.id : runDeal;
              if (!running || !entityId) { setFormProblem(`Choose a ${runFor} first.`); return; }
              setFormProblem("");
              runMutation.mutate({ id: running.id, entityType: runFor, entityId });
            }}>
            <div className="space-y-2">
              <Label htmlFor="run-workflow-for">Run it for</Label>
              <Select value={runFor} onValueChange={(value) => { setRunFor(value as "contact" | "deal"); setFormProblem(""); }}>
                <SelectTrigger id="run-workflow-for" className="min-h-11" data-testid="select-run-for"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="contact">A contact</SelectItem><SelectItem value="deal">A deal</SelectItem></SelectContent>
              </Select>
            </div>
            {runFor === "contact" ? <AuthorizedContactPicker value={runContact} onSelect={setRunContact} /> : <DealPicker value={runDeal} onChange={setRunDeal} />}
            {formProblem && <p role="alert" className="text-sm text-destructive">{formProblem}</p>}
          </RecordEditDrawer>
          <ConfirmDialog open={retiring !== null} title={`Retire ${retiring ? workflowDisplayName(retiring.name) : "this workflow"}?`} description="It stops running. Its history is kept, and you can restore it later. A restored workflow starts paused."
            confirmLabel="Retire workflow" busy={deleteMutation.isPending} onClose={() => setRetiring(null)} onConfirm={() => retiring && deleteMutation.mutate(retiring.id)} testId="dialog-retire-workflow" />
        </TabsContent>

        <TabsContent value="runs" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2" data-testid="run-history-controls">
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search run history"
                placeholder="Workflow, or contact or deal number"
                className="min-h-11 pl-8"
                value={runSearchInput}
                onChange={(e) => setRunSearchInput(e.target.value)}
                data-testid="input-run-search"
              />
            </div>
            <Select value={runStatus} onValueChange={(value) => { setRunStatus(value); setRunPage(1); }}>
              <SelectTrigger className="min-h-11 w-full sm:w-56" aria-label="Filter runs by status" data-testid="select-run-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {RUN_STATUS_FILTERS.map((status) => <SelectItem key={status} value={status} >{RUN_STATUS_LABELS[status]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {runsError ? (
            <Card>
              <CardContent className="space-y-2 p-8 text-center" role="alert" data-testid="run-history-unavailable">
                <p className="text-sm">Run history could not be loaded.</p>
                <Button variant="outline" className="min-h-11" onClick={() => void refetchRuns()} data-testid="button-retry-runs">Retry</Button>
              </CardContent>
            </Card>
          ) : !runsPage ? (
            <Card><CardContent className="p-8 text-center text-muted-foreground" role="status" data-testid="run-history-loading">Loading run history…</CardContent></Card>
          ) : !runs?.length ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground" data-testid="run-history-empty">
                {runSearch || runStatus !== "all"
                  ? "No workflow runs match this search. Clear it or choose All statuses."
                  : runOffset > 0
                    ? "No runs on this page."
                    : "No workflow has run yet. Each run appears here with its result."}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <div role="region" aria-label="Workflow run history" tabIndex={0} className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Workflow</TableHead><TableHead>Result</TableHead><TableHead>For</TableHead><TableHead>Started</TableHead><TableHead>Finished</TableHead>
                      <TableHead><span className="sr-only">Details</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {runs.map((run) => {
                      const wf = workflows?.find((w) => w.id === run.workflowId);
                      const record = run.entityType && run.entityId ? `${plainLabel(run.entityType)} #${run.entityId}` : null;
                      const href = run.entityType === "contact" ? `/dashboard/contacts/${run.entityId}` : run.entityType === "deal" ? `/dashboard/deals/${run.entityId}` : null;
                      return (
                        <TableRow key={run.id} data-testid={`row-run-${run.id}`}>
                          <TableCell className="font-medium">{wf ? workflowDisplayName(wf.name) : "A workflow that was removed"}</TableCell>
                          <TableCell>
                            <span className="flex items-center gap-1.5">
                              {statusIcon(run.status, runStepProblems(run))}
                              <span className="text-sm" data-testid={`text-run-status-${run.id}`}>{runStatusLabel(run)}</span>
                            </span>
                          </TableCell>
                          <TableCell className="text-sm">{record ? href ? <a className="underline underline-offset-2" href={href}>{record}</a> : record : "—"}</TableCell>
                          <TableCell className="text-sm">{formatBusinessDateTime(run.createdAt, { empty: "—" })}</TableCell>
                          <TableCell className="text-sm">{formatBusinessDateTime(run.completedAt, { empty: "—" })}</TableCell>
                          <TableCell>
                            <Button variant="outline" size="sm" className="min-h-11" onClick={event => { runTrigger.current = event.currentTarget; setOpenRunParam(run.id); }}
                              aria-label={`View details for run ${run.id}`} data-testid={`button-run-details-${run.id}`}>Details</Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
          {runsPage && (
            <div className="flex flex-wrap items-center justify-between gap-2" data-testid="run-history-pager">
              <span className="text-xs text-muted-foreground" role="status" data-testid="text-run-range">
                {runsPage.total === 0 ? "0 runs" : `Showing ${runOffset + 1}–${runOffset + (runs?.length ?? 0)} of ${runsPage.total}`}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" className="min-h-11" disabled={runOffset === 0 || runsFetching}
                  onClick={() => setRunOffset(Math.max(0, runOffset - RUN_PAGE_SIZE))} data-testid="button-runs-prev">Previous</Button>
                <Button variant="outline" className="min-h-11" disabled={runsFetching || runOffset + RUN_PAGE_SIZE >= runsPage.total}
                  onClick={() => setRunOffset(runOffset + RUN_PAGE_SIZE)} data-testid="button-runs-next">Next</Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Sheet open={openRun !== null || (openRunParam > 0 && !!runsPage)} onOpenChange={(open) => { if (!open) setOpenRunParam(0); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md" data-testid="run-detail-drawer"
          onOpenAutoFocus={event => {
            // Give keyboard input a target as soon as the sheet mounts.
            const panel = event.target as HTMLElement;
            event.preventDefault();
            panel.focus({ preventScroll: true });
          }}
          onKeyDown={event => {
            if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
            event.preventDefault();
            setOpenRunParam(0);
          }}
          onCloseAutoFocus={event => {
            const trigger = runTrigger.current;
            runTrigger.current = null;
            if (trigger?.isConnected) {
              event.preventDefault();
              trigger.focus({ preventScroll: true });
            }
          }}>
          {openRun ? <><WorkflowReplay runId={openRun.id}/><RunDetailBody run={openRun} workflowName={runWorkflow && workflowDisplayName(runWorkflow.name)} asOf={runsFetchedAt} /></>
            : (
              <>
                <SheetHeader>
                  <SheetTitle>Workflow run</SheetTitle>
                  <SheetDescription>This run is not on the page you are looking at.</SheetDescription>
                </SheetHeader>
                <p className="mt-4 text-sm text-muted-foreground" role="status" data-testid="run-detail-not-on-page">
                  Clear the search and choose All statuses, or change the page, to find it.
                </p>
              </>
            )}
        </SheetContent>
      </Sheet>

      <RecordEditDrawer open={editOpen} onOpenChange={(open) => { if (open) setEditOpen(true); else closeEdit(); }} title="Edit workflow" dirty={editDirty} saving={updateMutation.isPending}
        onSubmit={handleUpdate} submitLabel="Save changes" submitTestId="button-submit-edit-workflow">
        {detailWorkflow && <>
          <div className="space-y-2">
            <Label htmlFor="edit-workflow-name">Name</Label>
            <Input id="edit-workflow-name" value={editName} onChange={(e) => setEditName(e.target.value)} className="min-h-11" data-testid="input-edit-workflow-name" />
          </div>
          <div className="text-sm">
            <p className="font-medium">Starts when</p>
            <p>{workflowTriggerLabel(detailWorkflow.triggerType)}</p>
            <p className="text-muted-foreground">To start it another way, create a new workflow.</p>
          </div>
          {detailWorkflow.triggerType === "inbound_message" && <MessageKind id="edit-workflow-kind" value={editClassification} onChange={setEditClassification} testId="select-edit-classification" />}
          <ActionList actions={editActions} onChange={setEditActions} idPrefix="edit-" addTestId="button-add-edit-action" />
          {formProblem && <p role="alert" className="text-sm text-destructive" data-testid="workflow-form-problem">{formProblem}</p>}
          {detailRuns.length > 0 && <section aria-label="Recent runs">
            <h3 className="text-sm font-medium">Recent runs</h3>
            <ul className="mt-1 space-y-1 text-sm text-muted-foreground">{detailRuns.slice(0, 5).map((run) => <li key={run.id} className="flex items-center gap-2">{statusIcon(run.status, runStepProblems(run))}<span>{runStatusLabel(run)}, {formatBusinessDateTime(run.createdAt)}</span></li>)}</ul>
          </section>}
        </>}
      </RecordEditDrawer>
    </div>
  );
}

const actionProblem = (actions: ActionDef[]) => {
  const index = actions.findIndex((a) => (a.type === "create_task" || a.type === "send_notification") && !a.title?.trim());
  return index < 0 ? "" : `Enter a title for step ${index + 1}.`;
};

function MessageKind({ id, value, onChange, testId }: { id: string; value: string; onChange: (value: string) => void; testId: string }) {
  return <div className="space-y-2">
    <Label htmlFor={id}>Kind of message</Label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="min-h-11" data-testid={testId}><SelectValue placeholder="Choose a kind of message" /></SelectTrigger>
      <SelectContent>{INBOUND_CLASSIFICATIONS.map((c) => <SelectItem key={c} value={c}>{INBOUND_CLASSIFICATION_LABELS[c] || plainLabel(c)}</SelectItem>)}</SelectContent>
    </Select>
    <p className="text-sm text-muted-foreground">Only messages the CRM reads this way start the workflow.</p>
  </div>;
}

function ActionList({ actions, onChange, idPrefix = "", addTestId }: { actions: ActionDef[]; onChange: (actions: ActionDef[]) => void; idPrefix?: string; addTestId: string }) {
  return <section aria-label="Steps" className="space-y-3">
    <h3 className="text-sm font-medium">What it does</h3>
    {actions.length === 0 && <p className="text-sm text-muted-foreground">No steps yet.</p>}
    {actions.map((action, idx) => <ActionCard key={idx} action={action} idx={idx} idPrefix={idPrefix}
      onUpdate={(index, updates) => onChange(actions.map((a, i) => i === index ? { ...a, ...updates } : a))}
      onRemove={(index) => onChange(actions.filter((_, i) => i !== index))} />)}
    <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange([...actions, { type: "create_task", title: "", assignedTo: "", priority: "medium", dueHours: 2 }])} data-testid={addTestId}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add a step</Button>
  </section>;
}

function ActionCard({
  action,
  idx,
  idPrefix = "",
  onUpdate,
  onRemove,
}: {
  action: ActionDef;
  idx: number;
  idPrefix?: string;
  onUpdate: (index: number, updates: Partial<ActionDef>) => void;
  onRemove: (index: number) => void;
}) {
  const id = (name: string) => `${idPrefix}step-${idx}-${name}`;
  const editable = ["create_task", "send_notification", "create_audit_log"].includes(action.type);
  return (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Step {idx + 1}</legend>
      <div className="flex items-end gap-2">
        {editable ? <div className="min-w-0 flex-1 space-y-1">
          <Label htmlFor={id("type")}>Do this</Label>
          <Select value={action.type} onValueChange={(v) => onUpdate(idx, { type: v })}>
            <SelectTrigger id={id("type")} className="min-h-11" data-testid={`select-action-type-${idPrefix}${idx}`}><SelectValue /></SelectTrigger>
            <SelectContent>{["create_task", "send_notification", "create_audit_log"].map((type) => <SelectItem key={type} value={type}>{actionTypeLabels[type]}</SelectItem>)}</SelectContent>
          </Select>
        </div> : <p className="min-w-0 flex-1 text-sm">{actionTypeLabels[action.type] ?? plainLabel(action.type)}. This step cannot be changed here and is kept as it is.</p>}
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove step ${idx + 1}`} onClick={() => onRemove(idx)} data-testid={`button-remove-action-${idPrefix}${idx}`}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {action.type === "create_task" && <>
        <div className="space-y-1">
          <Label htmlFor={id("title")}>Task title</Label>
          <Input id={id("title")} value={action.title || ""} onChange={(e) => onUpdate(idx, { title: e.target.value })} className="min-h-11" data-testid={`input-action-title-${idPrefix}${idx}`} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id("assigned")}>Assign to (optional)</Label>
          <Input id={id("assigned")} value={action.assignedTo || ""} onChange={(e) => onUpdate(idx, { assignedTo: e.target.value })} placeholder="Staff name" className="min-h-11" data-testid={`input-action-assigned-${idPrefix}${idx}`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor={id("priority")}>Priority</Label>
            <Select value={action.priority || "medium"} onValueChange={(v) => onUpdate(idx, { priority: v })}>
              <SelectTrigger id={id("priority")} className="min-h-11" data-testid={`select-action-priority-${idPrefix}${idx}`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="urgent">Urgent</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={id("due")}>Due in (hours)</Label>
            <Input id={id("due")} type="number" min={0} inputMode="numeric" value={action.dueHours || ""} onChange={(e) => onUpdate(idx, { dueHours: Math.max(0, Number(e.target.value)) })} className="min-h-11" data-testid={`input-action-due-hours-${idPrefix}${idx}`} />
          </div>
        </div>
      </>}

      {action.type === "send_notification" && <>
        <div className="space-y-1">
          <Label htmlFor={id("notif-title")}>Title</Label>
          <Input id={id("notif-title")} value={action.title || ""} onChange={(e) => onUpdate(idx, { title: e.target.value })} className="min-h-11" data-testid={`input-action-notif-title-${idPrefix}${idx}`} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id("notif-message")}>Message</Label>
          <Input id={id("notif-message")} value={action.message || ""} onChange={(e) => onUpdate(idx, { message: e.target.value })} className="min-h-11" data-testid={`input-action-notif-message-${idPrefix}${idx}`} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id("channel")}>Where staff see it</Label>
          <Select value={action.channel || "internal"} onValueChange={(v) => onUpdate(idx, { channel: v })}>
            <SelectTrigger id={id("channel")} className="min-h-11" data-testid={`select-action-channel-${idPrefix}${idx}`}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="internal">In the CRM</SelectItem><SelectItem value="#sales">Slack, #sales</SelectItem><SelectItem value="#support">Slack, #support</SelectItem><SelectItem value="#onboarding">Slack, #onboarding</SelectItem></SelectContent>
          </Select>
        </div>
      </>}

      {action.type === "create_audit_log" && <div className="space-y-1">
        <Label htmlFor={id("log")}>What to write</Label>
        <Input id={id("log")} value={action.logAction || ""} onChange={(e) => onUpdate(idx, { logAction: e.target.value })} className="min-h-11" data-testid={`input-action-log-${idPrefix}${idx}`} />
      </div>}
    </fieldset>
  );
}


const stepName = (action: string | undefined) => actionTypeLabels[action ?? ""] ?? plainLabel(action);
type RunLogEntry = { step?: number; action?: string; status?: string; reason?: string; error?: string; replay?: boolean; timestamp?: string };
const STEP_STATE_COPY: Record<string, string> = {
  completed: "Finished",
  failed: "Did not finish. The service or the step refused it",
  blocked: "Held for review. Nothing was delivered",
  queued_no_ghl: "Held in the CRM. Nothing was delivered",
  unknown_outcome: "Not known. It may have gone out, so it is never sent again by itself",
  skipped: "Skipped",
};

/** Redacts credentials, addresses and long numbers from raw provider text before it is shown in diagnostics. */
function sanitizeDiagnostic(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/("?(?:token|authorization|api[_-]?key|secret|password)"?\s*[:=]\s*)"?[^",}\s]+"?/gi, "$1[redacted]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\+?\d[\d\s().-]{8,}\d/g, "[number]")
    .slice(0, 800);
}
const looksLikeRawProviderPayload = (text: string) => /^\s*[{[]/.test(text) || /\{\s*"/.test(text);

/** Run detail from recorded state only: owner, occurrence, next owed step, reason and per-step outcomes. */
function RunDetailBody({ run, workflowName, asOf }: { run: WorkflowRun; workflowName?: string; asOf?: string }) {
  const entries = (Array.isArray(run.log) ? run.log : []) as RunLogEntry[];
  const latest = new Map<string, RunLogEntry>();
  entries.forEach((e) => { if (typeof e?.step === "number" && e.step > 0) latest.set(`${e.step}:${e.action}`, e); });
  const steps = [...latest.values()].sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
  const owed = steps.find((e) => ["failed", "blocked", "queued_no_ghl", "unknown_outcome"].includes(e.status ?? ""));
  const triggerEvidence=(run.inputContext as {data?:{workflowTriggerEvidence?:{event?:string;definitionVersion?:number;observedAt?:string}}}|null)?.data?.workflowTriggerEvidence;
  const occurrence = (run as unknown as { occurrenceKey?: string | null }).occurrenceKey ?? null;
  // "Next owed step" is reserved for a CURRENT obligation with identity. A completed run, or one with no occurrence
  // identity, can only show a historical record: it is never offered a retry and never described as owed.
  const historical = !!owed && (!occurrence || run.status === "completed");
  const owedText = (e: RunLogEntry) => {
    const detail = e.reason ?? e.error ?? "";
    const raw = detail && looksLikeRawProviderPayload(detail);
    return { summary: `Step ${e.step}, ${stepName(e.action)}: ${STEP_STATE_COPY[e.status ?? ""] ?? plainLabel(e.status)}${detail && !raw ? `. ${detail}` : ""}`, diagnostics: raw ? sanitizeDiagnostic(detail) : null };
  };
  const owedView = owed ? owedText(owed) : null;
  const row = (label: string, value: string, mono = false) => (
    <div className="grid grid-cols-3 gap-2 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className={`col-span-2 break-words ${mono ? "font-mono text-xs" : ""}`}>{value}</dd></div>
  );
  return (
    <>
      <SheetHeader>
        <SheetTitle data-testid="run-detail-title">{workflowName ?? "A workflow that was removed"}</SheetTitle>
        <SheetDescription>Started {formatBusinessDateTime(run.createdAt)}</SheetDescription>
      </SheetHeader>
      <dl className="mt-4 space-y-2" data-testid="run-detail-facts">
        {row("Result", RUN_STATUS_LABELS[run.status ?? ""] ?? "Not known")}
        {row("For", run.entityType ? `${plainLabel(run.entityType)} #${run.entityId}` : "No record")}
        {row("Next step", run.nextRunAt ? formatBusinessDateTime(run.nextRunAt) : "None planned")}
      </dl>
      <section className="mt-5 space-y-2" aria-labelledby="run-owed-h" data-testid="run-detail-owed">
        <h3 id="run-owed-h" className="text-sm font-semibold">{historical ? "Old step that did not finish" : "Next step to finish"}</h3>
        <p className="text-sm text-muted-foreground">
          {owedView
            ? `${owedView.summary}${historical ? ". This is an old record, so nothing more happens with it." : ""}`
            : run.status === "waiting" ? "It is waiting for its next step." : "Nothing is left to do."}
        </p>
        {owedView?.diagnostics && (
          <details className="text-xs" data-testid="run-detail-diagnostics">
            <summary className="min-h-11 flex items-center cursor-pointer">Message from the service, with private details removed</summary>
            <pre className="whitespace-pre-wrap break-words rounded-md border p-2">{owedView.diagnostics}</pre>
          </details>
        )}
      </section>
      <section className="mt-5 space-y-2" aria-labelledby="run-steps-h" data-testid="run-detail-steps">
        <h3 id="run-steps-h" className="text-sm font-semibold">What each step did</h3>
        {steps.length === 0 ? <p className="text-sm text-muted-foreground">No step has been recorded.</p> : (
          <ul className="space-y-2">
            {steps.map((e) => (
              <li key={`${e.step}-${e.action}`} className="rounded-md border p-2 text-sm">
                <span className="font-medium">Step {e.step}. {stepName(e.action)}</span>
                <span className="block">{STEP_STATE_COPY[e.status ?? ""] ?? plainLabel(e.status)}{e.replay ? " (from an earlier run)" : ""}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">For a message, "Finished" means the service accepted it, not that the person received it.</p>
      </section>
      <TechnicalSection className="mt-5">
        <dl className="space-y-2">
          {row("Run number", String(run.id))}
          {row("Started by", triggerEvidence?.event ?? "Not recorded for this run")}
          {row("Workflow version", triggerEvidence?.definitionVersion == null ? "Not recorded" : String(triggerEvidence.definitionVersion))}
          {row("Run key", occurrence ?? "Not recorded, an older run", true)}
          {row("Steps saved as", run.inputPin ?? "Not recorded", true)}
          {row("Current step", String(run.currentStep ?? 0))}
          {row("Page read", asOf ?? "Not recorded")}
        </dl>
      </TechnicalSection>
    </>
  );
}
