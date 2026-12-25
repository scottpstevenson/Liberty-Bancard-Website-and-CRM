import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import logoBlue from "@/assets/logo-blue.png";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The logo, one card and one heading that every page outside the CRM sign-in shares. */
export function AuthFrame({ title, titleTestId, description, logoTestId, children }: {
  title: string; titleTestId?: string; description?: string; logoTestId?: string; children: ReactNode;
}) {
  useEffect(() => {
    // A newer link pasted into this tab can change only the part after #. A fresh page reads the new token.
    const reloadForNewLink = () => { if (new URLSearchParams(window.location.hash.slice(1)).has("token")) window.location.reload(); };
    window.addEventListener("hashchange", reloadForNewLink);
    return () => window.removeEventListener("hashchange", reloadForNewLink);
  }, []);
  return (
    <main className="auth-page flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <Link href="/" className="mx-auto flex min-h-11 w-fit items-center">
          <img src={logoBlue} alt="Liberty Bancard" className="h-12 object-contain" data-testid={logoTestId} />
        </Link>
        <Card>
          <CardHeader className="space-y-1">
            <h1 className="text-center text-2xl font-semibold leading-tight tracking-tight" data-testid={titleTestId}>{title}</h1>
            {description && <CardDescription className="text-center">{description}</CardDescription>}
          </CardHeader>
          <CardContent className="space-y-4">{children}</CardContent>
        </Card>
      </div>
    </main>
  );
}

export function AuthNotice({ tone, children, testId }: { tone: "problem" | "done"; children: ReactNode; testId?: string }) {
  const Icon = tone === "problem" ? AlertTriangle : CheckCircle2;
  return (
    <div role={tone === "problem" ? "alert" : "status"} data-testid={testId}
      className={`flex items-start gap-2 rounded-md p-3 text-sm ${tone === "problem" ? "bg-destructive/10 text-red-700 dark:text-red-300" : "bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400"}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{children}</span>
    </div>
  );
}

function PasswordField({ label, value, onChange, hint, testId, autoFocus }: { label: string; value: string; onChange: (value: string) => void; hint?: string; testId?: string; autoFocus?: boolean }) {
  const id = useId(), [shown, setShown] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input id={id} type={shown ? "text" : "password"} autoComplete="new-password" required autoFocus={autoFocus} className="pr-12" value={value}
          aria-describedby={hint ? `${id}-hint` : undefined} onChange={(event) => onChange(event.target.value)} data-testid={testId} />
        <button type="button" className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Two matching passwords. `onSave` returns why it was refused, or null when it worked. */
export function SetPasswordForm({ saveLabel, busyLabel, onSave, errorTestId, saveTestId, children }: {
  saveLabel: string; busyLabel: string; onSave: (password: string) => Promise<string | null>; errorTestId?: string; saveTestId?: string; children?: ReactNode;
}) {
  const [password, setPassword] = useState(""), [again, setAgain] = useState("");
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 6) return setProblem("Use at least 6 characters.");
    if (password !== again) return setProblem("The two passwords do not match.");
    setProblem("");
    setBusy(true);
    const refused = await onSave(password);
    setBusy(false);
    if (refused) setProblem(refused);
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {problem && <AuthNotice tone="problem" testId={errorTestId}>{problem}</AuthNotice>}
      <PasswordField label="New password" hint="At least 6 characters." value={password} onChange={setPassword} testId="input-password" autoFocus />
      <PasswordField label="Confirm password" value={again} onChange={setAgain} testId="input-confirm-password" />
      <Button type="submit" className="w-full" disabled={busy} data-testid={saveTestId}>
        {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />{busyLabel}</> : saveLabel}
      </Button>
      {children}
    </form>
  );
}
