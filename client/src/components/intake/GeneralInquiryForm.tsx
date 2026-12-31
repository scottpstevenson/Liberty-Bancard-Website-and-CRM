import { leadCounts } from "@/lib/public-intake";
import { EmailTipsNotice } from "@/components/EmailTipsNotice";
import { emailTipsPayload } from "@shared/email-tips-notice";
import { useState } from "react";
import { CheckCircle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePublicIntake } from "@/hooks/use-public-intake";
import { PublicIntakeNotice } from "@/components/PublicIntakeNotice";
import { trackConversion, trackFormSubmission } from "@/lib/tracking";
import { INQUIRY_GENERAL_INTENTS, INQUIRY_NOTE_MAX } from "@shared/public-inquiry";
import {
  EMPTY_PERSON,
  InquiryPersonFields,
  InquirySelectField,
  REQUIRED_ERROR,
  focusFirstError,
  inquiryAttribution,
  personPayload,
  validatePerson,
  type InquiryErrors,
} from "./inquiry-fields";

const FIELD_ORDER = ["businessName", "name", "email", "phone", "pewcConsent", "intent", "note"];

const SUCCESS_COPY = "We’ve received your inquiry. Our team will review the details and contact you using the information you provided.";
const PENDING_COPY = "Your inquiry is saved and follow-up is pending review. We can’t say when someone will reach you.";

/**
 * General and new-business inquiries, including the compact processing quote request.
 * Both use the same saved-request, attribution and follow-up flow.
 */
