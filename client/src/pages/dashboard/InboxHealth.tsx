import { RoleGate } from "@/components/crm/RoleGate";
import { PageTitle } from "@/components/ui/page-header";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ReadProblem } from "@/components/crm/ReadAge";
import { plural } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { useQuery, useMutation } from "@tanstack/react-query";
import { summarizeDomains } from "@/lib/domain-health-summary";
import { formatRate } from "@shared/rate-evidence";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Loader2, Mail, Shield, AlertTriangle, Plus, Trash2, RefreshCw, Activity, Server, Gauge, Pause, Play, Settings, TrendingUp, BarChart3 } from "lucide-react";
import { useEffect, useState } from "react";
import { VERTICALS } from "@shared/schema";

interface SendingIdentity {
  id: number;
  label: string;
  domain: string;
  emailAddress: string;
  mailboxType: string | null;
  provider: string | null;
  ghlLocationId: string | null;
  isActive: boolean | null;
  warmupStatus: string | null;
  warmupStartedAt: string | null;
  dailyLimit: number | null;
  sentToday: number | null;
  bouncesToday: number | null;
  complaintsToday: number | null;
  healthScore: number | null;
  verticalAssignment: string | null;
  lastUsedAt: string | null;
}

interface InboxHealthData {
  identities: (SendingIdentity & {
    effectiveDailyLimit: number;
    last7Days: {
      sent: number;
      bounced: number;
      opened: number;
      replied: number;
      complaints: number;
      bounceRate: number;
      openRate: number;
      replyRate: number;
      complaintRate: number;
    };
  })[];
  totalCapacity: number;
  usedCapacity: number;
  activeCount: number;
  warmingCount: number;
  pausedCount: number;
}

function CapacityOverview({ data }: { data: InboxHealthData }) {
  const utilizationPct = data.totalCapacity > 0 ? Math.round((data.usedCapacity / data.totalCapacity) * 100) : 0;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3" data-testid="inbox-capacity-overview">
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Server className="w-4 h-4 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">All inboxes</span>
          </div>
          <div className="text-2xl font-bold" data-testid="value-total-inboxes">{data.identities.length}</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Activity className="w-4 h-4 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">In use</span>
          </div>
          <div className="text-2xl font-bold" data-testid="value-active-inboxes">{data.activeCount}</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <RefreshCw className="w-4 h-4 text-amber-700 dark:text-amber-300" />
            <span className="text-xs text-muted-foreground">Warming up</span>
          </div>
          <div className="text-2xl font-bold" data-testid="value-warming-inboxes">{data.warmingCount}</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Pause className="w-4 h-4 text-red-600" />
            <span className="text-xs text-muted-foreground">Paused</span>
          </div>
          <div className="text-2xl font-bold" data-testid="value-paused-inboxes">{data.pausedCount}</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Gauge className="w-4 h-4 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Sent today</span>
          </div>
          <div className="text-2xl font-bold" data-testid="value-capacity-used">
            {data.usedCapacity} of {data.totalCapacity}
          </div>
          <div className="text-xs text-muted-foreground">{data.totalCapacity > 0 ? `${utilizationPct}% of the most allowed` : "No inbox can send"}</div>
        </CardContent>
      </Card>
    </div>
  );
}

function getHealthBadge(score: number | null) {
  // An unknown score is not a healthy 100.
  if (score == null) return <Badge variant="outline" data-testid="badge-health-unknown">Not known</Badge>;
  const s = score;
  if (s >= 80) return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">{s.toFixed(0)}</Badge>;
  if (s >= 60) return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">{s.toFixed(0)}</Badge>;
  return <Badge variant="destructive">{s.toFixed(0)}</Badge>;
}

function getWarmupBadge(status: string | null) {
  switch (status) {
    case "warm": return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">Ready</Badge>;
    case "warming": return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">Warming up</Badge>;
    case "paused": return <Badge variant="secondary">Paused</Badge>;
    case "disabled": return <Badge variant="secondary">Off</Badge>;
    default: return <Badge variant="outline">{plainLabel(status)}</Badge>;
  }
}

/** The server keeps an inbox between 20 and 35 a day; say so here instead of changing what was typed. */
const limitInRange = (value: string) => /^\d+$/.test(value.trim()) && Number(value) >= 20 && Number(value) <= 35;

