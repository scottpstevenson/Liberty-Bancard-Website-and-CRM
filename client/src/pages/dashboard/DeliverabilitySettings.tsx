import { businessDayKey } from "@shared/business-time";
import { useAuth } from "@/hooks/use-auth";
import { humanErrorMessage } from "@/lib/api-error";
import { ReadProblem } from "@/components/crm/ReadAge";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  Flame, Shield, Gauge, AlertTriangle, CheckCircle2, Loader2,
  Mail, MessageSquare, Info, Lock, X, Plus, Activity,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

interface DeliverabilitySettings {
  warmupEnabled: boolean;
  warmupStartDate: string | null;
  bounceThresholdPct: number;
  complaintThresholdPct: number;
  unsubscribeThresholdPct: number;
  noProspectSendEmail: boolean;
  noProspectSendSms: boolean;
  testEmailAllowlist: string[];
}

// ── Warmup schedule ────────────────────────────────────────────────────────────

const WARMUP_SCHEDULE = [
  { window: "Days 1 to 6", cap: 20, label: "Start" },
  { window: "Days 7 to 13", cap: 50, label: "Building up" },
  { window: "Days 14 to 29", cap: 100, label: "Halfway" },
  { window: "Day 30 on", cap: 250, label: "Finished" },
];

function computeWarmupDay(startDate: string | null): number | null {
  if (!startDate) return null;
  return Math.max(1, Math.floor((Date.now() - new Date(startDate).getTime()) / 86400000) + 1);
}

