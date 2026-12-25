/**
 * Rep Account Activation Page
 *
 * Reached via the one-time invite link sent by POST /api/activation/provision-rep:
 *   /activate-rep#token=<opaque_bearer>
 *
 * Flow:
 *   1. Capture token from URL hash (captureAuthActionToken)
 *   2. Validate against POST /api/auth/agent-invite/validate
 *   3. Show a set-password form
 *   4. POST /api/auth/agent-invite/activate — sets password, creates session
 *   5. Redirect to /dashboard
 */

import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { AuthFrame, AuthNotice, SetPasswordForm } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { toReadableText } from "@/lib/api-error";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

type PageState = "loading" | "form" | "invalid" | "success" | "unreachable";

export default function ActivateRepAccount() {
  const [token] = useState(() => captureAuthActionToken() ?? "");

  const [attempt, setAttempt] = useState(0);
  const [pageState, setPageState] = useState<PageState>("loading");

  useEffect(() => {
    if (!token) {
      setPageState("invalid");
      return;
    }
    // CSRF_EXEMPT: TOKEN_AUTH_FLOW — bearer invite token; route is CSRF-exempt.
    fetch("/api/auth/agent-invite/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ token }),
    })
      .then((r) => { if (r.status >= 500) throw new Error("unreachable"); return r.json(); })
      .then((data: { valid: boolean }) => {
        setPageState(data.valid ? "form" : "invalid");
      })
      .catch(() => setPageState("unreachable"));
  }, [token, attempt]);

  async function save(password: string): Promise<string | null> {
    try {
      // CSRF_EXEMPT: TOKEN_AUTH_FLOW — bearer invite token; route is CSRF-exempt.
      const res = await fetch("/api/auth/agent-invite/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toReadableText(data.message ?? "", { fallback: "The password was not saved. Try again." });
      setPageState("success");
      // A fresh document reads the new session; the signed-out answer cached here would send the agent to Sign In.
      setTimeout(() => window.location.replace("/dashboard"), 1500);
      return null;
    } catch {
      return "No reply from the server. Check your connection and try again.";
    }
  }

  const title = { loading: "Checking your invitation", form: "Set up your agent account", invalid: "This invitation does not work", unreachable: "Your invitation could not be checked", success: "Your account is ready" }[pageState];
  return (
    <AuthFrame title={title} description={pageState === "form" ? "Choose a password to open the Liberty Bancard CRM." : undefined}>
      {pageState === "loading" && (
        <p role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />One moment…</p>
      )}
      {pageState === "invalid" && (
        <>
          <AuthNotice tone="problem">The link is incomplete, has expired or was already used. Invitations work for 72 hours. Ask your Liberty Bancard admin for a new one.</AuthNotice>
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
      {pageState === "success" && <AuthNotice tone="done">Opening the CRM…</AuthNotice>}
    </AuthFrame>
  );
}
