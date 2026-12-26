import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";
import { formatBusinessDate, formatBusinessDateTime, formatPhone } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ReadProblem } from "@/components/crm/ReadAge";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { GMAIL_KEY, SENDING_CONNECTIONS, useColdEmailProbe, useGmailStatus, useSmsProbe } from "./outreach-checks";

interface GmailVerifyResult { success: boolean; email?: string; error?: string }
interface GmailAuthorizeResult { authUrl: string; redirectUri: string }

/** Google sends the person back to the old readiness address with the result in the link. Say what happened and open Connections. */
export function useGmailReturn() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const email = params.get("gmail_connected"), problem = params.get("gmail_error");
    if (!email && !problem) return;
    if (email) {
      toast({ title: "Gmail connected", description: `Connected as ${email}` });
      void qc.invalidateQueries({ queryKey: GMAIL_KEY });
    } else toast({ title: "Gmail not connected", description: "Google sign-in did not finish. Try again.", variant: "destructive" });
    navigate(SENDING_CONNECTIONS, { replace: true });
  }, []);
}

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

function LoadingLine() {
  return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</p>;
}

const checkedAt = (iso: string) => `Checked ${formatBusinessDateTime(iso)}`;

/** Gmail, the first-contact address and the text number: each one's state, and the button that fixes it. */
export function SendingConnections() {
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [confirmCheck, setConfirmCheck] = useState<{ gateKey: string; note: string; statement: string } | null>(null);
  const { toast } = useToast();
  const isAdmin = useAuth().user?.role === "admin";
  const qc = useQueryClient();
  const { data: gmail, isLoading: gmailLoading, error: gmailProblem, refetch: refetchGmail } = useGmailStatus();
  const { data: coldProbe, isLoading: coldProbeLoading, error: coldProblem, refetch: refetchColdProbe } = useColdEmailProbe();
  const { data: smsProbe, isLoading: smsProbeLoading, error: smsProblem, refetch: refetchSmsProbe } = useSmsProbe();
  const revokeMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/admin/gmail-oauth/revoke"),
    onSuccess: () => { toast({ title: "Gmail disconnected" }); qc.invalidateQueries({ queryKey: GMAIL_KEY }); },
    onError: (err: any) => toast({ title: "Gmail not disconnected", description: humanErrorMessage(err), variant: "destructive" }),
  });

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

  return <>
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
  </>;
}
