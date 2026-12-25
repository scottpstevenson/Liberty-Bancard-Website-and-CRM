import { useState } from "react";
import { humanErrorMessage } from "@/lib/api-error";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function MobileLogin() {
  const { login, isLoggingIn } = useAuth();
  const [, setLocation] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const result = await login({ email, password });
      // This short form has no step for a sign-in code; without this the account would come straight back here.
      if ((result as { mfa_required?: boolean } | undefined)?.mfa_required) setError("This account also needs a sign-in code. Use the full sign-in page below.");
      else setLocation("/mobile");
    } catch (err: any) {
      setError(humanErrorMessage(err, "You were not signed in. Check your connection, then try again."));
    }
  }

  return (
    <main className="crm-theme flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-8">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold">Sign in to Liberty</h1>
        <p className="mt-1 text-sm text-muted-foreground">The staff app for contacts, deals and tasks on your phone.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mobile-email">Email</Label>
            <Input id="mobile-email" data-testid="input-email" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mobile-password">Password</Label>
            <div className="relative">
              <Input id="mobile-password" data-testid="input-password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-12" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-foreground">
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-destructive" role="alert" data-testid="text-login-error">{error}</p>}
          <Button data-testid="button-login" type="submit" disabled={isLoggingIn} className="min-h-11 w-full">
            {isLoggingIn && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{isLoggingIn ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <div className="mt-4 flex flex-col items-start text-sm">
          <a href="/forgot-password" className="inline-flex min-h-11 items-center underline">Forgot your password?</a>
          <a href="mailto:support@libertybancard.com" className="inline-flex min-h-11 items-center underline">Contact support</a>
          <a href="/dashboard" className="inline-flex min-h-11 items-center underline">Go to the full CRM</a>
        </div>
      </div>
    </main>
  );
}
