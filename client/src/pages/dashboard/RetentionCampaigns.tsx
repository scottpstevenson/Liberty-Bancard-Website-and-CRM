import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Loader2, Plus, Trash2, Edit } from "lucide-react";
import { CrmDataState, PageHeader } from "@/components/crm/CrmPresentation";
import { mayDiscard } from "@/lib/discard-changes";
import { plainError } from "@/lib/report-error";
import { plural } from "@shared/crm-format";
import type { RetentionCampaignConfig } from "@shared/schema";

const ALERT_TYPE_OPTIONS = [
  { value: "volume_decline", label: "Volume decline" },
  { value: "chargeback_spike", label: "Chargebacks rising" },
  { value: "no_processing", label: "No processing" },
  { value: "high_refund_rate", label: "High refunds" },
  { value: "compliance_issue", label: "Compliance issue" },
  { value: "terminal_offline", label: "Terminal offline" },
  { value: "funding_hold", label: "Funding hold" },
];

const PRIORITY_OPTIONS = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "normal", label: "Normal" },
];

const DEFAULT_MESSAGES: Record<string, string> = {
  volume_decline: "Hi {{merchant_name}}, I noticed your processing volume has declined recently. I'd love to connect and see if there's anything we can do to support your business. When would be a good time to chat?",
  chargeback_spike: "Hi {{merchant_name}}, I wanted to reach out regarding some recent chargeback activity on your account. Let's connect to review your options and put a plan in place to protect your business.",
  no_processing: "Hi {{merchant_name}}, we noticed your account hasn't processed recently. Is everything okay? We're here to help and want to make sure you're getting the most out of your processing setup.",
  high_refund_rate: "Hi {{merchant_name}}, I wanted to check in regarding refund activity on your account. There are a few strategies we can discuss to help reduce refunds. Would you have time for a quick call?",
  compliance_issue: "Hi {{merchant_name}}, I need to discuss an important compliance matter regarding your processing account. Please contact me at your earliest convenience.",
  terminal_offline: "Hi {{merchant_name}}, it looks like your terminal may be having connectivity issues. Let me help you get back up and running as quickly as possible.",
  funding_hold: "Hi {{merchant_name}}, I wanted to personally reach out regarding a temporary hold on your funding. I can explain everything and help resolve this quickly.",
};

