import { EMAIL_TIPS_NOTICE } from "@shared/email-tips-notice";

/** Shown on a form that also sends `emailTipsPayload`. The two always go together. */
export function EmailTipsNotice() {
  return <p className="text-xs leading-relaxed text-muted-foreground" data-testid="text-email-tips-notice">
    {EMAIL_TIPS_NOTICE.text} See our <a href="/privacy-policy" className="underline">Privacy Policy</a>.
  </p>;
}
