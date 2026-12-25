import { formatBusinessDate, formatBusinessDateTime, formatPhone, plural } from "@shared/crm-format";
import { ReadProblem } from "@/components/crm/ReadAge";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { humanErrorMessage } from "@/lib/api-error";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { WebsiteEmailLaneCard } from "@/components/dashboard/WebsiteEmailLaneCard";
import {
  CheckCircle2, XCircle, RefreshCw, ExternalLink, Shield, Loader2, Lock, Unlock, Phone,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

interface ZeroBounceUsage {
  usedToday: number;
}

interface OutboundSettings {
  outboundGlobalPaused: boolean;
  outboundGlobalPausedReason: string | null;
  outboundDailyEmailCap: number;
  coldEmailSendsToday: number;
  coldEmailRemainingToday: number;
  emailChannelPaused: boolean;
  smsChannelPaused: boolean;
  coldEmailChannelPaused: boolean;
}

interface GmailOAuthStatus {
  secretsPresent: boolean;
  encryptionAvailable: boolean;
  encryptionDetail: string;
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  aliases: string[];
  acceptedAliases: string[];
  scopes: string[];
}

interface GmailVerifyResult { success: boolean; email?: string; error?: string }
interface GmailAuthorizeResult { authUrl: string; redirectUri: string }

interface ColdEmailProbe {
  ok: boolean;
  method: string;
  apiReachable: boolean;
  requiredDomain: string;
  requiredSender: string;
  detectedDomain: string | null;
  detectedSender: string | null;
  domainVerified: boolean;
  senderVerified: boolean;
  attestation: { attestedBy: string; attestedAt: string; attestationNote: string } | null;
  probeTimestamp: string;
}

interface SmsProbe {
  ok: boolean;
  method: string;
  apiReachable: boolean;
  smsCapable: boolean;
  smsSendingNumber: string | null;
  a2pApprovalAttested: boolean;
  a2pAttestation: { attestedBy: string; attestedAt: string } | null;
  phoneNumbers: { number: string; capabilities: string[] }[];
  consentNote: string;
  probeError: string | null;
  numberAttestation: { attestedBy: string } | null;
}

// ── Status indicators ──────────────────────────────────────────────────────────

type Check = boolean | null;

function GateBadge({ ok, loading }: { ok: Check; loading?: boolean }) {
  if (loading) return <Badge variant="outline" className="shrink-0 text-xs">Checking…</Badge>;
  if (ok === null) return <Badge variant="outline" className="shrink-0 text-xs text-muted-foreground">Not checked here</Badge>;
  return ok
    ? <Badge variant="outline" className="shrink-0 gap-1 text-xs text-green-700 dark:text-green-400"><CheckCircle2 className="h-3 w-3" aria-hidden />Passed</Badge>
    : <Badge variant="outline" className="shrink-0 gap-1 text-xs text-destructive"><XCircle className="h-3 w-3" aria-hidden />Not passed</Badge>;
}

function GateRow({ label, ok, loading, note }: { label: string; ok: Check; loading?: boolean; note?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-sm">
      <span className="min-w-0">{label}{note && <span className="block break-words text-xs text-muted-foreground">{note}</span>}</span>
      <GateBadge ok={ok} loading={loading} />
    </div>
  );
}

function ChannelToggle({
  label, description, checked, onChange, disabled, testId,
}: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; testId: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0 space-y-0.5">
        <Label className="text-sm font-medium">{label}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs text-muted-foreground">{checked ? "Paused" : "Not paused"}</span>
        <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} data-testid={testId} />
      </div>
    </div>
  );
}

function LoadingLine() {
  return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</p>;
}

const checkedAt = (iso: string) => `Checked ${formatBusinessDateTime(iso)}`;

// ── Main component ──────────────────────────────────────────────────────────────