export function GeneralInquiryForm({ variant = "general", restaurant = false }: { restaurant?: boolean; variant?: "general" | "processing-quote" }) {
  const quote = variant === "processing-quote";
  const prefix = quote ? "processing-quote" : "inquiry";
  const FormHeading = quote ? "h2" : "h3";
  const intake = usePublicIntake("general_inquiry", "/api/public/get-started");
  const [person, setPerson] = useState(EMPTY_PERSON);
  const [intent, setIntent] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<InquiryErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const buildPayload = () => ({
    mode: "general_inquiry" as const,
    ...personPayload(person),
    intent: quote ? "processing" : intent,
    ...(restaurant ? { note: "Restaurant processing statement review requested." } : note.trim() ? { note: note.trim() } : {}),
    ...(quote ? emailTipsPayload : {}),
    ...inquiryAttribution(),
  });

  const submit = async () => {
    setSubmitError(null);
    const next = validatePerson(person);
    if (!quote && !intent) next.intent = REQUIRED_ERROR;
    setErrors(next);
    if (Object.keys(next).length) {
      focusFirstError(prefix, next, FIELD_ORDER);
      return;
    }
    const outcome = await intake.submit(buildPayload());
    if (outcome.kind === "saved") {
      // Once per saved request: a replay of the same confirmed request is not a second conversion.
      if (outcome.fresh !== false) {
        trackFormSubmission("general_inquiry_submission");
        trackConversion("general_inquiry_submission", undefined, outcome.receipt, outcome.metaLeadTicket, leadCounts(outcome));
      }
    } else if (outcome.kind === "rejected") {
      if (outcome.fieldErrors) {
        setErrors(outcome.fieldErrors);
        focusFirstError(prefix, outcome.fieldErrors, FIELD_ORDER);
      }
      setSubmitError("We couldn’t send your inquiry. Please check your details and try again. If the problem continues, call or email us.");
    }
  };

  if (intake.state.phase === "saved") {
    const reference = intake.state.receipt.replace(/-/g, "").slice(0, 8).toUpperCase();
    return (
      <div className="public-card border-2 border-emerald-200 bg-card p-6 text-center text-foreground" role="status" data-testid="inquiry-success">
        <CheckCircle className="mx-auto mb-3 h-10 w-10 text-emerald-600" aria-hidden="true" />
        <h3 className="public-h3 mb-2" data-testid="inquiry-success-title">{quote ? "Quote request received" : "Inquiry received"}</h3>
        <p className="public-body public-secondary mb-3" data-testid="inquiry-success-detail">{intake.state.pendingReview ? PENDING_COPY : SUCCESS_COPY}</p>
        {reference ? (
          <p className="mb-3 text-sm text-muted-foreground" data-testid="inquiry-success-reference">
            Reference <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{reference}</code>. Keep it if you call us about this inquiry.
          </p>
        ) : null}
        <Button variant="outline" onClick={intake.acknowledgeSaved} data-testid="inquiry-start-another">Send another inquiry</Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => { event.preventDefault(); void submit(); }}
      className={quote ? "public-card space-y-3 bg-card p-4 text-foreground sm:p-6" : "public-card space-y-4 bg-card p-5 text-foreground sm:p-6"}
      aria-labelledby={`${prefix}-heading`}
      data-testid={quote ? "form-processing-quote" : "form-general-inquiry"}
    >
      <div>
        <FormHeading id={`${prefix}-heading`} className="public-h3" data-testid="inquiry-form-heading">{restaurant ? "Get a free statement review" : quote ? "Request a processing quote" : "Send us a short inquiry"}</FormHeading>
        <p className="public-body public-secondary mt-1">{restaurant ? "No upload needed. We’ll email you to arrange the review." : quote ? "Start with your business details. No statement needed." : "No statement, bank detail or application is needed to start a conversation."}</p>
      </div>

      <InquiryPersonFields prefix={prefix} value={person} onChange={setPerson} errors={errors} hidePhone={restaurant} showTextConsent={!quote} />
      {!quote && (
        <>
          <InquirySelectField prefix={prefix} name="intent" label="What would you like to discuss?" required value={intent} onChange={setIntent} error={errors.intent}
            options={INQUIRY_GENERAL_INTENTS.map((option) => ({ value: option.code, label: option.label }))} />
          <div>
            <Label htmlFor={`${prefix}-note`} className="public-small mb-1.5 block font-medium">Anything else we should know? (optional)</Label>
            <Textarea id={`${prefix}-note`} value={note} maxLength={INQUIRY_NOTE_MAX} rows={4} onChange={(event) => setNote(event.target.value)}
              aria-describedby={errors.note ? `${prefix}-note-error` : undefined} aria-invalid={Boolean(errors.note)} data-testid={`${prefix}-input-note`} />
            {errors.note ? <p id={`${prefix}-note-error`} role="alert" className="mt-1 text-sm text-destructive" data-testid={`${prefix}-note-error`}>{errors.note}</p> : null}
            <p className="mt-1 text-xs text-muted-foreground">Please don’t include card numbers, bank details or other sensitive information. To send a statement, use the secure <Link href="/upload-statement#statement-review-form" className="underline">statement review form</Link>.</p>
          </div>
        </>
      )}

      {quote ? <EmailTipsNotice /> : <p className="text-xs text-muted-foreground">We use your details to respond to this inquiry. See our <a href="/privacy-policy" className="underline">Privacy Policy</a>.</p>}

      <PublicIntakeNotice
        state={intake.state}
        testIdPrefix="inquiry-intake"
        checking={intake.checking}
        checkNote={intake.checkNote}
        onCheck={intake.check}
        onRetry={() => { void submit(); }}
        onDismiss={intake.dismiss}
      />

      {submitError ? <p role="alert" className="text-sm text-destructive" data-testid="inquiry-submit-error">{submitError}</p> : null}

      {intake.sourceField}
      <Button type="submit" size="lg" className="public-cta public-form-action w-full" style={{ minHeight: "var(--public-action-height, 3.25rem)" }} disabled={intake.submitting} data-testid="button-inquiry-submit">
        {intake.submitting ? "Sending your inquiry…" : restaurant ? "Request my free review" : quote ? "Request my quote" : "Send inquiry"}
      </Button>
      {!quote && <p className="text-center text-sm text-muted-foreground">
        Ready to apply? <Link href="/merchant-application" className="underline" data-testid="link-inquiry-application">Start the secure application</Link>.
      </p>}
    </form>
  );
}
