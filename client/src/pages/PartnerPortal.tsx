import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { PartnerDashboard } from "@/components/partner/PartnerDashboard";
import { PORTAL_SESSION, portalRequest, usePortalSession } from "@/components/partner/portal";
import { Button } from "@/components/ui/button";

/** The partner portal, for partners and partner organizations. Signing in and choosing a password happen on /partner-login. */
export default function PartnerPortal() {
  const client = useQueryClient(), session = usePortalSession();
  // A reset link sent before sign-in moved carries its one-time token in the fragment, so the fragment goes along.
  const resetting = new URLSearchParams(window.location.hash.slice(1)).has("token");
  const signedOut = resetting || session.error?.status === 401;
  useEffect(() => { if (signedOut) window.location.replace(`/partner-login${window.location.search}${window.location.hash}`); }, [signedOut]);
  const signOut = async () => {
    await portalRequest("POST", "/api/partner-portal/logout").catch(() => undefined);
    client.clear();
    window.location.replace("/partner-login");
  };
  if (session.data && !signedOut) return <PartnerDashboard session={session.data} onLogout={() => void signOut()} onAccessLost={() => void client.invalidateQueries({ queryKey: PORTAL_SESSION })} />;
  return (
    <div className="crm-standalone flex min-h-screen items-center justify-center p-4 font-body">
      <SEO title="Partner portal | Liberty Bancard" description="Your Liberty Bancard partner portal" path="/partner-portal" noindex={true} />
      {session.isError && !signedOut ? <div role="alert" className="space-y-3 text-center text-sm"><p>Your partner page could not be loaded. If it keeps happening, call us at 786-375-9726.</p><Button variant="outline" className="min-h-11" onClick={() => void session.refetch()}>Try again</Button></div>
        : <p role="status" className="text-sm text-muted-foreground">Opening your partner page…</p>}
    </div>
  );
}
