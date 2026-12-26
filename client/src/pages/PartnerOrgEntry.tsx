import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { SEO } from "@/components/SEO";
import { PartnerAuthCard, PasswordFields } from "@/components/partner/PartnerAuth";
import { PortalError, portalRequest, usePortalSession } from "@/components/partner/portal";
import { Button } from "@/components/ui/button";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

/**
 * /partner-org/<name>: the address organizations were given before there was one portal. Invitation and reset emails still
 * use it, so a password is chosen here. Everything else moves on to the portal or its sign-in.
 */
export default function PartnerOrgEntry() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [action] = useState(() => {
    const purpose = new URLSearchParams(window.location.hash.slice(1)).get("action"), token = captureAuthActionToken();
    return token && (purpose === "activate" || purpose === "reset") ? { token, purpose: purpose === "activate" ? "partner_org_activation" : "partner_org_password_reset" } : null;
  });
  return <>
    <SEO title="Partner portal | Liberty Bancard" description="Your Liberty Bancard partner portal" path={`/partner-org/${slug}`} noindex={true} />
    {action ? <ChoosePassword action={action} slug={slug} /> : <MoveOn slug={slug} />}
  </>;
}
const signIn = (slug: string) => `/partner-login${slug && slug !== "login" ? `?org=${encodeURIComponent(slug)}` : ""}`;

function MoveOn({ slug }: { slug: string }) {
  const session = usePortalSession(), org = session.data?.member?.org;
  const other = !!org && slug !== "login" && org.slug !== slug;
  const to = session.isError || (session.data && !org) ? signIn(slug) : org && !other ? `/partner-portal${window.location.search}` : null;
  useEffect(() => { if (to) window.location.replace(to); }, [to]);
  if (!other) return <PartnerAuthCard title="Partner portal"><p role="status" className="text-center text-sm text-muted-foreground">Opening…</p></PartnerAuthCard>;
  return <PartnerAuthCard title="This is a different organization" description={`You are signed in to ${org.name}.`}>
    <Button className="min-h-11 w-full" onClick={() => window.location.assign("/partner-portal")}>Open {org.name}</Button>
    <Button variant="outline" className="min-h-11 w-full" onClick={() => void portalRequest("POST", "/api/partner-portal/logout").catch(() => undefined).then(() => window.location.assign(signIn(slug)))}>Sign out and switch</Button>
  </PartnerAuthCard>;
}

function ChoosePassword({ action, slug }: { action: { token: string; purpose: string }; slug: string }) {
  const [state, setState] = useState<"checking" | "ready" | "expired" | "done">("checking"), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const check = () => {
    setProblem("");
    portalRequest("POST", "/api/partner-org/auth-action/validate", action).then(() => setState("ready"), (error: PortalError) => error.status >= 400 && error.status < 500 && error.status !== 429 ? setState("expired") : setProblem(error.message));
  };
  useEffect(check, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (password: string) => {
    setBusy(true); setProblem("");
    try { await portalRequest("POST", "/api/partner-org/auth-action/consume", { ...action, password }); setState("done"); }
    catch (error) { if (error instanceof PortalError && error.status === 400) setState("expired"); else setProblem(error instanceof Error ? error.message : "Your password was not saved. Try again."); }
    finally { setBusy(false); }
  };
  if (state === "done") return <PartnerAuthCard title="Password saved" description="You can sign in now."><Button className="min-h-11 w-full" onClick={() => window.location.assign(signIn(slug))}>Go to sign in</Button></PartnerAuthCard>;
  if (state === "expired") return <PartnerAuthCard title="This link no longer works" description="It has expired or was already used. Ask for a new one below.">
    <Button className="min-h-11 w-full" onClick={() => window.location.assign(`${signIn(slug)}${slug && slug !== "login" ? "&" : "?"}view=forgot`)}>Get a new link</Button>
    <p className="text-sm text-muted-foreground">If you never chose a password, ask your organization's administrator to invite you again.</p></PartnerAuthCard>;
  return <PartnerAuthCard title="Choose your password" description="At least 8 characters.">
    {state === "checking" ? problem ? <div role="alert" className="space-y-3 text-sm"><p>{problem}</p><Button variant="outline" className="min-h-11" onClick={check}>Try again</Button></div> : <p role="status" className="text-sm text-muted-foreground">Checking your link…</p>
      : <PasswordFields minimum={8} busy={busy} problem={problem} onSave={password => void save(password)} />}
  </PartnerAuthCard>;
}
