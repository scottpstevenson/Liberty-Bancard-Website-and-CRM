import { useState, useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Mail, Lock, Shield, Handshake, CheckCircle } from "lucide-react";
import logoBlue from "@/assets/logo-blue.png";
import logoWhite from "@/assets/logo-white-420.png";
import { SEO } from "@/components/SEO";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

type PartnerLoginView = "login" | "forgot" | "reset" | "set-password";

function PartnerLogo(props: { "data-testid": string }) {
  return <span {...props}>
    <img src={logoBlue} alt="Liberty Bancard" className="h-12 object-contain dark:hidden" />
    <img src={logoWhite} alt="Liberty Bancard" className="hidden h-12 object-contain dark:block" />
  </span>;
}

export default function PartnerLogin() {
  const [initialAction] = useState(() => {
    const action = new URLSearchParams(window.location.hash.slice(1)).get("action");
    const legacy = ["token", "reset", "invite", "code"].some(key => new URLSearchParams(window.location.search).has(key));
    const token = captureAuthActionToken();
    return { action, token, legacy };
  });
  const [view, setView] = useState<PartnerLoginView>(() => initialAction.token && initialAction.action === "reset" ? "reset" : initialAction.token && initialAction.action === "invite" ? "set-password" : "login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSubmitted, setForgotSubmitted] = useState(false);

  const [resetToken, setResetToken] = useState<string | null>(() => initialAction.action === "reset" ? initialAction.token : null);
  const [inviteToken, setInviteToken] = useState<string | null>(() => initialAction.action === "invite" ? initialAction.token : null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetSuccess, setResetSuccess] = useState(false);

  // A partner login returns a partner summary, not the authenticated actor.
  // Start the portal with a fresh session read, including after an anonymous visit.
  useEffect(() => {
    fetch("/api/partners/me", { credentials: "include" })
      .then(res => { if (res.ok) return res.json(); throw new Error("no session"); })
      .then(() => { window.location.replace("/partner-portal"); })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/partners/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Sign in failed. Check your email and password.");
        return;
      }
      window.location.replace("/partner-portal");
    } catch {
      setError("Not sent. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/partners/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "The link was not sent. Try again.");
        return;
      }
      setForgotSubmitted(true);
    } catch {
      setError("Not sent. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/partners/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Your password was not saved. The link may have expired; ask for a new one.");
        return;
      }
      setResetSuccess(true);
    } catch {
      setError("Not sent. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/partners/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: inviteToken, password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Your password was not saved. The invitation may have expired; ask Liberty for a new one.");
        return;
      }
      setResetSuccess(true);
    } catch {
      setError("Not sent. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "set-password") {
    return (
      <>
      <SEO title="Partner Sign In" description="Sign in to your Liberty Bancard partner portal." noindex />
      <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Link href="/">
              <PartnerLogo data-testid="logo-partner-login" />
            </Link>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Handshake className="w-4 h-4" />
              <span className="text-sm">Partner portal</span>
            </div>
          </div>

          <Card className="border-border">
            <CardHeader className="space-y-1">
              <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-set-password-title">
                {resetSuccess ? "Password saved" : "Create your password"}
              </h1>
              <CardDescription className="text-center">
                {resetSuccess
                  ? "Your account is ready. You can sign in now."
                  : "Choose a password for your partner account."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {resetSuccess ? (
                <div className="text-center space-y-4">
                  <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
                  <Button className="w-full" onClick={() => setView("login")} data-testid="button-go-to-login">
                    Sign in
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSetPassword} className="space-y-4">
                  {error && (
                    <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md" data-testid="text-set-password-error">
                      {error}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="new-password">New password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="new-password"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-new-password"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">Confirm password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="confirm-password"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-confirm-password"
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting} data-testid="button-set-password">
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Saving password…</> : "Save password"}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
      </>
    );
  }

  if (view === "reset") {
    return (
      <>
      <SEO title="Partner Sign In" description="Sign in to your Liberty Bancard partner portal." noindex />
      <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Link href="/">
              <PartnerLogo data-testid="logo-partner-reset" />
            </Link>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Handshake className="w-4 h-4" />
              <span className="text-sm">Partner portal</span>
            </div>
          </div>

          <Card className="border-border">
            <CardHeader className="space-y-1">
              <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-reset-title">
                {resetSuccess ? "Password saved" : "Choose a new password"}
              </h1>
              <CardDescription className="text-center">
                {resetSuccess
                  ? "You can sign in with your new password."
                  : "You will use it the next time you sign in."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {resetSuccess ? (
                <div className="text-center space-y-4">
                  <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
                  <Button className="w-full" onClick={() => { setResetSuccess(false); setView("login"); }} data-testid="button-go-to-login-reset">
                    Sign in
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleReset} className="space-y-4">
                  {error && (
                    <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md" data-testid="text-reset-error">
                      {error}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="reset-password">New password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="reset-password"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Minimum 6 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-reset-password"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reset-confirm">Confirm password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="reset-confirm"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-reset-confirm"
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting} data-testid="button-reset-password">
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Saving password…</> : "Save password"}
                  </Button>
                  <Button variant="ghost" className="w-full text-sm" type="button" onClick={() => setView("login")} data-testid="button-back-to-login">
                    Back to sign in
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
      </>
    );
  }

  if (view === "forgot") {
    return (
      <>
      <SEO title="Partner Sign In" description="Sign in to your Liberty Bancard partner portal." noindex />
      <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Link href="/">
              <PartnerLogo data-testid="logo-partner-forgot" />
            </Link>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Handshake className="w-4 h-4" />
              <span className="text-sm">Partner portal</span>
            </div>
          </div>

          <Card className="border-border">
            <CardHeader className="space-y-1">
              <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-forgot-title">
                {forgotSubmitted ? "Check your email" : "Reset your password"}
              </h1>
              <CardDescription className="text-center">
                {forgotSubmitted
                  ? "If that email has a partner account, we sent it a link to choose a new password."
                  : "Enter your partner account email and we will send you a link."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!forgotSubmitted ? (
                <form onSubmit={handleForgot} className="space-y-4">
                  {error && (
                    <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md" data-testid="text-forgot-error">
                      {error}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="forgot-email">Email address</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        className="pl-10"
                        required
                        data-testid="input-forgot-email"
                      />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting} data-testid="button-send-reset">
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Sending…</> : "Send reset link"}
                  </Button>
                  <Button variant="ghost" className="w-full text-sm" type="button" onClick={() => setView("login")} data-testid="button-back-to-login-forgot">
                    Back to sign in
                  </Button>
                </form>
              ) : (
                <div className="text-center space-y-4">
                  <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
                  <Button variant="outline" className="w-full" onClick={() => { setForgotSubmitted(false); setView("login"); }} data-testid="button-back-after-forgot">
                    Back to sign in
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
      </>
    );
  }

  return (
    <>
    <SEO title="Partner Sign In" description="Sign in to your Liberty Bancard partner portal." noindex />
    <main className="auth-page min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3">
          <Link href="/">
            <PartnerLogo data-testid="logo-partner-login-main" />
          </Link>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Shield className="w-4 h-4" />
              <span className="text-sm">Partner portal</span>
              {initialAction.legacy && <span className="text-sm text-muted-foreground" role="status">That link no longer works. Use “Forgot password?” to get a new one.</span>}
          </div>
        </div>

        <Card className="border-border">
          <CardHeader className="space-y-1">
            <h1 className="font-semibold leading-none tracking-tight text-2xl text-center" data-testid="text-partner-login-title">Partner sign in</h1>
            <CardDescription className="text-center">
              See your referrals and commissions
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleLogin} className="space-y-4">
              {error && (
                <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md" data-testid="text-partner-login-error">
                  {error}
                </div>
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
                    data-testid="input-partner-email"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10"
                    required
                    data-testid="input-partner-password"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  className="min-h-11 text-sm text-primary underline-offset-4 hover:underline"
                  onClick={() => { setError(""); setView("forgot"); }}
                  data-testid="link-partner-forgot-password"
                >
                  Forgot password?
                </button>
              </div>

              <Button type="submit" className="w-full" disabled={submitting} data-testid="button-partner-login">
                {submitting ? (
                  <><Loader2 className="w-4 h-4 animate-spin mr-2" />Signing in…</>
                ) : (
                  "Sign in"
                )}
              </Button>
            </form>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-card px-2 text-muted-foreground">or</span>
              </div>
            </div>

            <p className="text-center text-sm text-muted-foreground">
              Not a partner yet?{" "}
              <Link href="/partners" className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline" data-testid="link-become-partner">
                Apply to join
              </Link>
            </p>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Looking for the affiliate program?{" "}
          <Link href="/affiliate" className="inline-flex min-h-11 items-center underline" data-testid="link-affiliate-program">
            Affiliate login
          </Link>
        </p>
      </div>
    </main>
    </>
  );
}
