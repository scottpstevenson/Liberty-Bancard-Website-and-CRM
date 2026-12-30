import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TwoFactorEnroll } from "@/components/auth/TwoFactorEnroll";
import { PageTitle } from "@/components/ui/page-header";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { formatBusinessDate } from "@shared/crm-format";
import { ShieldCheck, ShieldOff, Smartphone, Copy, KeyRound, Trash2, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

interface TotpStatus {
  enabled: boolean;
  trustedDeviceCount: number;
  trustedDevices: Array<{ name: string; expiresAt: string }>;
  backupCodesRemaining: number;
}

export default function SecuritySettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [enrolling, setEnrolling] = useState(false);
  const [disableDialogOpen, setDisableDialogOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [regenDialogOpen, setRegenDialogOpen] = useState(false);
  const [regenPassword, setRegenPassword] = useState("");
  const [regenCodes, setRegenCodes] = useState<string[]>([]);

  const { data: status, isLoading, isError, refetch } = useQuery<TotpStatus>({
    queryKey: ["/api/auth/totp/status"],
  });

  const disableMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiRequest("POST", "/api/auth/totp/disable", { password });
      return res.json();
    },
    onSuccess: () => {
      setDisableDialogOpen(false);
      setDisablePassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/auth/totp/status"] });
      toast({ title: "Two-factor authentication is off", description: "Your password alone now signs you in." });
    },
    onError: (err: Error) => {
      toast({ title: "Two-factor is still on", description: requestProblem(err, "Nothing was confirmed. Check your password, then try again."), variant: "destructive" });
    },
  });

  const regenMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiRequest("POST", "/api/auth/totp/regenerate-backup-codes", { password });
      return res.json();
    },
    onSuccess: (data) => {
      setRegenCodes(data.backupCodes);
      setRegenPassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/auth/totp/status"] });
      toast({ title: "New backup codes ready", description: "The old codes no longer work." });
    },
    onError: (err: Error) => {
      toast({ title: "Backup codes not replaced", description: requestProblem(err, "Nothing was confirmed. Check your password, then try again."), variant: "destructive" });
    },
  });

  const clearDevicesMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", "/api/auth/totp/trusted-devices");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/totp/status"] });
      toast({ title: "Trusted devices removed", description: "Each device will ask for a code next time." });
    },
    onError: (err: Error) => {
      toast({ title: "Trusted devices not removed", description: requestProblem(err, "Nothing was confirmed. Try again."), variant: "destructive" });
    },
  });

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { toast({ title: "Could not copy", description: "Select the text and copy it by hand.", variant: "destructive" }); return false; }
  };

  if (isLoading) {
    return (
      <div role="status" aria-label="Loading security settings" className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  // Never show "Off" when the real setting is unknown.
  if (isError || !status) return <CrmDataState state="unavailable" message="Your security settings could not be loaded. Nothing was changed." onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6 max-w-2xl" data-testid="page-security-settings">
      <div>
        <PageTitle data-testid="text-security-title">Security</PageTitle>
      </div>

      <Card data-testid="card-2fa">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {status?.enabled ? (
                <ShieldCheck className="w-6 h-6 text-green-700 dark:text-green-400" />
              ) : (
                <ShieldOff className="w-6 h-6 text-muted-foreground" />
              )}
              <div>
                <CardTitle className="text-lg leading-tight">Two-factor authentication</CardTitle>
                <CardDescription>Asks for a code from your phone as well as your password.</CardDescription>
              </div>
            </div>
            <Badge
              variant={status?.enabled ? "default" : "secondary"}
              className={status?.enabled ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-200" : ""}
              data-testid="badge-2fa-status"
            >
              {status?.enabled ? "On" : "Off"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {(!status.enabled || enrolling) && <TwoFactorEnroll onStart={() => setEnrolling(true)} onStop={() => setEnrolling(false)} />}

          {status.enabled && !enrolling && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Backup codes remaining</span>
                <span className="font-medium" data-testid="text-backup-codes-remaining">{status.backupCodesRemaining} of 8</span>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button
                  variant="outline"
                  onClick={() => { setRegenCodes([]); setRegenPassword(""); setRegenDialogOpen(true); }}
                  data-testid="button-regen-backup-codes"
                >
                  <KeyRound className="w-4 h-4 mr-2" />
                  Get new backup codes
                </Button>
                <Button variant="destructive" onClick={() => setDisableDialogOpen(true)} data-testid="button-disable-2fa">
                  <ShieldOff className="w-4 h-4 mr-2" />
                  Turn off two-factor
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {status?.enabled && status.trustedDeviceCount > 0 && (
        <Card data-testid="card-trusted-devices">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Smartphone className="w-5 h-5" />
              Trusted devices
            </CardTitle>
            <CardDescription>
              These devices do not ask for a code when you sign in, for up to 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {status.trustedDevices.map((device, i) => (
                <div key={i} className="flex items-center justify-between p-3 rounded-lg border text-sm" data-testid={`row-trusted-device-${i}`}>
                  <div>
                    <div className="font-medium" data-testid={`text-device-name-${i}`}>{device.name}</div>
                    <div className="text-xs text-muted-foreground">
                      Trusted until {formatBusinessDate(device.expiresAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              onClick={() => clearDevicesMutation.mutate()}
              disabled={clearDevicesMutation.isPending}
              data-testid="button-clear-trusted-devices"
            >
              {clearDevicesMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Remove all trusted devices
            </Button>
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground" data-testid="card-recovery">Lost your authenticator app? Use a backup code, or ask an administrator to reset two-factor for you.</p>

      <Dialog open={regenDialogOpen} onOpenChange={(open) => { setRegenDialogOpen(open); if (!open) { setRegenCodes([]); setRegenPassword(""); } }}>
        <DialogContent data-testid="dialog-regen-backup-codes">
          <DialogHeader>
            <DialogTitle>Get new backup codes?</DialogTitle>
            <DialogDescription>
              Your current codes stop working and you get 8 new ones. Enter your password to confirm.
            </DialogDescription>
          </DialogHeader>
          {regenCodes.length === 0 ? (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="regen-password">Password</Label>
                <Input
                  id="regen-password"
                  type="password"
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  autoComplete="current-password"
                  data-testid="input-regen-password"
                  onKeyDown={(e) => { if (e.key === "Enter" && regenPassword) regenMutation.mutate(regenPassword); }}
                />
              </div>
              <DialogFooter className="crm-dialog-footer gap-2">
                <Button variant="outline" onClick={() => { setRegenDialogOpen(false); setRegenPassword(""); }} data-testid="button-cancel-regen">
                  Cancel
                </Button>
                <Button
                  onClick={() => regenMutation.mutate(regenPassword)}
                  disabled={!regenPassword || regenMutation.isPending}
                  data-testid="button-confirm-regen"
                >
                  {regenMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <KeyRound className="w-4 h-4 mr-2" />}
                  Get new codes
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <Alert className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <AlertDescription className="text-amber-800 dark:text-amber-300">
                  <strong>Save these codes now.</strong> They will not be shown again. Each one works once.
                </AlertDescription>
              </Alert>
              <div className="bg-muted rounded-lg p-4 font-mono text-sm space-y-1" data-testid="div-regen-backup-codes">
                {regenCodes.map((code, i) => (
                  <div key={i} className="text-center" data-testid={`text-regen-code-${i}`}>{code}</div>
                ))}
              </div>
              <DialogFooter className="crm-dialog-footer gap-2">
                <Button
                  variant="outline"
                  onClick={async () => {
                    if (await copyText(regenCodes.join("\n"))) toast({ title: "Backup codes copied" });
                  }}
                  data-testid="button-copy-regen-codes"
                >
                  <Copy className="w-4 h-4 mr-2" />
                  Copy codes
                </Button>
                <Button onClick={() => { setRegenDialogOpen(false); setRegenCodes([]); }} data-testid="button-done-regen">
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Done
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={disableDialogOpen} onOpenChange={setDisableDialogOpen}>
        <DialogContent data-testid="dialog-disable-2fa">
          <DialogHeader>
            <DialogTitle>Turn off two-factor authentication?</DialogTitle>
            <DialogDescription>
              Your password alone will sign you in, so anyone who learns it can use your account. Enter your password to confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="disable-password">Password</Label>
              <Input
                id="disable-password"
                type="password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                autoComplete="current-password"
                data-testid="input-disable-password"
              />
            </div>
          </div>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button variant="outline" onClick={() => { setDisableDialogOpen(false); setDisablePassword(""); }} data-testid="button-cancel-disable-2fa">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => disableMutation.mutate(disablePassword)}
              disabled={!disablePassword || disableMutation.isPending}
              data-testid="button-confirm-disable-2fa"
            >
              {disableMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Turn off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
