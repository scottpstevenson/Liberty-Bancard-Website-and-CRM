/**
 * Merchant Portal Activation Page
 *
 * Reached via the one-time invite link in the approval email:
 *   /activate-portal#token=<opaque_bearer>
 *
 * Flow:
 *   1. Validate the token against the server with a POST request
 *   2. Show a "set your password" form
 *   3. POST /api/auth/portal-invite/activate — creates the session
 *   4. Redirect to /dashboard/merchant-portal
 */

import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { AuthFrame, AuthNotice, SetPasswordForm } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { toReadableText } from "@/lib/api-error";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";
import { MERCHANT_PORTAL_PATH } from "@shared/merchant-access";

interface ValidateResponse {
  valid: boolean;
  email?: string;
  firstName?: string;
  lastName?: string;
  message?: string;
}

type PageState = "loading" | "form" | "invalid" | "success" | "unreachable";

export default function ActivatePortal() {
  const [token] = useState(() => captureAuthActionToken() ?? "");

  const [attempt, setAttempt] = useState(0);
  const [pageState, setPageState] = useState<PageState>("loading");

  // Validate token on mount
  useEffect(() => {
    if (!token) {
      setPageState("invalid");
      return;
    }

    fetch("/api/auth/portal-invite/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ token }),
    })
      .then((r) => { if (r.status >= 500) throw new Error("unreachable"); return r.json(); })
      .then((data: ValidateResponse) => {
        if (data.valid) {
          setPageState("form");
        } else {
          setPageState("invalid");
        }
      })
      .catch(() => setPageState("unreachable"));
  }, [token, attempt]);

  useEffect(() => {
    if (pageState !== "success") return;
    // Read the new server session in a fresh document after activation changes the signed-in user.
    const redirect = window.setTimeout(() => window.location.replace(MERCHANT_PORTAL_PATH), 2000);
    return () => window.clearTimeout(redirect);
  }, [pageState]);

  async function save(password: string): Promise<string | null> {
    try {
      const res = await fetch("/api/auth/portal-invite/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toReadableText(data.message ?? "", { fallback: "The password was not saved. Try again." });
      setPageState("success");
      return null;
    } catch {
      return "No reply from the server. Check your connection and try again.";
    }
  }

  const title = { loading: "Checking your invitation", form: "Set up your merchant account", invalid: "This invitation does not work", unreachable: "Your invitation could not be checked", success: "Your account is ready" }[pageState];
  return (
    <AuthFrame title={title} description={pageState === "form" ? "Choose a password to open your merchant portal." : undefined}>
      {pageState === "loading" && (
        <p role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />One moment…</p>
      )}
      {pageState === "invalid" && (
        <>
          <AuthNotice tone="problem">The link is incomplete, has expired or was already used. Ask your Liberty Bancard account manager for a new one.</AuthNotice>
          <p className="text-center text-sm text-muted-foreground">Already set your password? <a href="/login" className="inline-flex min-h-11 items-center font-medium text-primary underline">Sign in</a></p>
        </>
      )}
      {pageState === "unreachable" && (
        <>
          <AuthNotice tone="problem">No reply from the server. Your invitation may still be good.</AuthNotice>
          <Button className="w-full" onClick={() => { setPageState("loading"); setAttempt((n) => n + 1); }}>Try again</Button>
        </>
      )}
      {pageState === "form" && <SetPasswordForm saveLabel="Save password and open" busyLabel="Saving…" onSave={save} />}
      {pageState === "success" && <AuthNotice tone="done">Opening your merchant portal…</AuthNotice>}
    </AuthFrame>
  );
}
