import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Copy, Loader2, Smartphone } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

/** Setting up an authenticator app, shared by the Security page and the required set-up screen. */
export function TwoFactorEnroll({ onStart, onStop, onDone }: { onStart?: () => void; onStop?: () => void; onDone?: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [enrollStep, setEnrollStep] = useState<"idle" | "scan" | "done">("idle");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const enrollMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/auth/totp/enroll");
      return res.json();
    },
    onSuccess: (data) => {
      setQrDataUrl(data.qrDataUrl);
      setSecret(data.secret);
      setEnrollStep("scan");
      onStart?.();
    },
    onError: (err: Error) => {
      toast({ title: "Setup could not start", description: requestProblem(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async (code: string) => {
      const res = await apiRequest("POST", "/api/auth/totp/confirm", { code });
      return res.json();
    },
    onSuccess: (data) => {
      setBackupCodes(data.backupCodes);
      setEnrollStep("done");
      queryClient.invalidateQueries({ queryKey: ["/api/auth/totp/status"] });
      toast({ title: "Two-factor authentication is on" });
    },
    onError: (err: Error) => {
      toast({ title: "Code not accepted", description: requestProblem(err, "Enter the newest code from your app, then try again."), variant: "destructive" });
    },
  });

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { toast({ title: "Could not copy", description: "Select the text and copy it by hand.", variant: "destructive" }); return false; }
  };

  const copySecret = async () => {
    if (!await copyText(secret)) return;
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const copyBackupCodes = async () => {
    if (await copyText(backupCodes.join("\n"))) toast({ title: "Backup codes copied" });
  };

  return (
    <>
      {enrollStep === "idle" && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            You need an authenticator app on your phone, such as Google Authenticator or Authy.
          </p>
          <Button onClick={() => enrollMutation.mutate()} disabled={enrollMutation.isPending} data-testid="button-enable-2fa">
            {enrollMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Smartphone className="w-4 h-4 mr-2" />}
            Set up authenticator app
          </Button>
        </div>
      )}

      {enrollStep === "scan" && (
        <div className="space-y-4">
          <Alert>
            <Smartphone className="w-4 h-4" />
            <AlertDescription>
              Scan this QR code with your authenticator app, then enter the 6-digit code below to confirm setup.
            </AlertDescription>
          </Alert>
          <div className="flex flex-col items-center gap-4">
            {qrDataUrl && (
              <img src={qrDataUrl} alt="QR code for your authenticator app" className="w-48 h-48 rounded-lg border" data-testid="img-qr-code" />
            )}
            <div className="w-full space-y-2">
              <Label>Can't scan? Enter this key in the app:</Label>
              <div className="flex gap-2">
                <Input
                  value={secret}
                  readOnly
                  className="min-h-11 font-mono text-base sm:text-sm"
                  data-testid="input-totp-secret"
                />
                <Button variant="outline" size="icon" aria-label="Copy secret" onClick={copySecret} data-testid="button-copy-secret">
                  {copiedSecret ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="totp-code">6-digit code</Label>
            <div className="flex gap-2">
              <Input
                id="totp-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                maxLength={6}
                className="font-mono text-lg tracking-widest max-w-[160px]"
                data-testid="input-totp-code"
              />
              <Button
                onClick={() => confirmMutation.mutate(totpCode)}
                disabled={totpCode.length !== 6 || confirmMutation.isPending}
                data-testid="button-verify-totp"
              >
                {confirmMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Turn on
              </Button>
            </div>
          </div>
          <Button variant="ghost" onClick={() => { setEnrollStep("idle"); setTotpCode(""); onStop?.(); }} data-testid="button-cancel-2fa-setup">
            Cancel
          </Button>
        </div>
      )}

      {enrollStep === "done" && backupCodes.length > 0 && (
        <div className="space-y-4">
          <Alert className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <AlertDescription className="text-amber-800 dark:text-amber-300">
              <strong>Save your backup codes now.</strong> They will not be shown again. Each one signs you in once if you lose your phone.
            </AlertDescription>
          </Alert>
          <div className="bg-muted rounded-lg p-4 font-mono text-sm space-y-1" data-testid="div-backup-codes">
            {backupCodes.map((code, i) => (
              <div key={i} className="text-center" data-testid={`text-backup-code-${i}`}>{code}</div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={copyBackupCodes} data-testid="button-copy-backup-codes">
              <Copy className="w-4 h-4 mr-2" />
              Copy codes
            </Button>
            <Button onClick={() => { setEnrollStep("idle"); setBackupCodes([]); onStop?.(); onDone?.(); }} data-testid="button-done-2fa">
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Done
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