function ConfigForm({ config, onClose, onCancel, onDirtyChange }: { config?: RetentionCampaignConfig; onClose: () => void; onCancel: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const { toast } = useToast();
  const [alertType, setAlertType] = useState(config?.alertType || "");
  const [campaignName, setCampaignName] = useState(config?.campaignName || "");
  const [suggestedMessage, setSuggestedMessage] = useState(config?.suggestedMessage || "");
  const [taskPriority, setTaskPriority] = useState(config?.taskPriority || "high");
  const [taskDueDays, setTaskDueDays] = useState(String(config?.taskDueDays ?? 1));
  const [enabled, setEnabled] = useState(config?.enabled !== false);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = { alertType, campaignName, suggestedMessage, taskPriority, taskDueDays: Number(taskDueDays), enabled };
      if (config) {
        return apiRequest("PATCH", `/api/retention-campaign-configs/${config.id}`, body);
      }
      return apiRequest("POST", "/api/retention-campaign-configs", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/retention-campaign-configs"] });
      toast({ title: config ? "Campaign saved" : "Campaign added" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Campaign not saved", description: plainError(err), variant: "destructive" });
    },
  });

  const dueDays = Number(taskDueDays);
  const dueDaysBad = !Number.isInteger(dueDays) || dueDays < 1 || dueDays > 30;
  const dirty = alertType !== (config?.alertType || "") || campaignName !== (config?.campaignName || "") || suggestedMessage !== (config?.suggestedMessage || "")
    || taskPriority !== (config?.taskPriority || "high") || taskDueDays !== String(config?.taskDueDays ?? 1) || enabled !== (config?.enabled !== false);
  useEffect(() => { onDirtyChange(dirty); }, [dirty]);

  const handleAlertTypeChange = (val: string) => {
    setAlertType(val);
    if (!suggestedMessage && DEFAULT_MESSAGES[val]) {
      setSuggestedMessage(DEFAULT_MESSAGES[val]);
    }
    if (!campaignName) {
      setCampaignName(`${ALERT_TYPE_OPTIONS.find(o => o.value === val)?.label}: check in with the merchant`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="retention-alert">When this alert is raised</Label>
        <Select value={alertType} onValueChange={handleAlertTypeChange} disabled={!!config}>
          <SelectTrigger id="retention-alert" data-testid="select-alert-type">
            <SelectValue placeholder="Choose an alert" />
          </SelectTrigger>
          <SelectContent>
            {ALERT_TYPE_OPTIONS.map(opt => (
              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="retention-name">Campaign name</Label>
        <Input
          id="retention-name"
          value={campaignName}
          onChange={(e) => setCampaignName(e.target.value)}
          data-testid="input-campaign-name"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="retention-priority">Task priority</Label>
          <Select value={taskPriority} onValueChange={setTaskPriority}>
            <SelectTrigger id="retention-priority" data-testid="select-task-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITY_OPTIONS.map(opt => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="retention-due">Days to finish the task</Label>
          <Input
            id="retention-due"
            type="number"
            inputMode="numeric"
            aria-invalid={dueDaysBad}
            value={taskDueDays}
            onChange={(e) => setTaskDueDays(e.target.value)}
            min="1"
            max="30"
            data-testid="input-task-due-days"
          />
          {dueDaysBad && <p className="text-sm text-destructive" role="alert">Enter a whole number from 1 to 30.</p>}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="retention-message">Message for the rep to use</Label>
        <Textarea
          id="retention-message"
          value={suggestedMessage}
          onChange={(e) => setSuggestedMessage(e.target.value)}
          rows={4}
          data-testid="textarea-suggested-message"
        />
        <p className="text-sm text-muted-foreground">Write {"{{merchant_name}}"} where the merchant's name should go.</p>
      </div>

      <div className="flex min-h-11 items-center gap-3">
        <Switch
          id="retention-enabled"
          checked={enabled}
          onCheckedChange={setEnabled}
          data-testid="switch-enabled"
        />
        <Label htmlFor="retention-enabled">Campaign is on</Label>
      </div>

      <div className="flex justify-end gap-2 pt-2 [&_button]:min-h-11">
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button
          onClick={() => saveMutation.mutate()}
          disabled={!alertType || !campaignName.trim() || dueDaysBad || saveMutation.isPending}
          data-testid="button-save-config"
        >
          {saveMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {config ? "Save campaign" : "Add campaign"}
        </Button>
      </div>
    </div>
  );
}

export default function RetentionCampaigns() {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editConfig, setEditConfig] = useState<RetentionCampaignConfig | undefined>();
  const [dirty, setDirty] = useState(false);
  const closeDialog = () => { setDialogOpen(false); setEditConfig(undefined); setDirty(false); };
  const leaveDialog = () => { if (mayDiscard(dirty)) closeDialog(); };

  const { data: configs = [], isLoading, isError, refetch } = useQuery<RetentionCampaignConfig[]>({
    queryKey: ["/api/retention-campaign-configs"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/retention-campaign-configs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/retention-campaign-configs"] });
      toast({ title: "Campaign deleted" });
    },
    onError: (err: Error) => toast({ title: "Campaign not deleted", description: plainError(err), variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: number; enabled: boolean }) => {
      await apiRequest("PATCH", `/api/retention-campaign-configs/${id}`, { enabled });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/retention-campaign-configs"] });
    },
    onError: (err: Error) => toast({ title: "Campaign not changed", description: plainError(err), variant: "destructive" }),
  });

  const alertTypeLabel = (val: string) => ALERT_TYPE_OPTIONS.find(o => o.value === val)?.label || "Other alert";
  const priorityVariant = (p: string | null): "destructive" | "outline" | "secondary" => {
    if (p === "urgent") return "destructive";
    if (p === "high") return "outline";
    return "secondary";
  };

  return (
    <div className="space-y-6" data-testid="retention-campaigns-page">
      <PageHeader
        title="Retention campaigns"
        subtitle="When a merchant health alert is raised, the rep gets a task with the message you write here. Nothing is sent to the merchant automatically."
        actions={
          <Button className="min-h-11" data-testid="button-add-config" onClick={() => setDialogOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add campaign
          </Button>
        }
      />
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (open) setDialogOpen(true); else leaveDialog(); }}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{editConfig ? "Edit retention campaign" : "Add retention campaign"}</DialogTitle>
          </DialogHeader>
          <ConfigForm config={editConfig} onClose={closeDialog} onCancel={leaveDialog} onDirtyChange={setDirty} />
        </DialogContent>
      </Dialog>

      {isError ? <CrmDataState state="unavailable" message="Retention campaigns could not be loaded." onRetry={() => void refetch()} /> : isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : configs.length === 0 ? (
        <div className="rounded-lg border bg-card px-4 py-10 text-center">
          <p className="font-medium">No retention campaigns yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Until you add one, a merchant health alert does not create a task for the rep.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {configs.map((config) => (
            <Card key={config.id} data-testid={`card-config-${config.id}`}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm" data-testid={`text-config-name-${config.id}`}>{config.campaignName}</span>
                      <Badge variant="secondary">{alertTypeLabel(config.alertType)}</Badge>
                      <Badge variant={priorityVariant(config.taskPriority)}>
                        {PRIORITY_OPTIONS.find(o => o.value === (config.taskPriority || "high"))?.label ?? "Normal"} priority
                      </Badge>
                      <Badge variant="outline">Due in {plural(config.taskDueDays || 1, "day")}</Badge>
                      {!config.enabled && <Badge variant="outline" className="text-muted-foreground">Off</Badge>}
                    </div>
                    {config.suggestedMessage && (
                      <p className="text-sm text-muted-foreground line-clamp-2" data-testid={`text-config-msg-${config.id}`}>
                        {config.suggestedMessage}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex min-h-11 items-center gap-2">
                      <Switch
                        aria-label={`${config.campaignName}: on or off`}
                        disabled={toggleMutation.isPending}
                        checked={config.enabled !== false}
                        onCheckedChange={(val) => toggleMutation.mutate({ id: config.id, enabled: val })}
                        data-testid={`switch-config-${config.id}`}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      className="h-11 w-11 p-0"
                      aria-label={`Edit ${config.campaignName}`}
                      onClick={() => { setEditConfig(config); setDialogOpen(true); }}
                      data-testid={`button-edit-${config.id}`}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          className="h-11 w-11 p-0 text-destructive hover:text-destructive"
                          aria-label={`Delete ${config.campaignName}`}
                          data-testid={`button-delete-${config.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete this campaign?</AlertDialogTitle>
                          <AlertDialogDescription>
                            "{config.campaignName}" will stop creating tasks. Tasks it already created stay. This cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel data-testid={`button-cancel-delete-${config.id}`}>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => deleteMutation.mutate(config.id)}
                            disabled={deleteMutation.isPending}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            data-testid={`button-confirm-delete-${config.id}`}
                          >
                            Delete campaign
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
