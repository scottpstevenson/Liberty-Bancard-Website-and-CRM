import { humanErrorMessage } from "@/lib/api-error";
import { PageTitle } from "@/components/ui/page-header";
import { PageReads, ReadProblem } from "@/components/crm/ReadAge";
import { ApiRequestError, errorStatus } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { SEQUENCE_KINDS, sequenceTitle, triggerText } from "@/lib/ghl-workflow-words";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle, Save, RefreshCw, Workflow, Search, Copy, Download, ChevronDown, ChevronRight, Bot, FileText, Phone, Mic, Mail, MessageSquare, Settings2, Play, Pause, Loader2 } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { jsPDF } from "jspdf";
import {
  SEQUENCE_PROMPTS,
  CONVERSATION_AI_SYSTEM_PROMPT,
  CATEGORY_LABELS,
  type SequencePrompt,
  type SequenceStep,
} from "@/lib/ghl-workflow-prompts";

const ALL_SEQUENCES = [
  // Core Sales & Education
  { name: "1. Switch & Save — Statement Audit", category: "sales" },
  { name: "2. Payment Stack 101 — Education", category: "education" },
  { name: "3. Fast Approval — Application Completion", category: "onboarding" },
  { name: "4. Trust Builder — Authority Sequence", category: "sales" },
  { name: "5. Chargeback Defense", category: "risk" },
  { name: "6. Funding Speed & Reliability", category: "sales" },
  { name: "8. Liberty Smart Terminal — Product Showcase", category: "hardware" },
  { name: "9. Surcharge & Cash Discount — Compliance", category: "sales" },
  { name: "10. Retail Merchants — SDR Outbound + Drip", category: "sdr_outbound" },
  { name: "11. Auto Merchants — SDR Outbound + Drip", category: "sdr_outbound" },
  { name: "12. Medical & Med Spa — SDR Outbound + Drip", category: "sdr_outbound" },
  { name: "13. Recurring Billing — Subscription Merchants", category: "sales" },
  { name: "15. Omnichannel — Online + In-Person", category: "sales" },
  { name: "16. Security & PCI Compliance — Made Easy", category: "education" },
  { name: "17. Contract Escape — Switch Help", category: "sales" },
  { name: "18. Objection Crusher — Overcome Hesitation", category: "sales" },
  { name: "19. Reactivation — Cold Lead Revival", category: "reactivation" },
  { name: "20. Free Analysis Follow-Up", category: "sales" },
  { name: "Post-Call Review Follow-Up", category: "sales" },
  { name: "Proposal Follow-Up", category: "sales" },
  { name: "No-Show Reschedule", category: "sales" },
  { name: "Long-Term Nurture", category: "nurture" },
  // SDR Cold Outbound by Vertical
  { name: "SDR: Cold Outbound — Auto Repair", category: "sdr_cold_outbound" },
  { name: "SDR: Cold Outbound — Med Spa", category: "sdr_cold_outbound" },
  { name: "SDR: Cold Outbound — Dental", category: "sdr_cold_outbound" },
  { name: "SDR: Cold Outbound — Construction", category: "sdr_cold_outbound" },
  // SDR Reply & Pipeline Handling
  { name: "SDR: Reply Engaged", category: "sdr_reply_engaged" },
  { name: "SDR: Statement Chase", category: "sdr_statement_chase" },
  { name: "SDR: Proposal Follow-Up", category: "sdr_proposal_followup" },
  { name: "SDR: No-Show Recovery", category: "sdr_noshow_recovery" },
  // Vertical Playbooks — Retail
  { name: "V-Retail: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Retail: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Retail: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Auto
  { name: "V-Auto: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Auto: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Auto: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Medical
  { name: "V-Medical: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Medical: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Medical: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Med Spa
  { name: "V-Med Spa: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Med Spa: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Med Spa: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Dental
  { name: "V-Dental: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Dental: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Dental: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Auto Repair
  { name: "V-Auto Repair: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Auto Repair: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Auto Repair: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Salon
  { name: "V-Salon: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Salon: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Salon: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Gym
  { name: "V-Gym: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Gym: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Gym: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Hotel
  { name: "V-Hotel: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Hotel: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Hotel: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Landscaping
  { name: "V-Landscaping: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Landscaping: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Landscaping: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Construction
  { name: "V-Construction: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Construction: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Construction: Account Management Ops", category: "operations" },
  // Vertical Playbooks — Legal
  { name: "V-Legal: SDR Outbound Prospecting", category: "sdr" },
  { name: "V-Legal: Inbound Lead Nurture", category: "inbound" },
  { name: "V-Legal: Account Management Ops", category: "operations" },
];

interface WorkflowMapping {
  id: number;
  sequenceName: string;
  ghlWorkflowId: string | null;
  category: string | null;
  description: string | null;
  updatedAt: string | null;
}

const CATEGORY_COLORS: Record<string, string> = {
  sales: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  education: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  onboarding: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  risk: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  hardware: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
  sdr_outbound: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  sdr_cold_outbound: "bg-slate-100 text-slate-700 dark:bg-slate-900/30 dark:text-slate-300",
  sdr_reply_engaged: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300",
  sdr_statement_chase: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  sdr_proposal_followup: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  sdr_noshow_recovery: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
  reactivation: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/30 dark:text-fuchsia-300",
  nurture: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  sdr: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300",
  inbound: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
  operations: "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300",
};

const CHANNEL_LABELS: Record<string, string> = {
  email: "Email",
  sms: "SMS",
  call: "Call",
  voicemail_drop: "Voicemail",
  task: "Task",
  ai_conversation: "AI chat",
};

const CHANNEL_COLORS: Record<string, string> = {
  email: "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800",
  sms: "bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800",
  call: "bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-800",
  voicemail_drop: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-800",
  task: "bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800",
  ai_conversation: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-800",
};

function CopyButton({ text, label }: { text: string; label: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: "Copied", description: "Paste it where you need it." });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Not copied", description: "Your browser blocked copying. Select the text and copy it yourself.", variant: "destructive" });
    }
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleCopy}
      className="min-h-11 shrink-0 px-2 text-xs md:min-h-9"
      aria-label={`Copy ${label}`}
      data-testid={`button-copy-${label.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
    >
      {copied ? <CheckCircle className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
      <span className="ml-1">{copied ? "Copied" : "Copy"}</span>
    </Button>
  );
}

const CHANNEL_ICONS: Record<string, React.ReactNode> = {
  email: <Mail className="w-3.5 h-3.5" />,
  sms: <MessageSquare className="w-3.5 h-3.5" />,
  call: <Phone className="w-3.5 h-3.5" />,
  voicemail_drop: <Mic className="w-3.5 h-3.5" />,
  task: <FileText className="w-3.5 h-3.5" />,
  ai_conversation: <Bot className="w-3.5 h-3.5" />,
};

function StepCard({ step, sequenceId }: { step: SequenceStep; sequenceId: string }) {
  const [expanded, setExpanded] = useState(false);
  const channelColor = CHANNEL_COLORS[step.channel] || "";

  const isCall = step.channel === "call";
  const isVoicemail = step.channel === "voicemail_drop";

  const primaryCopyText = isCall
    ? (step.callScript || "")
    : isVoicemail
    ? (step.voicemailScript || "")
    : step.subject
    ? `Subject: ${step.subject}\n\n${step.body}`
    : step.body;

  const previewText = isCall
    ? (step.callScript?.slice(0, 80) + "…")
    : isVoicemail
    ? (step.voicemailScript?.slice(0, 80) + "…")
    : step.subject
    ? step.subject
    : step.body.slice(0, 80) + "…";

  return (
    <div className={`border rounded-lg overflow-hidden ${channelColor}`} data-testid={`card-step-${sequenceId}-${step.stepNumber}`}>
      <div
        className="flex items-center justify-between p-3 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        onClick={() => setExpanded(e => !e)}
        role="button"
        tabIndex={0}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setExpanded(v => !v); }}
        data-testid={`button-expand-step-${sequenceId}-${step.stepNumber}`}
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="text-xs font-bold shrink-0 w-6 h-6 rounded-full bg-foreground/10 flex items-center justify-center">
            {step.stepNumber}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded ${
                isCall ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300"
                : isVoicemail ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                : "bg-foreground/10 text-foreground/60"
              }`}>
                {CHANNEL_ICONS[step.channel]}
                {CHANNEL_LABELS[step.channel] || step.channel}
              </span>
              <span className="text-xs text-muted-foreground">{step.delayDescription}</span>
              {step.callMode && (
                <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">Mode: {step.callMode}</span>
              )}
            </div>
            <p className="text-sm text-foreground/80 truncate mt-0.5">{previewText}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          <CopyButton text={primaryCopyText} label={`Step ${step.stepNumber} of ${sequenceId}`} />
          {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4 space-y-3">
          {isCall && (
            <>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">Call script, 30 to 45 seconds</p>
                <div className="flex items-start gap-2">
                  <pre className="text-sm whitespace-pre-wrap font-sans flex-1 leading-relaxed text-foreground/90 bg-orange-50 dark:bg-orange-900/10 rounded p-2 border border-orange-200 dark:border-orange-800">{step.callScript}</pre>
                  <CopyButton text={step.callScript || ""} label={`Call script step ${step.stepNumber} ${sequenceId}`} />
                </div>
              </div>
              {step.callMode && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">Mode:</span>
                  <span className="text-xs bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 px-2 py-0.5 rounded font-medium">{step.callMode}</span>
                </div>
              )}
              {step.ghlNote && (
                <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded p-2">
                  <Settings2 className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-800 dark:text-blue-300"><span className="font-semibold">In GoHighLevel: </span>{step.ghlNote}</p>
                </div>
              )}
            </>
          )}
          {isVoicemail && (
            <>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">Voicemail script, 15 to 20 seconds</p>
                <div className="flex items-start gap-2">
                  <pre className="text-sm whitespace-pre-wrap font-sans flex-1 leading-relaxed text-foreground/90 bg-purple-50 dark:bg-purple-900/10 rounded p-2 border border-purple-200 dark:border-purple-800">{step.voicemailScript}</pre>
                  <CopyButton text={step.voicemailScript || ""} label={`Voicemail script step ${step.stepNumber} ${sequenceId}`} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground italic">Record this as an audio file and upload it to the voicemail library in GoHighLevel.</p>
              {step.ghlNote && (
                <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded p-2">
                  <Settings2 className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-800 dark:text-blue-300"><span className="font-semibold">In GoHighLevel: </span>{step.ghlNote}</p>
                </div>
              )}
            </>
          )}
          {!isCall && !isVoicemail && (
            <>
              {step.subject && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Subject</p>
                  <div className="flex items-start gap-2">
                    <p className="text-sm font-medium flex-1">{step.subject}</p>
                    <CopyButton text={step.subject} label={`Subject step ${step.stepNumber} ${sequenceId}`} />
                  </div>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  {step.channel === "email" ? "Email" : step.channel === "sms" ? "Text message" : "Task"}
                </p>
                <div className="flex items-start gap-2">
                  <pre className="text-sm whitespace-pre-wrap font-sans flex-1 leading-relaxed text-foreground/90">{step.body}</pre>
                  <CopyButton text={step.body} label={`Body step ${step.stepNumber} ${sequenceId}`} />
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const PRIMARY_CADENCE_SEQUENCES = [
  "1. Switch & Save — Statement Audit",
  "20. Free Analysis Follow-Up",
  "SDR: Reply Engaged",
  "SDR: Statement Chase",
  "SDR: Proposal Follow-Up",
  "SDR: No-Show Recovery",
];

const COLD_OUTBOUND_CADENCE_SEQUENCES = [
  "SDR: Cold Outbound — Auto Repair",
  "SDR: Cold Outbound — Med Spa",
  "SDR: Cold Outbound — Dental",
  "SDR: Cold Outbound — Construction",
];

type CadenceGroup = "primary" | "cold_outbound";

type StepConfig = {
  callMode?: string;
  scriptType?: string;
  voicemailScript?: string;
  opening?: string;
  close?: string;
  ghlNote?: string;
  [key: string]: unknown;
};

type DbStep = {
  id: number;
  stepOrder: number;
  actionType: string;
  delayDays: number;
  delayHours: number;
  subject?: string | null;
  config?: StepConfig | string | null;
};

type SequenceStepsResponse = {
  sequence: { id: number; name: string; description: string };
  steps: DbStep[];
};

function delayLabel(step: DbStep, prevStep: DbStep | null): string {
  if (step.stepOrder === 1) return "Day 0";
  const days = step.delayDays ?? 0;
  const hours = step.delayHours ?? 0;
  if (days === 0 && hours === 0) return "Right away";
  if (days === 0) return `${hours} h later`;
  if (hours === 0) return `${days} d later`;
  return `${days} d ${hours} h later`;
}

function CadenceTimeline() {
  const [group, setGroup] = useState<CadenceGroup>("primary");
  const [selected, setSelected] = useState(PRIMARY_CADENCE_SEQUENCES[0]);

  const activeList = group === "primary" ? PRIMARY_CADENCE_SEQUENCES : COLD_OUTBOUND_CADENCE_SEQUENCES;

  const handleGroupChange = (g: CadenceGroup) => {
    setGroup(g);
    setSelected(g === "primary" ? PRIMARY_CADENCE_SEQUENCES[0] : COLD_OUTBOUND_CADENCE_SEQUENCES[0]);
  };

  const { data, isLoading, error, refetch, isFetching } = useQuery<SequenceStepsResponse>({
    queryKey: ["/api/sequences", selected, "steps"],
    queryFn: async () => {
      const r = await fetch(`/api/sequences/by-name/${encodeURIComponent(selected)}/steps`, { credentials: "include" });
      if (!r.ok) throw new ApiRequestError(r.status, await r.text());
      return r.json() as Promise<SequenceStepsResponse>;
    },
    enabled: !!selected,
  });

  const steps = data?.steps ?? [];

  const cumulativeDays = (stepList: DbStep[]) => {
    let total = 0;
    return stepList.map((s, i) => {
      if (i > 0) {
        total += (s.delayDays ?? 0) + (s.delayHours ?? 0) / 24;
      }
      return Math.round(total * 10) / 10;
    });
  };
  const cumulative = cumulativeDays(steps);

  return (
    <div className="space-y-6" data-testid="cadence-timeline-panel">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          Sequence timelines
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          What each sales sequence does, step by step.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" data-testid="cadence-group-toggle">
                <Button
          size="sm"
          variant={group === "primary" ? "default" : "outline"}
          onClick={() => handleGroupChange("primary")}
          className="text-xs"
          data-testid="button-group-primary"
        >
          Replies and enquiries
        </Button>
        <Button
          size="sm"
          variant={group === "cold_outbound" ? "default" : "outline"}
          onClick={() => handleGroupChange("cold_outbound")}
          className="text-xs"
          data-testid="button-group-cold-outbound"
        >
          First outreach
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="cadence-sequence-selector">
        {activeList.map(name => (
          <Button
            key={name}
            size="sm"
            variant={selected === name ? "default" : "outline"}
            onClick={() => setSelected(name)}
            className="text-xs"
            data-testid={`button-cadence-${name.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase()}`}
          >
            {sequenceTitle(name)}
          </Button>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 text-muted-foreground py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading sequence steps…
        </div>
      )}

      {error && (
        error instanceof ApiRequestError && error.status === 404
          ? <p className="rounded-lg border p-4 text-sm" role="status" data-testid="cadence-error">This sequence is not set up in the CRM, so there is no timeline to show.</p>
          : <ReadProblem error={error} subject="This sequence" onRetry={() => void refetch()} retrying={isFetching} testId="cadence-error" />
      )}

      {!isLoading && data && (
        <Card data-testid={`card-cadence-${selected.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase()}`}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{sequenceTitle(data.sequence.name)}</CardTitle>
            {data.sequence.description && (
              <p className="text-xs text-muted-foreground">{data.sequence.description}</p>
            )}
          </CardHeader>
          <CardContent>
            {steps.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">This sequence has no steps yet.</p>
            ) : (
              <div className="overflow-x-auto pb-3">
                <div className="flex items-start gap-0 min-w-max">
                  {steps.map((step, i) => {
                    const style = CHANNEL_CHIP_STYLES[step.actionType] || CHANNEL_CHIP_STYLES.email;
                    const isCall = step.actionType === "call";
                    const isVm = step.actionType === "voicemail_drop";
                    const rawConfig = step.config;
                    const config: StepConfig | null = rawConfig == null
                      ? null
                      : typeof rawConfig === "string"
                        ? (JSON.parse(rawConfig) as StepConfig)
                        : rawConfig;
                    const vmScript = typeof config?.voicemailScript === "string" ? config.voicemailScript : null;
                    const label = CHANNEL_LABELS[step.actionType] || step.actionType;

                    return (
                      <div key={step.id} className="flex items-center" data-testid={`timeline-step-${i + 1}`}>
                        <div className={`flex flex-col items-center gap-1 px-3 py-2.5 rounded-lg border text-center w-28 ${style.bg}`}>
                          <span className="flex items-center gap-1 text-current">{style.icon}</span>
                          <span className="text-xs font-semibold leading-tight">{label}</span>
                          <span className="text-xs leading-tight">
                            {i === 0 ? "Day 0" : delayLabel(step, steps[i - 1])}
                          </span>
                          {step.subject && (
                            <span className="text-xs leading-tight truncate w-full text-center px-1">
                              {step.subject.length > 22 ? step.subject.slice(0, 22) + "…" : step.subject}
                            </span>
                          )}
                          {(isCall || isVm) && vmScript && (
                            <span className="text-xs leading-tight italic truncate w-full text-center px-1" title={vmScript}>
                              {vmScript.slice(0, 22)}…
                            </span>
                          )}
                          <span className="text-xs font-bold">#{i + 1}</span>
                        </div>
                        {i < steps.length - 1 && (
                          <div className="w-5 h-px bg-border shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  {Object.entries(CHANNEL_LABELS).map(([k, v]) => {
                    const style = CHANNEL_CHIP_STYLES[k];
                    if (!style) return null;
                    return (
                      <span key={k} className={`flex items-center gap-1 px-2 py-0.5 rounded-full border ${style.bg}`}>
                        {style.icon} {v}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {steps.length > 0 && (
              <div className="mt-4 border-t pt-4">
                <p className="text-xs font-semibold text-muted-foreground mb-2">In total</p>
                <div className="flex flex-wrap gap-4 text-xs text-foreground/80">
                  <span><span className="font-semibold">{steps.length}</span> steps total</span>
                  <span><span className="font-semibold">{steps.filter(s => s.actionType === "email").length}</span> emails</span>
                  <span><span className="font-semibold">{steps.filter(s => s.actionType === "sms").length}</span> SMS</span>
                  <span><span className="font-semibold">{steps.filter(s => s.actionType === "call").length}</span> calls</span>
                  <span><span className="font-semibold">{steps.filter(s => s.actionType === "voicemail_drop").length}</span> voicemails</span>
                  <span>about <span className="font-semibold">{Math.round(cumulative[cumulative.length - 1])}</span> days</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="mt-2" data-testid="card-cadence-branch-logic">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">What happens after a call</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1.5 text-xs text-foreground/80">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />
              <span><span className="font-semibold">Answered:</span> leaves the sequence and joins the new enquiry follow-up</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" />
              <span><span className="font-semibold">Voicemail:</span> the recording is left, then a text message goes out 5 minutes later</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
              <span><span className="font-semibold">No answer:</span> the next step runs as planned</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
              <span><span className="font-semibold">Asked to stop:</span> removed from every sequence right away</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const COLD_OUTBOUND_IDS = ["cold-outbound-auto-repair", "cold-outbound-dental", "cold-outbound-medspa", "cold-outbound-construction"];

const GROUP_BY_CATEGORY: Record<string, "inbound" | "cold_sdr" | "sales" | "ops"> = {
  inbound: "inbound",
  sales: "sales",
  onboarding: "sales",
  reactivation: "sales",
  nurture: "sales",
  sdr: "cold_sdr",
  sdr_cold_outbound: "cold_sdr",
  sdr_reply_engaged: "cold_sdr",
  sdr_statement_chase: "cold_sdr",
  sdr_proposal_followup: "cold_sdr",
  sdr_noshow_recovery: "cold_sdr",
  operations: "ops",
  education: "ops",
};

const GROUP_LABELS: Record<string, string> = {
  all: "All",
  inbound: "New enquiries",
  cold_sdr: "First outreach",
  sales: "Sales",
  ops: "Account care",
};

const GROUP_CADENCE_MODELS: Record<string, string> = {
  inbound: "Immediate response cadence: SMS + Call + Voicemail within 15 minutes of form submission. Designed for urgent lead capture before competitors engage.",
  cold_sdr: "Multi-touch cold outbound: Email/SMS days 1–7, Call + Voicemail on days 8–10. SDR-specific variants (Reply Engaged, Statement Chase, Proposal Follow-Up, No-Show Recovery) run 2–7 days.",
  sales: "Consultative follow-up: Email/SMS touchpoints days 1–5, Call + Voicemail on days 6–10. Reactivation sequences run to day 14. Nurture sequences run monthly (no voicemail).",
  ops: "Relationship management: Call check-ins on day 14 and quarterly thereafter. No voicemail drop — these are operational, not sales, calls.",
};

const NO_VOICEMAIL_CATEGORIES = new Set(["operations", "education", "nurture"]);

const CHANNEL_CHIP_STYLES: Record<string, { bg: string; icon: React.ReactNode }> = {
  email: { bg: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300", icon: <Mail className="w-3 h-3" /> },
  sms: { bg: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300", icon: <MessageSquare className="w-3 h-3" /> },
  call: { bg: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300", icon: <Phone className="w-3 h-3" /> },
  voicemail_drop: { bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300", icon: <Mic className="w-3 h-3" /> },
  task: { bg: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300", icon: <FileText className="w-3 h-3" /> },
  ai_conversation: { bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300", icon: <Bot className="w-3 h-3" /> },
};

type DbSequence = {
  id: number;
  name: string;
  status: string;
};

type SequenceListEntry = {
  id: string;
  name: string;
  category: string;
  groupLabel: string;
  cadenceModel: string;
  nodeOrder: string[];
  branches: Array<{ type: string; action: string }>;
  exitConditions: string[];
  hasVoicemail: boolean;
  trigger: string;
};

const DB_NAME_BY_PROMPT_ID: Record<string, string> = {
  "cold-outbound-auto-repair": "SDR: Cold Outbound — Auto Repair",
  "cold-outbound-medspa": "SDR: Cold Outbound — Med Spa",
  "cold-outbound-dental": "SDR: Cold Outbound — Dental",
  "cold-outbound-construction": "SDR: Cold Outbound — Construction",
};

const GHL_TAG_BY_PROMPT_ID: Record<string, string> = {
  "cold-outbound-auto-repair": "LB-COLD-AUTO-REPAIR",
  "cold-outbound-medspa": "LB-COLD-MEDSPA",
  "cold-outbound-dental": "LB-COLD-DENTAL",
  "cold-outbound-construction": "LB-COLD-CONSTRUCTION",
};

function CadenceBlueprints() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdminOrManager = user?.role === "admin" || user?.role === "manager";
  const [starting, setStarting] = useState<DbSequence | null>(null);
  const [groupFilter, setGroupFilter] = useState<"all" | "inbound" | "cold_sdr" | "sales" | "ops">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const sequencesRead = useQuery<DbSequence[]>({
    queryKey: ["/api/sequences"],
  });
  const { data: dbSequences = [], isLoading: dbLoading } = sequencesRead;

  const { data: blueprintApiData } = useQuery<{ sequences: SequenceListEntry[] }>({
    queryKey: ["/api/sequences/list"],
  });

  const getBlueprintEntry = (seqId: string): SequenceListEntry | undefined =>
    blueprintApiData?.sequences.find(s => s.id === seqId);

  const toggleMutation = useMutation({
    mutationFn: async ({ id, newStatus }: { id: number; newStatus: string }) => {
      return apiRequest("PUT", `/api/sequences/${id}`, { status: newStatus });
    },
    onSuccess: (_, { newStatus }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      toast({
        title: newStatus === "active" ? "Sequence started" : "Sequence paused",
        description: newStatus === "active"
          ? "Contacts that match it can now be added."
          : "No new contacts are added.",
      });
    },
    onError: (error) => {
      toast({ title: "The sequence was not changed", description: humanErrorMessage(error, "Try again."), variant: "destructive" });
    },
  });

  const syncDocMutation = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/training/sync-main-ghl-doc", {}),
    onSuccess: () => {
      toast({
        title: "Build notes copied",
        description: "They were added to the end of the Google Doc.",
      });
    },
    onError: (error) => {
      toast({ title: "Build notes were not copied", description: humanErrorMessage(error, "The Google Doc could not be reached. Try again later."), variant: "destructive" });
    },
  });

  const getDbSeq = (promptId: string): DbSequence | undefined =>
    dbSequences.find(s => s.name === DB_NAME_BY_PROMPT_ID[promptId]);

  const isTogglingId = (id: number) =>
    toggleMutation.isPending && (toggleMutation.variables as { id: number })?.id === id;

  const filteredSequences = SEQUENCE_PROMPTS.filter(seq => {
    const group = GROUP_BY_CATEGORY[seq.category] || "sales";
    const matchGroup = groupFilter === "all" || group === groupFilter;
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || seq.name.toLowerCase().includes(q) || seq.category.toLowerCase().includes(q);
    return matchGroup && matchSearch;
  });

  const getBranchLogic = (seq: SequencePrompt) => {
    const hasVoicemail = seq.steps.some(s => s.channel === "voicemail_drop");
    const isOps = NO_VOICEMAIL_CATEGORIES.has(seq.category);
    const isSdrReply = seq.category === "sdr_reply_engaged";
    const isSdrStatement = seq.category === "sdr_statement_chase";
    const isSdrProposal = seq.category === "sdr_proposal_followup";
    const isSdrNoShow = seq.category === "sdr_noshow_recovery";

    if (isOps) return [
      { color: "bg-green-500", label: "Call Answered", desc: "Log account health check → update CRM notes" },
      { color: "bg-slate-400", label: "No Answer", desc: "Continue ops cadence — no voicemail (account context)" },
    ];
    if (isSdrReply) return [
      { color: "bg-green-500", label: "Appointment Booked", desc: "Stop sequence → move to appointment confirmation workflow" },
      { color: "bg-blue-500", label: "Statement Sent", desc: "Stop sequence → enroll in Statement Chase" },
      { color: "bg-slate-400", label: "No Response", desc: "Continue sequence" },
    ];
    if (isSdrStatement) return [
      { color: "bg-green-500", label: "Statement Received", desc: "Stop sequence → trigger statement review workflow" },
      { color: "bg-purple-500", label: "Voicemail", desc: "Drop voicemail audio → follow-up SMS in 5 min" },
      { color: "bg-slate-400", label: "No Response", desc: "Escalate with call + voicemail on day 5" },
    ];
    if (isSdrProposal) return [
      { color: "bg-green-500", label: "Deal Closed", desc: "Stop sequence → move to Onboarding workflow" },
      { color: "bg-amber-500", label: "Objection Raised", desc: "Enroll in Objection Crusher sequence" },
      { color: "bg-purple-500", label: "Voicemail", desc: "Drop voicemail audio → follow-up SMS in 5 min" },
      { color: "bg-slate-400", label: "No Response", desc: "Continue sequence" },
    ];
    if (isSdrNoShow) return [
      { color: "bg-green-500", label: "Appointment Rescheduled", desc: "Stop sequence → update calendar" },
      { color: "bg-purple-500", label: "Voicemail", desc: "Drop voicemail audio → reschedule link SMS in 5 min" },
      { color: "bg-slate-400", label: "No Response", desc: "Exit after day 5 with final DNC check" },
    ];

    const branches = [
      { color: "bg-green-500", label: "Call Answered", desc: "Remove from sequence → update deal stage → enroll in Inbound Nurture workflow" },
      ...(hasVoicemail ? [{ color: "bg-purple-500", label: "Voicemail", desc: "Drop voicemail audio → send follow-up SMS in 5 min" }] : []),
      { color: "bg-slate-400", label: "No Answer", desc: "Continue sequence to next step" },
    ];
    return branches;
  };

  const getExitConditions = (seq: SequencePrompt) => {
    if (NO_VOICEMAIL_CATEGORIES.has(seq.category)) return [
      "Contact opts out or DNC tag added. It stops right away",
      "Churn detected → move to Reactivation sequence",
    ];
    if (seq.category === "sdr_cold_outbound") return [
      "Reply received → enroll in SDR Reply Engaged sequence",
      "Appointment booked → stop",
      "Statement received → enroll in Statement Chase sequence",
      "DNC / STOP reply. It stops right away",
      "No engagement after day 12 → exit sequence",
    ];
    if (seq.category === "onboarding") return [
      "Application submitted → stop sequence",
      "Merchant goes live (LB-LIVE tag) → stop",
      "DNC / STOP. It stops right away",
    ];
    if (seq.category === "reactivation" || seq.category === "nurture") return [
      "Contact re-engages (replies or books) → move to Inbound Nurture or Sales sequence",
      "DNC / STOP. It stops right away",
    ];
    return [
      "Contact replies to any email or SMS → stop sequence",
      "Appointment booked (LB-BOOKING-READY tag added) → stop",
      "DNC / STOP reply received. It stops right away",
    ];
  };

  const getChecklist = (seq: SequencePrompt) => {
    const hasVoicemail = seq.steps.some(s => s.channel === "voicemail_drop");
    const isColdOutbound = COLD_OUTBOUND_IDS.includes(seq.id);
    const tag = GHL_TAG_BY_PROMPT_ID[seq.id];
    const triggerLine = tag
      ? `Create workflow in GHL with trigger: Contact Tag Added = ${tag}`
      : `Create workflow in GHL — trigger: ${seq.triggerConditions.split(/[.,]/)[0].trim()}`;
    return [
      triggerLine,
      "Add each step as a GHL action in order (the wording is under Scripts)",
      "Configure If/Then branches on all Call steps",
      "Add exit conditions for reply detection and booking/DNC tags",
      ...(hasVoicemail ? ["Upload voicemail audio files to the voicemail library in GoHighLevel"] : []),
      "Test with a dummy contact in GHL before going live",
      ...(isColdOutbound ? ["Press Start sequence on this card so contacts can be added"] : []),
    ];
  };

  const groupCounts = {
    all: SEQUENCE_PROMPTS.length,
    inbound: SEQUENCE_PROMPTS.filter(s => GROUP_BY_CATEGORY[s.category] === "inbound").length,
    cold_sdr: SEQUENCE_PROMPTS.filter(s => GROUP_BY_CATEGORY[s.category] === "cold_sdr").length,
    sales: SEQUENCE_PROMPTS.filter(s => GROUP_BY_CATEGORY[s.category] === "sales").length,
    ops: SEQUENCE_PROMPTS.filter(s => GROUP_BY_CATEGORY[s.category] === "ops").length,
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          Build notes for each sequence
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          For whoever builds the workflows in GoHighLevel: what starts each one, its steps, and when it stops. The message wording is under Scripts.
        </p>
        <PageReads reads={[["Sequence status", sequencesRead]]} className="mt-2" testId="blueprint-sequences" />
        {isAdminOrManager && (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 gap-2 text-xs"
            onClick={() => syncDocMutation.mutate()}
            disabled={syncDocMutation.isPending}
            data-testid="button-sync-ghl-doc"
          >
            {syncDocMutation.isPending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            Copy build notes to the Google Doc
          </Button>
        )}
      </div>

      <div className="flex gap-2 flex-wrap" data-testid="blueprint-group-filters">
        {(["all", "inbound", "cold_sdr", "sales", "ops"] as const).map(g => (
          <Button
            key={g}
            variant={groupFilter === g ? "default" : "outline"}
            size="sm"
            onClick={() => setGroupFilter(g)}
            data-testid={`button-filter-group-${g}`}
          >
            {GROUP_LABELS[g]} ({groupCounts[g]})
          </Button>
        ))}
      </div>

      {groupFilter !== "all" && GROUP_CADENCE_MODELS[groupFilter] && (
        <Card className="border-blue-200 bg-blue-50/40 dark:bg-blue-900/10 dark:border-blue-800">
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1">
              How {GROUP_LABELS[groupFilter].toLowerCase()} sequences run
            </p>
            <p className="text-sm text-foreground/80">{GROUP_CADENCE_MODELS[groupFilter]}</p>
          </CardContent>
        </Card>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by name" aria-label="Search build notes"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="pl-9"
          data-testid="input-search-blueprints"
        />
      </div>

      {filteredSequences.length === 0 && (
        <div className="text-center py-12 text-muted-foreground text-sm">No sequence matches. Clear the search or choose All.</div>
      )}

      {filteredSequences.map(seq => {
        const dbSeq = getDbSeq(seq.id);
        const isActive = dbSeq?.status === "active";
        const isPaused = COLD_OUTBOUND_IDS.includes(seq.id) && !isActive;
        const isToggling = dbSeq ? isTogglingId(dbSeq.id) : false;
        const apiBp = getBlueprintEntry(seq.id);
        const apiBranches = apiBp?.branches.map(b => ({
          color: b.type === "Call Answered" || b.type === "Appointment Booked" || b.type === "Statement Received" || b.type === "Deal Closed" ? "bg-green-500"
            : b.type === "Voicemail" ? "bg-purple-500"
            : b.type === "No Answer" || b.type === "No Response" ? "bg-slate-400"
            : "bg-blue-500",
          label: b.type,
          desc: b.action,
        }));
        const branches = apiBranches || getBranchLogic(seq);
        const exitConditions = apiBp?.exitConditions || getExitConditions(seq);
        const checklist = getChecklist(seq);
        const hasVoicemail = seq.steps.some(s => s.channel === "voicemail_drop");

        return (
          <Card key={seq.id} className="overflow-hidden" data-testid={`card-blueprint-${seq.id}`}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[seq.category] || "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
                      {SEQUENCE_KINDS[seq.category] ?? "Other"}
                    </span>
                    {!hasVoicemail && (
                      <span className="text-xs text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
                        <Mic className="w-3 h-3" /> No voicemail
                      </span>
                    )}
                    {!dbLoading && dbSeq && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${isActive ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`}
                        data-testid={`badge-status-${seq.id}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-green-500" : "bg-slate-400"}`} />
                        {isActive ? "Active" : "Paused"}
                      </span>
                    )}
                  </div>
                  <CardTitle className="text-base">{sequenceTitle(seq.name)}</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">{triggerText(seq.triggerConditions)}</p>
                </div>

                {dbSeq && (
                  <Button
                    size="sm"
                    variant={isActive ? "outline" : "default"}
                    className="min-h-11"
                    disabled={isToggling}
                    onClick={() => isActive ? toggleMutation.mutate({ id: dbSeq.id, newStatus: "paused" }) : setStarting(dbSeq)}
                    data-testid={`button-toggle-${seq.id}`}
                  >
                    {isToggling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                    ) : isActive ? (
                      <Pause className="w-3.5 h-3.5 mr-1.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    {isToggling ? "Saving" : isActive ? "Pause" : "Start sequence"}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <details>
              <summary className="cursor-pointer py-3 text-sm font-medium">Steps and build notes</summary>
              <div className="space-y-5 pt-2">
              {isPaused && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-800 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <span>Paused. No contacts are added until you start it. Build and test the workflow in GoHighLevel first.</span>
                </div>
              )}

              {apiBp?.cadenceModel && (
                <div className="rounded-lg bg-muted/40 border border-border px-3 py-2 text-xs text-foreground/80">
                  <span className="font-semibold text-muted-foreground text-xs">Timing: </span>
                  {apiBp.cadenceModel}
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Steps</p>
                <div className="overflow-x-auto pb-2">
                  <div className="flex gap-2 min-w-max">
                    {seq.steps.map(step => {
                      const style = CHANNEL_CHIP_STYLES[step.channel] || CHANNEL_CHIP_STYLES.email;
                      return (
                        <div
                          key={step.stepNumber}
                          className={`flex flex-col items-center gap-1 px-2.5 py-2 rounded-lg border text-center min-w-[72px] ${style.bg}`}
                          data-testid={`chip-step-${seq.id}-${step.stepNumber}`}
                        >
                          <span className="flex items-center gap-1">{style.icon}</span>
                          <span className="text-xs font-semibold leading-tight">{CHANNEL_LABELS[step.channel]}</span>
                          <span className="text-xs leading-tight">{step.delayDescription}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">What happens next</p>
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5 text-xs text-foreground/80">
                  {branches.map((b, i) => (
                    <div key={i} className="flex items-start gap-2" data-testid={`branch-${seq.id}-${i}`}>
                      <span className={`w-2 h-2 rounded-full shrink-0 mt-1 ${b.color}`} />
                      <span><span className="font-semibold">{b.label}:</span> {b.desc.replace(/ → /g, ", then ")}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">When it stops</p>
                <ul className="text-xs text-foreground/80 space-y-1 list-none">
                  {exitConditions.map((cond, i) => (
                    <li key={i} className="flex items-start gap-2" data-testid={`exit-${seq.id}-${i}`}>
                      <CheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0 mt-0.5" />
                      <span>{cond.replace(/ → /g, ": ")}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">To build it in GoHighLevel</p>
                <ul className="text-xs text-foreground/80 space-y-1.5">
                  {checklist.map((item, i) => (
                    <li key={i} className="flex items-start gap-2" data-testid={`checklist-${seq.id}-${i}`}>
                      <span className="w-4 h-4 rounded shrink-0 mt-0.5 flex items-center justify-center border border-border">
                      </span>
                      <span>{item.replace(" — trigger: ", ". Starts when: ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
              </div>
              </details>
            </CardContent>
          </Card>
        );
      })}
      <ConfirmDialog
        open={starting !== null}
        title={`Start ${starting ? sequenceTitle(starting.name) : "this sequence"}?`}
        description="Contacts that match it can then be added to it. This does not change the outreach pause: while outreach is paused, nothing is sent."
        confirmLabel="Start sequence"
        busy={toggleMutation.isPending}
        onClose={() => setStarting(null)}
        onConfirm={() => starting && toggleMutation.mutate({ id: starting.id, newStatus: "active" }, { onSettled: () => setStarting(null) })}
        testId="dialog-start-sequence"
      />
    </div>
  );
}

function SequenceCard({ sequence }: { sequence: SequencePrompt }) {
  const [expanded, setExpanded] = useState(false);
  const [aiPromptExpanded, setAiPromptExpanded] = useState(false);
  const [builderSetupExpanded, setBuilderSetupExpanded] = useState(false);
  const categoryLabel = SEQUENCE_KINDS[sequence.category] ?? CATEGORY_LABELS[sequence.category] ?? "Other";
  const categoryColor = CATEGORY_COLORS[sequence.category] || "bg-gray-100 text-gray-700";

  const { data: blueprintApiData } = useQuery<{ sequences: SequenceListEntry[] }>({
    queryKey: ["/api/sequences/list"],
  });
  const blueprint = blueprintApiData?.sequences.find(s => s.id === sequence.id);

  const aiPromptBlock = sequence.usesConversationAI
    ? `\n\nCONVERSATION AI SYSTEM PROMPT (paste into GHL AI Agent Settings):\n${"─".repeat(60)}\n${CONVERSATION_AI_SYSTEM_PROMPT}\n${"─".repeat(60)}\n`
    : "";

  const fullSequenceText = [
    `SEQUENCE: ${sequence.name}`,
    `CATEGORY: ${categoryLabel}`,
    ``,
    `TRIGGER CONDITIONS:`,
    sequence.triggerConditions,
    ``,
    sequence.usesConversationAI
      ? `USES CONVERSATION AI: Yes\n${aiPromptBlock}`
      : `USES CONVERSATION AI: No`,
    ``,
    ...sequence.steps.flatMap(step => {
      const lines = [
        `─────────────────────────────────`,
        `STEP ${step.stepNumber} — ${CHANNEL_LABELS[step.channel] || step.channel}`,
        `Timing: ${step.delayDescription}`,
      ];
      if (step.channel === "call") {
        if (step.callMode) lines.push(`Call Mode: ${step.callMode}`);
        lines.push(``, `CALL SCRIPT (30–45 sec):`, step.callScript || "");
        if (step.ghlNote) lines.push(``, `GHL SETUP: ${step.ghlNote}`);
      } else if (step.channel === "voicemail_drop") {
        lines.push(``, `VOICEMAIL SCRIPT (15–20 sec):`, step.voicemailScript || "");
        if (step.ghlNote) lines.push(``, `GHL SETUP: ${step.ghlNote}`);
        lines.push(`NOTE: Record as audio file and upload to GHL Voicemail Drops library.`);
      } else {
        if (step.subject) lines.push(`Subject: ${step.subject}`, ``);
        lines.push(step.body);
        if (step.ghlNote) lines.push(``, `GHL SETUP: ${step.ghlNote}`);
      }
      lines.push(``);
      return lines;
    }),
  ].filter(l => l !== undefined).join("\n");

  return (
    <Card className="overflow-hidden" data-testid={`card-sequence-prompt-${sequence.id}`}>
      <div className="flex items-start justify-between gap-4 p-4">
        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => setExpanded(e => !e)}
          role="button"
          tabIndex={0}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setExpanded(v => !v); }}
          data-testid={`button-expand-sequence-${sequence.id}`}
          aria-expanded={expanded}
        >
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${categoryColor}`}>
              {categoryLabel}
            </span>
            {sequence.usesConversationAI && (
              <span className="flex items-center gap-1 text-xs text-purple-600 dark:text-purple-400 font-medium">
                <Bot className="w-3 h-3" aria-hidden="true" /> AI chat
              </span>
            )}
            <span className="text-xs text-muted-foreground">{sequence.steps.length} steps</span>
          </div>
          <h3 className="font-semibold text-foreground text-sm">{sequenceTitle(sequence.name)}</h3>
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{triggerText(sequence.triggerConditions)}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CopyButton text={fullSequenceText} label={`sequence ${sequence.id}`} />
          <div
            className="cursor-pointer p-1"
            onClick={() => setExpanded(e => !e)}
            role="button"
            tabIndex={-1}
            aria-label={expanded ? "Collapse" : "Expand"}
          >
            {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-border/60 pt-4">
          <div>
            <p className="text-xs font-semibold text-muted-foreground mb-1">Starts when</p>
            <p className="text-sm text-foreground/80">{triggerText(sequence.triggerConditions)}</p>
          </div>
          {sequence.usesConversationAI && (
            <div className="rounded-lg border border-purple-200 dark:border-purple-800 overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3 bg-purple-50 dark:bg-purple-900/20">
                <div
                  className="flex items-center gap-2 text-purple-800 dark:text-purple-300 text-sm font-medium flex-1 cursor-pointer"
                  onClick={() => setAiPromptExpanded(v => !v)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setAiPromptExpanded(v => !v); }}
                  data-testid={`button-expand-ai-prompt-${sequence.id}`}
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>Instructions for the AI chat</span>
                  {aiPromptExpanded ? <ChevronDown className="w-4 h-4 ml-1" /> : <ChevronRight className="w-4 h-4 ml-1" />}
                </div>
                <CopyButton text={CONVERSATION_AI_SYSTEM_PROMPT} label={`ai-prompt-${sequence.id}`} />
              </div>
              {aiPromptExpanded && (
                <div className="p-3 bg-background border-t border-purple-200 dark:border-purple-800">
                  <pre className="text-xs whitespace-pre-wrap font-sans text-foreground/80 leading-relaxed max-h-80 overflow-y-auto" data-testid={`text-ai-prompt-${sequence.id}`}>
                    {CONVERSATION_AI_SYSTEM_PROMPT}
                  </pre>
                </div>
              )}
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Steps</p>
            {sequence.steps.map(step => (
              <StepCard key={step.stepNumber} step={step} sequenceId={sequence.id} />
            ))}
          </div>

          {blueprint && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-800 overflow-hidden" data-testid={`card-builder-setup-${sequence.id}`}>
              <div
                className="flex items-center justify-between gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
                onClick={() => setBuilderSetupExpanded(v => !v)}
                role="button"
                tabIndex={0}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setBuilderSetupExpanded(v => !v); }}
                data-testid={`button-expand-builder-setup-${sequence.id}`}
                aria-expanded={builderSetupExpanded}
              >
                <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 text-sm font-medium">
                  <Settings2 className="w-4 h-4 shrink-0" />
                  <span>How to build it in GoHighLevel</span>
                  {builderSetupExpanded ? <ChevronDown className="w-4 h-4 ml-1" /> : <ChevronRight className="w-4 h-4 ml-1" />}
                </div>
              </div>
              {builderSetupExpanded && (
                <div className="p-3 bg-background border-t border-blue-200 dark:border-blue-800 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">Starts when</p>
                    <p className="text-xs text-foreground/80">{triggerText(blueprint.trigger)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">Timing</p>
                    <p className="text-xs text-foreground/80">{blueprint.cadenceModel}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">Steps</p>
                    <div className="flex flex-wrap gap-1">
                      {blueprint.nodeOrder.map((node, i) => (
                        <span key={i} className="text-xs bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 px-1.5 py-0.5 rounded">
                          {i + 1}. {node}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">What happens next</p>
                    <div className="space-y-1">
                      {blueprint.branches.map((b, i) => (
                        <div key={i} className="text-xs text-foreground/80">
                          <span className="font-semibold text-foreground/90">{b.type}:</span> {b.action}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1">When it stops</p>
                    <ul className="space-y-0.5">
                      {blueprint.exitConditions.map((cond, i) => (
                        <li key={i} className="text-xs text-foreground/80 flex items-start gap-1.5">
                          <CheckCircle className="w-3 h-3 text-green-500 shrink-0 mt-0.5" />
                          {cond}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function PromptsDocument() {
  const { toast } = useToast();
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const categories = Array.from(new Set(SEQUENCE_PROMPTS.map(s => s.category)));

  const filtered = SEQUENCE_PROMPTS.filter(seq => {
    const matchCategory = filterCategory === "all" || seq.category === filterCategory;
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || seq.name.toLowerCase().includes(q) || seq.category.toLowerCase().includes(q) || seq.triggerConditions.toLowerCase().includes(q);
    return matchCategory && matchSearch;
  });

  const handleDownload = () => {
    const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 40;
    const maxLineWidth = pageWidth - margin * 2;
    const lineHeight = 11;
    let y = margin;

    const addText = (text: string, fontSize = 8, bold = false) => {
      doc.setFontSize(fontSize);
      doc.setFont("helvetica", bold ? "bold" : "normal");
      const splitLines = doc.splitTextToSize(text, maxLineWidth);
      for (const line of splitLines) {
        if (y + lineHeight > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }
        doc.text(line, margin, y);
        y += lineHeight;
      }
    };

    const addBlankLine = () => { y += lineHeight * 0.5; };

    addText("LIBERTY BANCARD — GHL AI WORKFLOW PROMPTS", 13, true);
    addText(`Generated: ${new Date().toLocaleDateString()}`, 8);
    addBlankLine();
    addText("=".repeat(90), 7);
    addText("CONVERSATION AI SYSTEM PROMPT", 11, true);
    addText("Paste into GHL → Automation → [Workflow] → Conversation AI → AI Agent → System Prompt", 8);
    addText("=".repeat(90), 7);
    addBlankLine();
    addText(CONVERSATION_AI_SYSTEM_PROMPT, 7);
    addBlankLine();
    addText("=".repeat(90), 7);
    addText("SEQUENCE PROMPTS", 11, true);
    addText("=".repeat(90), 7);
    addBlankLine();

    for (const seq of SEQUENCE_PROMPTS) {
      addText("─".repeat(90), 7);
      addText(`SEQUENCE: ${seq.name}`, 10, true);
      addText(`Category: ${CATEGORY_LABELS[seq.category] || seq.category}`, 8);
      addText(`Conversation AI: ${seq.usesConversationAI ? "Yes — apply system prompt to AI Agent step" : "No"}`, 8);
      addBlankLine();
      addText("TRIGGER CONDITIONS:", 8, true);
      addText(seq.triggerConditions, 7);
      addBlankLine();

      if (seq.usesConversationAI) {
        addText("CONVERSATION AI SYSTEM PROMPT (paste into GHL AI Agent Settings):", 8, true);
        addText(CONVERSATION_AI_SYSTEM_PROMPT, 7);
        addBlankLine();
      }

      for (const step of seq.steps) {
        addText(`STEP ${step.stepNumber} — ${CHANNEL_LABELS[step.channel] || step.channel}`, 9, true);
        addText(`Timing: ${step.delayDescription}`, 8);
        if (step.channel === "call") {
          if (step.callMode) addText(`Call Mode: ${step.callMode}`, 8);
          addBlankLine();
          addText("CALL SCRIPT (30–45 sec):", 8, true);
          addText(step.callScript || "", 7);
          if (step.ghlNote) { addBlankLine(); addText(`GHL SETUP: ${step.ghlNote}`, 7); }
        } else if (step.channel === "voicemail_drop") {
          addBlankLine();
          addText("VOICEMAIL SCRIPT (15–20 sec):", 8, true);
          addText(step.voicemailScript || "", 7);
          if (step.ghlNote) { addBlankLine(); addText(`GHL SETUP: ${step.ghlNote}`, 7); }
          addText("NOTE: Record as audio file and upload to GHL Voicemail Drops library.", 7);
        } else {
          if (step.subject) addText(`Subject: ${step.subject}`, 8);
          addBlankLine();
          addText(step.body, 7);
          if (step.ghlNote) { addBlankLine(); addText(`GHL SETUP: ${step.ghlNote}`, 7); }
        }
        addBlankLine();
      }
      addBlankLine();
    }

    doc.save("liberty-bancard-ghl-workflow-prompts.pdf");
    toast({ title: "Downloaded", description: "Prompts document saved as PDF." });
  };

  const handleCopyAll = async () => {
    const lines: string[] = [
      "LIBERTY BANCARD — GHL AI WORKFLOW PROMPTS",
      "=".repeat(80),
      "",
      "CONVERSATION AI SYSTEM PROMPT",
      "=".repeat(80),
      CONVERSATION_AI_SYSTEM_PROMPT,
      "",
    ];
    for (const seq of SEQUENCE_PROMPTS) {
      lines.push(`${"─".repeat(60)}`);
      lines.push(`SEQUENCE: ${seq.name}`);
      lines.push(`TRIGGER: ${seq.triggerConditions}`);
      lines.push(`CONVERSATION AI: ${seq.usesConversationAI ? "Yes" : "No"}`);
      lines.push("");
      for (const step of seq.steps) {
        lines.push(`STEP ${step.stepNumber} [${CHANNEL_LABELS[step.channel]}] — ${step.delayDescription}`);
        if (step.channel === "call") {
          if (step.callMode) lines.push(`Call Mode: ${step.callMode}`);
          lines.push(`CALL SCRIPT: ${step.callScript || ""}`);
          if (step.ghlNote) lines.push(`GHL SETUP: ${step.ghlNote}`);
        } else if (step.channel === "voicemail_drop") {
          lines.push(`VOICEMAIL SCRIPT: ${step.voicemailScript || ""}`);
          if (step.ghlNote) lines.push(`GHL SETUP: ${step.ghlNote}`);
          lines.push(`NOTE: Record as audio file and upload to GHL Voicemail Drops library.`);
        } else {
          if (step.subject) lines.push(`Subject: ${step.subject}`);
          lines.push(step.body);
          if (step.ghlNote) lines.push(`GHL SETUP: ${step.ghlNote}`);
        }
        lines.push("");
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast({ title: "Copied", description: "All prompts copied to clipboard." });
    } catch {
      toast({ title: "Not copied", description: "Your browser blocked copying. Select the text and copy it yourself.", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            Message scripts
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            The wording for every sequence, ready to copy into GoHighLevel. Open one to see its steps.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleCopyAll} data-testid="button-copy-all-prompts">
            <Copy className="w-4 h-4 mr-1" /> Copy all
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownload} data-testid="button-download-prompts">
            <Download className="w-4 h-4 mr-1" /> Download PDF
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-sm">
              Instructions for the AI chat
            </CardTitle>
            <CopyButton text={CONVERSATION_AI_SYSTEM_PROMPT} label="Conversation AI system prompt" />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            In GoHighLevel, open the workflow, then Conversation AI, then the AI agent, and paste this as its instructions.
          </p>
        </CardHeader>
        <CardContent>
          <pre className="text-xs whitespace-pre-wrap font-sans text-foreground/80 max-h-40 overflow-y-auto leading-relaxed border border-border rounded-md p-3 bg-background" tabIndex={0} role="region" aria-label="Instructions for the AI chat" data-testid="text-conversation-ai-prompt">
            {CONVERSATION_AI_SYSTEM_PROMPT}
          </pre>
        </CardContent>
      </Card>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or wording" aria-label="Search scripts"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-prompts"
          />
        </div>
        <div className="flex gap-1 flex-wrap">
          <Button
            variant={filterCategory === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterCategory("all")}
            data-testid="button-filter-all"
          >
            All ({SEQUENCE_PROMPTS.length})
          </Button>
          {categories.map(cat => (
            <Button
              key={cat}
              variant={filterCategory === cat ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterCategory(cat)}
              data-testid={`button-filter-${cat}`}
            >
              {SEQUENCE_KINDS[cat] ?? CATEGORY_LABELS[cat] ?? "Other"} ({SEQUENCE_PROMPTS.filter(s => s.category === cat).length})
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground text-sm">No script matches. Clear the search or choose All.</div>
        ) : (
          filtered.map(seq => <SequenceCard key={seq.id} sequence={seq} />)
        )}
      </div>
    </div>
  );
}

type GhlConnectionState = "verified" | "failed" | "auth_failed" | "access_denied" | "unknown";

// Shown only when a read-only provider check FAILED. A passing or unverified check never shows token guidance.
// A check that failed for another reason than sign-in (a timeout, an outage, too many requests) is not a token problem, and
// 403 can be a missing scope or an access rule, so neither tells the administrator to replace the token.
const CONNECTION_STEPS: Partial<Record<GhlConnectionState, string>> = {
  auth_failed: "GoHighLevel did not accept the CRM's access token, or none is set. In GoHighLevel, open Settings, then Private Integrations, and check the token and what it may do. A developer then sets GHL_PRIVATE_INTEGRATION_TOKEN on the server and restarts the app.",
  access_denied: "GoHighLevel refused the request. In GoHighLevel, open Settings, then Private Integrations, and check that the integration may use this location and has the scopes it needs. Keep the token unless the check later says it is invalid.",
  failed: "GoHighLevel did not answer properly. It may be slow or have an outage. The token is not the problem, so check again later before changing anything.",
};
const GHL_SETUP_STEPS = [
  "In GoHighLevel, open Automation, then Workflows. Build only the workflows listed under Settings, System health, Readiness. The CRM runs every sequence itself, so sequence workflows are optional.",
  "Open the workflow in GoHighLevel, then its settings, and copy the workflow ID.",
  "Find the matching sequence on this page, paste the ID and press Save.",
];

function GhlSetupGuide({ connection }: { connection: GhlConnectionState }) {
  const problem = CONNECTION_STEPS[connection];
  const steps = problem ? [problem, ...GHL_SETUP_STEPS] : GHL_SETUP_STEPS;
  return (
    <TechnicalSection title="How to add a workflow ID" testId="card-ghl-setup-guide">
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {steps.map((step, i) => <li key={step} data-testid={`setup-step-${i + (problem ? 1 : 2)}`}>{step}</li>)}
      </ol>
      <p className="text-sm">
        <a href="https://app.gohighlevel.com/automation/workflows" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2" data-testid="link-setup-step-2">Open workflows in GoHighLevel</a>
      </p>
      <p className="text-sm text-muted-foreground">The CRM decides who is contacted and when. GoHighLevel delivers messages, holds the inbox and calendars, and runs only the appointment, form and proposal workflows that have an ID saved under Integrations. When one of those has no ID, that step waits and is shown as waiting; it is never reported as sent.</p>
    </TechnicalSection>
  );
}

const WORKFLOW_VIEWS = [
  { value: "id-manager", label: "Workflow IDs" }, { value: "prompts", label: "Scripts" }, { value: "blueprints", label: "Build notes" }, { value: "cadence", label: "Timelines" },
];

export default function GhlWorkflowManager() {
  const { toast } = useToast();
  const [editingIds, setEditingIds] = useState<Record<string, string>>({});
  const [savingSequences, setSavingSequences] = useState<Set<string>>(new Set());
  const [testingSequences, setTestingSequences] = useState<Set<string>>(new Set());
  const [testResults, setTestResults] = useState<Record<string, { valid: boolean; active?: boolean; warning?: string; error?: string; name?: string }>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [view, setView] = useState<"all" | "saved">("all");
  const [limit, setLimit] = useState(20);
  const [tab, setTab] = useState("id-manager");

  const mappingsRead = useQuery<WorkflowMapping[]>({
    queryKey: ["/api/ghl/workflow-mappings"],
  });
  const { data: mappings = [], isLoading } = mappingsRead;
  // Read-only provider check. Token guidance appears only when this check actually fails.
  const connectionQuery = useQuery<{ connected: boolean; error?: string }>({
    queryKey: ["/api/ghl/health-check"],
    retry: false,
    staleTime: 60_000,
  });
  const connection: GhlConnectionState = connectionQuery.isError ? "unknown"
    : connectionQuery.data
      ? (connectionQuery.data.connected ? "verified"
        : /\b401\b|unauthori[sz]ed|invalid.*(?:token|api key)|not configured/i.test(connectionQuery.data.error ?? "") ? "auth_failed"
        : /\b403\b|forbidden/i.test(connectionQuery.data.error ?? "") ? "access_denied" : "failed")
      : "unknown";

  const mappingByName = Object.fromEntries(mappings.map(m => [m.sequenceName, m]));

  const saveMutation = useMutation({
    mutationFn: async ({ sequenceName, ghlWorkflowId, category }: { sequenceName: string; ghlWorkflowId: string; category: string }) => {
      return apiRequest("PUT", `/api/ghl/workflow-mappings/${encodeURIComponent(sequenceName)}`, { ghlWorkflowId: ghlWorkflowId || null, category });
    },
    onSuccess: (_, { sequenceName, ghlWorkflowId }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/ghl/workflow-mappings"] });
      setSavingSequences(prev => { const next = new Set(prev); next.delete(sequenceName); return next; });
      setEditingIds(prev => { const next = { ...prev }; delete next[sequenceName]; return next; });
      toast({ title: ghlWorkflowId ? "Workflow ID saved" : "Workflow ID removed" });
    },
    onError: (error, { sequenceName }) => {
      setSavingSequences(prev => { const next = new Set(prev); next.delete(sequenceName); return next; });
      toast({ title: "Workflow ID was not saved", description: humanErrorMessage(error, "Try again."), variant: "destructive" });
    },
  });

  const handleSave = (sequenceName: string, category: string) => {
    const ghlWorkflowId = editingIds[sequenceName] ?? (mappingByName[sequenceName]?.ghlWorkflowId || "");
    setSavingSequences(prev => new Set(prev).add(sequenceName));
    saveMutation.mutate({ sequenceName, ghlWorkflowId, category });
  };

  const handleTest = async (sequenceName: string) => {
    const workflowId = getWorkflowId(sequenceName);
    if (!workflowId || workflowId.trim().length < 8) {
      toast({ title: "Nothing to check", description: "Enter a workflow ID first.", variant: "destructive" });
      return;
    }
    setTestingSequences(prev => new Set(prev).add(sequenceName));
    try {
      const res = await apiRequest("POST", `/api/admin/ghl-workflows/${encodeURIComponent(workflowId)}/test`, {});
      const data = await res.json();
      setTestResults(prev => ({ ...prev, [sequenceName]: data }));
      if (data.valid && data.active !== false) {
        toast({ title: "Workflow found", description: data.name ? `GoHighLevel calls it "${data.name}".` : "It is published in GoHighLevel." });
      } else if (data.valid && data.active === false) {
        toast({ title: "Workflow found, but it is not published", description: "Publish it in GoHighLevel before you rely on it.", variant: "destructive" });
      } else {
        toast({ title: "Workflow not confirmed", description: humanErrorMessage(data.error, "GoHighLevel does not know this ID. Check it and try again."), variant: "destructive" });
      }
    } catch (err) {
      const problem = errorStatus(err) === 503 ? "GoHighLevel is not connected, so the ID could not be checked." : humanErrorMessage(err, "GoHighLevel could not be reached. Try again later.");
      setTestResults(prev => ({ ...prev, [sequenceName]: { valid: false, error: problem } }));
      toast({ title: "The check did not run", description: problem });
    } finally {
      setTestingSequences(prev => { const next = new Set(prev); next.delete(sequenceName); return next; });
    }
  };

  const getWorkflowId = (sequenceName: string) => {
    if (sequenceName in editingIds) return editingIds[sequenceName];
    return mappingByName[sequenceName]?.ghlWorkflowId || "";
  };

  const isEdited = (sequenceName: string) => sequenceName in editingIds;
  const hasId = (sequenceName: string) => {
    const id = mappingByName[sequenceName]?.ghlWorkflowId;
    return !!id && id.trim() !== "";
  };

  const configuredCount = ALL_SEQUENCES.filter(s => hasId(s.name)).length;

  const filteredSequences = ALL_SEQUENCES.filter(s =>
    (view === "all" || hasId(s.name) || isEdited(s.name)) &&
    `${s.name} ${sequenceTitle(s.name)} ${SEQUENCE_KINDS[s.category] ?? ""}`.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );
  const shown = filteredSequences.slice(0, searchQuery ? undefined : limit);

  return (
    <div className="space-y-4">
      <div>
        <PageTitle className="text-xl font-semibold text-foreground">GoHighLevel workflows</PageTitle>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground" data-testid="banner-ghl-arch-statement">
          The CRM runs your sequences itself. This page keeps the matching GoHighLevel workflow IDs and scripts for reference. Nothing here starts a message, and you can leave it empty.
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <ViewSelect label="GoHighLevel workflow views" value={tab} options={WORKFLOW_VIEWS} onChange={setTab} testId="select-ghl-workflow-view" />
        <div className="hidden md:block">
          <TabsList data-testid="tabs-ghl-workflows" aria-label="GoHighLevel workflow views">
            {WORKFLOW_VIEWS.map(v => <TabsTrigger key={v.value} value={v.value} className="min-h-11" data-testid={`tab-${v.value}`}>{v.label}</TabsTrigger>)}
          </TabsList>
        </div>

        <TabsContent value="id-manager" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium" data-testid="card-ghl-workflow-summary">{mappingsRead.data ? configuredCount : "—"} of {ALL_SEQUENCES.length} sequences have a workflow ID saved</p>
            <PageReads reads={[["The saved workflow IDs", mappingsRead]]} testId="workflow-ids" />
          </div>
          <GhlSetupGuide connection={connection} />

          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Search by name or kind"
                aria-label="Search sequences"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="min-h-11 pl-9"
                data-testid="input-search-sequences"
              />
            </div>
            <Button variant="outline" className="min-h-11" aria-pressed={view === "saved"} onClick={() => setView(view === "saved" ? "all" : "saved")} data-testid="button-only-saved">{view === "saved" ? "Show all" : "Only those with an ID"}</Button>
          </div>

          {isLoading ? <p className="py-12 text-center text-muted-foreground" role="status">Loading workflow IDs…</p>
            : !mappingsRead.data ? null
            : filteredSequences.length === 0 ? <p className="rounded-lg border p-4 text-sm" role="status">{view === "saved" && !searchQuery ? "No sequence has a workflow ID saved. Choose Show all to add one." : "No sequence matches. Clear the search to see them all."}</p>
            : <>
            <ul className="divide-y rounded-lg border bg-card">
              {shown.map(seq => {
                const currentId = getWorkflowId(seq.name);
                const edited = isEdited(seq.name) && currentId.trim() !== (mappingByName[seq.name]?.ghlWorkflowId ?? "");
                const isSaving = savingSequences.has(seq.name);
                const testing = testingSequences.has(seq.name);
                const result = testResults[seq.name];
                const title = sequenceTitle(seq.name);
                const slug = seq.name.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
                return (
                  <li key={seq.name} className="grid gap-2 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] md:items-center md:gap-4" data-testid={`card-sequence-${slug}`}>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{title}</p>
                      <p className="text-xs text-muted-foreground">{SEQUENCE_KINDS[seq.category] ?? "Other"}. {edited ? "Not saved yet" : hasId(seq.name) ? "ID saved" : "No ID, not needed"}</p>
                    </div>
                    <div className="min-w-0">
                      <Input
                        placeholder="Workflow ID"
                        aria-label={`Workflow ID for ${title}`}
                        value={currentId}
                        onChange={e => { setEditingIds(prev => ({ ...prev, [seq.name]: e.target.value })); setTestResults(prev => { const next = { ...prev }; delete next[seq.name]; return next; }); }}
                        className="min-h-11"
                        data-testid={`input-workflow-id-${slug}`}
                      />
                      {result && <p className={`mt-1 text-sm ${result.valid && result.active !== false ? "" : "text-destructive"}`} data-testid={`text-test-error-${slug}`}>
                        {result.valid ? result.active === false ? "Found, but not published in GoHighLevel." : "Found in GoHighLevel." : humanErrorMessage(result.error, "GoHighLevel could not confirm this ID.")}
                      </p>}
                    </div>
                    <div className="flex gap-2">
                      <Button variant={edited ? "default" : "outline"} className="min-h-11 flex-1 md:flex-none" disabled={isSaving || !edited} onClick={() => handleSave(seq.name, seq.category)} aria-label={`Save the ID for ${title}`} data-testid={`button-save-${slug}`}>
                        {isSaving ? "Saving" : "Save"}
                      </Button>
                      <Button variant="outline" className="min-h-11 flex-1 md:flex-none" disabled={testing || currentId.trim().length < 8} onClick={() => handleTest(seq.name)} aria-label={`Check the ID for ${title} in GoHighLevel`} data-testid={`button-test-${slug}`}>
                        {testing ? "Checking" : "Check"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {shown.length < filteredSequences.length && <Button variant="outline" className="min-h-11" onClick={() => setLimit(limit + 20)} data-testid="button-more-sequences">Show {Math.min(20, filteredSequences.length - shown.length)} more of {filteredSequences.length}</Button>}
          </>}
        </TabsContent>

        <TabsContent value="prompts" className="mt-4">
          <PromptsDocument />
        </TabsContent>

        <TabsContent value="blueprints" className="mt-4">
          <CadenceBlueprints />
        </TabsContent>

        <TabsContent value="cadence" className="mt-4">
          <CadenceTimeline />
        </TabsContent>
      </Tabs>
    </div>
  );
}
