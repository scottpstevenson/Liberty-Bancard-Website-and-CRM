import { workflowDisplayName } from "@/lib/automation-labels";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { PageTitle } from "@/components/ui/page-header";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { ReadProblem } from "@/components/crm/ReadAge";
import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  CheckCircle2,
  XCircle,
  Mail,
  Workflow,
  Send,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Server,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { SendingIdentity } from "@shared/schema";

interface SmtpStatus {
  configured: boolean;
  hasHost: boolean;
  hasUser: boolean;
  hasPass: boolean;
  host: string | null;
  port: number;
  user: string | null;
  from: string | null;
}

interface GhlWorkflowEntry {
  id: string;
  name: string;
  category: string;
  envKey: string;
  description: string;
  value: string | null;
  isSet: boolean;
}

interface GhlStatusResponse {
  workflows: GhlWorkflowEntry[];
  total: number;
  configuredCount: number;
}

const IDENTITY_DEFAULTS: Partial<SendingIdentity> = {
  label: "",
  domain: "",
  emailAddress: "",
  mailboxType: "google_workspace",
  isActive: true,
  warmupStatus: "warming",
  dailyLimit: 30,
};

function StatusDot({ ok }: { ok: boolean }) {
  return ok ? (
    <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden />
  ) : (
    <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
  );
}

