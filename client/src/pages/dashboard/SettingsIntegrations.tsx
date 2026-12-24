import {IntegrationCardEvidence} from "@/components/crm/IntegrationCardEvidence";
import {ProcessorCardMetadata} from "@/components/crm/ProcessorCardMetadata";
import {processorCardMetadata,type ProcessorCardMetadata as ProcessorMetadata} from "@shared/processor-card-metadata";
import { CommunicationSyncHealth } from "@/components/communications/CommunicationSyncHealth";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { decodeJsonResponse, isRecord } from "@/lib/decode-json-response";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { integrationsViews } from "@/lib/crm-destination-state";
import { Link } from "wouter";
import { Switch } from "@/components/ui/switch";
import { useDeveloperTools } from "@/hooks/use-developer-tools";
import { IntegrationLaneGuide } from "@/components/dashboard/IntegrationLaneGuide";
import { CheckCircle2, XCircle, Plus, Trash2, Settings, Workflow, Mail, Edit2, Save, X, Loader2, ShieldCheck, Linkedin, Info, Cpu, RefreshCw, AlertTriangle, Activity, ChevronDown, ChevronRight, ExternalLink, Copy, Tag, Clock, MessageSquare, Lock, Server, ArrowRight, ShieldX } from "lucide-react";

interface WorkflowEnvEntry {
  id: string;
  name: string;
  category: string;
  envKey: string;
  description: string;
  triggerType: string;
  value: string | null;
  isSet: boolean;
}

interface SendingIdentity {
  id: number;
  label: string;
  domain: string;
  emailAddress: string;
  mailboxType: string | null;
  isActive: boolean | null;
  warmupStatus: string | null;
  dailyLimit: number | null;
  healthScore: number | null;
  verticalAssignment: string | null;
  sentToday: number | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  sdr_outbound: "SDR Outbound",
  inbound_lead: "Inbound Lead",
  onboarding: "Onboarding",
  nurture: "Nurture",
  scheduling: "Scheduling",
  support: "Support",
};

const CATEGORY_COLORS: Record<string, string> = {
  sdr_outbound: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  inbound_lead: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
  onboarding: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  nurture: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  scheduling: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  support: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
};

const isSeedReceipt = (v: unknown): v is { created: boolean; message?: string } =>
  isRecord(v) && typeof v.created === "boolean" && (v.message === undefined || typeof v.message === "string");

/** Admin-only writes: the workflow-ID, sending-identity, seed and auto-run endpoints reject managers. */
const ADMIN_ONLY_REASON = "Only administrators can change this. Managers can view it.";