function computeWarmupCap(day: number | null): number | null {
  if (day === null) return null;
  if (day >= 30) return 250;
  if (day >= 14) return 100;
  if (day >= 7) return 50;
  return 20;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/50 rounded px-3 py-2">
      <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function SectionLabel({ icon: Icon, label, description }: { icon: React.ComponentType<{className?:string}>; label: string; description: string }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      <div className="p-2 rounded-lg bg-muted">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div>
        <h3 className="text-sm font-semibold">{label}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function DeliverabilitySettings() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const canSave = useAuth().user?.role === "admin";

  const { data, isLoading, isError, error, refetch } = useQuery<DeliverabilitySettings>({
    queryKey: ["/api/admin/deliverability-settings"],
    refetchInterval: 60_000,
  });

  // Local form state
  const [warmupEnabled, setWarmupEnabled] = useState(false);
  const [warmupStartDate, setWarmupStartDate] = useState("");
  const [bounceThreshold, setBounceThreshold] = useState("5");
  const [complaintThreshold, setComplaintThreshold] = useState("0.1");
  const [unsubThreshold, setUnsubThreshold] = useState("5");
  const [noProspectEmail, setNoProspectEmail] = useState(true);
  const [noProspectSms, setNoProspectSms] = useState(false);
  const [allowlistInput, setAllowlistInput] = useState("");
  const [allowlist, setAllowlist] = useState<string[]>([]);

  // Sync server state → local state once loaded
  useEffect(() => {
    if (!data) return;
    setWarmupEnabled(data.warmupEnabled);
    setWarmupStartDate(data.warmupStartDate ?? "");
    setBounceThreshold(String(data.bounceThresholdPct));
    setComplaintThreshold(String(data.complaintThresholdPct));
    setUnsubThreshold(String(data.unsubscribeThresholdPct));
    setNoProspectEmail(data.noProspectSendEmail);
    setNoProspectSms(data.noProspectSendSms);
    setAllowlist(data.testEmailAllowlist ?? []);
  }, [data]);

  const warmupDay = computeWarmupDay(warmupEnabled ? warmupStartDate || null : null);
  const warmupCap = computeWarmupCap(warmupDay);

  const saveMutation = useMutation({
    mutationFn: (payload: Partial<DeliverabilitySettings> & { testEmailAllowlist?: string[] }) =>
      apiRequest("PATCH", "/api/admin/deliverability-settings", payload),
    onSuccess: () => {
      toast({ title: "Settings saved" });
      qc.invalidateQueries({ queryKey: ["/api/admin/deliverability-settings"] });
      qc.invalidateQueries({ queryKey: ["/api/admin/launch-readiness"] });
    },
    onError: (err: any) => toast({ title: "Settings not saved", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const inRange = (value: string, min: number, max: number) => value.trim() !== "" && Number(value) >= min && Number(value) <= max;
  const limitsOk = inRange(bounceThreshold, 0.1, 50) && inRange(complaintThreshold, 0.01, 10) && inRange(unsubThreshold, 0.1, 50);
  // Without a start date the server applies no warm-up limit at all, so the switch would promise something that is not happening.
  const startDateMissing = warmupEnabled && !warmupStartDate;
  // Turning a guard off lets messages reach real people again, so it is asked about before it is saved.
  const guardsTurnedOff = [data?.noProspectSendEmail && !noProspectEmail ? "email" : null, data?.noProspectSendSms && !noProspectSms ? "text" : null].filter(Boolean);
  const [confirmGuards, setConfirmGuards] = useState(false);

  function save() {
    saveMutation.mutate({
      warmupEnabled,
      warmupStartDate: warmupStartDate || null,
      bounceThresholdPct: Number(bounceThreshold),
      complaintThresholdPct: Number(complaintThreshold),
      unsubscribeThresholdPct: Number(unsubThreshold),
      noProspectSendEmail: noProspectEmail,
      noProspectSendSms: noProspectSms,
      testEmailAllowlist: allowlist,
    });
  }

  function addAllowlistEmail() {
    const email = allowlistInput.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast({ title: "Address not added", description: "Enter a full email address, like name@example.com.", variant: "destructive" });
      return;
    }
    if (allowlist.includes(email)) return;
    setAllowlist([...allowlist, email]);
    setAllowlistInput("");
  }

  function removeAllowlistEmail(email: string) {
    setAllowlist(allowlist.filter((e) => e !== email));
  }

  if (isLoading) {
    return (
      <div className="p-6 flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading settings…
      </div>
    );
  }

  // The switches below would show made-up defaults if the saved settings were not read, so show the problem instead.
  if (isError || !data) return <div className="p-4"><ReadProblem error={error} subject="The email safety settings" onRetry={() => void refetch()} testId="deliverability-settings-problem" /></div>;

  return (
    <div className="mx-auto max-w-3xl flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
      <PageHeader
        title="Deliverability settings"
        subtitle="How many emails may go out, when email pauses itself, and who may be reached while testing."
      />

      {/* ── 1. Warmup Mode ── */}
      <Card>
        <CardHeader>
          <SectionLabel
            icon={Flame}
            label="Warming up"
            description="Starts each sender with a few emails a day and builds up, so providers learn to trust it."
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="warmup-enabled" className="text-sm font-medium">Warm up gradually</Label>
              <p className="text-xs text-muted-foreground mt-0.5">While on, the schedule below lowers the daily limit</p>
            </div>
            <Switch
              id="warmup-enabled"
              checked={warmupEnabled}
              onCheckedChange={(on) => { setWarmupEnabled(on); if (on && !warmupStartDate) setWarmupStartDate(businessDayKey(new Date()) ?? ""); }}
              data-testid="toggle-warmup-enabled"
            />
          </div>

          {warmupEnabled && (
            <div className="space-y-3 pl-2 border-l-2">
              <div className="space-y-1">
                <Label htmlFor="warmup-start" className="text-sm">Start date</Label>
                <Input
                  id="warmup-start"
                  type="date"
                  value={warmupStartDate}
                  onChange={(e) => setWarmupStartDate(e.target.value)}
                  className="max-w-xs"
                  data-testid="input-warmup-start-date"
                />
                {warmupDay != null && (
                  <p className="text-xs font-medium">
                    Day {warmupDay}. The limit today is {warmupCap} emails.
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs text-muted-foreground font-medium mb-2">Schedule</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border rounded-lg overflow-hidden" data-testid="table-warmup-schedule">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="py-2 px-3 text-left font-semibold">When</th>
                        <th className="py-2 px-3 text-left font-semibold">Emails a day</th>
                        <th className="py-2 px-3 text-left font-semibold">Stage</th>
                        <th className="py-2 px-3"><span className="sr-only">Now</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {WARMUP_SCHEDULE.map((row) => {
                        const current = warmupCap === row.cap;
                        return (
                          <tr key={row.window} className={`border-b ${current ? "bg-muted/50" : ""}`}>
                            <td className="py-1.5 px-3">{row.window}</td>
                            <td className="py-1.5 px-3 font-semibold">{row.cap}</td>
                            <td className="py-1.5 px-3 text-muted-foreground">{row.label}</td>
                            <td className="py-1.5 px-3">
                              {current && <Badge variant="secondary" className="text-xs">Now</Badge>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {!warmupEnabled && (
            <InfoNote>
              While this is off, the normal daily limit applies.
            </InfoNote>
          )}
        </CardContent>
      </Card>

      {/* ── 2. Bounce / Complaint / Unsubscribe Thresholds ── */}
      <Card>
        <CardHeader>
          <SectionLabel
            icon={AlertTriangle}
            label="When email pauses itself"
            description="Email stops and administrators are told when too many messages bounce or are reported as spam."
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <Label htmlFor="limit-bounce" className="text-sm">Bounced</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  id="limit-bounce"
                  value={bounceThreshold}
                  onChange={(e) => setBounceThreshold(e.target.value)}
                  min={0.1} max={50} step={0.1}
                  className="max-w-[100px]"
                  data-testid="input-bounce-threshold"
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
              <p className="text-xs text-muted-foreground">Pauses email</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="limit-complaint" className="text-sm">Reported as spam</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  id="limit-complaint"
                  value={complaintThreshold}
                  onChange={(e) => setComplaintThreshold(e.target.value)}
                  min={0.01} max={10} step={0.01}
                  className="max-w-[100px]"
                  data-testid="input-complaint-threshold"
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
              <p className="text-xs text-muted-foreground">Pauses email</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="limit-unsub" className="text-sm">Unsubscribed</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  id="limit-unsub"
                  value={unsubThreshold}
                  onChange={(e) => setUnsubThreshold(e.target.value)}
                  min={0.1} max={50} step={0.1}
                  className="max-w-[100px]"
                  data-testid="input-unsub-threshold"
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
              <p className="text-xs text-muted-foreground">Alert only, does not pause</p>
            </div>
          </div>

          <InfoNote>
            Checked every 30 minutes. Once you have found the cause, turn email back on from the Outreach readiness page.
          </InfoNote>
        </CardContent>
      </Card>

      {/* ── 3. No-Prospect-Send Test Mode ── */}
      <Card>
        <CardHeader>
          <SectionLabel
            icon={Shield}
            label="Test mode"
            description="While on, messages only reach the test addresses below. Real leads and customers get nothing."
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between py-2">
              <div>
                <Label htmlFor="email-test-mode" className="text-sm font-medium flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> Email test mode
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">Only the test addresses can get email</p>
              </div>
              <div className="flex items-center gap-2">
                {noProspectEmail
                  ? <Badge variant="secondary" className="text-xs"><CheckCircle2 className="h-3 w-3 mr-1" /> On</Badge>
                  : <Badge variant="outline" className="text-xs">Off</Badge>}
                <Switch
                  checked={noProspectEmail}
                  id="email-test-mode"
                  onCheckedChange={setNoProspectEmail}
                  data-testid="toggle-no-prospect-email"
                />
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label htmlFor="text-test-mode" className="text-sm font-medium flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> Text test mode
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">Only test numbers can get texts</p>
              </div>
              <div className="flex items-center gap-2">
                {noProspectSms
                  ? <Badge variant="secondary" className="text-xs"><CheckCircle2 className="h-3 w-3 mr-1" /> On</Badge>
                  : <Badge variant="secondary" className="text-xs">Off</Badge>}
                <Switch
                  checked={noProspectSms}
                  id="text-test-mode"
                  onCheckedChange={setNoProspectSms}
                  data-testid="toggle-no-prospect-sms"
                />
              </div>
            </div>
          </div>

          {/* Test email allowlist */}
          <div className="space-y-2 pt-2">
            <Label htmlFor="test-address" className="text-sm font-medium">Test email addresses</Label>
            <p className="text-xs text-muted-foreground">
              These, and every @libertybancard.com address, still get email in test mode.
            </p>
            <div className="flex gap-2">
              <Input
                id="test-address"
                type="email"
                placeholder="test@example.com"
                value={allowlistInput}
                onChange={(e) => setAllowlistInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addAllowlistEmail()}
                className="flex-1"
                data-testid="input-allowlist-email"
              />
              <Button variant="outline" size="sm" onClick={addAllowlistEmail} data-testid="btn-add-allowlist">
                <Plus className="h-3.5 w-3.5 mr-1" /> Add
              </Button>
            </div>
            {allowlist.length > 0 && (
              <div className="space-y-1 mt-2">
                {allowlist.map((email) => (
                  <div key={email} className="flex items-center gap-2 px-3 py-1.5 bg-muted rounded text-sm">
                    <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="min-w-0 flex-1 break-all">{email}</span>
                    <Button
                      variant="ghost" size="icon" className="h-11 w-11 shrink-0 lg:h-8 lg:w-8"
                      aria-label={`Remove ${email}`}
                      onClick={() => removeAllowlistEmail(email)}
                      data-testid={`btn-remove-allowlist-${email}`}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {allowlist.length === 0 && noProspectEmail && (
              <InfoNote>
                No test addresses yet. Only @libertybancard.com addresses get email in test mode.
              </InfoNote>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── 4. Reply-rate monitoring note ── */}
      <Card>
        <CardHeader>
          <SectionLabel
            icon={Activity}
            label="Reply rate"
            description="Always on. Nothing to set here."
          />
        </CardHeader>
        <CardContent>
          <InfoNote>
            You get a warning when replies fall 30% below the 7-day average, and a serious alert at 50%. Both show under Alerts on the Sales assistant page.
          </InfoNote>
        </CardContent>
      </Card>

      {/* ── Save button ── */}
      <div className="flex flex-wrap items-center justify-end gap-3 pb-4">
        {!canSave && <p className="text-sm text-muted-foreground">Only an administrator can change these settings.</p>}
        {startDateMissing && <p role="alert" className="text-sm text-destructive">Choose a start date for warming up.</p>}
        {!limitsOk && <p role="alert" className="text-sm text-destructive">Enter a percentage: bounced 0.1 to 50, reported as spam 0.01 to 10, unsubscribed 0.1 to 50.</p>}
        <Button
          onClick={() => (guardsTurnedOff.length > 0 ? setConfirmGuards(true) : save())}
          disabled={!canSave || saveMutation.isPending || !limitsOk || startDateMissing}
          data-testid="btn-save-deliverability"
        >
          {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          Save settings
        </Button>
      </div>
      <ConfirmDialog
        open={confirmGuards}
        title={`Turn off ${guardsTurnedOff.join(" and ")} test mode?`}
        description="Messages will be able to reach real leads and customers, not only the test addresses. Outreach stays paused until it is resumed separately."
        confirmLabel="Turn off and save"
        destructive
        busy={saveMutation.isPending}
        onConfirm={() => { setConfirmGuards(false); save(); }}
        onClose={() => setConfirmGuards(false)}
        testId="dialog-test-mode-off"
      />
    </div>
  );
}
