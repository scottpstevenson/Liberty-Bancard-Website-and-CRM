import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Section } from "@/components/dashboard/AutomationHistory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { hubTabs, hubTabState, typedTabUrl } from "@/lib/crm-destination-state";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import ConversationAI from "./ConversationAI";

interface AIAction {
  key: string;
  label: string;
  actionType: string;
  totalRuns: number;
  lastRun: string | null;
}

interface AiHealth {
  status: "healthy" | "credential_error" | "quota_exceeded" | "not_configured";
  configured: boolean;
  message: string | null;
}

interface KillSwitchState {
  paused: boolean;
  pausedReason: string | null;
  dailySpendCents: number;
  spendCapCents: number | null;
}

interface CommandCenterData {
  aiActions: AIAction[];
  workflowStats: { totalRuns: number; last24h: number };
  health?: AiHealth;
  killSwitch: KillSwitchState;
}

const COMMAND_CENTER = "/api/ai/command-center";
type AiJob = { label: string; text: string; endpoint?: string; when?: string; question?: string };
const AI_JOBS: Record<string, AiJob> = {
  generate_tasks: { label: "Suggest tasks", text: "Creates follow-up tasks for quiet deals, late tickets and overdue work.", endpoint: "/api/ai/generate-tasks" },
  auto_progress: { label: "Move deals forward", text: "Moves a deal to its next stage when the paperwork for this one is done.", endpoint: "/api/ai/auto-progress-deals", question: "Deals that are ready move to their next stage now. Any stage rule that is on can then create tasks." },
  route_prospects: { label: "Assign new leads", text: "Gives up to 50 unassigned leads an owner.", endpoint: "/api/ai/route-prospects-bulk", question: "Up to 50 leads without an owner are assigned now." },
  insights: { label: "Business summary", text: "Writes three to five suggestions from today's numbers. Uses paid AI.", endpoint: "/api/ai/insights" },
  classify_tickets: { label: "Sort new tickets", text: "Sets the topic and urgency of a ticket.", when: "Runs when a ticket arrives" },
  statement_analysis: { label: "Read statements", text: "Reads the fees on a merchant's statement.", when: "Runs when a statement is uploaded" },
};
const AI_HEALTH: Record<string, string> = {
  not_configured: "AI is not connected. Everything else in the CRM works without it.",
  credential_error: "The AI account did not accept the CRM's sign-in in the last day. Ask your administrator to renew it.",
  quota_exceeded: "The AI account reached its usage limit in the last day. AI work may fail until it resets.",
};

function resultText(data: any): string {
  if (typeof data?.reason === "string") return data.reason;
  if (typeof data?.generated === "number") return `${plural(data.generated, "task")} created.`;
  if (typeof data?.routed === "number") return `${plural(data.routed, "lead")} assigned.`;
  if (typeof data?.progressed === "number") return `${plural(data.progressed, "deal")} moved.`;
  return "Done.";
}