function WorkflowEnvRow({ entry, onSaved, canEdit }: { entry: WorkflowEnvEntry; onSaved: () => void; canEdit: boolean }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [inputVal, setInputVal] = useState(entry.value || "");

  const saveMutation = useMutation({
    mutationFn: async (value: string | null) => {
      await apiRequest("PUT", `/api/ghl/workflow-env-ids/${entry.envKey}`, { value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ghl/workflow-env-ids"] });
      toast({ title: "Workflow ID saved" });
      setEditing(false);
      onSaved();
    },
    onError: (err: any) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  return (
    <TableRow data-testid={`row-workflow-env-${entry.envKey}`}>
      <TableCell className="max-w-[200px]">
        <div className="font-medium text-sm">{entry.name}</div>
        <div className="text-xs text-muted-foreground font-mono mt-0.5">{entry.envKey}</div>
      </TableCell>
      <TableCell>
        <Badge className={CATEGORY_COLORS[entry.category] || "bg-gray-100 text-gray-700"}>
          {CATEGORY_LABELS[entry.category] || entry.category}
        </Badge>
      </TableCell>
      <TableCell className="text-xs text-muted-foreground max-w-[250px]">{entry.description}<IntegrationCardEvidence kind="ghl" configured={entry.isSet}/></TableCell>
      <TableCell>
        {entry.isSet
          ? <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 gap-1"><CheckCircle2 className="w-3 h-3" />Set</Badge>
          : <Badge variant="outline" className="text-muted-foreground gap-1"><XCircle className="w-3 h-3" />Missing</Badge>
        }
      </TableCell>
      <TableCell className="min-w-[260px]">
        {editing ? (
          <div className="flex gap-2 items-center">
            <Input
              className="h-7 text-xs font-mono"
              placeholder="Paste GHL Workflow ID..."
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              data-testid={`input-workflow-id-${entry.envKey}`}
            />
            <Button
              size="sm"
              className="h-7 px-2"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(inputVal || null)}
              data-testid={`button-save-workflow-${entry.envKey}`}
            >
              {saveMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setEditing(false); setInputVal(entry.value || ""); }}>
              <X className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-muted-foreground truncate max-w-[180px]">
              {entry.value ? entry.value : <span className="italic">Not set</span>}
            </span>
            {canEdit ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 ml-auto"
                aria-label={`Edit ${entry.name} workflow ID`}
                onClick={() => { setEditing(true); setInputVal(entry.value || ""); }}
                data-testid={`button-edit-workflow-${entry.envKey}`}
              >
                <Edit2 className="w-3 h-3" />
              </Button>
            ) : (
              <span className="ml-auto text-xs text-muted-foreground" data-testid={`text-readonly-workflow-${entry.envKey}`}>Read only</span>
            )}
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

function AddIdentityDialog({ onCreated }: { onCreated: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [domain, setDomain] = useState("");
  const [mailboxType, setMailboxType] = useState("google_workspace");
  const [dailyLimit, setDailyLimit] = useState("30");
  const [warmupStatus, setWarmupStatus] = useState("warming");
  const [vertical, setVertical] = useState("");

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      await apiRequest("POST", "/api/sdr/sending-identities", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Sending identity added" });
      setOpen(false);
      setLabel(""); setEmailAddress(""); setDomain(""); setMailboxType("google_workspace");
      setDailyLimit("30"); setWarmupStatus("warming"); setVertical("");
      onCreated();
    },
    onError: (err: any) => {
      toast({ title: "Failed to add identity", description: err.message, variant: "destructive" });
    },
  });

  const handleSubmit = () => {
    if (!label || !emailAddress || !domain) {
      toast({ title: "Label, email, and domain are required", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      label,
      emailAddress,
      domain,
      mailboxType,
      isActive: true,
      warmupStatus,
      warmupStartedAt: warmupStatus === "warming" ? new Date().toISOString() : null,
      dailyLimit: parseInt(dailyLimit) || 30,
      verticalAssignment: vertical || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid="button-add-identity">
          <Plus className="w-4 h-4 mr-1" />Add Identity
        </Button>
      </DialogTrigger>
      <DialogContent data-testid="dialog-add-identity">
        <DialogHeader>
          <DialogTitle>Add a sending address</DialogTitle>
          <DialogDescription>Adding an address does not start any sending.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div>
            <Label className="text-sm">Label</Label>
            <Input placeholder="e.g. Scott - Liberty Bancard" value={label} onChange={(e) => setLabel(e.target.value)} data-testid="input-identity-label" />
          </div>
          <div>
            <Label className="text-sm">Email Address</Label>
            <Input placeholder="e.g. Scott@mail.libertybancard.com" value={emailAddress} onChange={(e) => { setEmailAddress(e.target.value); if (!domain && e.target.value.includes("@")) setDomain(e.target.value.split("@")[1]); }} data-testid="input-identity-email" />
          </div>
          <div>
            <Label className="text-sm">Domain</Label>
            <Input placeholder="e.g. mail.libertybancard.com" value={domain} onChange={(e) => setDomain(e.target.value)} data-testid="input-identity-domain" />
          </div>
          <div>
            <Label className="text-sm">Mailbox Type</Label>
            <Select value={mailboxType} onValueChange={setMailboxType}>
              <SelectTrigger data-testid="select-identity-mailbox-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="google_workspace">Google Workspace</SelectItem>
                <SelectItem value="microsoft_365">Microsoft 365</SelectItem>
                <SelectItem value="smtp">SMTP</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm">Daily Limit</Label>
              <Input type="number" min="20" max="35" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} data-testid="input-identity-daily-limit" />
              <p className="text-xs text-muted-foreground mt-1">20–35 for safe deliverability</p>
            </div>
            <div>
              <Label className="text-sm">Warmup Status</Label>
              <Select value={warmupStatus} onValueChange={setWarmupStatus}>
                <SelectTrigger data-testid="select-identity-warmup-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="warming">Warming</SelectItem>
                  <SelectItem value="warm">Warm</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-sm">Vertical Assignment (optional)</Label>
            <Input placeholder="e.g. restaurant, retail" value={vertical} onChange={(e) => setVertical(e.target.value)} data-testid="input-identity-vertical" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={createMutation.isPending} onClick={handleSubmit} data-testid="button-submit-add-identity">
            {createMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Adding…</> : "Add address"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SendingIdentitiesTab() {
  const { user } = useAuth();
  // The sending-identity endpoints are administrator-only. Managers get a read-only
  // explanation and no request is made.
  if (user?.role !== "admin") {
    return (
      <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground" role="status" data-testid="text-sending-identities-readonly">
        Sending identities are managed by administrators. {ADMIN_ONLY_REASON}
      </div>
    );
  }
  return <SendingIdentitiesAdminTab />;
}

function SendingIdentitiesAdminTab() {
  const { toast } = useToast();

  const { data: identities = [], isLoading, refetch } = useQuery<SendingIdentity[]>({
    queryKey: ["/api/sdr/sending-identities"],
  });

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/seed-scott-identity", {});
      return decodeJsonResponse(res, isSeedReceipt, "Seed");
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: data.created ? "Scott's identity seeded" : "Scott's identity already exists", description: data.message });
    },
    onError: (err: any) => {
      toast({ title: "Seed failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sdr/sending-identities/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Identity removed" });
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const scottExists = identities.some(i => i.emailAddress === "Scott@mail.libertybancard.com");

  function warmupBadge(status: string | null) {
    switch (status) {
      case "warm": return <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">Warm</Badge>;
      case "warming": return <Badge className="bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300">Warming</Badge>;
      case "paused": return <Badge variant="destructive">Paused</Badge>;
      default: return <Badge variant="outline">{status || "Unknown"}</Badge>;
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            All registered sending identities used for SDR outreach. The orchestrator picks the best available warm inbox.
          </p>
        </div>
        <div className="flex gap-2">
          {!scottExists && (
            <Button
              size="sm"
              variant="outline"
              disabled={seedMutation.isPending}
              onClick={() => seedMutation.mutate()}
              data-testid="button-seed-scott"
            >
              {seedMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <ShieldCheck className="w-4 h-4 mr-1" />}
              Seed Scott's Identity
            </Button>
          )}
          <AddIdentityDialog onCreated={() => refetch()} />
        </div>
      </div>

      {scottExists && (
        <div className="flex items-center gap-2 p-3 rounded-md bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-sm text-green-800 dark:text-green-200" data-testid="banner-scott-exists">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span><strong>Scott@mail.libertybancard.com</strong> is set as the main sender. Check Sent email to see what it has actually sent.</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : identities.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Mail className="w-8 h-8 mx-auto mb-3 opacity-40" />
          <p className="text-sm">No sending identities registered yet.</p>
          <p className="text-xs mt-1">Seed Scott's identity or add one manually to get started.</p>
        </div>
      ) : (
        <div className="rounded-md border overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Identity</TableHead>
                <TableHead>Domain</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Daily Limit</TableHead>
                <TableHead>Health</TableHead>
                <TableHead>Sent Today</TableHead>
                <TableHead>Vertical</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {identities.map((identity) => (
                <TableRow key={identity.id} data-testid={`row-identity-${identity.id}`}>
                  <TableCell>
                    <div className="font-medium text-sm">{identity.label}</div><IntegrationCardEvidence kind="sending" configured/>
                    <div className="text-xs text-muted-foreground">{identity.emailAddress}</div>
                  </TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground">{identity.domain}</TableCell>
                  <TableCell>{warmupBadge(identity.warmupStatus)}</TableCell>
                  <TableCell className="text-sm">{identity.dailyLimit ?? "Unavailable"}</TableCell>
                  <TableCell>
                    <span className={`text-sm font-medium ${(identity.healthScore ?? 100) >= 80 ? "text-green-600" : (identity.healthScore ?? 100) >= 60 ? "text-yellow-600" : "text-red-600"}`}>
                      {identity.healthScore==null?"Unavailable":identity.healthScore.toFixed(0)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">{identity.sentToday ?? "Unavailable"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{identity.verticalAssignment || <span className="italic">All</span>}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                      onClick={() => deleteMutation.mutate(identity.id)}
                      disabled={deleteMutation.isPending}
                      data-testid={`button-delete-identity-${identity.id}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function GhlWorkflowSetupGuide() {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/20 border border-slate-200 dark:border-slate-700 text-left hover:bg-slate-100 dark:hover:bg-slate-900/30 transition-colors"
          data-testid="button-toggle-workflow-setup-guide"
        >
          {open ? <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" />}
          <span className="text-sm font-semibold text-foreground flex-1">
            Historical reference: the retired form-confirmation workflow in GoHighLevel
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/10 space-y-3 text-xs text-muted-foreground" data-testid="section-historical-workflow-reference">
          <p>
            <strong className="text-foreground">Historical.</strong> An earlier setup built a confirmation workflow inside GHL, triggered by a contact tag, that sent a welcome email and text.
            That is no longer how requests are confirmed, so this page no longer provides its build steps or message copy.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Submitted requests get one receipt, sent by the CRM with the reviewed wording and controlled under <Link href="/dashboard/ghl-integration?tab=settings" className="underline">GHL Integration → Settings → Request receipts</Link>.</li>
            <li>Do not publish a second confirmation workflow in GHL while request receipts are on. It would send the same person two confirmations.</li>
            <li>A GHL workflow ID saved on this page is a record of the workflow. It does not start enrollment, authorize a message or bypass the outbound pause, approvals or consent checks.</li>
            <li>Customer-facing wording, response times and savings claims come from the reviewed message wording and the approved claims process, not from this page.</li>
          </ul>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// Architecture classification for GHL workflow slots
const REQUIRED_CATEGORIES = new Set(["inbound_lead"]);
const OPTIONAL_CATEGORIES = new Set(["scheduling", "support"]);
// sdr_outbound, onboarding, nurture, and anything else → Replit-owned

function getArchRole(category: string): "required" | "optional" | "replit_owned" {
  if (REQUIRED_CATEGORIES.has(category)) return "required";
  if (OPTIONAL_CATEGORIES.has(category)) return "optional";
  return "replit_owned";
}

function GhlWorkflowEnvTab() {
  const { user } = useAuth();
  const isAdminUser = user?.role === "admin";
  const { data: registry = [], isLoading, refetch } = useQuery<WorkflowEnvEntry[]>({
    queryKey: ["/api/ghl/workflow-env-ids"],
  });

  const [optionalOpen, setOptionalOpen] = useState(false);
  const [replitOwnedOpen, setReplitOwnedOpen] = useState(false);

  const requiredEntries = registry.filter(e => getArchRole(e.category) === "required");
  const optionalEntries = registry.filter(e => getArchRole(e.category) === "optional");
  const replitOwnedEntries = registry.filter(e => getArchRole(e.category) === "replit_owned");

  const requiredConfigured = requiredEntries.filter(e => e.isSet).length;
  const optionalConfigured = optionalEntries.filter(e => e.isSet).length;

  return (
    <div className="space-y-5">

      {/* Architecture Summary Card */}
      <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-900/10 p-4 space-y-3" data-testid="card-ghl-architecture-summary">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">
            The CRM decides who is contacted and when. GHL delivers messages and reports back.
          </p>
        </div>
        <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed">
          The CRM controls all sequence timing, enrollment, suppression, sender-policy gating, and attribution.
          GHL is used only for email/SMS delivery, the conversation inbox, contact sync, and inbound webhook events.
          Outbound sequence logic is <strong>never</strong> delegated to GHL native workflows.
        </p>
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-blue-700 dark:text-blue-300 font-medium">
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">CRM records</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">CRM sequences</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">CRM send checks</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">GHL Transport</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">GHL Reply/Bounce Webhook</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
          <span className="bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 rounded">CRM history</span>
        </div>
      </div>

      {/* Operator Readiness Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-testid="panel-operator-readiness">
        {/* Required */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/10 p-3 space-y-1">
          <div className="flex items-center gap-1.5">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <p className="text-xs font-semibold text-foreground">Inbound handoff slots</p>
          </div>
          <p className="text-xs text-muted-foreground">Handoff slots for incoming requests. Saving an ID here does not turn anything on: confirmation emails, website follow-up and the outreach pause have their own controls. While a slot is empty, that handoff waits and nothing is sent.</p>
          <p className="text-xs font-medium">{requiredConfigured} of {requiredEntries.length} IDs saved</p>
        </div>
        {/* Optional */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/10 p-3 space-y-1">
          <div className="flex items-center gap-1.5">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <p className="text-xs font-semibold text-foreground">Optional Handoffs</p>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">Scheduling and support workflows that the CRM can optionally hand off to GHL. A saved ID does not enable messaging.</p>
          <p className="text-xs font-medium text-foreground">{optionalConfigured}/{optionalEntries.length} configured</p>
        </div>
        {/* Replit-Owned */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/10 p-3 space-y-1">
          <div className="flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <p className="text-xs font-semibold text-foreground">Run by the CRM</p>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">All outbound sequences. The CRM handles enrollment, timing and suppression. GHL is not involved.</p>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{replitOwnedEntries.length} slots intentionally unused</p>
        </div>
      </div>

      <IntegrationLaneGuide />
      <GhlWorkflowSetupGuide />

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-4">

          {/* Required Handoffs */}
          {requiredEntries.length > 0 && (
            <div data-testid="section-required-handoffs">
              <div className="flex items-center gap-2 mb-2">
                <Info className="w-4 h-4 text-slate-500" />
                <span className="text-sm font-semibold text-foreground">Inbound handoff slots</span>
                <span className="text-xs text-muted-foreground">{requiredConfigured} of {requiredEntries.length} IDs saved</span>
              </div>
              <div className="rounded-md border overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Workflow</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead className="hidden md:table-cell">Description</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>GHL Workflow ID</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {requiredEntries.map((entry) => (
                      <WorkflowEnvRow key={entry.envKey} entry={entry} canEdit={isAdminUser} onSaved={() => refetch()} />
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* Optional Handoffs — collapsible */}
          {optionalEntries.length > 0 && (
            <Collapsible open={optionalOpen} onOpenChange={setOptionalOpen} data-testid="section-optional-handoffs">
              <CollapsibleTrigger asChild>
                <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/20 text-left hover:bg-slate-100 dark:hover:bg-slate-800/30 transition-colors">
                  {optionalOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                  <Info className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="text-sm font-medium flex-1">Optional — Scheduling &amp; Support Handoffs</span>
                  <span className="text-xs text-slate-600 dark:text-slate-300">{optionalConfigured}/{optionalEntries.length} configured</span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-2 rounded-md border overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Workflow</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="hidden md:table-cell">Description</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>GHL Workflow ID</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {optionalEntries.map((entry) => (
                        <WorkflowEnvRow key={entry.envKey} entry={entry} canEdit={isAdminUser} onSaved={() => refetch()} />
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

          {/* Replit-Owned Slots — collapsed, read-only */}
          {replitOwnedEntries.length > 0 && (
            <Collapsible open={replitOwnedOpen} onOpenChange={setReplitOwnedOpen} data-testid="section-replit-owned-slots">
              <CollapsibleTrigger asChild>
                <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/10 text-left hover:bg-slate-100 dark:hover:bg-slate-800/20 transition-colors">
                  {replitOwnedOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                  <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-sm font-medium text-muted-foreground flex-1">
                    Not used by GHL: sequences run by the CRM ({replitOwnedEntries.length})
                  </span>
                  <span className="text-xs text-muted-foreground italic">The CRM schedules these</span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-2 p-3 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/30 dark:bg-slate-900/5">
                  <p className="text-xs text-muted-foreground mb-3 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    These slots are shown for reference only. The CRM handles enrollment, timing and suppression for these, so no GHL workflow ID is needed.
                  </p>
                  <div className="space-y-1.5">
                    {replitOwnedEntries.map((entry) => (
                      <div key={entry.envKey} className="flex items-center gap-3 px-3 py-2 rounded-md bg-slate-100/60 dark:bg-slate-800/20 opacity-60" data-testid={`row-replit-owned-${entry.envKey}`}>
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-medium text-foreground">{entry.name}</span>
                          <span className="text-xs text-muted-foreground font-mono ml-2">{entry.envKey}</span>
                        </div>
                        <Badge variant="outline" className="text-xs text-muted-foreground border-slate-300 dark:border-slate-600 shrink-0">
                          Not used. The CRM controls this
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

        </div>
      )}
    </div>
  );
}

type ProcessorHealthState =
  | "disabled"
  | "missing_contract"
  | "missing_credentials"
  | "configured_unverified"
  | "sandbox_verified"
  | "production_authorized"
  | "expired_or_drifted"
  | "held";

interface AdapterStatus {
  id?:string;metadata?:ProcessorMetadata;
  name: string;
  enabled: boolean;
  configured: boolean;
  healthState?: ProcessorHealthState;
  connectionEnvironment?: "sandbox" | "production" | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  callCount: number;
  errorCount: number;
  errorRate: number;
}

function ProcessorHealthStateBadge({ state, connectionEnvironment }: { state?: ProcessorHealthState; connectionEnvironment?: "sandbox" | "production" | null }) {
  if (!state) return null;
  const configs: Record<ProcessorHealthState, { label: string; className: string }> = {
    disabled:              { label: "Disabled",             className: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400" },
    missing_contract:      { label: "Missing Contract",     className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
    missing_credentials:   { label: "No Credentials",      className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
    configured_unverified: { label: "Unverified",          className: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" },
    sandbox_verified:      { label: "Sandbox Verified",    className: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
    production_authorized: { label: "Production Ready",    className: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
    expired_or_drifted:    { label: "Expired / Drifted",   className: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300" },
    held:                  { label: "Held",                className: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300" },
  };
  const cfg = connectionEnvironment === "production" && (state === "sandbox_verified" || state === "production_authorized")
    ? { label: "Production Connected", className: configs.production_authorized.className }
    : configs[state] ?? configs.configured_unverified;
  return <Badge className={`text-xs ${cfg.className}`}>{cfg.label}</Badge>;
}

interface ProcessorAdaptersResponse {
  adapters: AdapterStatus[];
}

function ProcessorAdaptersTab() {
  const { toast } = useToast();

  const { data, isLoading, isError, refetch } = useQuery<ProcessorAdaptersResponse>({
    queryKey: ["/api/admin/processor-adapters"],
  });

  const pingMutation = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/admin/processor-adapters/ping", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/processor-adapters"] });
      toast({ title: "Ping complete", description: "Adapter connectivity check finished." });
      refetch();
    },
    onError: (err: any) => {
      toast({ title: "Ping failed", description: err.message, variant: "destructive" });
    },
  });

  const adapters = data?.adapters ?? [];

  function formatTimeAgo(dateStr: string | null): string {
    if (!dateStr) return "Not observed in this process";
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }

  return (
    <div className="space-y-4" data-testid="section-processor-adapters">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground flex-1">
          Registered processor configuration and calls observed by this server process. Enabled, configured and successfully connected are separate states.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={pingMutation.isPending}
          onClick={() => pingMutation.mutate()}
          data-testid="button-ping-adapters"
        >
          {pingMutation.isPending
            ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            : <RefreshCw className="w-4 h-4 mr-1.5" />
          }
          Ping All
        </Button>
      </div>

      {isError ? <p role="alert">Processor status unavailable. <Button variant="outline" onClick={()=>refetch()}>Retry status</Button></p> : isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="rounded-md border overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Adapter</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Readiness State</TableHead>
                <TableHead>Last Success</TableHead>
                <TableHead>Last Error</TableHead>
                <TableHead>Calls</TableHead>
                <TableHead>Error Rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adapters.map((adapter) => (
                <TableRow key={adapter.name} data-testid={`row-adapter-${adapter.name.replace(/\s+/g, "-").toLowerCase()}`}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium text-sm">{adapter.name}</span>
                    </div><ProcessorCardMetadata metadata={adapter.metadata??processorCardMetadata(adapter.id??"")} lastSuccess={adapter.lastSuccessAt} lastError={adapter.lastErrorAt}/>
                  </TableCell>
                  <TableCell>
                    {adapter.enabled
                      ? <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 gap-1"><Activity className="w-3 h-3" />Enabled</Badge>
                      : <Badge variant="outline" className="text-muted-foreground gap-1"><XCircle className="w-3 h-3" />Disabled</Badge>
                    }
                  </TableCell>
                  <TableCell>
                    {adapter.healthState ? (
                      <ProcessorHealthStateBadge state={adapter.healthState} connectionEnvironment={adapter.connectionEnvironment} />
                    ) : adapter.configured ? (
                      <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 gap-1"><CheckCircle2 className="w-3 h-3" />Configured</Badge>
                    ) : (
                      <Badge variant="outline" className="text-amber-600 border-amber-300 gap-1"><AlertTriangle className="w-3 h-3" />Not set</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatTimeAgo(adapter.lastSuccessAt)}</TableCell>
                  <TableCell>
                    {adapter.lastError ? (
                      <span className="text-xs text-red-600 dark:text-red-400 truncate max-w-[200px] block" title={adapter.lastError}>
                        {adapter.lastError.slice(0, 60)}{adapter.lastError.length > 60 ? "…" : ""}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">None</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{adapter.callCount}</TableCell>
                  <TableCell>
                    <span className={`text-sm font-medium ${adapter.errorRate === 0 ? "text-green-600" : adapter.errorRate < 10 ? "text-yellow-600" : "text-red-600"}`}>
                      {adapter.callCount>0?`${adapter.errorRate}%`:"No calls observed"}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="rounded-md border p-4 space-y-3 bg-card">
        <h3 className="text-sm font-semibold flex items-center gap-2"><Cpu className="w-4 h-4" />Adding a New Processor</h3>
        <ol className="space-y-1.5 text-sm text-muted-foreground list-decimal list-inside">
          <li>Create <code className="font-mono bg-muted px-1 rounded text-xs">server/services/processors/yourprocessor.adapter.ts</code> implementing <code className="font-mono bg-muted px-1 rounded text-xs">IProcessorAdapter</code>.</li>
          <li>Register the adapter in <code className="font-mono bg-muted px-1 rounded text-xs">server/services/processors/registry.ts</code> with its env var flag.</li>
          <li>Set <code className="font-mono bg-muted px-1 rounded text-xs">ENABLED_PROCESSORS=nmi,yourprocessor</code> in your environment secrets.</li>
          <li>The boarding flow picks up the adapter automatically via <code className="font-mono bg-muted px-1 rounded text-xs">getDefaultProcessor()</code> — no further changes needed.</li>
        </ol>
      </div>
    </div>
  );
}

function ProxycurlTab() {
  const { data: status, isLoading, isError, refetch, dataUpdatedAt } = useQuery<{ configured: boolean }>({
    queryKey: ["/api/proxycurl/status"],
  });

  const configured = status?.configured ?? false;

  return (
    <div className="space-y-4" data-testid="section-proxycurl"><IntegrationCardEvidence kind="proxycurl" configured={status?.configured} observedAt={dataUpdatedAt?new Date(dataUpdatedAt).toISOString():null}/>{isError&&<p role="alert">Configuration unavailable. <Button onClick={()=>void refetch()}>Retry</Button></p>}
      <p className="text-sm text-muted-foreground">
        Proxycurl powers LinkedIn profile enrichment. When configured, the "Enrich from LinkedIn" button
        on contact records will fetch name, title, company, location, and more directly from LinkedIn profiles.
      </p>

      <div className={`flex items-start gap-3 p-4 rounded-lg border ${configured ? "bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800" : "bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800"}`} data-testid="banner-proxycurl-status">
        {configured ? (
          <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        )}
        <div className="space-y-1">
          {isLoading||isError ? (
            <p className="text-sm text-muted-foreground">{isError?"Configuration could not be read":"Checking configuration…"}</p>
          ) : configured ? (
            <>
              <p className="text-sm font-medium text-green-800 dark:text-green-200">Proxycurl API key is configured</p>
              <p className="text-xs text-green-700 dark:text-green-300">Credential presence is recorded; provider connectivity is unverified. Open an intended contact with a LinkedIn URL and click "Enrich from LinkedIn".</p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-200">Proxycurl API key is not set</p>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Set the <code className="font-mono bg-amber-100 dark:bg-amber-900/40 px-1 rounded">PROXYCURL_API_KEY</code> environment variable to enable LinkedIn enrichment.
                Get your API key at{" "}
                <a href="https://nubela.co/proxycurl" target="_blank" rel="noopener noreferrer" className="underline font-medium">nubela.co/proxycurl</a>.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="rounded-md border p-4 space-y-3 bg-card">
        <h3 className="text-sm font-semibold">Setup Instructions</h3>
        <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
          <li>Sign up at <a href="https://nubela.co/proxycurl" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">nubela.co/proxycurl</a> and obtain an API key.</li>
          <li>In your Replit project, open the Secrets panel and add a new secret named <code className="font-mono bg-muted px-1 rounded text-xs">PROXYCURL_API_KEY</code> with your key as the value.</li>
          <li>Restart the application for the change to take effect.</li>
          <li>Open any contact record that has a LinkedIn URL and click <strong>Enrich from LinkedIn</strong>.</li>
        </ol>
      </div>
    </div>
  );
}

function ZeroBounceSafetyTab() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canToggleAutoRun = user?.role === "admin";
  const { data: usage, isLoading } = useQuery<{ usedToday: number }>({
    queryKey: ["/api/admin/settings/zerobounce-usage"],
  });
  const safetyQuery = useQuery<{
    enabled: boolean;
    circuitState: string;
    autoRunEnabled: boolean | null;
    autoRunState?: "disabled" | "scheduled" | "schedule_unresolved" | "unavailable";
    autoRunSchedule?: string;
    nextAutomaticRunAt: string | null;
    authorizedPurposes: string[];
    authorizedCallers: string[];
  }>({ queryKey: ["/api/admin/settings/zerobounce-safety"] });

  const autoRunMutation = useMutation({
    mutationFn: (enabled: boolean) => apiRequest("PUT", "/api/admin/settings/zerobounce-auto-run", { enabled }),
    onSuccess: () => {
      toast({ title: "ZeroBounce automatic lane updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings/zerobounce-safety"] });
    },
    onError: (err: any) => toast({ title: "Update failed", description: err.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-6">
      {/* MI-09 safety controls are independent from the legacy/manual batch lane. */}
      <div className="rounded-md border border-violet-200 dark:border-violet-800 p-4 bg-violet-50/50 dark:bg-violet-900/10 space-y-3" data-testid="panel-zerobounce-safety">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">ZeroBounce safety controls</h3>
            <p className="text-xs text-muted-foreground">Automatic validation is off by default and does not turn on bulk validation.</p>
          </div>
          <Badge variant={safetyQuery.data?.enabled && safetyQuery.data?.circuitState === "closed" ? "default" : "destructive"}>
            {safetyQuery.data?.enabled ? "enabled" : "disabled"} · {safetyQuery.data?.circuitState ?? "unavailable"}
          </Badge>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div className="rounded border p-2"><div className="text-muted-foreground">Validations today</div><div className="font-mono">{isLoading ? "…" : (usage?.usedToday ?? 0).toLocaleString()}</div></div>
          <div className="rounded border p-2"><div className="text-muted-foreground">Automatic validation</div><div className="font-mono">{safetyQuery.data?.autoRunEnabled === true ? "ON" : safetyQuery.data?.autoRunEnabled === false ? "OFF" : "Unavailable"}</div></div>
          <div className="rounded border p-2"><div className="text-muted-foreground">Next scheduled</div><div className="font-mono">{safetyQuery.data?.nextAutomaticRunAt ? new Date(safetyQuery.data.nextAutomaticRunAt).toLocaleString() : safetyQuery.data?.autoRunState === "disabled" ? "Not scheduled (auto-run off)" : safetyQuery.data?.autoRunState === "schedule_unresolved" ? `Custom schedule ${safetyQuery.data.autoRunSchedule ?? ""}` : "Unavailable"}</div></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={safetyQuery.data?.autoRunEnabled ? "destructive" : "default"}
            disabled={autoRunMutation.isPending || !safetyQuery.data || !canToggleAutoRun}
            onClick={() => autoRunMutation.mutate(!safetyQuery.data?.autoRunEnabled)}
            data-testid="button-toggle-zerobounce-auto-run"
          >
            {safetyQuery.data?.autoRunEnabled ? "Turn off automatic validation" : "Turn on automatic validation"}
          </Button>
          {!canToggleAutoRun && <span className="self-center text-xs text-muted-foreground">{ADMIN_ONLY_REASON}</span>}
        </div>
        <div className="text-xs text-muted-foreground">
          Purposes: {(safetyQuery.data?.authorizedPurposes ?? []).join(", ") || "none"} · Callers: {(safetyQuery.data?.authorizedCallers ?? []).join(", ") || "none"}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Daily validation count is reported for visibility; the application does not impose a local credit ceiling.</p>
    </div>
  );
}

/** Per browser and off by default. It only changes the menu: every page still checks its own role. */
function DeveloperToolsSetting() {
  const [on, setOn] = useDeveloperTools();
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4" aria-label="Developer tools">
      <div className="min-w-0">
        <Label htmlFor="developer-tools" className="font-semibold">Developer tools</Label>
        <p className="mt-1 text-sm text-muted-foreground">Adds the older page links and the release pages to the menu, on this browser only.</p>
      </div>
      <Switch id="developer-tools" checked={on} onCheckedChange={setOn} data-testid="switch-developer-tools" />
    </section>
  );
}

export default function SettingsIntegrations() {
  const {user}=useAuth();
  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  // Mounted standalone (/dashboard/settings/integrations) or inside Administration (admin-hub?tab=integrations).
  const selectorPath = pathname.startsWith("/dashboard/settings/integrations") ? "/dashboard/settings/integrations" : "/dashboard/admin-hub";
  const view = useC4RetainedSelection(selectorPath, "integrationsView", integrationsViews, "ghl-workflows");
  return (
    <div className="space-y-4" data-testid="page-settings-integrations">
      <div>
        <h2 className="text-lg font-semibold">Integrations</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          The outside services this CRM is connected to, and the addresses it sends from.
        </p>
      </div>

      {user?.role==="admin"&&<details className="rounded-lg border bg-card p-4" id="communication-health">
        <summary className="cursor-pointer font-semibold py-2">Communication sync health and recovery</summary>
        <CommunicationSyncHealth/>
      </details>}
      {view.issues.length > 0 && (
        <p role="status" className="mb-2 text-sm text-muted-foreground" data-testid="text-integrations-selection-issue">{view.issues[0].reason}</p>
      )}
      <Tabs value={view.value} onValueChange={(v) => view.setValue(v as typeof integrationsViews[number])} data-testid="tabs-integrations">
        <TabsList>
          <TabsTrigger value="ghl-workflows" data-testid="tab-ghl-workflows">
            <Workflow className="w-4 h-4 mr-1.5" />GHL Workflow IDs
          </TabsTrigger>
          <TabsTrigger value="sending-identities" data-testid="tab-sending-identities">
            <Mail className="w-4 h-4 mr-1.5" />Sending Identities
          </TabsTrigger>
          <TabsTrigger value="processor-adapters" data-testid="tab-processor-adapters">
            <Cpu className="w-4 h-4 mr-1.5" />Processor Adapters
          </TabsTrigger>
          <TabsTrigger value="linkedin" data-testid="tab-linkedin-enrichment">
            <Linkedin className="w-4 h-4 mr-1.5" />LinkedIn Enrichment
          </TabsTrigger>
          <TabsTrigger value="zerobounce" data-testid="tab-zerobounce">
            <ShieldX className="w-4 h-4 mr-1.5" />ZeroBounce
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ghl-workflows" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Workflow className="w-4 h-4" />
                GHL Transport &amp; Webhook Handoffs
              </CardTitle>
              <CardDescription>
                The CRM controls all sequence timing, routing, enrollment, suppression, sender policy, and attribution.
                GHL is used as the transport layer (email/SMS delivery), conversation inbox, contact sync, and inbound webhook events only.
                Only the inbound and scheduling/support handoff slots below are used — outbound sequence slots are intentionally unused. Saving an ID never turns a lane on.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IntegrationCardEvidence kind="ghl"/><GhlWorkflowEnvTab />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sending-identities" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sending Identities</CardTitle>
              <CardDescription>
                Email inboxes used for SDR outreach. The orchestrator automatically selects the healthiest warm inbox.
                Scott@mail.libertybancard.com is the primary sending identity.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IntegrationCardEvidence kind="sending"/><SendingIdentitiesTab />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="processor-adapters" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Cpu className="w-4 h-4" />
                Processor Adapters
              </CardTitle>
              <CardDescription>
                Universal processor abstraction layer. Each adapter implements the same interface so new processors can be added without changing the boarding flow.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProcessorAdaptersTab />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="linkedin" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Linkedin className="w-4 h-4 text-blue-600" />
                LinkedIn Enrichment (Proxycurl)
              </CardTitle>
              <CardDescription>
                Automatically enrich contact records with LinkedIn profile data including job title, company, and location.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProxycurlTab />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="zerobounce" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldX className="w-4 h-4 text-violet-600" />
                ZeroBounce
              </CardTitle>
              <CardDescription>
                Review provider safety controls and validation usage.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IntegrationCardEvidence kind="zerobounce"/><ZeroBounceSafetyTab />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {(user?.role === "admin" || user?.role === "manager") && <DeveloperToolsSetting />}
    </div>
  );
}
