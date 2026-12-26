import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import logoBlue from "@/assets/logo-blue.png";
import logoWhite from "@/assets/logo-white-420.png";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The one look for every partner sign-in and password page. */
export function PartnerAuthCard({ title, description, children, footer, titleTestId }: { title: string; description?: string; children: ReactNode; footer?: ReactNode; titleTestId?: string }) {
  return (
    <main className="auth-page flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2">
          <Link href="/" data-testid="logo-partner-login">
            <img src={logoBlue} alt="Liberty Bancard" className="h-12 object-contain dark:hidden" /><img src={logoWhite} alt="Liberty Bancard" className="hidden h-12 object-contain dark:block" />
          </Link>
          <p className="text-sm text-muted-foreground">Partner portal</p>
        </div>
        <Card><CardHeader className="space-y-1">
          <h1 className="break-words text-center text-2xl font-semibold leading-tight tracking-tight" data-testid={titleTestId}>{title}</h1>
          {description && <CardDescription className="text-center">{description}</CardDescription>}
        </CardHeader><CardContent className="space-y-4">{children}</CardContent></Card>
        {footer}
      </div>
    </main>
  );
}

export function Problem({ children, testId }: { children: string; testId?: string }) {
  return children ? <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" data-testid={testId}>{children}</p> : null;
}

export function PasswordFields({ minimum, busy, problem, onSave }: { minimum: number; busy: boolean; problem: string; onSave: (password: string) => void }) {
  const [password, setPassword] = useState(""), [again, setAgain] = useState(""), [mistake, setMistake] = useState("");
  return (
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault();
      const wrong = password.length < minimum ? `Use at least ${minimum} characters.` : password !== again ? "The two passwords are not the same." : "";
      setMistake(wrong);
      if (!wrong) onSave(password);
    }}>
      <Problem testId="text-password-error">{mistake || problem}</Problem>
      <div className="space-y-2"><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" className="min-h-11 text-base md:text-sm" value={password} onChange={e => setPassword(e.target.value)} required data-testid="input-new-password" /></div>
      <div className="space-y-2"><Label htmlFor="confirm-password">New password again</Label><Input id="confirm-password" type="password" autoComplete="new-password" className="min-h-11 text-base md:text-sm" value={again} onChange={e => setAgain(e.target.value)} required data-testid="input-confirm-password" /></div>
      <Button type="submit" className="min-h-11 w-full" disabled={busy} data-testid="button-set-password">{busy ? "Saving…" : "Save password"}</Button>
    </form>
  );
}
