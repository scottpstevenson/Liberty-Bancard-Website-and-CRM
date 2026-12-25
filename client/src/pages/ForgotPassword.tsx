import { useState } from "react";
import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { AuthFrame, AuthNotice } from "@/components/auth/AuthFrame";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest } from "@/lib/queryClient";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await apiRequest("POST", "/api/auth/forgot-password", { email: email.trim() });
      setSubmitted(true);
    } catch (err) {
      setError(humanErrorMessage(err, "The link was not requested. Try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <SEO title="Reset Your Password" description="Reset your Liberty Bancard password. We'll send a secure link to your registered email address." path="/forgot-password" noindex />
      <AuthFrame title={submitted ? "Check your email" : "Forgot your password?"} titleTestId="text-forgot-password-title" logoTestId="logo-forgot-password"
        description={submitted ? undefined : "Enter the email you sign in with and we'll send a link to set a new password."}>
        {submitted ? (
          <>
            <AuthNotice tone="done" testId="text-forgot-password-success">If {email.trim()} has an account, a reset link is on its way. Check your spam folder too.</AuthNotice>
            <Button variant="outline" className="w-full" data-testid="link-back-to-login" asChild><Link href="/login">Back to Sign In</Link></Button>
            <Button variant="ghost" className="w-full" onClick={() => setSubmitted(false)}>Use a different email</Button>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <AuthNotice tone="problem" testId="text-forgot-password-error">{error}</AuthNotice>}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="input-email" />
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting} data-testid="button-submit-forgot-password">
              {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Sending…</> : "Send reset link"}
            </Button>
            <div className="text-center text-sm">
              <Link href="/login" className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline" data-testid="link-login">Back to Sign In</Link>
            </div>
          </form>
        )}
      </AuthFrame>
    </>
  );
}