export default function EmailHealth() {
  const { toast } = useToast();
  const [testResult, setTestResult] = useState<{ success: boolean; messageId?: string; error?: string } | null>(null);
  const [identityDialog, setIdentityDialog] = useState<{ open: boolean; mode: "add" | "edit"; identity?: SendingIdentity }>({
    open: false,
    mode: "add",
  });
  const [discarding, setDiscarding] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<SendingIdentity | null>(null);
  const [form, setForm] = useState<Partial<SendingIdentity>>({ ...IDENTITY_DEFAULTS });

  const { data: smtpStatus, isLoading: smtpLoading, error: smtpError, refetch: refetchSmtp } = useQuery<SmtpStatus>({
    queryKey: ["/api/admin/email-health/smtp-status"],
    refetchInterval: 60_000,
  });

  const { data: ghlStatus, isLoading: ghlLoading, error: ghlError, refetch: refetchGhl } = useQuery<GhlStatusResponse>({
    queryKey: ["/api/admin/email-health/ghl-status"],
    refetchInterval: 60_000,
  });

  const { data: identities = [], isLoading: identitiesLoading, isError: identitiesFailed, error: identitiesError, refetch: refetchIdentities } = useQuery<SendingIdentity[]>({
    queryKey: ["/api/admin/sending-identities"],
    refetchInterval: 60_000,
  });

  const testSmtpMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/email-health/test-smtp");
      return res.json() as Promise<{ success: boolean; messageId?: string; error?: string }>;
    },
    onSuccess: (data) => {
      setTestResult(data);
      if (data.success) {
        toast({ title: "Test email sent", description: "Check your own inbox." });
      } else {
        toast({ title: "Test email not sent", description: "See the reason on this page.", variant: "destructive" });
      }
    },
    onError: (err: any) => {
      toast({ title: "Test email not sent", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const createIdentityMutation = useMutation({
    mutationFn: async (data: Partial<SendingIdentity>) => {
      const res = await apiRequest("POST", "/api/admin/sending-identities", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/sending-identities"] });
      setIdentityDialog({ open: false, mode: "add" });
      setForm({ ...IDENTITY_DEFAULTS });
      toast({ title: "Inbox added" });
    },
    onError: (err: any) => toast({ title: "Not saved", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const updateIdentityMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<SendingIdentity> }) => {
      const res = await apiRequest("PATCH", `/api/admin/sending-identities/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/sending-identities"] });
      setIdentityDialog({ open: false, mode: "edit" });
      setForm({ ...IDENTITY_DEFAULTS });
      toast({ title: "Inbox saved" });
    },
    onError: (err: any) => toast({ title: "Not saved", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const deleteIdentityMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/admin/sending-identities/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/sending-identities"] });
      setDeleteConfirm(null);
      toast({ title: "Inbox deleted" });
    },
    onError: (err: any) => toast({ title: "Not saved", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      const res = await apiRequest("PATCH", `/api/admin/sending-identities/${id}`, { isActive });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/sending-identities"] });
    },
    onError: (err: any) => toast({ title: "Not saved", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const formDirty = JSON.stringify(form) !== JSON.stringify(identityDialog.identity ?? IDENTITY_DEFAULTS);
  const requestCloseIdentity = () => { if (formDirty) setDiscarding(true); else setIdentityDialog(d => ({ ...d, open: false })); };

  const openAdd = () => {
    setForm({ ...IDENTITY_DEFAULTS });
    setIdentityDialog({ open: true, mode: "add" });
  };

  const openEdit = (identity: SendingIdentity) => {
    setForm({ ...identity });
    setIdentityDialog({ open: true, mode: "edit", identity });
  };

  const EDITABLE_FIELDS = [
    "label", "domain", "emailAddress", "mailboxType", "provider",
    "ghlLocationId", "isActive", "warmupStatus", "dailyLimit",
    "verticalAssignment",
  ] as const;

  const limitOk = Number.isInteger(form.dailyLimit) && form.dailyLimit! >= 1 && form.dailyLimit! <= 35;

  const handleSave = () => {
    const editableData = EDITABLE_FIELDS.reduce<Record<string, unknown>>((acc, key) => {
      if (form[key as keyof typeof form] !== undefined) {
        acc[key] = form[key as keyof typeof form];
      }
      return acc;
    }, {});

    if (identityDialog.mode === "add") {
      createIdentityMutation.mutate(editableData as Partial<SendingIdentity>);
    } else if (identityDialog.identity) {
      updateIdentityMutation.mutate({ id: identityDialog.identity.id, data: editableData as Partial<SendingIdentity> });
    }
  };

  const warmupBadge = (status: string | null) => {
    if (status === "warm") return <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100 border-0">Ready</Badge>;
    if (status === "warming") return <Badge className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100 border-0">Warming up</Badge>;
    if (status === "paused") return <Badge variant="secondary" className="text-xs">Paused</Badge>;
    return <Badge variant="outline" className="text-xs">{plainLabel(status)}</Badge>;
  };

  const healthColor = (score: number | null) => {
    if (score == null) return "text-muted-foreground";
    if (score >= 80) return "text-green-700 dark:text-green-400";
    if (score >= 50) return "text-amber-700 dark:text-amber-300";
    return "text-destructive";
  };

  return (
    <div className="space-y-6" data-testid="email-health-page">
      <div>
        <div className="flex items-center gap-3">
          <Mail className="w-5 h-5 text-muted-foreground" />
          <PageTitle className="text-xl font-semibold" data-testid="text-email-health-title">Email setup</PageTitle>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Whether the CRM is able to send email, and which inboxes it sends from.
        </p>
      </div>

      {/* SMTP Card */}
      <Card data-testid="card-smtp-status">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Server className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Mail server</CardTitle>
            {smtpStatus && (
              smtpStatus.configured
                ? <Badge className="ml-2 bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100 border-0 text-xs">Set up</Badge>
                : <Badge variant="outline" className="ml-2 text-xs">Not set up</Badge>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            onClick={() => testSmtpMutation.mutate()}
            disabled={testSmtpMutation.isPending || !smtpStatus?.configured}
            aria-describedby="smtp-reason"
            data-testid="button-test-smtp"
          >
            {testSmtpMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
            Send me a test email
          </Button>
        </CardHeader>
        <CardContent>
          {smtpLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4" data-testid="smtp-loading">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : smtpStatus ? (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground" id="smtp-reason">
                {smtpStatus.configured
                  ? "The mail server is set up. A test goes only to your own address."
                  : "The mail server is not set up, so nothing can be sent through it. An administrator adds its address, user name and password in the server settings."}
              </p>
              {smtpStatus.from && <p>Emails come from <strong>{smtpStatus.from}</strong></p>}
              <TechnicalDetails testId="details-smtp" label="Technical details" text={[
                `SMTP_HOST: ${smtpStatus.hasHost ? smtpStatus.host ?? "set" : "missing"}`,
                `SMTP_USER: ${smtpStatus.hasUser ? smtpStatus.user ?? "set" : "missing"}`,
                `SMTP_PASS: ${smtpStatus.hasPass ? "set" : "missing"}`,
                `Port: ${smtpStatus.port}`,
              ].join("\n")} />
            </div>
          ) : (
            <ReadProblem error={smtpError} subject="The mail server status" onRetry={() => void refetchSmtp()} testId="smtp-problem" />
          )}

          {testResult && (
            <Alert
              variant={testResult.success ? "default" : "destructive"}
              className="mt-4"
              data-testid="alert-smtp-test-result"
            >
              {testResult.success
                ? <CheckCircle2 className="h-4 w-4" />
                : <AlertTriangle className="h-4 w-4" />}
              <AlertDescription>
                {testResult.success
                  ? "Test email sent. Check your own inbox."
                  : "Test email not sent. Check the mail server address, user name and password."}
              </AlertDescription>
              <TechnicalDetails testId="details-smtp-test" label="Technical details" text={testResult.success ? testResult.messageId : testResult.error} />
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* GHL Workflows Card */}
      <Card data-testid="card-ghl-workflow-status">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <Workflow className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Messages sent by GoHighLevel</CardTitle>
            {ghlStatus && (
              <Badge variant="outline" className="ml-2 text-xs" data-testid="badge-ghl-configured-count">
                {ghlStatus.configuredCount} of {ghlStatus.total} connected
              </Badge>
            )}
          </div>
          <Link href="/dashboard/ghl-workflows">
            <Button size="sm" variant="outline" className="gap-2" data-testid="button-ghl-workflows-link">
              <ExternalLink className="w-3 h-3" />
              Connect messages
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {ghlLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4" data-testid="ghl-loading">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : ghlStatus ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {ghlStatus.configuredCount === 0
                  ? "None are connected, so GoHighLevel sends none of these messages."
                  : `${ghlStatus.configuredCount} of ${ghlStatus.total} are connected. The rest send nothing.`}
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium" data-testid="summary-ghl-workflows">Show all {ghlStatus.total}</summary>
                <ul className="divide-y" data-testid="table-ghl-workflows">
                  {ghlStatus.workflows.map((wf) => (
                    <li key={wf.id} className="flex items-center justify-between gap-3 py-2 text-sm" data-testid={`row-ghl-workflow-${wf.id}`}>
                      <span className="min-w-0">
                        <span className="block font-medium">{workflowDisplayName(wf.name)}</span>
                        <span className="block text-xs text-muted-foreground">{plainLabel(wf.category)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs"><StatusDot ok={wf.isSet} />{wf.isSet ? "Connected" : "Not connected"}</span>
                    </li>
                  ))}
                </ul>
              </details>
              <TechnicalDetails testId="details-ghl-workflows" label="Technical details" text={ghlStatus.workflows.map((wf) => `${wf.envKey}: ${wf.isSet ? "set" : "missing"}`).join("\n")} />
            </div>
          ) : (
            <ReadProblem error={ghlError} subject="The GoHighLevel messages" onRetry={() => void refetchGhl()} testId="ghl-problem" />
          )}
        </CardContent>
      </Card>

      {/* Sending Identities Card */}
      <Card data-testid="card-sending-identities">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Inboxes we send from</CardTitle>
            <Badge variant="outline" className="ml-2 text-xs">{identitiesFailed ? "—" : identities.length}</Badge>
          </div>
          <Button size="sm" className="gap-2" onClick={openAdd} data-testid="button-add-identity">
            <Plus className="w-3 h-3" />
            Add inbox
          </Button>
        </CardHeader>
        <CardContent>
          {identitiesLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4" data-testid="identities-loading">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : identitiesFailed ? (
            <ReadProblem error={identitiesError} subject="The inboxes" onRetry={() => void refetchIdentities()} testId="identities-problem" />
          ) : identities.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8" data-testid="text-no-identities">
              No inboxes yet. Add the address you want to send outreach from.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="table-sending-identities">
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Website</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Daily limit</TableHead>
                    <TableHead className="text-right">Sent today</TableHead>
                    <TableHead className="text-right">Health</TableHead>
                    <TableHead className="text-center">In use</TableHead>
                    <TableHead className="w-20"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {identities.map((identity) => (
                    <TableRow key={identity.id} data-testid={`row-identity-${identity.id}`}>
                      <TableCell className="text-sm font-medium">{identity.emailAddress}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{identity.domain}</TableCell>
                      <TableCell>{warmupBadge(identity.warmupStatus)}</TableCell>
                      <TableCell className="text-right text-sm">{identity.dailyLimit ?? 30}</TableCell>
                      <TableCell className="text-right text-sm">{identity.sentToday ?? 0}</TableCell>
                      <TableCell className={`text-right text-sm font-medium ${healthColor(identity.healthScore ?? null)}`}>
                        {identity.healthScore != null ? `${Math.round(identity.healthScore)}` : "—"}
                      </TableCell>
                      <TableCell className="text-center">
                        <Switch
                          checked={identity.isActive ?? true}
                          onCheckedChange={(checked) => toggleActiveMutation.mutate({ id: identity.id, isActive: checked })}
                          data-testid={`toggle-identity-active-${identity.id}`}
                          aria-label={`Use ${identity.emailAddress} for sending`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 justify-end">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-11 w-11 lg:h-8 lg:w-8"
                            onClick={() => openEdit(identity)}
                            aria-label={`Edit ${identity.emailAddress}`}
                            data-testid={`button-edit-identity-${identity.id}`}
                          >
                            <Pencil className="w-3 h-3" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-11 w-11 text-destructive hover:text-destructive lg:h-8 lg:w-8"
                            onClick={() => setDeleteConfirm(identity)}
                            aria-label={`Delete ${identity.emailAddress}`}
                            data-testid={`button-delete-identity-${identity.id}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Identity Dialog */}
      <Dialog open={identityDialog.open} onOpenChange={(open) => { if (!open) requestCloseIdentity(); }}>
        <DialogContent className="sm:max-w-md" data-testid="dialog-identity-form">
          <DialogHeader>
            <DialogTitle>{identityDialog.mode === "add" ? "Add inbox" : "Edit inbox"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="identity-email">Email address</Label>
                <Input
                  id="identity-email"
                  value={form.emailAddress ?? ""}
                  onChange={(e) => setForm(f => ({ ...f, emailAddress: e.target.value }))}
                  placeholder="outreach@yourdomain.com"
                  data-testid="input-identity-email"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-label">Name</Label>
                <Input
                  id="identity-label"
                  value={form.label ?? ""}
                  onChange={(e) => setForm(f => ({ ...f, label: e.target.value }))}
                  placeholder="Main outreach inbox"
                  data-testid="input-identity-label"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-domain">Website part of the address</Label>
                <Input
                  id="identity-domain"
                  value={form.domain ?? ""}
                  onChange={(e) => setForm(f => ({ ...f, domain: e.target.value }))}
                  placeholder="yourdomain.com"
                  data-testid="input-identity-domain"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-mailbox-type">Email provider</Label>
                <Select
                  value={form.mailboxType ?? "google_workspace"}
                  onValueChange={(v) => setForm(f => ({ ...f, mailboxType: v }))}
                >
                  <SelectTrigger id="identity-mailbox-type" data-testid="select-identity-mailbox-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="google_workspace">Google Workspace</SelectItem>
                    <SelectItem value="microsoft_365">Microsoft 365</SelectItem>
                    <SelectItem value="smtp">Other mail server</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-warmup-status">Status</Label>
                <Select
                  value={form.warmupStatus ?? "warming"}
                  onValueChange={(v) => setForm(f => ({ ...f, warmupStatus: v }))}
                >
                  <SelectTrigger id="identity-warmup-status" data-testid="select-identity-warmup-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="warming">Warming up (fewer a day at first)</SelectItem>
                    <SelectItem value="warm">Ready</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="disabled">Off</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-daily-limit">Most emails a day</Label>
                <Input
                  id="identity-daily-limit"
                  type="number"
                  min={1}
                  max={35}
                  value={form.dailyLimit ?? ""}
                  onChange={(e) => setForm(f => ({ ...f, dailyLimit: e.target.value === "" ? null : Number(e.target.value) }))}
                  data-testid="input-identity-daily-limit"
                />
                <p className="text-xs text-muted-foreground">Between 1 and 35. No inbox sends more than 35 a day.</p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="identity-vertical">Industry (optional)</Label>
                <Input
                  id="identity-vertical"
                  value={form.verticalAssignment ?? ""}
                  onChange={(e) => setForm(f => ({ ...f, verticalAssignment: e.target.value || null }))}
                  placeholder="restaurant, retail…"
                  data-testid="input-identity-vertical"
                />
              </div>
              <div className="flex min-h-11 items-center gap-3 sm:col-span-2">
                <Switch
                  id="identity-active"
                  checked={form.isActive ?? true}
                  onCheckedChange={(v) => setForm(f => ({ ...f, isActive: v }))}
                  data-testid="switch-identity-active"
                />
                <Label htmlFor="identity-active">Use this inbox for sending</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={requestCloseIdentity} data-testid="button-identity-cancel">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!form.emailAddress?.trim() || !form.label?.trim() || !form.domain?.trim() || !limitOk || createIdentityMutation.isPending || updateIdentityMutation.isPending}
              data-testid="button-identity-save"
            >
              {(createIdentityMutation.isPending || updateIdentityMutation.isPending) && (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              )}
              {identityDialog.mode === "add" ? "Add inbox" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={discarding} title="Discard your changes?" description="What you typed has not been saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive
        onConfirm={() => { setDiscarding(false); setIdentityDialog(d => ({ ...d, open: false })); }} onClose={() => setDiscarding(false)} testId="dialog-discard-identity" />

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <DialogContent className="sm:max-w-sm" data-testid="dialog-delete-confirm">
          <DialogHeader>
            <DialogTitle>Delete this inbox?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            <strong>{deleteConfirm?.emailAddress}</strong> will be removed from the CRM. The mailbox itself is not touched. This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirm(null)} data-testid="button-delete-cancel">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteConfirm && deleteIdentityMutation.mutate(deleteConfirm.id)}
              disabled={deleteIdentityMutation.isPending}
              data-testid="button-delete-confirm"
            >
              {deleteIdentityMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Delete inbox
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
