import { RoleGate } from "@/components/crm/RoleGate";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainLabel } from "@/lib/plain-label";
import { requestProblem } from "@/lib/request-problem";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmPage, CrmPageHeader, CrmDataState } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToolCapability } from "@/hooks/use-tool-capabilities";

const SALES_STAGES = ["New Lead", "Statement Received", "Review In Progress", "Call Booked", "Proposal Sent", "Negotiation / Follow-Up", "Verbal Commit", "Nurture / Not Now", "Closed Won", "Closed Lost"];
const ONBOARDING_STAGES = ["Application Submitted", "Application Started", "Underwriting Submitted", "Approved", "Terminal Ordered", "Go-Live Scheduled", "Live (First Batch)", "Active (7 Days)", "Active (30 Days)"];
const SUPPORT_STAGES = ["New Ticket", "In Progress", "Waiting on Merchant", "Resolved", "Closed"];

const PIPELINE_STAGES: Record<string, string[]> = {
  sales: SALES_STAGES,
  onboarding: ONBOARDING_STAGES,
  support: SUPPORT_STAGES,
};

const PIPELINE_LABELS: Record<string, string> = {
  sales: "Sales",
  onboarding: "Onboarding",
  support: "Support",
};

const ACTION_TYPE_LABELS: Record<string, string> = {
  create_task: "Create a task",
  create_follow_up: "Create a follow-up task",
  send_notification: "Notify staff in the CRM",
  enroll_sequence: "Start a message sequence",
  send_email: "Send an email",
  assign_owner: "Change the owner",
};
/** The server skips these steps when a deal moves, so a rule must never look as if it does them. */
const NOT_CARRIED_OUT = new Set(["send_email", "assign_owner"]);
const doesNothing = (action: ActionConfig) => NOT_CARRIED_OUT.has(action.type) || !(action.type in ACTION_TYPE_LABELS) || (action.type === "enroll_sequence" && !action.sequenceId);
const actionLabel = (type: string) => ACTION_TYPE_LABELS[type] ?? plainLabel(type);

interface ActionConfig {
  type: string;
  title?: string;
  assignedTo?: string;
  priority?: string;
  dueHours?: number;
  message?: string;
  channel?: string;
  delayHours?: number;
  description?: string;
  sequenceId?: string;
  sequenceName?: string;
  owner?: string;
}

interface StageRule {
  id: number;
  name: string;
  pipeline: string;
  fromStage: string | null;
  toStage: string;
  actions: ActionConfig[];
  enabled: boolean;
  createdAt: string;
}

interface Sequence {
  id: number;
  name: string;
}

function getEmptyAction(type: string): ActionConfig {
  switch (type) {
    case "create_task":
      return { type, title: "", assignedTo: "", priority: "medium", dueHours: 2 };
    case "send_email":
      return { type, title: "", message: "" };
    case "send_notification":
      return { type, title: "", message: "", channel: "in_app" };
    case "create_follow_up":
      return { type, title: "", delayHours: 24, description: "" };
    case "enroll_sequence":
      return { type, sequenceId: "" };
    case "assign_owner":
      return { type, owner: "" };
    default:
      return { type };
  }
}

export default function StageRules() {
  return <RoleGate roles={["admin", "manager"]} page="stage rules"><StageRulesPage /></RoleGate>;
}

