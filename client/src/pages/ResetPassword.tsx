import { useState } from "react";
import { SEO } from "@/components/SEO";
import { Link } from "wouter";
import { AuthFrame, AuthNotice, SetPasswordForm } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";

export default function ResetPassword() {
  const [success, setSuccess] = useState(false);
  const [token] = useState(captureAuthActionToken);

  const save = async (password: string) => {
    try {
      await apiRequest("POST", "/api/auth/reset-password", { token, password });
      setSuccess(true);
      return null;
    } catch (error) {
      return humanErrorMessage(error, "The password was not changed. Try again.");
    }
  };

  return (
    <>
      <SEO title="Set a New Password" description="Choose a new password for your Liberty Bancard account using your secure reset link." path="/reset-password" noindex />
      <AuthFrame title={success ? "Password changed" : token ? "Set a new password" : "This link does not work"} titleTestId="text-reset-password-title" logoTestId="logo-reset-password">
        {success ? (
          <>
            <AuthNotice tone="done" testId="text-reset-password-success">Your new password is saved. Use it to sign in.</AuthNotice>
            <Button className="w-full" data-testid="link-login-after-reset" asChild><Link href="/login">Sign In</Link></Button>
          </>
        ) : !token ? (
          <>
            <AuthNotice tone="problem" testId="text-reset-password-invalid">The reset link is incomplete or was already opened. Ask for a new one.</AuthNotice>
            <Button className="w-full" data-testid="link-forgot-password" asChild><Link href="/forgot-password">Get a new link</Link></Button>
          </>
        ) : (
          <SetPasswordForm saveLabel="Save password" busyLabel="Saving…" onSave={save} errorTestId="text-reset-password-error" saveTestId="button-reset-password">
            <div className="flex flex-wrap justify-center gap-x-6 text-sm">
              <Link href="/login" className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline" data-testid="link-login">Back to Sign In</Link>
              <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline">Get a new link</Link>
            </div>
          </SetPasswordForm>
        )}
      </AuthFrame>
    </>
  );
}