function EditInboxDialog({ identity, onClose, onDirtyChange }: { identity: SendingIdentity; onClose: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const { toast } = useToast();
  const [dailyLimit, setDailyLimit] = useState(String(identity.dailyLimit || 30));
  const [warmupStatus, setWarmupStatus] = useState(identity.warmupStatus || "warming");
  const [label, setLabel] = useState(identity.label);
  const [vertical, setVertical] = useState(identity.verticalAssignment || "");
  const dirty = label !== identity.label || dailyLimit !== String(identity.dailyLimit || 30) || warmupStatus !== (identity.warmupStatus || "warming") || vertical !== (identity.verticalAssignment || "");
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);

  const updateMutation = useMutation({
    mutationFn: async (updates: Record<string, unknown>) => {
      await apiRequest("PUT", `/api/sdr/sending-identities/${identity.id}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Inbox saved" });
      onClose();
    },
    onError: (err: any) => {
      toast({ title: "Inbox not saved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <DialogContent data-testid="edit-inbox-dialog">
      <DialogHeader>
        <DialogTitle>Edit {identity.emailAddress}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 pt-4">
        <div>
          <Label htmlFor="edit-inbox-name">Name</Label>
          <Input id="edit-inbox-name" value={label} onChange={(e) => setLabel(e.target.value)} data-testid="input-edit-label" />
        </div>
        <div>
          <Label htmlFor="edit-inbox-limit">Most emails a day</Label>
          <Input id="edit-inbox-limit" type="number" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} min="20" max="35" data-testid="input-edit-daily-limit" />
          <p className="text-xs text-muted-foreground mt-1">Between 20 and 35. Sending more risks landing in spam.</p>
        </div>
        <div>
          <Label htmlFor="edit-inbox-status">Status</Label>
          <Select value={warmupStatus} onValueChange={setWarmupStatus}>
            <SelectTrigger id="edit-inbox-status" data-testid="select-edit-warmup-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="warming">Warming up</SelectItem>
              <SelectItem value="warm">Ready</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
              <SelectItem value="disabled">Off</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mt-1">An inbox that is warming up sends fewer emails at first. A ready inbox sends up to its limit.</p>
        </div>
        <div>
          <Label htmlFor="edit-inbox-industry">Industry (optional)</Label>
          <Input id="edit-inbox-industry" value={vertical} onChange={(e) => setVertical(e.target.value)} placeholder="e.g. restaurant, retail" data-testid="input-edit-vertical" />
        </div>
        <Button
          className="w-full"
          disabled={updateMutation.isPending || !label.trim() || !limitInRange(dailyLimit)}
          onClick={() => updateMutation.mutate({
            label,
            dailyLimit: Number(dailyLimit),
            warmupStatus,
            verticalAssignment: vertical || null,
          })}
          data-testid="button-save-inbox-settings"
        >
          {updateMutation.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </DialogContent>
  );
}

function IdentityHealthTable({ data }: { data: InboxHealthData }) {
  const { toast } = useToast();
  const [deleting, setDeleting] = useState<SendingIdentity | null>(null);
  const [editingIdentity, setEditingIdentity] = useState<SendingIdentity | null>(null);
  const [editDirty, setEditDirty] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const bulkActionMutation = useMutation({
    mutationFn: async ({ action, identityIds }: { action: "pause" | "resume"; identityIds: number[] }) => {
      await apiRequest("POST", "/api/sdr/sending-identities/bulk-action", { action, identityIds });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: `${plural(variables.identityIds.length, "inbox", "inboxes")} ${variables.action === "pause" ? "paused" : "resumed"}` });
      setSelectedIds(new Set());
    },
    onError: (err: any) => {
      toast({ title: "Inboxes not changed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const toggleSelected = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === data.identities.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.identities.map(i => i.id)));
    }
  };

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      await apiRequest("PUT", `/api/sdr/sending-identities/${id}`, { isActive });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
    },
    onError: (err: any) => {
      toast({ title: "Inbox not changed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/sdr/sending-identities/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Inbox deleted" });
    },
    onError: (err: any) => {
      toast({ title: "Inbox not deleted", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PUT", `/api/sdr/sending-identities/${id}`, { warmupStatus: "warming", isActive: true, warmupStartedAt: new Date().toISOString() });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Inbox resumed. It is warming up." });
    },
    onError: (err: any) => {
      toast({ title: "Inbox not resumed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (data.identities.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground" data-testid="empty-identities">
        No inboxes yet. Add the address you want to send outreach from.
      </div>
    );
  }

  return (
    <>
      <ConfirmDialog
        open={!!deleting}
        title="Delete this inbox?"
        description={`${deleting?.emailAddress ?? "The inbox"} will be removed from the CRM. The mailbox itself is not touched. This cannot be undone.`}
        confirmLabel="Delete inbox"
        destructive
        busy={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        onClose={() => setDeleting(null)}
        testId="dialog-delete-inbox"
      />
      <Dialog open={!!editingIdentity} onOpenChange={(open) => { if (open) return; if (editDirty) setDiscarding(true); else setEditingIdentity(null); }}>
        {editingIdentity && <EditInboxDialog identity={editingIdentity} onClose={() => setEditingIdentity(null)} onDirtyChange={setEditDirty} />}
      </Dialog>
      <ConfirmDialog open={discarding} title="Discard your changes?" description="What you typed has not been saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive
        onConfirm={() => { setDiscarding(false); setEditingIdentity(null); }} onClose={() => setDiscarding(false)} testId="dialog-discard-inbox" />
      {selectedIds.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3" data-testid="bulk-action-bar">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => bulkActionMutation.mutate({ action: "pause", identityIds: Array.from(selectedIds) })}
            disabled={bulkActionMutation.isPending}
            data-testid="button-bulk-pause"
          >
            <Pause className="w-3 h-3 mr-1" />
            Pause
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => bulkActionMutation.mutate({ action: "resume", identityIds: Array.from(selectedIds) })}
            disabled={bulkActionMutation.isPending}
            data-testid="button-bulk-resume"
          >
            <Play className="w-3 h-3 mr-1" />
            Resume
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())} data-testid="button-clear-selection">Clear</Button>
        </div>
      )}
      <div className="overflow-x-auto" data-testid="identity-health-table">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="px-2 py-3 w-8">
                <input
                  type="checkbox"
                  checked={selectedIds.size === data.identities.length && data.identities.length > 0}
                  onChange={toggleAll}
                  className="rounded"
                  aria-label="Select every inbox"
                  data-testid="checkbox-select-all"
                />
              </th>
              <th className="text-left px-2 py-3 font-medium">Inbox</th>
              <th className="text-left px-2 py-3 font-medium">Website</th>
              <th className="text-center px-2 py-3 font-medium">Status</th>
              <th className="text-center px-2 py-3 font-medium">Health</th>
              <th className="text-center px-2 py-3 font-medium">Sent today</th>
              <th className="text-center px-2 py-3 font-medium">Daily limit</th>
              <th className="text-center px-2 py-3 font-medium">Bounced, 7 days</th>
              <th className="text-center px-2 py-3 font-medium">Opened, 7 days</th>
              <th className="text-center px-2 py-3 font-medium">Replied, 7 days</th>
              <th className="text-center px-2 py-3 font-medium">Complained, 7 days</th>
              <th className="text-center px-2 py-3 font-medium">In use</th>
              <th className="text-center px-2 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.identities.map((identity) => {
              // Nothing sent in the week means there is no rate, not 0%.
              const weekRate = (rate: number, digits: number) => (Number(identity.last7Days.sent) > 0 ? `${(rate * 100).toFixed(digits)}%` : "—");
              return (
              <tr key={identity.id} className="border-b hover:bg-muted/50" data-testid={`identity-row-${identity.id}`}>
                <td className="px-2 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(identity.id)}
                    onChange={() => toggleSelected(identity.id)}
                    className="rounded"
                    aria-label={`Select ${identity.emailAddress}`}
                    data-testid={`checkbox-select-${identity.id}`}
                  />
                </td>
                <td className="px-2 py-3">
                  <div className="font-medium">{identity.label}</div>
                  <div className="text-xs text-muted-foreground">{identity.emailAddress}</div>
                </td>
                <td className="px-2 py-3 text-muted-foreground">{identity.domain}</td>
                <td className="px-2 py-3 text-center">{getWarmupBadge(identity.warmupStatus)}</td>
                <td className="px-2 py-3 text-center">{getHealthBadge(identity.healthScore)}</td>
                <td className="px-2 py-3 text-center font-medium">{identity.sentToday || 0}</td>
                <td className="px-2 py-3 text-center text-muted-foreground">{identity.effectiveDailyLimit}</td>
                <td className="px-2 py-3 text-center">
                  <span className={identity.last7Days.bounceRate > 0.05 ? "text-destructive font-medium" : ""}>
                    {weekRate(identity.last7Days.bounceRate, 1)}
                  </span>
                </td>
                <td className="px-2 py-3 text-center">{weekRate(identity.last7Days.openRate, 1)}</td>
                <td className="px-2 py-3 text-center">{weekRate(identity.last7Days.replyRate, 1)}</td>
                <td className="px-2 py-3 text-center">
                  <span className={identity.last7Days.complaintRate > 0.001 ? "text-destructive font-medium" : ""}>
                    {weekRate(identity.last7Days.complaintRate, 2)}
                  </span>
                </td>
                <td className="px-2 py-3 text-center">
                  <Switch
                    checked={identity.isActive ?? false}
                    onCheckedChange={(checked) => toggleMutation.mutate({ id: identity.id, isActive: checked })}
                    aria-label={`Use ${identity.emailAddress} for sending`}
                      data-testid={`toggle-active-${identity.id}`}
                  />
                </td>
                <td className="px-2 py-3 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingIdentity(identity)}
                      aria-label={`Edit ${identity.emailAddress}`}
                        data-testid={`button-edit-${identity.id}`}
                    >
                      <Settings className="w-3 h-3" />
                    </Button>
                    {identity.warmupStatus === "paused" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => resumeMutation.mutate(identity.id)}
                        aria-label={`Resume ${identity.emailAddress}`}
                          data-testid={`button-resume-${identity.id}`}
                      >
                        <Play className="w-3 h-3" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDeleting(identity);
                      }}
                      aria-label={`Delete ${identity.emailAddress}`}
                        data-testid={`button-delete-${identity.id}`}
                    >
                      <Trash2 className="w-3 h-3 text-red-500" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AddIdentityDialog() {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const [form, setForm] = useState({
    label: "",
    domain: "",
    emailAddress: "",
    mailboxType: "google_workspace",
    provider: "",
    dailyLimit: "30",
    warmupStatus: "warming",
    verticalAssignment: "",
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/sdr/sending-identities", {
        ...form,
        dailyLimit: Number(form.dailyLimit),
        verticalAssignment: form.verticalAssignment || null,
        provider: form.provider || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/sending-identities"] });
      toast({ title: "Inbox added" });
      setOpen(false);
      setForm({ label: "", domain: "", emailAddress: "", mailboxType: "google_workspace", provider: "", dailyLimit: "30", warmupStatus: "warming", verticalAssignment: "" });
    },
    onError: (err: any) => {
      toast({ title: "Inbox not added", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="button-add-inbox">
          <Plus className="w-4 h-4 mr-2" />
          Add inbox
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md" data-testid="dialog-add-inbox">
        <DialogHeader>
          <DialogTitle>Add inbox</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="add-inbox-name">Name</Label>
            <Input id="add-inbox-name"
              placeholder="e.g. Liberty Sales 1"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              data-testid="input-label"
            />
          </div>
          <div>
            <Label htmlFor="add-inbox-domain">Website part of the address</Label>
            <Input id="add-inbox-domain"
              placeholder="e.g. libertypayments.co"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
              data-testid="input-domain"
            />
          </div>
          <div>
            <Label htmlFor="add-inbox-email">Email address</Label>
            <Input id="add-inbox-email"
              type="email"
              placeholder="e.g. sales1@libertypayments.co"
              value={form.emailAddress}
              onChange={(e) => setForm({ ...form, emailAddress: e.target.value })}
              data-testid="input-email"
            />
          </div>
          <div>
            <Label htmlFor="add-inbox-type">Email provider</Label>
            <Select value={form.mailboxType} onValueChange={(v) => setForm({ ...form, mailboxType: v })}>
              <SelectTrigger id="add-inbox-type" data-testid="select-mailbox-type">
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
          <div>
            <Label htmlFor="add-inbox-limit">Most emails a day (20 to 35)</Label>
            <Input id="add-inbox-limit"
              type="number"
              min="20"
              max="35"
              value={form.dailyLimit}
              onChange={(e) => setForm({ ...form, dailyLimit: e.target.value })}
              data-testid="input-daily-limit"
            />
          </div>
          <div>
            <Label htmlFor="add-inbox-status">Status</Label>
            <Select value={form.warmupStatus} onValueChange={(v) => setForm({ ...form, warmupStatus: v })}>
              <SelectTrigger id="add-inbox-status" data-testid="select-warmup-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="warming">Warming up (starts at 5 a day)</SelectItem>
                <SelectItem value="warm">Ready (up to its limit)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="add-inbox-industry">Industry (optional)</Label>
            <Select value={form.verticalAssignment || "none"} onValueChange={(v) => setForm({ ...form, verticalAssignment: v === "none" ? "" : v })}>
              <SelectTrigger id="add-inbox-industry" data-testid="select-vertical">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any industry</SelectItem>
                {VERTICALS.map((v) => (
                  <SelectItem key={v} value={v}>{plainLabel(v)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={!form.label || !form.domain || !form.emailAddress || !limitInRange(form.dailyLimit) || createMutation.isPending}
            className="w-full"
            data-testid="button-submit-inbox"
          >
            {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            Add inbox
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DomainSummary({ data }: { data: InboxHealthData }) {
  const domains = summarizeDomains(data.identities);

  if (domains.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground" data-testid="empty-domains">
        Nothing to show yet. Add an inbox first.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="domain-summary">
      {domains.map((d) => (
        <Card key={d.domain} data-testid={`domain-card-${d.domain}`}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-medium text-sm">{d.domain}</div>
              {getHealthBadge(d.avgHealth)}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-muted-foreground">Inboxes in use: </span>
                <span className="font-medium">{d.active} of {d.count}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Most a day: </span>
                <span className="font-medium">{d.capacity}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Sent today: </span>
                <span className="font-medium">{d.sent}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Average health: </span>
                <span className="font-medium" data-testid={`domain-avg-health-${d.domain}`}>
                  {d.avgHealth == null ? "Not known" : d.avgHealth.toFixed(0)} <span className="text-muted-foreground">({d.knownHealth} of {d.count} scored)</span>
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

interface SendMonitoringIdentity {
  id: number;
  label: string;
  domain: string;
  emailAddress: string;
  isActive: boolean | null;
  warmupStatus: string | null;
  warmupProgress: number;
  warmupDays: number;
  dailyLimit: number;
  sentToday: number;
  bouncesToday: number;
  complaintsToday: number;
  healthScore: number | null;
  capUtilization: number;
  week: {
    sent: number;
    delivered: number;
    bounced: number;
    replied: number;
    complaints: number;
    opened: number;
    positiveReplies: number;
    // null = zero sends in the window (insufficient evidence), not 0%.
    bounceRate: number | null;
    replyRate: number | null;
    complaintRate: number | null;
    openRate: number | null;
    evidence?: { basis: string; denominator: number; sufficient: boolean };
  };
}

function WarmupAndCapPanel() {
  const { toast } = useToast();
  const { data, isLoading, isError, error, refetch } = useQuery<{ identities: SendMonitoringIdentity[]; aggregated: any }>({
    queryKey: ["/api/sdr/operator/send-monitoring"],
    refetchInterval: 30000,
  });

  const pauseMutation = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "pause" | "resume" }) => {
      const updates = action === "pause"
        ? { warmupStatus: "paused", isActive: false }
        : { warmupStatus: "warming", isActive: true, warmupStartedAt: new Date().toISOString() };
      await apiRequest("PUT", `/api/sdr/sending-identities/${id}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/operator/send-monitoring"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      toast({ title: "Inbox status saved" });
    },
    onError: (err: any) => {
      toast({ title: "Inbox not changed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (isError) return <ReadProblem error={error} subject="Today's sending" onRetry={() => void refetch()} testId="send-monitoring-problem" />;
  if (isLoading || !data) {
    return (
      <div className="flex items-center justify-center py-8" role="status" aria-label="Loading">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="warmup-cap-panel">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Activity className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Sent today</span>
            </div>
            <div className="text-2xl font-bold">{data.aggregated.totalSentToday}</div>
            <div className="text-xs text-muted-foreground">of {data.aggregated.totalDailyLimit} allowed</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <BarChart3 className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Share of the daily limit</span>
            </div>
            <div className="text-2xl font-bold" data-testid="text-overall-capacity">{data.aggregated.overallCapUtilization == null ? "n/a" : `${data.aggregated.overallCapUtilization}%`}</div>
            <Progress label="Share of the daily limit used by all inboxes" value={data.aggregated.overallCapUtilization ?? 0} className="h-2 mt-2" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">In use</span>
            </div>
            <div className="text-2xl font-bold">{data.aggregated.activeIdentities}</div>
            <div className="text-xs text-muted-foreground">of {data.aggregated.totalIdentities}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <RefreshCw className="w-4 h-4 text-amber-700 dark:text-amber-300" />
              <span className="text-xs text-muted-foreground">Warming up</span>
            </div>
            <div className="text-2xl font-bold">{data.identities.filter(i => i.warmupStatus === "warming").length}</div>
          </CardContent>
        </Card>
      </div>

      {data.identities.map((identity) => (
        <Card key={identity.id} data-testid={`warmup-identity-${identity.id}`}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div>
                  <div className="font-medium text-sm">{identity.label}</div>
                  <div className="text-xs text-muted-foreground">{identity.emailAddress}</div>
                </div>
                {getWarmupBadge(identity.warmupStatus)}
              </div>
              <div className="flex items-center gap-2">
                {identity.warmupStatus === "paused" || !identity.isActive ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => pauseMutation.mutate({ id: identity.id, action: "resume" })}
                    disabled={pauseMutation.isPending}
                    data-testid={`button-resume-identity-${identity.id}`}
                  >
                    <Play className="w-3 h-3 mr-1" /> Resume
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => pauseMutation.mutate({ id: identity.id, action: "pause" })}
                    disabled={pauseMutation.isPending}
                    data-testid={`button-pause-identity-${identity.id}`}
                  >
                    <Pause className="w-3 h-3 mr-1" /> Pause
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span>{identity.sentToday} of {identity.dailyLimit} sent today</span>
                  <span>{identity.capUtilization}%</span>
                </div>
                <Progress label="Share of the daily limit used" value={identity.capUtilization} className="h-2" />
              </div>

              {identity.warmupStatus === "warming" && (
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span>Warming up: day {identity.warmupDays} of 14</span>
                    <span>{identity.warmupProgress}%</span>
                  </div>
                  <Progress label="Warm-up done" value={identity.warmupProgress} className="h-2" />
                </div>
              )}

              <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="text-center">
                  <div className="text-muted-foreground">Bounced</div>
                  <div className={`font-medium ${(identity.week.bounceRate ?? 0) > 5 ? "text-destructive" : ""}`}>
                    {formatRate(identity.week.bounceRate)}
                  </div>
                  <div className="w-full bg-muted rounded-full h-1.5 mt-1">
                    <div
                      className={`h-1.5 rounded-full ${(identity.week.bounceRate ?? 0) > 5 ? "bg-destructive" : "bg-primary"}`}
                      style={{ width: `${Math.min((identity.week.bounceRate ?? 0) * 10, 100)}%` }}
                    />
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-muted-foreground">Replied</div>
                  <div className="font-medium">{formatRate(identity.week.replyRate)}</div>
                  <div className="w-full bg-muted rounded-full h-1.5 mt-1">
                    <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.min((identity.week.replyRate ?? 0) * 5, 100)}%` }} />
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-muted-foreground">Complained</div>
                  <div className={`font-medium ${(identity.week.complaintRate ?? 0) > 0.1 ? "text-destructive" : ""}`}>
                    {formatRate(identity.week.complaintRate)}
                  </div>
                  <div className="w-full bg-muted rounded-full h-1.5 mt-1">
                    <div
                      className={`h-1.5 rounded-full ${(identity.week.complaintRate ?? 0) > 0.1 ? "bg-destructive" : "bg-primary"}`}
                      style={{ width: `${Math.min((identity.week.complaintRate ?? 0) * 100, 100)}%` }}
                    />
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-muted-foreground">Health</div>
                  <div className="font-medium">{identity.healthScore != null ? Math.round(identity.healthScore) : "—"}</div>
                  <div className="w-full bg-muted rounded-full h-1.5 mt-1">
                    <div
                      className={`h-1.5 rounded-full ${identity.healthScore == null ? "bg-muted-foreground/30" : identity.healthScore >= 80 ? "bg-primary" : identity.healthScore >= 60 ? "bg-primary" : "bg-destructive"}`}
                      style={{ width: `${identity.healthScore ?? 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function InboxHealth() {
  return <RoleGate roles={["admin"]} page="the inboxes page"><InboxHealthPage /></RoleGate>;
}

function InboxHealthPage() {
  const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useQuery<InboxHealthData>({
    queryKey: ["/api/sdr/inbox-health"],
    refetchInterval: 30000,
  });

  const maintenanceMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/sdr/inbox-maintenance");
      return (await res.json()) as { execution?: string };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      toast({ title: result.execution === "completed" ? "Daily reset done" : result.execution === "held" ? "The daily reset is already running" : "The daily reset was already done today" });
    },
    onError: (err: any) => {
      toast({ title: "Daily reset not done", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const healthScoreMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/sdr/inbox-health-scores");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/inbox-health"] });
      toast({ title: "Health scores updated" });
    },
    onError: (err: any) => {
      toast({ title: "Health scores not updated", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex items-center justify-center py-24" data-testid="page-inbox-health-error">
        <div className="text-center">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-2" />
          <p className="text-sm text-muted-foreground mb-3">The inboxes could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} data-testid="btn-retry-inbox-health">
            <RefreshCw className="w-4 h-4 mr-1" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const dashboardData = data || {
    identities: [],
    totalCapacity: 0,
    usedCapacity: 0,
    activeCount: 0,
    warmingCount: 0,
    pausedCount: 0,
  };

  const degradedInboxes = dashboardData.identities.filter(
    (i) => (i.healthScore ?? 100) < 70 && i.isActive
  );

  return (
    <div className="space-y-6" data-testid="page-inbox-health">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <PageTitle className="text-xl font-bold tracking-tight" data-testid="text-inbox-title">
            Inboxes we send from
          </PageTitle>
          <p className="text-sm text-muted-foreground">
            How each inbox is doing, and how much it may send in a day.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => healthScoreMutation.mutate()}
            disabled={healthScoreMutation.isPending}
            data-testid="button-recalc-health"
          >
            {healthScoreMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Shield className="w-4 h-4 mr-1" />}
            Update health scores
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => maintenanceMutation.mutate()}
            disabled={maintenanceMutation.isPending}
            data-testid="button-run-maintenance"
          >
            {maintenanceMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RefreshCw className="w-4 h-4 mr-1" />}
            Run daily reset
          </Button>
          <AddIdentityDialog />
        </div>
      </div>

      {degradedInboxes.length > 0 && (
        <Card  data-testid="alert-degraded-inboxes">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-300" />
              <span className="font-medium">Inboxes that need attention</span>
            </div>
            <div className="text-sm text-muted-foreground">
              Health is below 70 for {degradedInboxes.map(i => i.label).join(", ")}. Consider pausing until bounces and complaints drop.
            </div>
          </CardContent>
        </Card>
      )}

      <CapacityOverview data={dashboardData} />

      <Tabs defaultValue="inboxes" data-testid="tabs-inbox-health">
        <TabsList>
          <TabsTrigger value="inboxes" data-testid="tab-inboxes">
            <Mail className="w-4 h-4 mr-1" />
            Inboxes
          </TabsTrigger>
          <TabsTrigger value="warmup" data-testid="tab-warmup">
            <TrendingUp className="w-4 h-4 mr-1" />
            Warming up
          </TabsTrigger>
          <TabsTrigger value="domains" data-testid="tab-domains">
            <Server className="w-4 h-4 mr-1" />
            Websites
          </TabsTrigger>
        </TabsList>

        <TabsContent value="inboxes" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="w-5 h-5" />
                Every inbox
              </CardTitle>
            </CardHeader>
            <CardContent>
              <IdentityHealthTable data={dashboardData} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="warmup" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="w-5 h-5" />
                Warming up and daily limits
              </CardTitle>
            </CardHeader>
            <CardContent>
              <WarmupAndCapPanel />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="domains" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Server className="w-5 h-5" />
                By website
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DomainSummary data={dashboardData} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