function StageRulesPage() {
  const { toast } = useToast();
  const capability = useToolCapability("ai");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<StageRule | null>(null);

  const [name, setName] = useState("");
  const [pipeline, setPipeline] = useState("sales");
  const [fromStage, setFromStage] = useState("any");
  const [toStage, setToStage] = useState("");
  const [actions, setActions] = useState<ActionConfig[]>([]);
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState("");
  const [deleting, setDeleting] = useState<StageRule | null>(null);

  const { data: rules, isLoading, isError, refetch } = useCrmQuery<StageRule[]>({
    queryKey: ["/api/stage-rules"],
    queryFn:async({signal})=>{
      const data=await (await apiRequest("GET","/api/stage-rules",undefined,undefined,signal)).json();
      if(!Array.isArray(data) || !data.every(row=>Number.isSafeInteger(row.id)&&Array.isArray(row.actions)))
        throw new Error("Invalid stage-rule response");
      return data;
    },
  });

  const { data: sequences, isError: sequenceError } = useCrmQuery<Sequence[]>({
    queryKey: ["/api/sequences"],
    enabled:createOpen,
  });

  const createMutation = useMutation({
    mutationFn: async (body: any) => {
      const res = await apiRequest("POST", "/api/stage-rules", body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stage-rules"] });
      toast({ title: "Rule created" });
      closeDialog();
    },
    onError: (error: Error) => {
      setProblem(requestProblem(error, "The rule was not created. Try again."));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...body }: any) => {
      const res = await apiRequest("PUT", `/api/stage-rules/${id}`, body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stage-rules"] });
      toast({ title: "Rule saved" });
      closeDialog();
    },
    onError: (error: Error) => {
      setProblem(requestProblem(error, "The rule was not saved. Try again."));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: number; enabled: boolean }) => {
      if(capability.blocked) throw new Error("Automation is paused, so rules cannot be turned on or off.");
      const res = await apiRequest("PUT", `/api/stage-rules/${id}`, { enabled });
      return res.json();
    },
    onSuccess: (_rule, { enabled }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/stage-rules"] });
      toast({ title: enabled ? "Rule turned on" : "Rule turned off" });
    },
    onError: (error: Error) => {
      toast({ title: "The rule was not changed", description: requestProblem(error, "Try again."), variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/stage-rules/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stage-rules"] });
      setDeleting(null);
      toast({ title: "Rule deleted" });
    },
  });

  function resetForm() {
    setName("");
    setPipeline("sales");
    setFromStage("any");
    setToStage("");
    setActions([]);
    setEditingRule(null);
    setDirty(false);
    setProblem("");
  }

  function closeDialog() {
    setCreateOpen(false);
    resetForm();
  }

  function openEdit(rule: StageRule) {
    setDirty(false);
    setProblem("");
    setEditingRule(rule);
    setName(rule.name);
    setPipeline(rule.pipeline);
    setFromStage(rule.fromStage || "any");
    setToStage(rule.toStage);
    setActions(rule.actions || []);
    setCreateOpen(true);
  }

  // The Automations list opens one rule, or a new one, with ?rule=. It opens once; closing it does not reopen it.
  const wanted = new URLSearchParams(useSearch()).get("rule"), opened = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted || opened.current === wanted) return;
    const rule = rules?.find((row) => String(row.id) === wanted);
    if (wanted !== "new" && !rule) return;
    opened.current = wanted;
    if (rule) openEdit(rule); else { resetForm(); setCreateOpen(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, rules]);

  function addAction() {
    setDirty(true);
    setActions([...actions, getEmptyAction("create_task")]);
  }

  function updateAction(index: number, updates: Partial<ActionConfig>) {
    setDirty(true);
    const updated = [...actions];
    if (updates.type && updates.type !== updated[index].type) {
      updated[index] = getEmptyAction(updates.type);
    } else {
      updated[index] = { ...updated[index], ...updates };
    }
    setActions(updated);
  }

  function removeAction(index: number) {
    setDirty(true);
    setActions(actions.filter((_, i) => i !== index));
  }

  function handleSave() {
    // Transport readiness controls execution, not manual inactive draft editing.
    // Updating an enabled rule remains an activation-affecting operation.
    if (capability.blocked && editingRule?.enabled) return setProblem("Automation is paused, so a rule that is on cannot be changed right now.");
    if (!name.trim()) return setProblem("Enter a name.");
    if (!toStage) return setProblem("Choose the stage the deal moves to.");
    const untitled = actions.findIndex((action) => ["create_task", "create_follow_up", "send_notification"].includes(action.type) && !action.title?.trim());
    if (untitled >= 0) return setProblem(`Enter a title for step ${untitled + 1}.`);
    const unchosen = actions.findIndex((action) => action.type === "enroll_sequence" && !action.sequenceId && !action.sequenceName);
    if (unchosen >= 0) return setProblem(`Choose a sequence for step ${unchosen + 1}.`);
    if (actions.some((action) => (action.dueHours ?? 1) < 1 || (action.delayHours ?? 1) < 1)) return setProblem("Hours must be 1 or more.");
    setProblem("");
    const body = {
      name: name.trim(),
      pipeline,
      fromStage: fromStage === "any" ? null : fromStage,
      toStage,
      actions,
      enabled: editingRule?.enabled ?? false,
    };
    if (editingRule) {
      updateMutation.mutate({ id: editingRule.id, ...body });
    } else {
      createMutation.mutate(body);
    }
  }

  // A saved stage that is no longer in the list stays selectable, so opening a rule never blanks it.
  const stageChoices = (current: string) => { const stages = PIPELINE_STAGES[pipeline] || []; return current && current !== "any" && !stages.includes(current) ? [current, ...stages] : stages; };
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const change = (apply: () => void) => { setDirty(true); setProblem(""); apply(); };

  return (
    <CrmPage className="space-y-4" data-testid="page-stage-rules">
      <CrmPageHeader title="Stage rules" description="What the CRM does when a deal changes stage. A rule does nothing until you turn it on."
        primaryAction={<Button className="min-h-11 gap-2" onClick={() => { resetForm(); setCreateOpen(true); }} data-testid="button-create-rule"><Plus className="h-4 w-4" aria-hidden="true" />New rule</Button>} />
      {capability.blocked && <p role="status" className="text-sm text-muted-foreground" data-testid="stage-activation-reason">Automation is paused, so rules cannot be turned on or off here. You can still write new ones; they stay off.</p>}

      <RecordEditDrawer open={createOpen} onOpenChange={(open) => { if (!open) closeDialog(); }} title={editingRule ? "Edit rule" : "New rule"} testId="text-dialog-title"
        description={editingRule?.enabled ? "This rule is on. Your changes apply the next time a deal moves." : "The rule stays off until you turn it on."}
        dirty={dirty} saving={isSaving} onSubmit={handleSave} submitLabel={editingRule ? "Save changes" : "Create rule"} submitTestId="button-save-rule">
        <div className="space-y-1"><Label htmlFor="rule-name">Name</Label><Input id="rule-name" className="min-h-11" maxLength={120} value={name} onChange={(e) => change(() => setName(e.target.value))} data-testid="input-rule-name" /></div>
        <div className="space-y-1">
          <Label htmlFor="rule-pipeline">Pipeline</Label>
          <Select value={pipeline} onValueChange={(v) => change(() => { setPipeline(v); setFromStage("any"); setToStage(""); })}>
            <SelectTrigger id="rule-pipeline" className="min-h-11" data-testid="select-pipeline"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(PIPELINE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="rule-from-stage">When a deal moves from</Label>
            <Select value={fromStage} onValueChange={(v) => change(() => setFromStage(v))}>
              <SelectTrigger id="rule-from-stage" className="min-h-11" data-testid="select-from-stage"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="any">Any stage</SelectItem>{stageChoices(fromStage).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="rule-to-stage">To</Label>
            <Select value={toStage} onValueChange={(v) => change(() => setToStage(v))}>
              <SelectTrigger id="rule-to-stage" className="min-h-11" data-testid="select-to-stage"><SelectValue placeholder="Choose a stage" /></SelectTrigger>
              <SelectContent>{stageChoices(toStage).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">What the CRM does</p>
          {actions.length === 0 && <p className="text-sm text-muted-foreground">No steps yet.</p>}
          {actions.map((action, idx) => {
            const id = `rule-step-${idx}`;
            return <fieldset key={idx} className="space-y-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">Step {idx + 1}</legend>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label htmlFor={`${id}-type`}>Do this</Label>
                  <Select value={action.type} onValueChange={(v) => updateAction(idx, { type: v })}>
                    <SelectTrigger id={`${id}-type`} className="min-h-11" data-testid={`select-action-type-${idx}`}><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(ACTION_TYPE_LABELS).map(([value, label]) => <SelectItem key={value} value={value} disabled={NOT_CARRIED_OUT.has(value)}>{label}{NOT_CARRIED_OUT.has(value) && " (not available)"}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove step ${idx + 1}`} onClick={() => removeAction(idx)} data-testid={`button-remove-action-${idx}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
              </div>
              {doesNothing(action) && (action.type !== "enroll_sequence" || action.sequenceName) && <p className="text-sm text-amber-700 dark:text-amber-400">{action.type === "enroll_sequence" ? `Saved as "${action.sequenceName}", but not linked to a sequence, so this step does nothing. Choose one below.` : "The CRM does not carry out this step. Remove it, or use a task instead."}</p>}
              {["create_task", "send_email", "send_notification", "create_follow_up"].includes(action.type) && <div className="space-y-1">
                <Label htmlFor={`${id}-title`}>{action.type === "send_email" ? "Subject" : action.type === "send_notification" ? "Heading" : "Task title"}</Label>
                <Input id={`${id}-title`} className="min-h-11" maxLength={200} value={action.title || ""} onChange={(e) => updateAction(idx, { title: e.target.value })} data-testid={`input-action-title-${idx}`} />
              </div>}
              {["send_email", "send_notification"].includes(action.type) && <div className="space-y-1">
                <Label htmlFor={`${id}-message`}>Message</Label>
                <Input id={`${id}-message`} className="min-h-11" maxLength={1000} value={action.message || ""} onChange={(e) => updateAction(idx, { message: e.target.value })} data-testid={`input-action-message-${idx}`} />
              </div>}
              {action.type === "create_task" && <>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-assign`}>Assign to (optional)</Label>
                  <Input id={`${id}-assign`} className="min-h-11" maxLength={120} placeholder="Staff name" value={action.assignedTo || ""} onChange={(e) => updateAction(idx, { assignedTo: e.target.value })} data-testid={`input-action-assigned-${idx}`} />
                  <p className="text-xs text-muted-foreground">Leave blank to give it to the deal's owner.</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`${id}-priority`}>Priority</Label>
                    <Select value={action.priority || "medium"} onValueChange={(v) => updateAction(idx, { priority: v })}>
                      <SelectTrigger id={`${id}-priority`} className="min-h-11" data-testid={`select-action-priority-${idx}`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="urgent">Urgent</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1"><Label htmlFor={`${id}-due`}>Due in (hours)</Label><Input id={`${id}-due`} className="min-h-11" type="number" min={1} value={action.dueHours ?? ""} onChange={(e) => updateAction(idx, { dueHours: e.target.value === "" ? undefined : Number(e.target.value) })} data-testid={`input-action-due-hours-${idx}`} /></div>
                </div>
              </>}
              {action.type === "create_follow_up" && <>
                <div className="space-y-1"><Label htmlFor={`${id}-delay`}>Due in (hours)</Label><Input id={`${id}-delay`} className="min-h-11" type="number" min={1} value={action.delayHours ?? ""} onChange={(e) => updateAction(idx, { delayHours: e.target.value === "" ? undefined : Number(e.target.value) })} data-testid={`input-action-delay-hours-${idx}`} /></div>
                <div className="space-y-1"><Label htmlFor={`${id}-notes`}>Notes (optional)</Label><Input id={`${id}-notes`} className="min-h-11" maxLength={1000} value={action.description || ""} onChange={(e) => updateAction(idx, { description: e.target.value })} data-testid={`input-action-description-${idx}`} /></div>
              </>}
              {action.type === "enroll_sequence" && <div className="space-y-1">
                <Label htmlFor={`${id}-sequence`}>Sequence</Label>
                <Select value={action.sequenceId ? String(action.sequenceId) : ""} onValueChange={(v) => updateAction(idx, { sequenceId: v, sequenceName: undefined })}>
                  <SelectTrigger id={`${id}-sequence`} className="min-h-11" data-testid={`select-action-sequence-${idx}`}><SelectValue placeholder="Choose a sequence" /></SelectTrigger>
                  <SelectContent>
                    {(sequences || []).map((seq) => <SelectItem key={seq.id} value={String(seq.id)}>{seq.name}</SelectItem>)}
                    {!sequences?.length && <SelectItem value="_none" disabled>{sequenceError ? "Sequences could not be read" : "No sequences yet"}</SelectItem>}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Messages still wait for consent, sending limits and the outreach pause.</p>
              </div>}
              {action.type === "assign_owner" && <div className="space-y-1"><Label htmlFor={`${id}-owner`}>New owner</Label><Input id={`${id}-owner`} className="min-h-11" value={action.owner || ""} onChange={(e) => updateAction(idx, { owner: e.target.value })} data-testid={`input-action-owner-${idx}`} /></div>}
            </fieldset>;
          })}
          <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={addAction} data-testid="button-add-action"><Plus className="h-4 w-4" aria-hidden="true" />Add a step</Button>
        </div>
        {problem && <p role="alert" className="text-sm text-destructive" data-testid="rule-form-problem">{problem}</p>}
      </RecordEditDrawer>

      <ConfirmDialog open={deleting !== null} title={`Delete ${deleting?.name ?? "this rule"}?`} description="Deals that change stage will no longer trigger it. This cannot be undone." confirmLabel="Delete rule" destructive
        busy={deleteMutation.isPending} problem={deleteMutation.isError ? requestProblem(deleteMutation.error, "The rule was not deleted. Try again.") : undefined}
        onClose={() => { deleteMutation.reset(); setDeleting(null); }} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} testId="dialog-delete-rule" />

      {isLoading ? <div data-testid="loading-spinner"><CrmDataState state="loading" message="Loading stage rules…" /></div>
        : isError || !rules ? <CrmDataState state="unavailable" message="Stage rules could not be read. Try again." onRetry={() => refetch()} />
        : rules.length === 0 ? <div data-testid="card-empty-state"><CrmDataState state="empty" message="No stage rules yet. Choose New rule to have the CRM create a task or notify staff when a deal changes stage." /></div>
        : <ul className="divide-y rounded-lg border bg-card" data-testid="rules-list">
          {rules.map((rule) => {
            const idle = (rule.actions ?? []).filter(doesNothing);
            return <li key={rule.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3" data-testid={`card-rule-${rule.id}`}>
              <div className="min-w-0 flex-1 basis-72 space-y-0.5 text-sm">
                <h3 className="break-words font-semibold" data-testid={`text-rule-name-${rule.id}`}>{rule.name}</h3>
                <p className="text-muted-foreground"><span data-testid={`badge-pipeline-${rule.id}`}>{PIPELINE_LABELS[rule.pipeline] || plainLabel(rule.pipeline)}</span>: <span data-testid={`text-rule-stages-${rule.id}`}>{rule.fromStage || "any stage"} to {rule.toStage}</span></p>
                <p data-testid={`actions-list-${rule.id}`}>{rule.actions?.length ? rule.actions.map((action) => actionLabel(action.type)).join(", then ") : "No steps, so this rule does nothing."}</p>
                {idle.length > 0 && <p className="text-amber-700 dark:text-amber-400">This never runs: {[...new Set(idle.map((action) => actionLabel(action.type).toLowerCase()))].join(", ")}. </p>}
              </div>
              <div className="flex items-center gap-2">
                {idle.length > 0 && <Badge variant="outline" className="border-amber-500 text-amber-800 dark:text-amber-300" data-testid={`badge-rule-fix-${rule.id}`}>Needs a fix</Badge>}
                {/* A rule with a broken step can be turned off, but not on. */}
                <label className="flex min-h-11 items-center gap-2 text-sm"><Switch checked={rule.enabled} disabled={capability.blocked || toggleMutation.isPending || (idle.length > 0 && !rule.enabled)} aria-label={`${rule.name} is ${rule.enabled ? "on" : "off"}`} onCheckedChange={(checked) => toggleMutation.mutate({ id: rule.id, enabled: checked })} data-testid={`switch-rule-enabled-${rule.id}`} />{idle.length > 0 && rule.enabled ? "Partly on" : rule.enabled ? "On" : "Off"}</label>
                <Button variant={idle.length > 0 ? "default" : "outline"} className="min-h-11" aria-label={`${idle.length > 0 ? "Fix" : "Edit"} ${rule.name}`} onClick={() => openEdit(rule)} data-testid={`button-edit-rule-${rule.id}`}>{idle.length > 0 ? "Fix" : "Edit"}</Button>
                <Button variant="ghost" className="min-h-11" aria-label={`Delete ${rule.name}`} onClick={() => setDeleting(rule)} data-testid={`button-delete-rule-${rule.id}`}>Delete</Button>
              </div>
            </li>;
          })}
        </ul>}
    </CrmPage>
  );
}
