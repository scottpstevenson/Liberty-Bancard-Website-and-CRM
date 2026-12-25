import { MessageSquare } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import type { SmsEligibilityResult } from "@shared/sms-eligibility";

// Presentational SMS follow-up section extracted from CallOutcome.tsx so its
// proactive disabled/reason-text gating can be rendered and asserted in
// isolation (see scripts/test-sms-follow-up-section.tsx). Purely UX gating —
// the backend /api/call-follow-ups/send remains the final authority on
// whether an SMS actually sends.
export function SmsFollowUpSection({
  eligibility,
  sendSms,
  onSendSmsChange,
  smsBody,
  onSmsBodyChange,
}: {
  eligibility: SmsEligibilityResult;
  sendSms: boolean;
  onSendSmsChange: (checked: boolean) => void;
  smsBody: string;
  onSmsBodyChange: (value: string) => void;
}) {
  return (
    <div className="space-y-3" data-testid="section-sms-draft">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-green-500" />
          <span className="font-semibold text-sm">Follow-up text</span>
        </div>
        <label className="flex min-h-11 items-center gap-2">
          <Checkbox
            checked={sendSms}
            onCheckedChange={(v) => onSendSmsChange(!!v)}
            disabled={!eligibility.eligible}
            data-testid="checkbox-send-sms"
          />
          <span className="text-sm">Send this text</span>
        </label>
      </div>
      <Textarea
        value={smsBody}
        onChange={(e) => onSmsBodyChange(e.target.value)}
        rows={3}
        aria-label="Text message"
        disabled={!eligibility.eligible}
        data-testid="input-sms-body"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{smsBody.length} characters</span>
        {smsBody.length > 300 && <span className="text-amber-700 dark:text-amber-400">Long for a text. Consider shortening it.</span>}
        {!eligibility.eligible && (
          <span
            className={eligibility.checking ? "text-muted-foreground" : "text-destructive"}
            data-testid="text-sms-eligibility-reason"
          >
            {eligibility.reason}
          </span>
        )}
      </div>
    </div>
  );
}
