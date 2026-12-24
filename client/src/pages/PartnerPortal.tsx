import { PartnerDashboard, type PartnerData } from "@/components/partner/PartnerDashboard";
import { useState, useEffect } from "react";
import { Link } from "wouter";
import { SEO } from "@/components/SEO";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle, Handshake, LogIn, Shield } from "lucide-react";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

type PortalView = "login" | "dashboard" | "forgot" | "reset";

export default function PartnerPortal() {
  const { toast } = useToast();
  const [initialReset] = useState(() => {
    const legacy = ["token", "reset", "invite", "code"].some(key => new URLSearchParams(window.location.search).has(key));
    return { token: captureAuthActionToken(), legacy };
  });
  const [view, setView] = useState<PortalView>(() => initialReset.token ? "reset" : "login");
  const [dashboardData, setDashboardData] = useState<PartnerData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [partnerCode, setPartnerCode] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSubmitted, setForgotSubmitted] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(() => initialReset.token);
  const [resetForm, setResetForm] = useState({ password: "", confirmPassword: "" });
  const [resetSuccess, setResetSuccess] = useState(false);

  useEffect(() => {
    if (initialReset.token) return;
    fetch("/api/partner/session", { credentials: "include" })
      .then(res => { if (res.ok) return res.json(); throw new Error("no session"); })
      .then(data => {
        if (data.affiliateCode) {
          setPartnerCode(data.affiliateCode);
          loadDashboard(data.affiliateCode);
        }
      })
      .catch(() => {});
  }, []);

  const handleForgotPassword = async () => {
    if (!forgotEmail) {
      toast({ title: "Please enter your email", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      await fetch("/api/partner/reset-password-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotSubmitted(true);
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (resetForm.password.length < 6) {
      toast({ title: "Password must be at least 6 characters", variant: "destructive" });
      return;
    }
    if (resetForm.password !== resetForm.confirmPassword) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    if (!resetToken) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/partner/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: resetForm.password }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.message || "Reset failed", variant: "destructive" });
        return;
      }
      setResetSuccess(true);
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const loadDashboard = async (code: string) => {
    try {
      const res = await fetch(`/api/partner/dashboard/${code}`, { credentials: "include" });
      if (!res.ok) {
        if (res.status === 401) setView("login");
        return;
      }
      const data = await res.json();
      setDashboardData(data);
      setView("dashboard");
    } catch {
      toast({ title: "Your page could not be loaded", description: "Check your connection and reload.", variant: "destructive" });
    }
  };

  const handleLogin = async () => {
    if (!loginForm.email || !loginForm.password) {
      toast({ title: "Please enter email and password", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/partner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(loginForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.message || "You could not be signed in", variant: "destructive" });
        return;
      }
      setPartnerCode(data.affiliateCode || "");
      toast({ title: `Welcome, ${data.name || "partner"}` });
      loadDashboard(data.affiliateCode);
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try { await fetch("/api/partner/logout", { method: "POST", credentials: "include" }); } catch {}
    setDashboardData(null);
    setPartnerCode("");
    setView("login");
  };

  const copyLink = (link: string) => {
    void navigator.clipboard.writeText(link).then(() => toast({ title: "Copied" }), () => toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }));
  };

  if (view === "dashboard" && dashboardData) return <PartnerDashboard data={dashboardData} onLogout={() => void handleLogout()} copyLink={copyLink} />;

  if (view === "forgot") {
    return (
      <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
        <SEO title="Forgot Password | Partner Portal" description="Reset your Liberty Bancard partner password" path="/partner-portal" noindex={true} />
        <Navbar />
        <main className="flex-grow public-main-offset pb-16">
          <div className="max-w-md mx-auto px-4">
            <div className="text-center mb-8">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Handshake className="w-7 h-7 text-primary" />
              </div>
              <h1 className="text-2xl font-display font-bold text-foreground mb-2" data-testid="text-forgot-title">
                Forgot Password
              </h1>
              <p className="text-muted-foreground text-sm">
                Enter the email associated with your partner account and we'll send you a reset link.
              </p>
            </div>
            <Card>
              <CardContent className="p-6 space-y-4">
                {forgotSubmitted ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 p-3 text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/30 rounded-md" data-testid="text-forgot-success">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>If an account with that email exists, a reset link has been sent.</span>
                    </div>
                    <Button variant="outline" className="w-full" onClick={() => { setView("login"); setForgotSubmitted(false); }} data-testid="button-back-to-login">
                      Back to Sign In
                    </Button>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-1.5">Email</label>
                      <Input
                        type="email"
                        value={forgotEmail}
                        onChange={e => setForgotEmail(e.target.value)}
                        placeholder="your@email.com"
                        onKeyDown={e => e.key === "Enter" && handleForgotPassword()}
                        data-testid="input-forgot-email"
                      />
                    </div>
                    <Button
                      className="w-full"
                      size="lg"
                      onClick={handleForgotPassword}
                      disabled={submitting}
                      data-testid="button-send-reset-link"
                    >
                      {submitting ? "Sending..." : "Send Reset Link"}
                    </Button>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => setView("login")}
                        className="text-sm text-primary hover:underline"
                        data-testid="link-back-to-login"
                      >
                        Back to sign in
                      </button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (view === "reset") {
    return (
      <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
        <SEO title="Reset Password | Partner Portal" description="Set a new password for your Liberty Bancard partner account" path="/partner-portal" noindex={true} />
        <Navbar />
        <main className="flex-grow public-main-offset pb-16">
          <div className="max-w-md mx-auto px-4">
            <div className="text-center mb-8">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Shield className="w-7 h-7 text-primary" />
              </div>
              <h1 className="text-2xl font-display font-bold text-foreground mb-2" data-testid="text-reset-title">
                Reset Your Password
              </h1>
              <p className="text-muted-foreground text-sm">
                Enter a new password for your partner account.
              </p>
            </div>
            <Card>
              <CardContent className="p-6 space-y-4">
                {resetSuccess ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 p-3 text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/30 rounded-md" data-testid="text-reset-success">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>Your password has been reset. You can now sign in.</span>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => {
                        window.history.replaceState({}, "", "/partner-portal");
                        setResetToken(null);
                        setResetSuccess(false);
                        setResetForm({ password: "", confirmPassword: "" });
                        setView("login");
                      }}
                      data-testid="button-go-to-login"
                    >
                      Go to Sign In
                    </Button>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-1.5">New Password</label>
                      <Input
                        type="password"
                        value={resetForm.password}
                        onChange={e => setResetForm(f => ({ ...f, password: e.target.value }))}
                        placeholder="At least 6 characters"
                        data-testid="input-reset-password"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-1.5">Confirm Password</label>
                      <Input
                        type="password"
                        value={resetForm.confirmPassword}
                        onChange={e => setResetForm(f => ({ ...f, confirmPassword: e.target.value }))}
                        placeholder="Re-enter new password"
                        onKeyDown={e => e.key === "Enter" && handleResetPassword()}
                        data-testid="input-reset-confirm-password"
                      />
                    </div>
                    <Button
                      className="w-full"
                      size="lg"
                      onClick={handleResetPassword}
                      disabled={submitting}
                      data-testid="button-reset-password"
                    >
                      {submitting ? "Resetting..." : "Reset Password"}
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO title="Partner Portal Login | Liberty Bancard" description="Log in to your Liberty Bancard partner dashboard" path="/partner-portal" noindex={true} />
      <Navbar />
      <main className="flex-grow public-main-offset pb-16">
        <div className="max-w-md mx-auto px-4">
          <div className="text-center mb-8">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <Handshake className="w-7 h-7 text-primary" />
            </div>
            <h1 className="text-2xl font-display font-bold text-foreground mb-2" data-testid="text-portal-title">
              Partner portal
            </h1>
            {initialReset.legacy && <p role="status" className="mb-2 text-sm">That link is out of date. Use "Forgot password?" to get a new one.</p>}
            <p className="text-muted-foreground text-sm">
              See your referrals and earnings, and get links to share.
            </p>
          </div>

          <Card>
            <CardContent className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Email</label>
                <Input
                  type="email"
                  value={loginForm.email}
                  onChange={e => setLoginForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="your@email.com"
                  onKeyDown={e => e.key === "Enter" && handleLogin()}
                  data-testid="input-login-email"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Password</label>
                <Input
                  type="password"
                  value={loginForm.password}
                  onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                  placeholder="••••••••"
                  onKeyDown={e => e.key === "Enter" && handleLogin()}
                  data-testid="input-login-password"
                />
              </div>
              <Button
                className="w-full gap-2"
                size="lg"
                onClick={handleLogin}
                disabled={submitting}
                data-testid="button-login"
              >
                {submitting ? "Signing in…" : "Sign in"}
                {!submitting && <LogIn className="w-4 h-4" />}
              </Button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => { setView("forgot"); setForgotSubmitted(false); setForgotEmail(loginForm.email); }}
                  className="text-sm text-primary hover:underline"
                  data-testid="link-forgot-password"
                >
                  Forgot password?
                </button>
              </div>
            </CardContent>
          </Card>

          <p className="text-center text-sm text-muted-foreground mt-4">
            Not a partner yet?{" "}
            <Link href="/partners" className="text-primary hover:underline font-medium" data-testid="link-apply-partner">
              Apply to join the program
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
