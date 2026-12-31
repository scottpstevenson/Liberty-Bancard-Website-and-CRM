import { leadCounts } from "@/lib/public-intake";
import { EmailTipsNotice } from "@/components/EmailTipsNotice";
import { emailTipsPayload } from "@shared/email-tips-notice";
import { useState } from "react";
import { CheckCircle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { terminalIntentSlot } from "@/lib/public-intake";
import { usePublicIntake } from "@/hooks/use-public-intake";
import { PublicIntakeNotice } from "@/components/PublicIntakeNotice";
import { trackConversion, trackFormSubmission } from "@/lib/tracking";
import {
  TERMINAL_INDUSTRIES,
  type TerminalIndustry,
  INQUIRY_BUSINESS_TYPES,
  INQUIRY_LEASE_ANSWERS,
  INQUIRY_VOLUME_BANDS,
  leaseAnswerLabel,
  volumeBandLabel,
} from "@shared/public-inquiry";
import { FST_EQUIPMENT_TERMS_DISCLOSURE, FST_STATEMENT_REVIEW_PATH } from "@shared/free-smart-terminal-content";
import {
  EMPTY_PERSON,
  InquiryPersonFields,
  InquiryTextField,
  InquirySelectField,
  REQUIRED_ERROR,
  focusFirstError,
  inquiryAttribution,
  personPayload,
  validatePerson,
  type InquiryErrors,
} from "./inquiry-fields";

const PREFIX = "terminal";
const FIELD_ORDER = ["businessName", "name", "email", "phone", "pewcConsent", "businessType", "volumeBand", "currentlyLeasing"];

const SUCCESS_COPY = "We’ve received your terminal inquiry. Our team will review the details and contact you about eligibility and next steps.";
const PENDING_COPY = "Your terminal inquiry is saved and follow-up is pending review. We can’t say when someone will reach you.";

/**
 * The terminal-specific eligibility inquiry: the offer-specific mode of the existing /get-started intake. Intake bands here
 * are questions for staff review, never approval thresholds. No statement is required, and nothing here promises equipment.
 */
export function TerminalInquiryForm({ offer, industry, landing = false }: { landing?: boolean; offer: "free-terminal" | null; industry?: TerminalIndustry }) {
  const intake = usePublicIntake(terminalIntentSlot(industry), "/api/public/get-started");
  const [person, setPerson] = useState(EMPTY_PERSON);
  const [selectedType, setBusinessType] = useState("");
  const businessType = industry ? TERMINAL_INDUSTRIES[industry] : selectedType;
  const [acceptingCards, setAcceptingCards] = useState("");
  const order = industry ? ["acceptingCards", "volumeBand", "businessName", "name", "email", "phone"] : FIELD_ORDER;
  const [volumeBand, setVolumeBand] = useState("");
  const [currentlyLeasing, setCurrentlyLeasing] = useState("");
  const [errors, setErrors] = useState<InquiryErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  // The confirmed answers, held only for the accepted view's recap (never read back from storage).
  const [recap, setRecap] = useState<{ volumeBand: string; currentlyLeasing: string; businessType: string } | null>(null);

  const buildPayload = () => ({
    mode: "equipment_inquiry" as const,
    ...(offer ? { offer } : {}),
    ...personPayload(person),
    businessType,
    volumeBand,
    ...(industry ? { terminalIndustry: industry, acceptingCards } : { currentlyLeasing }),
    ...emailTipsPayload,
    ...inquiryAttribution(),
  });

  const validate = (): InquiryErrors => {
    const next = validatePerson(person);
    if (!businessType) next.businessType = REQUIRED_ERROR;
    if (!volumeBand) next.volumeBand = REQUIRED_ERROR;
    if (industry && !person.phone.trim()) next.phone = REQUIRED_ERROR;
    if (industry && !acceptingCards) next.acceptingCards = REQUIRED_ERROR;
    if (!industry && !currentlyLeasing) next.currentlyLeasing = REQUIRED_ERROR;
    return next;
  };

  const submit = async () => {
    setSubmitError(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) {
      focusFirstError(PREFIX, next, order);
      return;
    }
    const outcome = await intake.submit(buildPayload());
    if (outcome.kind === "saved") {
      setRecap({ volumeBand, currentlyLeasing, businessType });
      // Conversion fires only after a confirmed save, never for a pending, unreadable or failed response, and once per saved request.
      if (outcome.fresh !== false) {
        trackFormSubmission("terminal_inquiry_submission");
        trackConversion("terminal_inquiry_submission", undefined, outcome.receipt, outcome.metaLeadTicket, leadCounts(outcome));
      }
    } else if (outcome.kind === "rejected") {
      if (outcome.fieldErrors) {
        setErrors(outcome.fieldErrors);
        focusFirstError(PREFIX, outcome.fieldErrors, order);
      }
      setSubmitError("We couldn’t send your request. Please check your details and try again. If the problem continues, contact Liberty Bancard.");
    }
  };

  if (intake.state.phase === "saved") {
    const reference = intake.state.receipt.replace(/-/g, "").slice(0, 8).toUpperCase();
    return (
      <div className="public-card border-2 border-emerald-200 bg-card p-6 text-center text-foreground sm:p-8" role="status" data-testid="terminal-success">
        <CheckCircle className="mx-auto mb-4 h-12 w-12 text-emerald-600" aria-hidden="true" />
        <h2 className="public-h3 mb-2" data-testid="terminal-success-title">Inquiry received</h2>
        <p className="public-body public-secondary mb-3" data-testid="terminal-success-detail">{intake.state.pendingReview ? PENDING_COPY : SUCCESS_COPY}</p>
        {reference ? (
          <p className="text-sm text-muted-foreground mb-3" data-testid="terminal-success-reference">
            Reference <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{reference}</code>. Keep it if you call us about this inquiry.
          </p>
        ) : null}
        {recap ? (
          <dl className="mx-auto mb-4 max-w-sm text-left text-sm" data-testid="terminal-success-recap">
            <div className="flex justify-between gap-4 py-1"><dt className="text-muted-foreground">Business type</dt><dd>{recap.businessType}</dd></div>
            <div className="flex justify-between gap-4 py-1"><dt className="text-muted-foreground">Monthly card volume</dt><dd>{volumeBandLabel(recap.volumeBand)}</dd></div>
            <div className="flex justify-between gap-4 py-1"><dt className="text-muted-foreground">{industry ? "Currently accepting cards" : "Currently leasing a terminal"}</dt><dd>{industry ? (acceptingCards === "yes" ? "Yes" : "No") : leaseAnswerLabel(recap.currentlyLeasing)}</dd></div>
          </dl>
        ) : null}
        <p className="text-xs text-muted-foreground">This inquiry is a request for review. It is not an application or an approval.</p>
        <div className="mt-4">
          <Button variant="outline" onClick={intake.acknowledgeSaved} data-testid="terminal-start-another">Send another inquiry</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => { event.preventDefault(); void submit(); }}
      className={industry ? "offer-form" : "public-card space-y-4 bg-card p-5 text-foreground sm:p-6"}
      data-testid="form-terminal-inquiry"
      aria-describedby="terminal-terms"
    >
      {industry ? <>
        <div>
          <h2 className="text-[1.65rem] font-bold tracking-tight text-[#0b2051]">Check your eligibility</h2>
          <p className="mt-1 text-[15px] leading-snug text-slate-600">Get a quote for your {industry === "auto-repair" ? "repair shop" : "restaurant"}. No application or statement needed.</p>
        </div>
        <div className="offer-fields">
          <InquirySelectField prefix={PREFIX} name="acceptingCards" label="Accepting cards?" required value={acceptingCards}
            onChange={v => {
              setAcceptingCards(v);
              setVolumeBand(prev => v === "no" ? "not_processing_yet" : prev === "not_processing_yet" ? "" : prev);
            }}
            options={[{value:"yes",label:"Yes"},{value:"no",label:"No"}]} error={errors.acceptingCards} />
          <InquirySelectField prefix={PREFIX} name="volumeBand" label="Monthly card volume" required value={volumeBand} onChange={v => {
            setVolumeBand(v);
            if (v === "not_processing_yet") setAcceptingCards("no");
          }} error={errors.volumeBand} options={INQUIRY_VOLUME_BANDS.filter(b => !acceptingCards || (b.code === "not_processing_yet") === (acceptingCards === "no")).map(b => ({value:b.code,label:b.label}))} />
          {(["businessName","name","email","phone"] as const).map(key => (
            <InquiryTextField key={key} prefix={PREFIX} name={key} required
              label={{businessName:"Business name",name:"Full name",email:"Email",phone:"Phone number"}[key]}
              autoComplete={{businessName:"organization",name:"name",email:"email",phone:"tel"}[key]}
              type={key === "phone" ? "tel" : key === "email" ? "email" : "text"}
              maxLength={{businessName:160,name:120,email:160,phone:40}[key]}
              value={person[key]} onChange={v => setPerson(prev => ({...prev,[key]:v}))} error={errors[key]} />
          ))}
        </div>
        <p id="terminal-terms" className="text-sm leading-snug text-slate-600">Free placement requires approval and active Liberty processing. Fees, minimums and <a href="#conditions" className="underline">return terms</a> apply. Liberty will contact you about your quote. <a className="underline" href="/privacy-policy">Privacy policy</a></p>
      </> : <>
      {landing && <h2 id="equipment-inquiry-heading">Check your eligibility</h2>}
      <InquiryPersonFields showTextConsent={!landing} prefix={PREFIX} value={person} onChange={setPerson} errors={errors} />
      <InquirySelectField prefix={PREFIX} name="businessType" label="Business type" required value={businessType} onChange={setBusinessType} error={errors.businessType}
        options={INQUIRY_BUSINESS_TYPES.map((type) => ({ value: type, label: type }))} />
      <InquirySelectField prefix={PREFIX} name="volumeBand" label="Monthly card-processing volume" required value={volumeBand} onChange={setVolumeBand} error={errors.volumeBand}
        options={INQUIRY_VOLUME_BANDS.map((band) => ({ value: band.code, label: band.label }))} />
      <InquirySelectField prefix={PREFIX} name="currentlyLeasing" label="Do you currently lease your terminal?" required value={currentlyLeasing} onChange={setCurrentlyLeasing} error={errors.currentlyLeasing}
        options={INQUIRY_LEASE_ANSWERS.map((answer) => ({ value: answer.code, label: answer.label }))} />

      <div className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground" id="terminal-terms" data-testid="terminal-terms">
        {landing ? <p>Requires approval and active Liberty processing. Monthly minimums and processing fees apply. Liberty or its provider generally retains ownership. Return equipment within 30 days of closing. Early termination, non-use or non-return may incur fees. <a className="underline" href="/terms">Program terms</a> · <a className="underline" href="/privacy-policy">Privacy</a></p> : <>
        <p className="mb-1 font-medium text-foreground">Before you send this</p>
        <p>{FST_EQUIPMENT_TERMS_DISCLOSURE}</p>
        <p className="mt-2">These answers are intake bands for our team’s review. They are not approval thresholds, and sending this does not apply for or guarantee equipment.</p>
        </>}
      </div>

      </>}
      <EmailTipsNotice />
      <PublicIntakeNotice
        state={intake.state}
        testIdPrefix="terminal-intake"
        checking={intake.checking}
        checkNote={intake.checkNote}
        onCheck={intake.check}
        onRetry={() => { void submit(); }}
        onDismiss={intake.dismiss}
      />

      {submitError ? <p role="alert" className="text-sm text-destructive" data-testid="terminal-submit-error">{submitError}</p> : null}

      {intake.sourceField}
      <Button type="submit" size="lg" className="public-cta public-form-action w-full" style={{ minHeight: "var(--public-action-height, 3.25rem)" }} disabled={intake.submitting} data-testid="button-terminal-submit">
        {intake.submitting ? "Sending your request…" : industry ? "Request my quote" : landing ? "Request my eligibility review" : "Discuss my setup"}
      </Button>
      {!industry && <p className="text-center text-sm text-muted-foreground">
        Already accepting cards?{" "}
        <Link href={FST_STATEMENT_REVIEW_PATH} className="underline" data-testid="link-terminal-statement-review">Get a statement review.</Link>
      </p>}
    </form>
  );
}