export default function OutboundReadiness() {
  const [confirmResume, setConfirmResume] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [confirmChannel, setConfirmChannel] = useState<{ name: string; patch: Partial<OutboundSettings> } | null>(null);
  const [confirmCheck, setConfirmCheck] = useState<{ gateKey: string; note: string; statement: string } | null>(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: settings, isLoading: settingsLoading, isError: settingsError, error: settingsProblem, refetch: refetchSettings } = useQuery<OutboundSettings>({
    queryKey: ["/api/system/outbound-settings"],
    refetchInterval: 30_000,
  });
  const { data: gmail, isLoading: gmailLoading, error: gmailProblem, refetch: refetchGmail } = useQuery<GmailOAuthStatus>({
    queryKey: ["/api/admin/gmail-oauth/status"],
    refetchInterval: 60_000,
  });
  const { data: coldProbe, isLoading: coldProbeLoading, error: coldProblem, refetch: refetchColdProbe } = useQuery<ColdEmailProbe>({
    queryKey: ["/api/admin/ghl-probes/cold-email"],
    refetchInterval: 120_000,
    retry: 1,
  });
  const { data: smsProbe, isLoading: smsProbeLoading, error: smsProblem, refetch: refetchSmsProbe } = useQuery<SmsProbe>({
    queryKey: ["/api/admin/ghl-probes/sms"],
    refetchInterval: 120_000,
    retry: 1,
  });
  const { data: zbUsage, isLoading: zbUsageLoading } = useQuery<ZeroBounceUsage>({
    queryKey: ["/api/admin/settings/zerobounce-usage"],
    refetchInterval: 60_000,
  });

  // ── Mutations ────────────────────────────────────────────────────────────────
  const channelMutation = useMutation({
    mutationFn: (patch: Partial<OutboundSettings>) => apiRequest("PATCH", "/api/system/outbound-settings", patch),
    onSuccess: () => { toast({ title: "Saved" }); qc.invalidateQueries({ queryKey: ["/api/system/outbound-settings"] }); },
    onError: (err: any) => toast({ title: "Not changed", description: humanErrorMessage(err), variant: "destructive" }),
  });
  const revokeMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/admin/gmail-oauth/revoke"),
    onSuccess: () => { toast({ title: "Gmail disconnected" }); qc.invalidateQueries({ queryKey: ["/api/admin/gmail-oauth/status"] }); },
    onError: (err: any) => toast({ title: "Gmail not disconnected", description: humanErrorMessage(err), variant: "destructive" }),
  });

  // ── Gmail verify ─────────────────────────────────────────────────────────────
  const [gmailVerifyResult, setGmailVerifyResult] = useState<GmailVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  async function verifyGmail() {
    setVerifying(true); setGmailVerifyResult(null);
    try {
      const res = await apiRequest("POST", "/api/admin/gmail-oauth/verify");
      setGmailVerifyResult(await res.json());
    } catch (err: any) { setGmailVerifyResult({ success: false, error: humanErrorMessage(err) }); }
    finally { setVerifying(false); }
  }

  // ── Gmail OAuth flow ──────────────────────────────────────────────────────────
  const [authorizing, setAuthorizing] = useState(false);
  async function startGmailOAuth() {
    setAuthorizing(true);
    try {
      const res = await apiRequest("GET", "/api/admin/gmail-oauth/authorize");
      const data: GmailAuthorizeResult = await res.json();
      if (data.authUrl) {
        window.open(data.authUrl, "_blank", "width=600,height=700");
        toast({ title: "Google sign-in opened", description: "Finish in the new window, then choose Check again." });
      } else {
        toast({ title: "Google sign-in did not open", description: humanErrorMessage(new Error((data as any).message)), variant: "destructive" });
      }
    } catch (err: any) { toast({ title: "Google sign-in did not open", description: humanErrorMessage(err), variant: "destructive" }); }
    finally { setAuthorizing(false); }
  }

  // ── A2P attestation ───────────────────────────────────────────────────────────
  const [attesting, setAttesting] = useState<string | null>(null);
  async function recordAttestation(gateKey: string, note: string, expiresAt?: string) {
    setAttesting(gateKey);
    try {
      const res = await apiRequest("POST", "/api/admin/ghl-probes/attest", { gateKey, attestationNote: note, expiresAt });
      const data = await res.json();
      if (data.ok) {
        toast({ title: "Recorded", description: "Your name and the date are saved with this check." });
        refetchColdProbe(); refetchSmsProbe();
      } else {
        toast({ title: "Not recorded", description: humanErrorMessage(new Error(data.message)), variant: "destructive" });
      }
    } catch (err: any) { toast({ title: "Not recorded", description: humanErrorMessage(err), variant: "destructive" }); }
    finally { setAttesting(null); }
  }

  // ── Handle OAuth callback query params ────────────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connectedEmail = params.get("gmail_connected");
    const gmailError     = params.get("gmail_error");
    if (connectedEmail) {
      toast({ title: "Gmail connected", description: `Connected as ${connectedEmail}` });
      refetchGmail();
      window.history.replaceState({}, "", window.location.pathname);
    } else if (gmailError) {
      toast({ title: "Gmail not connected", description: "Google sign-in did not finish. Try again.", variant: "destructive" });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const isChanging  = channelMutation.isPending;
  const globalPaused = settings?.outboundGlobalPaused ?? true;
  const isAdmin = user?.role === "admin";
  // Pausing is always safe. Turning a channel back on while outreach is live can start messages at once, so ask first.
  const setChannel = (name: string, patch: Partial<OutboundSettings>, pause: boolean) => {
    if (!pause && !globalPaused) setConfirmChannel({ name, patch });
    else channelMutation.mutate(patch);
  };

  // ── Gate summary values (all pulled from live API data, not front-end guesses) ─
  const encryptionOk  = gmail?.encryptionAvailable ?? null;
  const gmailOk       = gmail?.connected ?? null;
  const coldEmailOk   = coldProbe?.ok ?? null;
  const smsOk         = smsProbe?.ok ?? null;

  const checks: { label: string; ok: Check; loading?: boolean; note?: string }[] = [
    { label: "Saved passwords are encrypted", ok: encryptionOk, loading: gmailLoading, note: encryptionOk === false ? "An administrator needs to add the encryption key on the server." : undefined },
    { label: "Gmail is connected", ok: gmailOk, loading: gmailLoading, note: gmail?.email ?? (gmail ? (gmail.secretsPresent ? "Sign-in is not finished." : "Not set up on the server.") : undefined) },
    { label: "First-contact email address is verified", ok: coldEmailOk, loading: coldProbeLoading, note: coldProbe?.requiredSender },
    { label: "Text number is approved by the phone carriers", ok: smsOk, loading: smsProbeLoading, note: smsProbe ? (smsProbe.smsSendingNumber ? formatPhone(smsProbe.smsSendingNumber) : smsProbe.numberAttestation ? "Confirmed by an administrator." : "No text number found.") : undefined },
    { label: "Daily email limit is set", ok: settings ? settings.outboundDailyEmailCap > 0 : null, loading: settingsLoading, note: settings ? `${settings.outboundDailyEmailCap} a day` : undefined },
    { label: "GoHighLevel updates are signed", ok: null },
    { label: "Mailing address is in email footers", ok: null },
    { label: "Unsubscribe links are signed", ok: null },
  ];
  const failing = checks.filter((check) => check.ok === false);
  const pauseReason = settings?.outboundGlobalPausedReason;

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
      <PageHeader
        title="Outbound Launch Readiness"
        subtitle="What must be true before outreach is switched back on."
      />

      {settingsError && (
        <ReadProblem error={settingsProblem} subject="The outreach settings" onRetry={() => void refetchSettings()} testId="outbound-settings-problem">
          <p className="mt-1">Until it loads, treat outreach as paused.</p>
        </ReadProblem>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3">
        <Shield className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
          <p className="text-sm font-semibold">
            {!settings ? "Outreach status is not known" : globalPaused ? "Outreach is paused. No sequence will send." : "Outreach is live. Active sequences can send."}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {settings && failing.length > 0 ? `${plural(failing.length, "check")} below ${failing.length === 1 ? "has" : "have"} not passed. ` : ""}
            {isAdmin ? "" : "Only an administrator can change this."}
          </p>
        </div>
        <Button
          size="sm"
          variant={globalPaused ? "outline" : "destructive"}
          disabled={!isAdmin || isChanging || !settings}
          data-testid="btn-toggle-global-pause"
          onClick={() => globalPaused ? setConfirmResume(true) : channelMutation.mutate({ outboundGlobalPaused: true })}
        >
          {isChanging ? <Loader2 className="h-3 w-3 animate-spin" /> : globalPaused ? <Unlock className="mr-1 h-3 w-3" /> : <Lock className="mr-1 h-3 w-3" />}
          {globalPaused ? "Resume outreach" : "Pause all outreach"}
        </Button>
      </div>
      <AlertDialog open={confirmResume} onOpenChange={setConfirmResume}>
        <AlertDialogContent data-testid="dialog-confirm-resume">
          <AlertDialogHeader>
            <AlertDialogTitle>Resume outreach?</AlertDialogTitle>
            <AlertDialogDescription>Active sequences can start emailing and texting real contacts as soon as you resume. Channels paused below stay paused.</AlertDialogDescription>
          </AlertDialogHeader>
          {failing.length > 0 && (
            <div className="rounded-md border border-destructive/40 p-3 text-sm" data-testid="list-resume-failing-checks">
              <p className="font-medium">These checks have not passed:</p>
              <ul className="mt-1 list-disc pl-5">{failing.map((check) => <li key={check.label}>{check.label}</li>)}</ul>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Keep paused</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" data-testid="btn-confirm-resume" onClick={() => channelMutation.mutate({ outboundGlobalPaused: false })}>Resume outreach</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ConfirmDialog
        open={!!confirmChannel}
        title={`Turn ${confirmChannel?.name ?? "this"} back on?`}
        description="Outreach is live, so messages can start going to real people straight away."
        confirmLabel="Turn on"
        busy={isChanging}
        onConfirm={() => { if (confirmChannel) channelMutation.mutate(confirmChannel.patch); setConfirmChannel(null); }}
        onClose={() => setConfirmChannel(null)}
        testId="dialog-channel-on"
      />
      <ConfirmDialog
        open={!!confirmCheck}
        title="Record that you checked this?"
        description={confirmCheck?.statement ?? ""}
        confirmLabel="Record it"
        busy={attesting !== null}
        onConfirm={() => { if (confirmCheck) void recordAttestation(confirmCheck.gateKey, confirmCheck.note); setConfirmCheck(null); }}
        onClose={() => setConfirmCheck(null)}
        testId="dialog-record-check"
      />
      <ConfirmDialog
        open={confirmRevoke}
        title="Disconnect Gmail?"
        description="Department email such as onboarding and accounts stops until someone connects Gmail again."
        confirmLabel="Disconnect Gmail"
        destructive
        busy={revokeMutation.isPending}
        onConfirm={() => revokeMutation.mutate(undefined, { onSettled: () => setConfirmRevoke(false) })}
        onClose={() => setConfirmRevoke(false)}
        testId="dialog-disconnect-gmail"
      />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Checks before launch</CardTitle>
          <CardDescription>The last three cannot be checked on this page. Ask an administrator to confirm them on the server.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {checks.map((check) => <GateRow key={check.label} {...check} />)}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Pause one kind of message</CardTitle>
            <CardDescription>{globalPaused ? "Everything is paused above, so these change nothing until outreach is resumed." : "The rest keep sending."}</CardDescription>
          </CardHeader>
          <CardContent>
            {settingsLoading ? (
              <LoadingLine />
            ) : !settings ? (
              <p className="text-sm text-muted-foreground">Not loaded, so nothing can be changed here.</p>
            ) : (
              <div className="divide-y">
                <ChannelToggle label="Pause all email" description="Every outgoing email, including department email."
                  checked={settings.emailChannelPaused} testId="toggle-all-email"
                  onChange={(v) => setChannel("all email", { emailChannelPaused: v }, v)} disabled={!isAdmin || isChanging} />
                <ChannelToggle label="Pause first-contact email" description="Email to people who have not heard from us before."
                  checked={settings.coldEmailChannelPaused} testId="toggle-cold-email-only"
                  onChange={(v) => setChannel("first-contact email", { coldEmailChannelPaused: v }, v)} disabled={!isAdmin || isChanging} />
                <ChannelToggle label="Pause texts" description="Every text sent by a sequence."
                  checked={settings.smsChannelPaused} testId="toggle-sms"
                  onChange={(v) => setChannel("texts", { smsChannelPaused: v }, v)} disabled={!isAdmin || isChanging} />
                <p className="flex items-center justify-between pt-3 text-sm">
                  <span className="text-muted-foreground">First-contact emails sent today</span>
                  <span className="font-medium">{settings.coldEmailSendsToday} of {settings.outboundDailyEmailCap}</span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Gmail</CardTitle>
            <CardDescription>Used for department email, such as onboarding and accounts. Without it, that email does not go out.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {gmailLoading ? <LoadingLine /> : !gmail ? (
              <ReadProblem error={gmailProblem} subject="The Gmail connection" onRetry={() => void refetchGmail()} testId="gmail-status-problem" />
            ) : (
              <>
                <div className="divide-y">
                  <GateRow label="Saved passwords are encrypted" ok={gmail.encryptionAvailable} />
                  <GateRow label="Google sign-in is set up on the server" ok={gmail.secretsPresent} />
                  <GateRow label="Account is connected" ok={gmail.connected} note={gmail.email ? `${gmail.email}${gmail.connectedAt ? `, since ${formatBusinessDate(gmail.connectedAt)}` : ""}` : undefined} />
                </div>
                {gmail.acceptedAliases?.length > 0 && (
                  <p className="text-sm"><span className="text-muted-foreground">Can also send as: </span>{gmail.acceptedAliases.join(", ")}</p>
                )}
                {(!gmail.encryptionAvailable || !gmail.secretsPresent) && (
                  <p className="text-sm text-muted-foreground" data-testid="text-gmail-next-step">
                    Gmail cannot be connected yet. An administrator first {gmail.encryptionAvailable ? "sets up Google sign-in" : "adds the encryption key"} on the server.
                  </p>
                )}
                {gmailVerifyResult && (
                  <p role="status" className={`rounded-md border px-3 py-2 text-sm ${gmailVerifyResult.success ? "" : "border-destructive/40"}`}>
                    {gmailVerifyResult.success ? `Working. Connected as ${gmailVerifyResult.email}.` : "Gmail did not answer. Reconnect it and test again."}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {gmail.encryptionAvailable && gmail.secretsPresent && !gmail.connected && (
                    <Button size="sm" onClick={startGmailOAuth} disabled={authorizing} data-testid="btn-connect-gmail">
                      {authorizing ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <ExternalLink className="mr-1 h-3 w-3" />}
                      Connect Gmail
                    </Button>
                  )}
                  {gmail.connected && (
                    <>
                      <Button size="sm" variant="outline" onClick={verifyGmail} disabled={verifying} data-testid="btn-verify-gmail">
                        {verifying ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <CheckCircle2 className="mr-1 h-3 w-3" />}
                        Test the connection
                      </Button>
                      <Button size="sm" variant="ghost" onClick={startGmailOAuth} disabled={authorizing} data-testid="btn-reconnect-gmail">Reconnect</Button>
                      <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmRevoke(true)}
                        disabled={revokeMutation.isPending} data-testid="btn-revoke-gmail">Disconnect</Button>
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => refetchGmail()} data-testid="btn-refresh-gmail-status">
                    <RefreshCw className="mr-1 h-3 w-3" /> Check again
                  </Button>
                </div>
                <TechnicalDetails testId="details-gmail" label="Technical details" text={[
                  gmail.encryptionDetail,
                  !gmail.encryptionAvailable ? "Generate a key with: openssl rand -hex 32. Save it as CREDENTIAL_ENCRYPTION_KEY and restart the server." : "",
                  !gmail.secretsPresent ? "Create OAuth 2.0 credentials in Google Cloud Console, save GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and restart the server." : "",
                  gmailVerifyResult?.error ?? "",
                ].filter(Boolean).join("\n")} />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">First-contact email address</CardTitle>
            <CardDescription>The website and address that email to new leads comes from, checked with GoHighLevel.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {coldProbeLoading ? <LoadingLine /> : !coldProbe ? (
              <ReadProblem error={coldProblem} subject="The email address check" onRetry={() => void refetchColdProbe()} testId="cold-probe-problem" />
            ) : (
              <>
                <div className="divide-y">
                  <GateRow label="GoHighLevel answered" ok={coldProbe.apiReachable} note={checkedAt(coldProbe.probeTimestamp)} />
                  <GateRow label="Website is verified" ok={coldProbe.domainVerified} note={coldProbe.requiredDomain} />
                  <GateRow label="Address is verified" ok={coldProbe.senderVerified} note={coldProbe.requiredSender} />
                </div>
                {coldProbe.attestation && (
                  <p className="text-sm text-muted-foreground">Confirmed by {coldProbe.attestation.attestedBy} on {formatBusinessDate(coldProbe.attestation.attestedAt)}.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {!coldProbe.ok && isAdmin && (
                    <Button size="sm" variant="outline" disabled={attesting !== null}
                      onClick={() => setConfirmCheck({
                        gateKey: "cold_email_verified",
                        note: `Domain ${coldProbe.requiredDomain} and sender ${coldProbe.requiredSender} manually verified in GHL Settings → Email`,
                        statement: `Only do this if you opened the email settings in GoHighLevel and saw that ${coldProbe.requiredSender} is verified. Your name and today's date are saved, and this check will pass.`,
                      })}
                      data-testid="btn-attest-cold-email">
                      I checked this in GoHighLevel
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => refetchColdProbe()} data-testid="btn-refresh-cold-probe">
                    <RefreshCw className="mr-1 h-3 w-3" /> Check again
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Text messages</CardTitle>
            <CardDescription>Phone carriers must approve business texting before any text is sent. GoHighLevel cannot tell us that, so an administrator confirms it.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {smsProbeLoading ? <LoadingLine /> : !smsProbe ? (
              <ReadProblem error={smsProblem} subject="The text message check" onRetry={() => void refetchSmsProbe()} testId="sms-probe-problem" />
            ) : (
              <>
                <div className="divide-y">
                  <GateRow label="GoHighLevel answered" ok={smsProbe.apiReachable} />
                  <GateRow label="There is a number that can text" ok={smsProbe.smsCapable || !!smsProbe.numberAttestation} note={smsProbe.smsSendingNumber ? formatPhone(smsProbe.smsSendingNumber) : undefined} />
                  <GateRow label="Carriers approved our texting" ok={smsProbe.a2pApprovalAttested} />
                </div>
                {smsProbe.a2pAttestation && (
                  <p className="text-sm text-muted-foreground">Confirmed by {smsProbe.a2pAttestation.attestedBy} on {formatBusinessDate(smsProbe.a2pAttestation.attestedAt)}.</p>
                )}
                <p className="text-sm text-muted-foreground">Even then, a text only goes to someone who agreed in writing to get them.</p>
                <div className="flex flex-wrap gap-2">
                  {!smsProbe.a2pApprovalAttested && isAdmin && (
                    <Button size="sm" variant="outline" disabled={attesting !== null}
                      onClick={() => setConfirmCheck({
                        gateKey: "ghl_sms_a2p_approved",
                        note: "A2P 10DLC campaign approval manually verified in GHL Settings → Phone Numbers → Campaigns",
                        statement: "Only do this if you opened the phone number settings in GoHighLevel and saw that the texting registration is approved. Your name and today's date are saved, and this check will pass.",
                      })}
                      data-testid="btn-attest-a2p">
                      I checked this in GoHighLevel
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => refetchSmsProbe()} data-testid="btn-refresh-sms-probe">
                    <RefreshCw className="mr-1 h-3 w-3" /> Check again
                  </Button>
                </div>
                <TechnicalDetails testId="details-sms-probe" label="Technical details" text={smsProbe.probeError} />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <WebsiteEmailLaneCard canControl={isAdmin} />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">How each message is sent</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-3 text-sm">
            <div><dt className="font-medium">First-contact email</dt><dd className="text-muted-foreground">Comes from Scott&apos;s address through our mail server, with an unsubscribe link.</dd></div>
            <div><dt className="font-medium">Department email</dt><dd className="text-muted-foreground">Comes from accounts, onboarding or security through Gmail only. If Gmail is down, it does not go out another way.</dd></div>
            <div><dt className="font-medium">Texts</dt><dd className="text-muted-foreground">Go through GoHighLevel once the number is approved.</dd></div>
          </dl>
          <p className="mt-3 text-sm text-muted-foreground">
            Email address checks used today: {zbUsage ? zbUsage.usedToday.toLocaleString("en-US") : zbUsageLoading ? "loading" : "not known"}.
          </p>
          <div className="mt-3">
            <TechnicalDetails testId="details-send-safety" label="Technical details" text={[
              pauseReason ? `Pause reason: ${pauseReason}` : "",
              coldProbe ? `Email check method: ${coldProbe.method}` : "",
              smsProbe ? `Text check method: ${smsProbe.method}` : "",
              "Each sequence step has one key (seq-{enrollId}-s{stepOrder}), so a step already sent is skipped, never sent twice.",
              "GoHighLevel webhooks are verified (Ed25519, or HMAC-SHA256 for older ones) before duplicates are dropped by SHA-256 hash. Events older than 5 minutes are rejected.",
              "GHL_WEBHOOK_SIGNATURE_PUBLIC_KEY holds the Ed25519 key from the GoHighLevel Marketplace portal.",
              "Tables: outbound_send_log and webhook_event_log (migration 0076), outbound_admin_attestations (migration 0077).",
              "Email address checks are counted per UTC day; the app sets no daily ceiling on them.",
            ].filter(Boolean).join("\n")} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
