import { useState, useEffect } from "react";
import { useLocation, Link } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Shield, Mail, Lock, Smartphone, KeyRound, CreditCard, ExternalLink } from "lucide-react";
import { SiGoogle } from "react-icons/si";
import logoBlue from "@/assets/logo-blue.png";
import { SEO } from "@/components/SEO";
import { AuthNotice } from "@/components/auth/AuthFrame";
import { humanErrorMessage } from "@/lib/api-error";
import { MERCHANT_PAYMENTS_PATH } from "@shared/merchant-access";

export default function Login() {
  const [, setLocation] = useLocation();
  const { login, isLoggingIn, loginError, user, verifyMfa, isVerifyingMfa } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [rememberDevice, setRememberDevice] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlError = params.get("error");
    // Never show words taken from the address: anyone could write them into a link.
    if (urlError) setError("That way of signing in is not available. Use your email and password.");

    // Show session-expired message if redirected due to session expiry
    const logoutReason = sessionStorage.getItem("auth_logout_reason");
    if (logoutReason === "session_expired") {
      setError("Your session ended. Sign in again.");
      sessionStorage.removeItem("auth_logout_reason");
    } else if (logoutReason === "session_invalidated") {
      setError("An administrator signed you out. Sign in again.");
      sessionStorage.removeItem("auth_logout_reason");
    }
  }, []);

  if (user) {
    setLocation("/dashboard");
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const result = await login({ email, password });
      if ((result as any)?.mfa_required) {
        setMfaRequired(true);
      } else {
        setLocation("/dashboard");
      }
    } catch (err: any) {
      setError(humanErrorMessage(err, "Sign-in did not work. Try again."));
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await verifyMfa({ code: mfaCode, rememberDevice });
      setLocation("/dashboard");
    } catch (err: any) {
      setError(humanErrorMessage(err, "That code did not work. Try the newest one."));
    }
  };

  if (mfaRequired) {
    return (
      <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Link href="/">
              <img src={logoBlue} alt="Liberty Bancard" className="h-12 object-contain cursor-pointer" data-testid="logo-login" />
            </Link>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Smartphone className="w-4 h-4" />
              <span className="text-sm">Two-step sign-in</span>
            </div>
          </div>

          <Card>
            <CardHeader className="space-y-1">
              <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-mfa-title">Enter your code</h1>
              <CardDescription className="text-center">
                Enter the 6-digit code from your authenticator app, or use a backup code.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                {(error || loginError) && (
                  <AuthNotice tone="problem" testId="text-mfa-error">{error || humanErrorMessage(loginError)}</AuthNotice>
                )}

                <div className="space-y-2">
                  <Label htmlFor="mfa-code">Code</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="mfa-code"
                      type="text"
                      inputMode="numeric"
                      placeholder="000000"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      className="pl-10 font-mono tracking-widest text-center text-lg"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                      data-testid="input-mfa-code"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2" data-testid="checkbox-remember-device">
                  <Checkbox
                    id="remember-device"
                    checked={rememberDevice}
                    onCheckedChange={(checked) => setRememberDevice(checked === true)}
                    data-testid="input-remember-device"
                  />
                  <Label htmlFor="remember-device" className="text-sm font-normal cursor-pointer">
                    Remember this device for 30 days
                  </Label>
                </div>

                <Button type="submit" className="w-full" disabled={!mfaCode || isVerifyingMfa} data-testid="button-verify-mfa">
                  {isVerifyingMfa ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      Checking…
                    </>
                  ) : (
                    "Sign in"
                  )}
                </Button>
              </form>

              <p className="text-center text-sm text-muted-foreground">Lost the app? Type a backup code instead.</p>

              <Button
                variant="ghost"
                className="w-full text-sm"
                onClick={() => { setMfaRequired(false); setError(""); setMfaCode(""); }}
                data-testid="button-back-to-login"
              >
                Back to Sign In
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
      <SEO title="Sign In" description="Sign in to your Liberty Bancard merchant or partner dashboard to manage your payment processing account." path="/login" noindex />
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3">
          <Link href="/">
            <img src={logoBlue} alt="Liberty Bancard" className="h-12 object-contain cursor-pointer" data-testid="logo-login" />
          </Link>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Shield className="w-4 h-4" />
            <span className="text-sm">Secure Login</span>
          </div>
        </div>

        <Card>
          <CardHeader className="space-y-1">
            <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-login-title">Sign In</h1>
            <CardDescription className="text-center">
              Access your Liberty Bancard account, onboarding and support.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              {(error || loginError) && (
                <AuthNotice tone="problem" testId="text-login-error">{error || humanErrorMessage(loginError)}</AuthNotice>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10"
                    required
                    data-testid="input-email"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 pr-20"
                    required
                    data-testid="input-password"
                  />
                  <button type="button" className="absolute right-0 top-1/2 min-h-11 -translate-y-1/2 rounded-md px-3 text-sm font-medium text-primary underline-offset-4 hover:underline" aria-pressed={showPassword} aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(shown => !shown)} data-testid="button-show-password">{showPassword ? "Hide" : "Show"}</button>
                </div>
              </div>

              <div className="flex justify-end">
                <Link href="/forgot-password" className="-my-3 inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline" data-testid="link-forgot-password">
                  Forgot password?
                </Link>
              </div>

              <Button type="submit" className="w-full" disabled={isLoggingIn} data-testid="button-login">
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Signing in…
                  </>
                ) : (
                  "Sign In"
                )}
              </Button>
            </form>

          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <CreditCard className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-semibold">Payarc payments dashboard</h2>
              <p className="text-sm text-muted-foreground">
                For businesses with a Payarc account. Use your payment dashboard login for transactions, deposits and statements.
              </p>
              <a href={MERCHANT_PAYMENTS_PATH} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline" data-testid="link-payments-sign-in">
                Open payments dashboard <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          By signing in, you agree to our{" "}
          <Link href="/terms" className="underline">Terms of Service</Link>{" "}
          and{" "}
          <Link href="/privacy-policy" className="underline">Privacy Policy</Link>
        </p>
      </div>
    </main>
  );
}