function AiControls() {
  const { toast } = useToast();
  const isAdmin = useAuth().user?.role === "admin";
  const [asking, setAsking] = useState<string | null>(null);
  const [capOpen, setCapOpen] = useState(false);
  const [capInput, setCapInput] = useState("");
  const [capProblem, setCapProblem] = useState("");
  const [insights, setInsights] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useCrmQuery<CommandCenterData>({ queryKey: [COMMAND_CENTER] });
  const refresh = () => queryClient.invalidateQueries({ queryKey: [COMMAND_CENTER] });

  const pause = useMutation({
    mutationFn: async (paused: boolean) => (await apiRequest("POST", `/api/ai/kill-switch/${paused ? "pause" : "resume"}`)).json(),
    onSuccess: (_result, paused) => { setAsking(null); refresh(); toast({ title: paused ? "AI paused" : "AI resumed" }); },
  });
  const cap = useMutation({
    mutationFn: async (capDollars: number | null) => (await apiRequest("POST", "/api/ai/kill-switch/spend-cap", { capDollars })).json(),
    onSuccess: (_result, capDollars) => { setCapOpen(false); refresh(); toast({ title: capDollars === null ? "Daily limit removed" : "Daily limit saved" }); },
    onError: (error: Error) => setCapProblem(requestProblem(error, "The limit was not saved. Try again.")),
  });
  const run = useMutation({
    mutationFn: async (key: string) => (await apiRequest("POST", AI_JOBS[key].endpoint!, key === "route_prospects" ? {} : undefined)).json(),
    onSuccess: (result, key) => {
      refresh(); setAsking(null);
      // An AI account problem comes back as a normal answer with an error inside it.
      if (result?.error) return toast({ title: `${AI_JOBS[key].label} did not finish`, description: AI_HEALTH[result.errorType === "quota" ? "quota_exceeded" : result.errorType === "credential" ? "credential_error" : ""] ?? "AI is not available right now. Try again later.", variant: "destructive" });
      if (typeof result?.insights === "string") return setInsights(result.insights);
      toast({ title: `${AI_JOBS[key].label} finished`, description: resultText(result) });
    },
    onError: (error: Error, key) => { setAsking(null); toast({ title: `${AI_JOBS[key].label} did not finish`, description: requestProblem(error, "AI could not be reached. Try again later."), variant: "destructive" }); },
  });

  if (isLoading) return <Section title="AI"><CrmDataState state="loading" message="Loading AI controls…" /></Section>;
  if (isError || !data) return <Section title="AI"><CrmDataState state="unavailable" message="The AI controls could not be read, so it is not known whether AI is running. Try again." onRetry={() => void refetch()} /></Section>;

  const { paused, pausedReason, dailySpendCents, spendCapCents } = data.killSwitch;
  const job = asking ? AI_JOBS[asking] : undefined;
  const health = data.health && data.health.status !== "healthy" ? AI_HEALTH[data.health.status] : null;
  return (
    <Section title={paused ? "AI is paused" : "AI is on"}
      description={paused ? pausedReason === "daily_spend_cap" ? "It stopped by itself because today's spending limit was reached." : "An administrator paused it. Nothing in the CRM uses AI until it is resumed." : "Pause it to stop all AI work in the CRM straight away."}
      action={isAdmin && (paused
        ? <Button className="min-h-11" onClick={() => { pause.reset(); setAsking("resume"); }} data-testid="button-resume-ai">Resume AI</Button>
        : <Button variant="outline" className="min-h-11" onClick={() => { pause.reset(); setAsking("pause"); }} data-testid="button-pause-ai">Pause AI</Button>)}>
      <div className="rounded-lg border bg-card" data-testid="card-ai-command-center">
        {health && <p role="status" className="border-b px-4 py-3 text-sm" data-testid="ai-health-banner">{health}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-b px-4 py-2 text-sm" data-testid="kill-switch-spend-panel">
          <p>Spent today: <span className="font-semibold tabular-nums" data-testid="text-daily-spend">{formatMoney(dailySpendCents / 100, { cents: true })}</span>. Daily limit: <span className="font-semibold tabular-nums" data-testid="text-spend-cap">{spendCapCents == null ? "none" : formatMoney(spendCapCents / 100, { cents: true })}</span></p>
          {isAdmin && <Button variant="outline" className="min-h-11" onClick={() => { setCapProblem(""); setCapInput(spendCapCents == null ? "" : (spendCapCents / 100).toFixed(2)); setCapOpen(true); }} data-testid="button-edit-spend-cap">Change limit</Button>}
        </div>
        <ul className="divide-y" data-testid="ai-actions-grid">
          {data.aiActions.map((action) => {
            const item = AI_JOBS[action.key] ?? { label: action.label, text: "" };
            return <li key={action.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 text-sm" data-testid={`card-ai-action-${action.key}`}>
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-medium">{item.label}</p>
                <p className="text-muted-foreground">{item.text}</p>
                <p className="text-muted-foreground"><span data-testid={`text-runs-${action.key}`}>{action.totalRuns ? `Ran ${plural(action.totalRuns, "time")}` : "Has not run yet"}</span>{action.lastRun && <>, last on <span data-testid={`text-last-run-${action.key}`}>{formatBusinessDateTime(action.lastRun)}</span></>}</p>
              </div>
              {item.endpoint
                ? <Button variant="outline" className="min-h-11" disabled={paused || run.isPending} aria-label={`Run: ${item.label}`} onClick={() => item.question ? setAsking(action.key) : run.mutate(action.key)} data-testid={`button-run-${action.key}`}>{run.isPending && run.variables === action.key ? "Running…" : "Run now"}</Button>
                : item.when && <span className="text-muted-foreground" data-testid={`badge-auto-${action.key}`}>{item.when}</span>}
            </li>;
          })}
        </ul>
      </div>

      <ConfirmDialog open={asking === "pause"} title="Pause all AI?" description="Suggestions, statement reading and written summaries stop straight away for everyone, until an administrator resumes them." confirmLabel="Pause AI"
        busy={pause.isPending} problem={pause.isError ? requestProblem(pause.error, "AI was not paused. Try again.") : undefined} onClose={() => setAsking(null)} onConfirm={() => pause.mutate(true)} testId="dialog-pause-ai" />
      <ConfirmDialog open={asking === "resume"} title="Resume AI?" description="All AI work starts again, including scheduled work, and counts toward today's spending. Resume only when the reason it was paused is dealt with." confirmLabel="Resume AI"
        busy={pause.isPending} problem={pause.isError ? requestProblem(pause.error, "AI was not resumed. If today's limit is still reached, raise the limit first.") : undefined} onClose={() => setAsking(null)} onConfirm={() => pause.mutate(false)} testId="dialog-resume-ai" />
      <ConfirmDialog open={Boolean(job?.question)} title={`${job?.label ?? "Run"} now?`} description={job?.question ?? ""} confirmLabel={job?.label ?? "Run"}
        busy={run.isPending} onClose={() => setAsking(null)} onConfirm={() => asking && run.mutate(asking)} testId="dialog-run-ai" />
      <RecordEditDrawer open={capOpen} onOpenChange={setCapOpen} title="Daily AI spending limit" description="AI pauses by itself for the rest of the day when this is reached." saving={cap.isPending} submitLabel="Save limit" submitTestId="button-save-spend-cap"
        dirty={capInput !== (spendCapCents == null ? "" : (spendCapCents / 100).toFixed(2))}
        extraActions={spendCapCents != null && <Button type="button" variant="ghost" className="min-h-11" disabled={cap.isPending} onClick={() => cap.mutate(null)} data-testid="button-remove-spend-cap">Remove limit</Button>}
        onSubmit={() => {
          const dollars = Number(capInput);
          if (!capInput.trim() || !Number.isFinite(dollars) || dollars < 0 || dollars > 100_000) return setCapProblem("Enter an amount from 0 to 100,000.");
          setCapProblem(""); cap.mutate(dollars);
        }}>
        <div className="space-y-1"><Label htmlFor="ai-cap">Limit in dollars</Label><Input id="ai-cap" className="min-h-11" inputMode="decimal" value={capInput} onChange={(e) => { setCapProblem(""); setCapInput(e.target.value); }} data-testid="input-spend-cap" /></div>
        {capProblem && <p role="alert" className="text-sm text-destructive">{capProblem}</p>}
      </RecordEditDrawer>
      <RecordEditDrawer open={insights !== null} onOpenChange={(open) => { if (!open) setInsights(null); }} title="Business summary" description="Written by AI from today's numbers. Check it before acting on it." cancelLabel="Close" testId="drawer-ai-insights">
        <p className="whitespace-pre-wrap text-sm">{insights?.replaceAll("**", "")}</p>
      </RecordEditDrawer>
    </Section>
  );
}

function ProposalSending() {
  const { toast } = useToast();
  const canChange = ["admin", "manager"].includes(useAuth().user?.role ?? "");
  const [asking, setAsking] = useState(false);
  const { data, isLoading, isError, refetch } = useCrmQuery<{ enabled: boolean }>({ queryKey: ["/api/settings/proposal-auto-send"] });
  const change = useMutation({
    mutationFn: async (enabled: boolean) => (await apiRequest("PUT", "/api/settings/proposal-auto-send", { enabled })).json(),
    onSuccess: (result) => { setAsking(false); queryClient.invalidateQueries({ queryKey: ["/api/settings/proposal-auto-send"] }); toast({ title: result.enabled ? "Proposals will be emailed automatically" : "Proposals will wait for a review" }); },
    onError: (error: Error, enabled) => { if (!enabled) toast({ title: "The setting was not changed", description: requestProblem(error, "Try again."), variant: "destructive" }); },
  });
  const on = data?.enabled === true;
  return <Section title="Proposals from statements">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border bg-card px-4 py-3 text-sm" data-testid="card-proposal-settings">
      {isError ? <CrmDataState state="unavailable" message="This setting could not be read. Try again." onRetry={() => void refetch()} /> : <>
        <div className="min-w-0 flex-1 basis-48"><p className="font-medium">{isLoading ? "Loading…" : on ? "Emailed to the merchant automatically" : "Held for your team to check first"}</p><p className="text-muted-foreground">{on ? "A proposal is emailed as soon as a statement has been read." : "Someone reviews each proposal before it goes to the merchant."}</p></div>
        <label className="flex min-h-11 items-center gap-2"><Switch checked={on} disabled={!canChange || isLoading || change.isPending} aria-label="Email proposals automatically" onCheckedChange={(next) => { change.reset(); if (next) setAsking(true); else change.mutate(false); }} data-testid="button-toggle-auto-send" />Email automatically</label>
      </>}
    </div>
    <ConfirmDialog open={asking} title="Email proposals automatically?" description="Merchants will receive each proposal without anyone on your team checking it first." confirmLabel="Email automatically" busy={change.isPending}
      problem={change.isError ? requestProblem(change.error, "The setting was not changed. Try again.") : undefined} onClose={() => setAsking(false)} onConfirm={() => change.mutate(true)} testId="dialog-auto-send" />
  </Section>;
}

/** AI for the whole CRM, and the chat bot on the website. The automations themselves are on the Automations page. */
export default function Automation() {
  const search = useSearch(), [, navigate] = useLocation();
  const selector = hubTabState<string>(search, hubTabs.aiChatBot, hubTabs.aiChatBot);
  const goTab = (tab: string) => navigate(typedTabUrl("/dashboard/automation", search, window.location.hash, { tab }));
  return (
    <CrmPage className="space-y-6" data-testid="automation-page">
      <CrmPageHeader title="AI and chat bot" titleTestId="text-automation-title" description="Pause AI, set its daily limit, and manage the chat bot on your website." />
      {selector.issues.length > 0 && <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="hub-selection-issue">{selector.issues[0].reason}</p>}
      <Tabs value={selector.value} onValueChange={goTab} className="space-y-4">
        <TabsList><TabsTrigger value="ai" className="min-h-11" data-testid="tab-ai-controls">AI</TabsTrigger><TabsTrigger value="chatbot" className="min-h-11" data-testid="tab-chat-bot">Website chat bot</TabsTrigger></TabsList>
        <TabsContent value="ai" className="space-y-6"><AiControls /><ProposalSending /></TabsContent>
        <TabsContent value="chatbot"><ConversationAI /></TabsContent>
      </Tabs>
    </CrmPage>
  );
}
