import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { SEO } from "@/components/SEO";
import { PartnerAuthCard, PasswordFields, Problem } from "@/components/partner/PartnerAuth";
import { portalRequest } from "@/components/partner/portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

type View = "login" | "forgot" | "reset" | "set-password";
const field = "min-h-11 text-base md:text-sm";

/** The one sign-in for the partner portal, for partners and for partner organizations. */
export default function PartnerLogin() {
  const [start] = useState(() => {
    const query = new URLSearchParams(window.location.search), action = new URLSearchParams(window.location.hash.slice(1)).get("action");
    const legacy = ["token", "reset", "invite", "code"].some(key => query.has(key));
    return { action, legacy, token: captureAuthActionToken(), org: query.get("org") ?? "", forgot: query.get("view") === "forgot" };
  });
  // Reset links from before sign-in moved here carry a token but no action.
  const [view, setView] = useState<View>(() => start.token ? start.action === "invite" ? "set-password" : "reset" : start.forgot ? "forgot" : "login");
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [done, setDone] = useState(false);
  const [choices, setChoices] = useState<Array<{ slug: string; name: string }>>([]);
  const show = (next: View) => { setView(next); setProblem(""); setDone(false); };

  useEffect(() => {
    if (!start.token) portalRequest("GET", "/api/partner-portal/session").then(() => window.location.replace("/partner-portal"), () => undefined);
  }, [start]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setProblem("");
    try { await work(); } catch (error) { setProblem(error instanceof Error ? error.message : "Something went wrong. Try again."); } finally { setBusy(false); }
  };
  const signIn = (org = start.org) => run(async () => {
    const result = await portalRequest<{ choose?: Array<{ slug: string; name: string }> }>("POST", "/api/partner-portal/login", { email, password, ...(org ? { org } : {}) });
    if (result.choose) setChoices(result.choose); else window.location.replace("/partner-portal");
  });
  const forgot = (e: FormEvent) => { e.preventDefault(); void run(async () => { await portalRequest("POST", "/api/partner-portal/forgot-password", { email }); setDone(true); }); };
  const savePassword = (next: string) => run(async () => { await portalRequest("POST", view === "reset" ? "/api/partners/reset-password" : "/api/partners/set-password", { token: start.token, password: next }); setDone(true); });
  const seo = <SEO title="Partner Sign In" description="Sign in to your Liberty Bancard partner portal." noindex />;
  const back = <Button variant="outline" type="button" className="min-h-11 w-full" onClick={() => show("login")} data-testid="button-back-to-login">Back to sign in</Button>;

  if (view === "reset" || view === "set-password") return <>{seo}
    <PartnerAuthCard title={done ? "Password saved" : view === "reset" ? "Choose a new password" : "Create your password"} description={done ? "You can sign in now." : undefined} titleTestId="text-set-password-title">
      {done ? <Button className="min-h-11 w-full" onClick={() => show("login")} data-testid="button-go-to-login">Sign in</Button> : <>
        <PasswordFields minimum={view === "reset" ? 6 : 8} busy={busy} problem={problem} onSave={next => void savePassword(next)} />{back}</>}
    </PartnerAuthCard></>;

  if (view === "forgot") return <>{seo}
    <PartnerAuthCard title={done ? "Check your email" : "Reset your password"} description={done ? "If that email has a partner account, we sent it a link to choose a new password." : "Enter your email and we will send you a link."} titleTestId="text-forgot-title">
      {!done && <form onSubmit={forgot} className="space-y-4">
        <Problem testId="text-forgot-error">{problem}</Problem>
        <div className="space-y-2"><Label htmlFor="forgot-email">Email</Label><Input id="forgot-email" type="email" autoComplete="email" className={field} value={email} onChange={e => setEmail(e.target.value)} required data-testid="input-forgot-email" /></div>
        <Button type="submit" className="min-h-11 w-full" disabled={busy} data-testid="button-send-reset">{busy ? "Sending…" : "Send reset link"}</Button>
      </form>}
      {back}
    </PartnerAuthCard></>;

  if (choices.length) return <>{seo}
    <PartnerAuthCard title="Which organization?" description="Your sign-in works for more than one.">
      <Problem>{problem}</Problem>
      {choices.map(org => <Button key={org.slug} variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void signIn(org.slug)} data-testid={`button-org-${org.slug}`}>{org.name}</Button>)}
    </PartnerAuthCard></>;

  return <>{seo}
    <PartnerAuthCard title="Partner sign in" description="For partners and partner organizations." titleTestId="text-partner-login-title" footer={
      <div className="text-center text-sm text-muted-foreground">
        <p>Not a partner yet? <Link href="/partners" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" data-testid="link-become-partner">Apply to join</Link></p>
        <p>Looking for the affiliate program? <Link href="/affiliate" className="inline-flex min-h-11 items-center underline underline-offset-4" data-testid="link-affiliate-program">Affiliate sign in</Link></p>
      </div>}>
      {start.legacy && <p role="status" className="text-sm">That link no longer works. Use “Forgot password?” to get a new one.</p>}
      <form onSubmit={e => { e.preventDefault(); void signIn(); }} className="space-y-4">
        <Problem testId="text-partner-login-error">{problem}</Problem>
        <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="username" className={field} value={email} onChange={e => setEmail(e.target.value)} required data-testid="input-partner-email" /></div>
        <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" className={field} value={password} onChange={e => setPassword(e.target.value)} required data-testid="input-partner-password" /></div>
        <Button type="submit" className="min-h-11 w-full" disabled={busy} data-testid="button-partner-login">{busy ? "Signing in…" : "Sign in"}</Button>
        <Button type="button" variant="ghost" className="min-h-11 w-full" onClick={() => show("forgot")} data-testid="link-partner-forgot-password">Forgot password?</Button>
      </form>
    </PartnerAuthCard></>;
}
