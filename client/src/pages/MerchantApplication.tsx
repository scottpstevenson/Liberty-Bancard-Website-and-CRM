import { useDiscoverySource } from "@/hooks/use-discovery-source";
import { intakeVisitHeaders } from "@/lib/utm";
import { merchantApplicationIntro, merchantApplicationSeo, merchantApplicationSteps } from "@shared/merchant-application-content";
import { useState, useEffect, useRef } from "react";
import { SEO } from "@/components/SEO";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { getStoredUTMParams } from "@/lib/utm";
import { getCsrfToken } from "@/lib/queryClient";
import { claimText } from "@shared/public-claims";
import { buildPublicApplicationPayload, finalizeAttributionExtras } from "@shared/merchant-application-submission";
import {
  clearSubmissionTuple, guardedLocalDraft, intentKeyForDraft, readDraftCredentials, readIntent, writeDraftCredentials,
} from "@/lib/merchant-application-intent";
import { ApplicationDocuments } from "@/components/applications/ApplicationDocuments";
import { isStaffTestSubmission } from "@shared/staff-test-label";
import { trackMerchantApplication } from "@/lib/tracking";
import { trackConversion, trackPhoneCallClick } from "@/lib/analytics";
import { useToast } from "@/hooks/use-toast";
import { formatMoney } from "@shared/crm-format";
import { PEWC_DISCLOSURE_TEXT, PEWC_DISCLOSURE_VERSION } from "@shared/consent-disclosures";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  CheckCircle,
  Building2,
  User,
  Landmark,
  CreditCard,
  Monitor,
  FileCheck,
  ClipboardList,
  ShieldCheck,
  Save,
  Info,
} from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";

/** A signed-in operator who opens the wizard carries a session, so unsafe requests need the CSRF header; anonymous visitors have none. */
const csrfHeader = (): Record<string, string> => { const t = getCsrfToken(); return t ? { "X-CSRF-Token": t } : {}; };

const DRAFT_KEY = "merchant_app_draft";
/** The code from a partner's link, if this browser arrived through one. The server decides whether it earns credit. */
const partnerCode = (): { referralCode?: string } => {
  try { const code = localStorage.getItem("lb_ref_code"); return code ? { referralCode: code.slice(0, 200) } : {}; } catch { return {}; }
};

const TOTAL_STEPS = merchantApplicationSteps.length;
/** Shows a plain number as money on the review step; anything else is shown as typed. */
const asMoney = (value: string) => /^\$?[\d,]+(\.\d+)?$/.test(value.trim()) ? formatMoney(value.replace(/[$,]/g, "")) : value;

const BUSINESS_TYPES = [
  "Sole Proprietorship",
  "LLC",
  "Corporation",
  "Partnership",
  "Non-Profit",
  "Government",
];

const VERTICALS = [
  "Medical/Dental/Medspa",
  "Automotive",
  "Restaurant",
  "Home Services",
  "Retail",
  "Other",
];

const TERMINAL_TYPES = [
  "Clover Flex",
  "Clover Mini",
  "Clover Station",
  "Dejavoo Z11",
  "PAX A920",
  "Virtual Terminal Only",
  "Mobile Reader",
];

const PREFERRED_PROGRAMS = [
  "Cash Discount",
  "Interchange Plus",
  "Tiered",
];

const CARD_TYPES = ["Visa", "Mastercard", "Amex", "Discover"];

const stepIcons = [Building2, User, Landmark, CreditCard, Monitor, FileCheck] as const;
const stepInfo = merchantApplicationSteps.map((label, index) => ({ label, icon: stepIcons[index] }));

export default function MerchantApplication() {
  const discovery = useDiscoverySource();
  const [currentStep, setCurrentStep] = useState(1);
  /** The step Next was pressed on while answers were missing. */
  const [askedStep, setAskedStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [applicationId, setApplicationId] = useState<number | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftTime, setDraftTime] = useState<string | null>(null);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<Date | null>(null);
  const [showDraftSaved, setShowDraftSaved] = useState(false);
  // S5-04: server acknowledgement is tracked separately from the local-device save.
  // False when browser storage refused the resume draft: the page must not claim it was saved on this device.
  const [deviceSaveOk, setDeviceSaveOk] = useState(true);
  const [serverSaveState, setServerSaveState] = useState<"idle" | "saved" | "failed">("idle");
  // R01-5: "saved" is only true for the field revision the server actually acknowledged.
  const [savedRevision, setSavedRevision] = useState<string | null>(null);
  // R01-4: a submission may already be saved on the server for this draft (lost response / reload).
  const [pendingIntent, setPendingIntent] = useState<boolean>(false);
  const [intentCheck, setIntentCheck] = useState<{ state: "idle" | "checking" | "none" | "error"; message?: string }>({ state: "idle" });
  const [recoveryWarning, setRecoveryWarning] = useState<string | null>(null);
  const [prefillApplied, setPrefillApplied] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const draftSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const search = useSearch();

  const [legalBusinessName, setLegalBusinessName] = useState("");
  const [dba, setDba] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [ein, setEin] = useState("");
  const [businessStartDate, setBusinessStartDate] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [businessCity, setBusinessCity] = useState("");
  const [businessState, setBusinessState] = useState("");
  const [businessZip, setBusinessZip] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [vertical, setVertical] = useState("");

  const [ownerFirstName, setOwnerFirstName] = useState("");
  const [ownerLastName, setOwnerLastName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerDob, setOwnerDob] = useState("");
  const [ownerSsn, setOwnerSsn] = useState("");
  const [ownerAddress, setOwnerAddress] = useState("");
  const [ownerCity, setOwnerCity] = useState("");
  const [ownerState, setOwnerState] = useState("");
  const [ownerZip, setOwnerZip] = useState("");
  const [ownershipPercent, setOwnershipPercent] = useState("");

  const [bankName, setBankName] = useState("");
  const [bankRoutingNumber, setBankRoutingNumber] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountType, setBankAccountType] = useState("");

  const [estimatedMonthlyVolume, setEstimatedMonthlyVolume] = useState("");
  const [estimatedAvgTicket, setEstimatedAvgTicket] = useState("");
  const [highestTicket, setHighestTicket] = useState("");
  const [currentProcessor, setCurrentProcessor] = useState("");
  const [currentRate, setCurrentRate] = useState("");
  const [acceptedCardTypes, setAcceptedCardTypes] = useState<string[]>([]);

  const [terminalNeeded, setTerminalNeeded] = useState<boolean | null>(null);
  const [terminalType, setTerminalType] = useState("");
  const [terminalQuantity, setTerminalQuantity] = useState("1");
  const [ecommerceNeeded, setEcommerceNeeded] = useState<boolean | null>(null);
  const [preferredProgram, setPreferredProgram] = useState("");

  const [esignSending, setEsignSending] = useState(false);
  const [esignStatus, setEsignStatus] = useState<string | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [pewcConsent, setPewcConsent] = useState(false);

  useEffect(() => {
    const saved = guardedLocalDraft.get(DRAFT_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.formData) {
          // MIGRATION/SECURITY: older drafts may have persisted merchant-protected
          // fields (EIN, DOB, SSN, bank name/type/routing/account, nested owner
          // data). Strip any such legacy values immediately so they cannot linger
          // in localStorage or be restored into the form.
          const SENSITIVE_DRAFT_KEYS = [
            "ein", "taxId", "federalTaxId",
            "ownerDob", "dob", "dateOfBirth", "ownerSsn", "ssn",
            "bankName", "bankAccountType", "bankRoutingNumber", "bankAccountNumber",
            "owner", "owners", "bankInfo", "bankAccount",
            // additionalOwners contains nested SSNs/DOBs — always strip, regardless
            // of camelCase or snake_case variant that a legacy draft may have stored.
            "additionalOwners", "additional_owners",
          ];
          let mutated = false;
          for (const k of SENSITIVE_DRAFT_KEYS) {
            if (k in parsed.formData) {
              delete parsed.formData[k];
              mutated = true;
            }
          }
          if (mutated) {
            guardedLocalDraft.set(DRAFT_KEY, JSON.stringify(parsed));
          }
          // The page saves a blank draft as soon as it opens; only offer one that holds an answer.
          if (parsed.currentStep > 1 || parsed.formData.legalBusinessName || parsed.formData.businessEmail || parsed.formData.ownerFirstName) {
            setHasDraft(true);
            setDraftTime(parsed.lastSaved || null);
          }
        }
      } catch {
        guardedLocalDraft.remove(DRAFT_KEY);
      }
    }
  }, []);

  const [serverDraftId, setServerDraftId] = useState<number | null>(null);
  const [serverDraftToken, setServerDraftToken] = useState<string | null>(null);
  const serverDraftCreating = useRef(false);
  // Stable idempotency key for finalize; generated once, kept in memory only,
  // so a retry of the same submission is deduplicated server-side.
  const finalizeIdempotencyKey = useRef<string | null>(null);

  // Restore server draft ids from localStorage on mount, then fetch server state to rehydrate form
  useEffect(() => {
    try {
      const creds = readDraftCredentials();
      if (creds) {
        const id = creds.id;
        const savedToken = creds.token;
        const intent = readIntent();
        if (intent && intent.draftId === id) {
          finalizeIdempotencyKey.current = intent.key;
          setPendingIntent(true);
        }
        setServerDraftId(prev => prev ?? id);
        setServerDraftToken(prev => prev ?? savedToken);
        // Fetch non-sensitive draft fields from server to rehydrate form state
        fetch(`/api/merchant-applications/${id}/autosave`, {
          headers: { "X-Draft-Token": savedToken },
        })
          .then(r => r.ok ? r.json() : null)
          .then((data: Record<string, any> | null) => {
            if (!data) return;
            if (data.legalBusinessName) setLegalBusinessName(data.legalBusinessName);
            if (data.dba) setDba(data.dba);
            if (data.businessType) setBusinessType(data.businessType);
            if (data.businessStartDate) setBusinessStartDate(data.businessStartDate);
            if (data.businessAddress) setBusinessAddress(data.businessAddress);
            if (data.businessCity) setBusinessCity(data.businessCity);
            if (data.businessState) setBusinessState(data.businessState);
            if (data.businessZip) setBusinessZip(data.businessZip);
            if (data.businessPhone) setBusinessPhone(data.businessPhone);
            if (data.businessEmail) setBusinessEmail(data.businessEmail);
            if (data.website) setWebsite(data.website);
            if (data.vertical) setVertical(data.vertical);
            if (data.ownerFirstName) setOwnerFirstName(data.ownerFirstName);
            if (data.ownerLastName) setOwnerLastName(data.ownerLastName);
            if (data.ownerEmail) setOwnerEmail(data.ownerEmail);
            if (data.ownerPhone) setOwnerPhone(data.ownerPhone);
            if (data.ownerAddress) setOwnerAddress(data.ownerAddress);
            if (data.ownerCity) setOwnerCity(data.ownerCity);
            if (data.ownerState) setOwnerState(data.ownerState);
            if (data.ownerZip) setOwnerZip(data.ownerZip);
            if (data.ownershipPercent) setOwnershipPercent(data.ownershipPercent);
            if (data.estimatedMonthlyVolume) setEstimatedMonthlyVolume(data.estimatedMonthlyVolume);
            if (data.estimatedAvgTicket) setEstimatedAvgTicket(data.estimatedAvgTicket);
            if (data.highestTicket) setHighestTicket(data.highestTicket);
            if (data.currentProcessor) setCurrentProcessor(data.currentProcessor);
            if (data.currentRate) setCurrentRate(data.currentRate);
            if (data.acceptedCardTypes) setAcceptedCardTypes(data.acceptedCardTypes);
            if (data.terminalNeeded !== undefined && data.terminalNeeded !== null) setTerminalNeeded(data.terminalNeeded);
            if (data.terminalType) setTerminalType(data.terminalType);
            if (data.terminalQuantity) setTerminalQuantity(data.terminalQuantity);
            if (data.ecommerceNeeded !== undefined && data.ecommerceNeeded !== null) setEcommerceNeeded(data.ecommerceNeeded);
            if (data.preferredProgram) setPreferredProgram(data.preferredProgram);
            if (data.currentStep) setCurrentStep(data.currentStep);
            // Clear the local draft banner since server state is the source of truth
            setHasDraft(false);
            setDraftDismissed(true);
          })
          .catch(() => { /* silent — localStorage draft banner remains as fallback */ });
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (prefillApplied) return;
    const params = new URLSearchParams(search);
    const nameParam = params.get("name");
    const emailParam = params.get("email");
    const volumeParam = params.get("volume");
    const tokenParam = params.get("token");
    const prefillParam = params.get("prefillToken") || params.get("prefill");

    if (nameParam) setLegalBusinessName(nameParam);
    if (emailParam) {
      setBusinessEmail(emailParam);
      setOwnerEmail(emailParam);
    }
    if (volumeParam) setEstimatedMonthlyVolume(volumeParam);
    if (tokenParam) setShareToken(tokenParam);

    // Fetch contact prefill data from a CRM-generated token
    if (prefillParam) {
      fetch(`/api/merchant-applications/prefill-token/${encodeURIComponent(prefillParam)}`)
        .then(r => r.ok ? r.json() : null)
        .then((data: {
          legalBusinessName?: string; dba?: string; businessType?: string;
          businessPhone?: string; businessEmail?: string;
          businessAddress?: string; businessCity?: string; businessState?: string; businessZip?: string;
          website?: string; vertical?: string; currentProcessor?: string;
          ownerFirstName?: string; ownerLastName?: string; ownerEmail?: string; ownerPhone?: string;
          estimatedMonthlyVolume?: string; draftId?: number; draftToken?: string;
        } | null) => {
          if (!data) return;
          // S5-02: adopt the server-bound draft so finalization lands on the intended deal.
          if (data.draftId && data.draftToken) {
            setServerDraftId(data.draftId);
            setServerDraftToken(data.draftToken);
            writeDraftCredentials(data.draftId, data.draftToken);
          }
          if (data.legalBusinessName) setLegalBusinessName(data.legalBusinessName);
          if (data.dba && typeof setDba === "function") setDba(data.dba);
          if (data.businessType && typeof setBusinessType === "function") setBusinessType(data.businessType);
          if (data.businessPhone) setBusinessPhone(data.businessPhone);
          if (data.businessEmail) setBusinessEmail(data.businessEmail);
          if (data.businessAddress && typeof setBusinessAddress === "function") setBusinessAddress(data.businessAddress);
          if (data.businessCity && typeof setBusinessCity === "function") setBusinessCity(data.businessCity);
          if (data.businessState && typeof setBusinessState === "function") setBusinessState(data.businessState);
          if (data.businessZip && typeof setBusinessZip === "function") setBusinessZip(data.businessZip);
          if (data.website && typeof setWebsite === "function") setWebsite(data.website);
          if (data.ownerFirstName) setOwnerFirstName(data.ownerFirstName);
          if (data.ownerLastName) setOwnerLastName(data.ownerLastName);
          if (data.ownerEmail) setOwnerEmail(data.ownerEmail);
          if (data.ownerPhone && typeof setOwnerPhone === "function") setOwnerPhone(data.ownerPhone);
          if (data.estimatedMonthlyVolume) setEstimatedMonthlyVolume(data.estimatedMonthlyVolume);
          if (data.vertical) setVertical(data.vertical);
          if (data.currentProcessor && typeof setCurrentProcessor === "function") setCurrentProcessor(data.currentProcessor);
          toast({ title: "Application pre-filled", description: "Your rep has pre-filled some details to save you time." });
        })
        .catch(() => {});
    }

    if (nameParam || emailParam || volumeParam || tokenParam || prefillParam) {
      setPrefillApplied(true);
      if (nameParam || emailParam || volumeParam) {
        toast({
          title: "Form pre-filled",
          description: "We've filled in some details from your savings analysis.",
        });
      }
    }
  }, [search, prefillApplied, toast]);

  // Lazily create a server-side draft when the user has entered enough data
  const createServerDraftIfNeeded = async (fields: Record<string, any> = {}) => {
    if (serverDraftId || serverDraftCreating.current) return;
    const name = fields.legalBusinessName ?? legalBusinessName;
    const email = fields.businessEmail ?? businessEmail;
    if (!name.trim() && !email.trim()) return;
    serverDraftCreating.current = true;
    try {
      const res = await fetch("/api/merchant-applications/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...csrfHeader() },
        body: JSON.stringify({ legalBusinessName: name, businessEmail: email, ownerEmail, vertical, ...partnerCode() }),
      });
      if (res.ok) {
        const { id, draftToken } = await res.json();
        setServerDraftId(id);
        setServerDraftToken(draftToken);
        if (!writeDraftCredentials(id, draftToken)) {
          setRecoveryWarning("This browser could not save recovery details. Keep this page open until you see your confirmation.");
        }
      }
    } catch {}
    finally { serverDraftCreating.current = false; }
  };

  // Non-protected field revision: what the server autosave would carry (never the step number).
  const revisionKey = JSON.stringify([
    legalBusinessName, dba, businessType, businessStartDate, businessAddress, businessCity, businessState, businessZip,
    businessPhone, businessEmail, website, vertical, ownerFirstName, ownerLastName, ownerEmail, ownerPhone,
    ownerAddress, ownerCity, ownerState, ownerZip, ownershipPercent, estimatedMonthlyVolume, estimatedAvgTicket,
    highestTicket, currentProcessor, currentRate, acceptedCardTypes, terminalNeeded, terminalType, terminalQuantity,
    ecommerceNeeded, preferredProgram,
  ]);

  const autosaveToServer = async (step: number) => {
    const id = serverDraftId;
    const token = serverDraftToken;
    if (!id || !token) return;
    const revisionAtSend = revisionKey;
    try {
      const autosaveRes = await fetch(`/api/merchant-applications/${id}/autosave`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Draft-Token": token, ...csrfHeader() },
        body: JSON.stringify({
          legalBusinessName, dba, businessType, businessStartDate,
          businessAddress, businessCity, businessState, businessZip,
          businessPhone, businessEmail, website, vertical,
          ownerFirstName, ownerLastName, ownerEmail, ownerPhone,
          ownerAddress, ownerCity, ownerState, ownerZip, ownershipPercent,
          estimatedMonthlyVolume, estimatedAvgTicket, highestTicket,
          currentProcessor, currentRate, acceptedCardTypes,
          // null (not yet answered) is omitted; the draft schema accepts booleans only.
          terminalNeeded: terminalNeeded ?? undefined, terminalType, terminalQuantity, ecommerceNeeded: ecommerceNeeded ?? undefined,
          preferredProgram, currentStep: step,
        }),
      });
      setServerSaveState(autosaveRes.ok ? "saved" : "failed");
      if (autosaveRes.ok) setSavedRevision(revisionAtSend);
    } catch {
      setServerSaveState("failed");
    }
  };

  useEffect(() => {
    if (submitted) return;
    // SECURITY: The localStorage draft must NEVER persist merchant-protected
    // fields. EIN/tax id, SSN, date of birth, bank name/routing/account, and any
    // nested owner-identity/banking values are deliberately excluded here.
    // Only non-sensitive progress data plus "entered?" booleans (which carry no
    // PII, just a completion flag) are stored so the resume banner still works.
    const formData = {
      legalBusinessName, dba, businessType, businessStartDate,
      businessAddress, businessCity, businessState, businessZip,
      businessPhone, businessEmail, website, vertical,
      ownerFirstName, ownerLastName, ownerEmail, ownerPhone,
      ownerAddress, ownerCity, ownerState, ownerZip,
      ownershipPercent,
      // Completion flags only — no raw EIN/SSN/DOB/bank values persisted.
      einEntered: ein.replace(/\D/g, "").length >= 9,
      dobEntered: ownerDob.trim() !== "",
      ssnEntered: ownerSsn.replace(/\D/g, "").length === 9,
      bankAccountEntered: bankRoutingNumber.trim() !== "" && bankAccountNumber.trim() !== "",
      estimatedMonthlyVolume, estimatedAvgTicket, highestTicket,
      currentProcessor, currentRate, acceptedCardTypes,
      terminalNeeded, terminalType, terminalQuantity, ecommerceNeeded, preferredProgram,
      reviewConfirmed,
    };
    const now = new Date().toISOString();
    const draft = { currentStep, formData, lastSaved: now };
    setDeviceSaveOk(guardedLocalDraft.set(DRAFT_KEY, JSON.stringify(draft)));
    if (currentStep >= 1 && (legalBusinessName.trim() !== "" || ownerFirstName.trim() !== "")) {
      setDraftSavedAt(new Date());
      setShowDraftSaved(true);
      if (draftSavedTimerRef.current) clearTimeout(draftSavedTimerRef.current);
      draftSavedTimerRef.current = setTimeout(() => setShowDraftSaved(false), 2500);
    }
  }, [currentStep, legalBusinessName, dba, businessType, ein, businessStartDate,
    businessAddress, businessCity, businessState, businessZip, businessPhone,
    businessEmail, website, vertical, ownerFirstName, ownerLastName, ownerEmail,
    ownerPhone, ownerDob, ownerSsn, ownerAddress, ownerCity, ownerState, ownerZip,
    ownershipPercent, bankName, bankRoutingNumber, bankAccountNumber, bankAccountType,
    estimatedMonthlyVolume, estimatedAvgTicket, highestTicket, currentProcessor,
    currentRate, acceptedCardTypes, terminalNeeded, terminalType, terminalQuantity,
    ecommerceNeeded, preferredProgram, reviewConfirmed, submitted]);

  useEffect(() => {
    if (currentStep >= 2 && !submitted) {
      const warn = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = "";
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
  }, [currentStep, submitted]);

  const restoreDraft = () => {
    const saved = guardedLocalDraft.get(DRAFT_KEY);
    if (!saved) return;
    try {
      const { currentStep: step, formData: data } = JSON.parse(saved);
      if (data.legalBusinessName) setLegalBusinessName(data.legalBusinessName);
      if (data.dba) setDba(data.dba);
      if (data.businessType) setBusinessType(data.businessType);
      // SECURITY: EIN is never restored from localStorage — the user re-enters it.
      if (data.businessStartDate) setBusinessStartDate(data.businessStartDate);
      if (data.businessAddress) setBusinessAddress(data.businessAddress);
      if (data.businessCity) setBusinessCity(data.businessCity);
      if (data.businessState) setBusinessState(data.businessState);
      if (data.businessZip) setBusinessZip(data.businessZip);
      if (data.businessPhone) setBusinessPhone(data.businessPhone);
      if (data.businessEmail) setBusinessEmail(data.businessEmail);
      if (data.website) setWebsite(data.website);
      if (data.vertical) setVertical(data.vertical);
      if (data.ownerFirstName) setOwnerFirstName(data.ownerFirstName);
      if (data.ownerLastName) setOwnerLastName(data.ownerLastName);
      if (data.ownerEmail) setOwnerEmail(data.ownerEmail);
      if (data.ownerPhone) setOwnerPhone(data.ownerPhone);
      // SECURITY: DOB and SSN are never restored from localStorage — re-entered.
      if (data.ownerAddress) setOwnerAddress(data.ownerAddress);
      if (data.ownerCity) setOwnerCity(data.ownerCity);
      if (data.ownerState) setOwnerState(data.ownerState);
      if (data.ownerZip) setOwnerZip(data.ownerZip);
      if (data.ownershipPercent) setOwnershipPercent(data.ownershipPercent);
      // SECURITY: Bank name/type/routing/account are never restored from
      // localStorage — the user re-enters banking details each session.
      if (data.estimatedMonthlyVolume) setEstimatedMonthlyVolume(data.estimatedMonthlyVolume);
      if (data.estimatedAvgTicket) setEstimatedAvgTicket(data.estimatedAvgTicket);
      if (data.highestTicket) setHighestTicket(data.highestTicket);
      if (data.currentProcessor) setCurrentProcessor(data.currentProcessor);
      if (data.currentRate) setCurrentRate(data.currentRate);
      if (data.acceptedCardTypes) setAcceptedCardTypes(data.acceptedCardTypes);
      if (data.terminalNeeded !== undefined) setTerminalNeeded(data.terminalNeeded);
      if (data.terminalType) setTerminalType(data.terminalType);
      if (data.terminalQuantity) setTerminalQuantity(data.terminalQuantity);
      if (data.ecommerceNeeded !== undefined) setEcommerceNeeded(data.ecommerceNeeded);
      if (data.preferredProgram) setPreferredProgram(data.preferredProgram);
      if (step) setCurrentStep(step);
      setHasDraft(false);
      setDraftDismissed(true);
      toast({ title: "Draft restored", description: "Your application progress has been restored." });
    } catch {
      guardedLocalDraft.remove(DRAFT_KEY);
    }
  };

  const discardDraft = () => {
    // R01-4: Start Fresh clears the whole tuple (draft id, capability, key) with the local copy.
    clearSubmissionTuple([DRAFT_KEY]);
    setServerDraftId(null);
    setServerDraftToken(null);
    setPendingIntent(false);
    setIntentCheck({ state: "idle" });
    setSavedRevision(null);
    setServerSaveState("idle");
    finalizeIdempotencyKey.current = null;
    setHasDraft(false);
    setDraftDismissed(true);
  };

  // R01-4: read-only recovery. Asks the server whether THIS draft already holds a saved submission
  // for the stored key; it never re-sends the application and needs no protected value re-entered.
  const checkSavedSubmission = async () => {
    const creds = readDraftCredentials();
    const intent = readIntent();
    if (!creds || !intent || intent.draftId !== creds.id) {
      setIntentCheck({ state: "none", message: "No saved submission was found on this device." });
      setPendingIntent(false);
      return;
    }
    setIntentCheck({ state: "checking" });
    try {
      const res = await fetch(`/api/merchant-applications/${creds.id}/finalize-receipt`, {
        headers: { "X-Draft-Token": creds.token, "Idempotency-Key": intent.key },
        credentials: "include",
      });
      if (res.status === 404) {
        setIntentCheck({ state: "none", message: "No saved submission was found for this draft. You can review and submit again." });
        setPendingIntent(false);
        return;
      }
      if (!res.ok) throw new Error("check_failed");
      const body: { saved: boolean; ack?: { id: number }; esignCapability?: string; documentLink?: string } = await res.json();
      if (!body.saved || !body.ack) {
        setIntentCheck({ state: "none", message: "The server has no saved submission for this draft yet. You can review and submit." });
        setPendingIntent(false);
        return;
      }
      await completeSubmission({ id: body.ack.id, esignCapability: body.esignCapability, documentLink: body.documentLink });
    } catch {
      setIntentCheck({ state: "error", message: "We could not check right now. Your details are safe; try again in a moment." });
    }
  };

  const toggleCardType = (type: string) => {
    setAcceptedCardTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const maskSsn = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 9);
    if (digits.length <= 3) return digits;
    if (digits.length <= 5) return digits.slice(0, 3) + "-" + digits.slice(3);
    return digits.slice(0, 3) + "-" + digits.slice(3, 5) + "-" + digits.slice(5);
  };

  // The same rules the server applies, checked on the step itself so a wrong number is not first refused at the end.
  const digits = (v: string) => v.replace(/\D/g, "");
  const einOk = digits(ein).length === 9;
  const ssnOk = /^(?!000|666|9)\d{3}(?!00)\d{2}(?!0000)\d{4}$/.test(digits(ownerSsn));
  const dobOk = ownerDob.trim() !== "" && new Date(ownerDob).getTime() < Date.now();
  const routingOk = digits(bankRoutingNumber).length === 9
    && digits(bankRoutingNumber).split("").reduce((sum, d, i) => sum + Number(d) * [3, 7, 1][i % 3], 0) % 10 === 0;
  const accountOk = digits(bankAccountNumber).length >= 4 && digits(bankAccountNumber).length <= 17;

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return (
          legalBusinessName.trim() !== "" &&
          businessType !== "" &&
          einOk &&
          businessAddress.trim() !== "" &&
          businessCity.trim() !== "" &&
          businessState.trim() !== "" &&
          businessZip.trim() !== "" &&
          businessPhone.trim() !== "" &&
          businessEmail.trim() !== "" &&
          vertical !== ""
        );
      case 2:
        return (
          ownerFirstName.trim() !== "" &&
          ownerLastName.trim() !== "" &&
          ownerEmail.trim() !== "" &&
          ownerPhone.trim() !== "" &&
          dobOk &&
          ssnOk &&
          ownerAddress.trim() !== "" &&
          ownerCity.trim() !== "" &&
          ownerState.trim() !== "" &&
          ownerZip.trim() !== "" &&
          ownershipPercent.trim() !== ""
        );
      case 3:
        return (
          bankName.trim() !== "" &&
          routingOk &&
          accountOk &&
          bankAccountType !== ""
        );
      case 4:
        return (
          estimatedMonthlyVolume.trim() !== "" &&
          estimatedAvgTicket.trim() !== "" &&
          highestTicket.trim() !== "" &&
          acceptedCardTypes.length > 0
        );
      case 5:
        return (
          terminalNeeded !== null &&
          ecommerceNeeded !== null &&
          preferredProgram !== "" &&
          (terminalNeeded === false || (terminalType !== "" && terminalQuantity.trim() !== ""))
        );
      case 6:
        return reviewConfirmed;
      default:
        return false;
    }
  };

  /** Required-field gaps for the current step, in page order, each with the control id to focus. */
  const missingFields = (): Array<{ id: string; label: string }> => {
    const gaps: Array<{ id: string; label: string }> = [];
    const need = (ok: boolean, id: string, label: string) => { if (!ok) gaps.push({ id, label }); };
    const filled = (v: string) => v.trim() !== "";
    switch (currentStep) {
      case 1:
        need(filled(legalBusinessName), "app-input-legal-business-name", "Legal business name");
        need(businessType !== "", "app-select-business-type", "Business type");
        need(einOk, "app-input-ein", "EIN (9 digits)");
        need(filled(businessAddress), "app-input-business-address", "Business address");
        need(filled(businessCity), "app-input-business-city", "City");
        need(filled(businessState), "app-input-business-state", "State");
        need(filled(businessZip), "app-input-business-zip", "ZIP");
        need(filled(businessPhone), "app-input-business-phone", "Business phone");
        need(filled(businessEmail), "app-input-business-email", "Business email");
        need(vertical !== "", "app-select-vertical", "Industry");
        break;
      case 2:
        need(filled(ownerFirstName), "app-input-owner-first-name", "Owner first name");
        need(filled(ownerLastName), "app-input-owner-last-name", "Owner last name");
        need(filled(ownerEmail), "app-input-owner-email", "Owner email");
        need(filled(ownerPhone), "app-input-owner-phone", "Owner phone");
        need(dobOk, "app-input-owner-dob", filled(ownerDob) ? "Date of birth (check the date)" : "Date of birth");
        need(ssnOk, "app-input-owner-ssn", digits(ownerSsn).length === 9 ? "SSN (check the number)" : "SSN (9 digits)");
        need(filled(ownerAddress), "app-input-owner-address", "Owner address");
        need(filled(ownerCity), "app-input-owner-city", "Owner city");
        need(filled(ownerState), "app-input-owner-state", "Owner state");
        need(filled(ownerZip), "app-input-owner-zip", "Owner ZIP");
        need(filled(ownershipPercent), "app-input-ownership-percent", "Ownership percent");
        break;
      case 3:
        need(filled(bankName), "app-input-bank-name", "Bank name");
        need(routingOk, "app-input-routing-number", digits(bankRoutingNumber).length === 9 ? "Routing number (check the number)" : "Routing number (9 digits)");
        need(accountOk, "app-input-account-number", "Account number (4 to 17 digits)");
        need(bankAccountType !== "", "app-select-account-type", "Account type");
        break;
      case 4:
        need(filled(estimatedMonthlyVolume), "app-input-monthly-volume", "Estimated monthly volume");
        need(filled(estimatedAvgTicket), "app-input-avg-ticket", "Average ticket");
        need(filled(highestTicket), "app-input-highest-ticket", "Highest ticket");
        need(acceptedCardTypes.length > 0, "app-group-card-types", "Card types accepted");
        break;
      case 5:
        need(terminalNeeded !== null, "app-group-terminal", "Whether you need a terminal");
        need(ecommerceNeeded !== null, "app-group-ecommerce", "Whether you need e-commerce processing");
        need(preferredProgram !== "", "app-select-preferred-program", "Preferred program");
        if (terminalNeeded === true) {
          need(terminalType !== "", "app-select-terminal-type", "Terminal type");
          need(filled(terminalQuantity), "app-input-terminal-quantity", "Terminal quantity");
        }
        break;
      default:
        break;
    }
    return gaps;
  };

  const focusField = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    // A question answered with buttons has no field of its own, so go to its first button.
    const target = id.startsWith("app-group-") ? el.parentElement?.querySelector<HTMLElement>("button,input,[role=checkbox]") : el;
    target?.scrollIntoView({ block: "center" });
    target?.focus();
  };

  // Nothing is marked until Next is pressed on this step. After that each mark clears as its field is filled in.
  const gaps = askedStep === currentStep ? missingFields() : [];
  const marked = (id: string) => gaps.some((g) => g.id === id)
    ? { "aria-invalid": true as const, "aria-describedby": `${id}-problem`, style: { borderColor: "hsl(var(--destructive))" } } : {};
  const fieldProblem = (id: string) => {
    const gap = gaps.find((g) => g.id === id);
    if (!gap) return null;
    const hint = /\((.+)\)$/.exec(gap.label)?.[1];
    return <p id={`${id}-problem`} className="mb-1 text-sm text-destructive" data-testid={`problem-${id}`}>
      {!hint ? "This is needed to continue." : hint.startsWith("check") ? `C${hint.slice(1)}.` : `Enter ${hint}.`}
    </p>;
  };

  const handleNext = async () => {
    if (currentStep >= TOTAL_STEPS) return;
    if (!canProceed()) {
      setAskedStep(currentStep);
      const first = missingFields()[0];
      if (first) setTimeout(() => focusField(first.id), 0);
      return;
    }

    // Step 1 EIN pre-check — prevent advancing if EIN is already on file
    if (currentStep === 1 && ein && ein.replace(/\D/g, "").length >= 9) {
      try {
        const res = await fetch("/api/merchant-applications/check-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeader() },
          credentials: "include",
          body: JSON.stringify({ ein }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.exists) {
            toast({
              title: "Application already on file",
              description: "An application for this business already exists. Please contact us if you need assistance.",
              variant: "destructive",
            });
            return;
          }
        }
      } catch {
        // Network error — proceed optimistically
      }
    }

    const nextStep = currentStep + 1;
    setCurrentStep(nextStep);
    setTimeout(() => stepHeadingRef.current?.focus(), 50);
    // Server-side draft: create lazily on step 1 advance, autosave on subsequent advances
    createServerDraftIfNeeded().then(() => autosaveToServer(nextStep)).catch(() => {});
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
      setTimeout(() => stepHeadingRef.current?.focus(), 50);
    }
  };

  // The SAME builder the certification suite drives against the real HTTP routes (R01-1).
  const buildFullPayload = () =>
    buildPublicApplicationPayload(
      {
        legalBusinessName, dba, businessType, ein, businessStartDate,
        businessAddress, businessCity, businessState, businessZip,
        businessPhone, businessEmail, website, vertical,
        ownerFirstName, ownerLastName, ownerEmail, ownerPhone,
        ownerDob, ownerSsn, ownerAddress, ownerCity, ownerState, ownerZip, ownershipPercent,
        bankName, bankRoutingNumber, bankAccountNumber, bankAccountType,
        estimatedMonthlyVolume, estimatedAvgTicket, highestTicket,
        currentProcessor, currentRate, acceptedCardTypes,
        terminalNeeded, terminalType, terminalQuantity, ecommerceNeeded, preferredProgram,
        reviewConfirmed, pewcConsent, pewcDisclosureVersion: PEWC_DISCLOSURE_VERSION,
      },
      { ...finalizeAttributionExtras(getStoredUTMParams() as Record<string, unknown>), ...partnerCode() },
    );

  const handleSubmit = async () => {
    if (!canProceed()) return;
    setSubmitting(true);
    try {
      // Duplicate-EIN guard. The draft's own saved submission is excluded server-side (R01-4), so
      // replaying a lost submit is never blocked by the very row it created.
      try {
        const dupRes = await fetch("/api/merchant-applications/check-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeader(), ...(serverDraftToken ? { "X-Draft-Token": serverDraftToken } : {}) },
          credentials: "include",
          body: JSON.stringify({ ein, ...(serverDraftId ? { draftId: serverDraftId } : {}) }),
        });
        if (dupRes.ok) {
          const dupData = await dupRes.json();
          if (dupData.exists) {
            throw new Error(
              "An application for this business already exists. Please contact us if you need assistance.",
            );
          }
        }
      } catch (dupErr: any) {
        if (dupErr.message?.includes("already exists")) throw dupErr;
        // Network / endpoint error — the server re-checks at finalize.
      }

      // Resolve the draft first: the idempotency key belongs to ONE draft.
      let draftId = serverDraftId;
      let draftToken = serverDraftToken;
      if (!draftId || !draftToken) {
        const draftRes = await fetch("/api/merchant-applications/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...csrfHeader() },
          credentials: "include",
          body: JSON.stringify({
            legalBusinessName: legalBusinessName || undefined,
            businessEmail: businessEmail || undefined,
            ownerEmail: ownerEmail || undefined,
            ...partnerCode(),
          }),
        });
        if (!draftRes.ok) {
          throw new Error("Could not create application draft. Please try again.");
        }
        const draftData = await draftRes.json();
        draftId = draftData.id as number;
        draftToken = draftData.draftToken as string;
        setServerDraftId(draftId);
        setServerDraftToken(draftToken);
      }
      if (!writeDraftCredentials(draftId!, draftToken!)) {
        setRecoveryWarning("This browser could not save recovery details. Keep this page open until you see your confirmation.");
      }

      // Stable per-draft idempotency key, reused on retry or reload for the same draft only.
      const intent = intentKeyForDraft(draftId!);
      finalizeIdempotencyKey.current = intent.key;
      if (!intent.persisted) {
        setRecoveryWarning("This browser could not save recovery details. Keep this page open until you see your confirmation.");
      }

      const finalRes = await fetch(`/api/merchant-applications/${draftId}/finalize`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Draft-Token": draftToken!,
          ...intakeVisitHeaders(discovery.answer.current?.value),
          "Idempotency-Key": intent.key,
          ...csrfHeader(),
        },
        credentials: "include",
        body: JSON.stringify({ ...buildFullPayload(), ...(shareToken ? { _shareToken: shareToken } : {}) }),
      });
      if (!finalRes.ok) {
        const err = await finalRes.json().catch(() => ({ message: "Submission failed", code: undefined }));
        if (finalRes.status === 409 && err.code === "finalize_payload_mismatch") {
          setPendingIntent(true);
        }
        throw new Error(err.message || "Submission failed");
      }
      const data: { id: number; esignCapability?: string; documentLink?: string } = await finalRes.json();
      await completeSubmission(data);
    } catch (error: any) {
      toast({
        title: "We could not confirm your application",
        description: `${String(error.message || "The connection failed").replace(/[.\s]*$/, ".")} Your answers are still on this page. Try again, or call 786-375-9726.`,
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Post-acknowledgement flow shared by a fresh submit and "Check saved submission".
  const completeSubmission = async (data: { id: number; esignCapability?: string; documentLink?: string }) => {
      trackMerchantApplication();
      trackConversion("merchant_application", {
        receipt: `merchant-application:${data.id}`,
        notCountable: isStaffTestSubmission({ texts: [legalBusinessName] }),
      });
      setApplicationId(data.id);

      setEsignSending(true);
      let resolvedEsignStatus = "email_pending";
      const esignCapability = data.esignCapability;
      try {
        if (esignCapability) {
          // Capability-authorized request — no email authorization sent.
          const esignRes = await fetch("/api/merchant-applications/request-esign", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-ESign-Capability": esignCapability,
              ...csrfHeader(),
            },
            credentials: "include",
            body: JSON.stringify({ applicationId: data.id }),
          });
          if (esignRes.ok) {
            const esignData = await esignRes.json().catch(() => ({}));
            resolvedEsignStatus = esignData.status || "pending";
          }
        }
        setEsignStatus(resolvedEsignStatus);
      } catch {
        // Generic — never surface raw e-sign errors to the console/UI.
        setEsignStatus("email_pending");
      } finally {
        setEsignSending(false);
      }

      guardedLocalDraft.remove(DRAFT_KEY);
      clearSubmissionTuple();
      setSubmitted(true);
      try {
        sessionStorage.setItem("lb_app_confirmation", JSON.stringify({
          applicationId: data.id,
          esignStatus: resolvedEsignStatus,
          email: ownerEmail || businessEmail,
          businessName: legalBusinessName,
          ownerName: `${ownerFirstName} ${ownerLastName}`.trim(),
          // Capability persisted in sessionStorage only (never localStorage),
          // for immediate e-sign follow-up on the confirmation page.
          ...(esignCapability ? { esignCapability } : {}),
          ...(data.documentLink ? { documentLink: data.documentLink } : {}),
        }));
      } catch {}
      setLocation("/thanks/application");
  };

  const progressPercent = Math.round(((currentStep - 1) / (TOTAL_STEPS - 1)) * 100);

  if (submitted) {
    return (
      <div className="public-application min-h-screen flex flex-col font-body overflow-x-hidden">
        <Navbar />
        <main className="flex-grow public-main-offset">
          <section className="relative overflow-hidden" data-testid="section-application-success-hero">
            <div className="absolute inset-0 bg-gradient-to-br from-[hsl(222,47%,11%)] via-[hsl(222,47%,15%)] to-[hsl(221,83%,25%)]" />
            <div className="glow-blob w-64 h-64 bg-emerald-500 top-10 right-1/4" />
            <div className="relative max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-emerald-400" />
              </div>
              <h1 className="text-3xl md:text-4xl font-display font-bold text-white mb-2" data-testid="text-application-success-heading">
                Application Submitted
              </h1>
              <p className="text-white/70" data-testid="text-application-id">
                Your application ID is <span className="font-semibold text-white">#{applicationId}</span>
              </p>
            </div>
          </section>

          <section className="bg-muted/30 py-12" data-testid="section-application-success">
            <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              {esignStatus === "sent" && (
                <Card data-testid="card-esign-info">
                  <CardContent className="p-6 sm:p-8 text-center">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                      <FileCheck className="w-6 h-6 text-primary" />
                    </div>
                    <h2 className="text-xl font-display font-bold text-foreground mb-2" data-testid="text-esign-heading">
                      E-Signature Sent
                    </h2>
                    <p className="text-muted-foreground mb-4" data-testid="text-esign-description">
                      Your Merchant Processing Agreement has been sent to{" "}
                      <span className="font-medium text-foreground">{ownerEmail || businessEmail}</span>{" "}
                      for electronic signature. Check your email and follow the signing instructions.
                    </p>
                  </CardContent>
                </Card>
              )}

              {esignStatus === "email_pending" && (
                <Card data-testid="card-esign-pending">
                  <CardContent className="p-6 sm:p-8 text-center">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                      <FileCheck className="w-6 h-6 text-primary" />
                    </div>
                    <h2 className="text-xl font-display font-bold text-foreground mb-2" data-testid="text-esign-pending-heading">
                      Application Received
                    </h2>
                    <p className="text-muted-foreground mb-4" data-testid="text-esign-pending-description">
                      Your application has been submitted successfully. A member of our team will review it and follow up about the next steps, including any e-signature. We do not commit to a specific timeline.
                    </p>
                  </CardContent>
                </Card>
              )}

              <Card data-testid="card-success-details">
                <CardContent className="p-6 sm:p-8 text-center">
                  <h2 className="text-xl font-display font-bold text-foreground mb-3" data-testid="text-success-heading">
                    What Happens Next?
                  </h2>
                  <div className="space-y-3 text-left max-w-md mx-auto mb-6">
                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-bold text-primary">1</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">Application review.</span>{" "}
                        Liberty will review your application, confirm pricing and equipment, and follow up if we need anything else.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-bold text-primary">2</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">Agreement and underwriting.</span>{" "}
                        The signing owner completes the processing agreement. The processor reviews the application and any supporting documents.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-bold text-primary">3</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">Account setup.</span>{" "}
                        After approval, we’ll send instructions for your Liberty Merchant Portal, payment dashboard and equipment or online checkout.
                      </p>
                    </div>
                  </div>
                  <p className="text-muted-foreground mb-6">
                    For questions, call us at <a href="tel:7863759726" className="public-application-link text-primary font-medium" onClick={() => trackPhoneCallClick({ sourcePage: "/merchant-application" })}>786-375-9726</a>.
                  </p>
                  <p className="text-xs text-muted-foreground border-t pt-4" data-testid="text-success-disclaimer">
                    Liberty Bancard is a registered ISO of our acquiring bank partner(s). All applications are subject to underwriting approval.
                    Eligibility, underwriting, card brand rules, and applicable laws apply.
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  const renderSummaryRow = (label: string, value: string | number | boolean | null | undefined, testId: string) => {
    if (value === null || value === undefined || value === "") return null;
    const display = typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
    return (
      <div className="flex justify-between gap-4 py-1.5" data-testid={testId}>
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-sm font-medium text-foreground text-right">{display}</span>
      </div>
    );
  };

  return (
    <div className="public-application min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO {...merchantApplicationSeo} />
      <Navbar />
      <main className="flex-grow public-main-offset">
        <section className="relative overflow-hidden" data-testid="section-application-hero">
          <div className="absolute inset-0 bg-gradient-to-br from-[hsl(222,47%,11%)] via-[hsl(222,47%,15%)] to-[hsl(221,83%,25%)]" />
          <div className="glow-blob w-64 h-64 bg-sky-500 top-10 right-1/4" />
          <div className="relative max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 text-center">
            <h1 className="text-3xl md:text-4xl font-display font-bold text-white mb-2" data-testid="text-application-heading">
              Merchant <span className="text-sky-400">Application</span>
            </h1>
            <p className="text-white/70" data-testid="text-application-subheadline">
              {merchantApplicationIntro}
            </p>
          </div>
        </section>

        <section className="bg-muted/30 py-12" data-testid="section-application-form">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
            {(pendingIntent || intentCheck.state === "none" || intentCheck.state === "error" || recoveryWarning) && (
              <div
                className="mb-4 p-4 rounded-lg border border-amber-500/40 bg-amber-500/5 flex flex-col sm:flex-row items-start sm:items-center gap-3"
                data-testid="banner-saved-submission"
                role="status"
              >
                <div className="flex-1 min-w-0 text-sm text-foreground">
                  {pendingIntent && <p className="font-medium">A submission may already be saved for this draft.</p>}
                  {intentCheck.message && <p data-testid="text-saved-submission-result">{intentCheck.message}</p>}
                  {recoveryWarning && <p className="text-sm text-muted-foreground" data-testid="text-recovery-warning">{recoveryWarning}</p>}
                </div>
                {pendingIntent && (
                  <Button
                    size="sm"
                    className="public-application-choice"
                    onClick={checkSavedSubmission}
                    disabled={intentCheck.state === "checking"}
                    data-testid="button-check-saved-submission"
                  >
                    {intentCheck.state === "checking" ? "Checking…" : "Check saved submission"}
                  </Button>
                )}
              </div>
            )}

            {hasDraft && !draftDismissed && (
              <div
                className="mb-4 p-4 rounded-lg border border-primary/20 bg-primary/5 flex flex-col sm:flex-row items-start sm:items-center gap-3"
                data-testid="banner-draft-restore"
              >
                <ClipboardList className="w-5 h-5 text-primary shrink-0 mt-0.5 sm:mt-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">You have a saved draft</p>
                  {draftTime && (
                    <p className="text-xs text-muted-foreground">
                      Last saved {new Date(draftTime).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" className="public-application-choice" onClick={restoreDraft} data-testid="button-restore-draft">
                    Continue Draft
                  </Button>
                  <Button size="sm" variant="ghost" className="public-application-choice" onClick={discardDraft} data-testid="button-discard-draft">
                    Start Fresh
                  </Button>
                </div>
              </div>
            )}

            <div className="mb-2" data-testid="progress-bar">
              <div className="h-2 w-full bg-muted rounded-full">
                <div
                  className="h-2 bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                  data-testid="progress-bar-fill"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-6">
              <p className="text-xs text-muted-foreground">
                Step {currentStep} of {TOTAL_STEPS}: <span className="font-medium text-foreground">{stepInfo[currentStep - 1].label}</span>
              </p>
              <div className="flex items-center gap-3">
                <span
                  className={`text-xs flex items-center gap-1 transition-opacity duration-500 ${!deviceSaveOk || serverSaveState === "failed" || (serverSaveState === "saved" && savedRevision !== revisionKey) ? "opacity-100 text-amber-700 dark:text-amber-400" : showDraftSaved ? "opacity-100 text-emerald-700 dark:text-emerald-400" : "opacity-0"}`}
                  data-testid="text-draft-saved"
                  aria-live="polite"
                >
                  <Save className="w-3 h-3 shrink-0" />
                  {!deviceSaveOk && !(serverSaveState === "saved" && savedRevision === revisionKey)
                    ? "Not saved on this device. Keep this page open until you see your confirmation."
                    : serverSaveState === "failed"
                    ? "Saved on this device only. We could not reach the server; we will retry when you continue."
                    : serverSaveState === "saved" && savedRevision === revisionKey
                      ? "Draft saved for 30 days on this device"
                      : serverSaveState === "saved"
                        ? "Saved on this device. Recent changes reach the server when you continue."
                        : "Saved on this device"}
                </span>
                <p className="shrink-0 text-xs text-muted-foreground">{progressPercent}% complete</p>
              </div>
            </div>

            <div className="hidden sm:flex justify-between mb-6 gap-1" data-testid="step-indicators">
              {stepInfo.map((step, i) => {
                const StepIcon = step.icon;
                const stepNum = i + 1;
                const isDone = stepNum < currentStep;
                const isCurrent = stepNum === currentStep;
                return (
                  <div
                    key={step.label}
                    className={`flex flex-col items-center gap-1 flex-1 ${isCurrent ? "opacity-100" : isDone ? "opacity-80" : "opacity-40"}`}
                    data-testid={`step-indicator-${stepNum}`}
                  >
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center border-2 transition-colors ${
                      isDone ? "bg-emerald-500 border-emerald-500 text-white" : isCurrent ? "border-primary bg-primary/10 text-primary" : "border-muted-foreground/30 bg-muted"
                    }`}>
                      {isDone ? <CheckCircle className="w-3.5 h-3.5" /> : <StepIcon className="w-3.5 h-3.5" />}
                    </div>
                    <span className="text-xs text-center leading-tight">{step.label}</span>
                  </div>
                );
              })}
            </div>

            <Card className="border-border" data-testid="card-application-form">
              <CardContent className="p-6 sm:p-8">
                <div className="flex items-center gap-3 mb-6">
                  {(() => {
                    const StepIcon = stepInfo[currentStep - 1].icon;
                    return (
                      <div className="w-10 h-10 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                        <StepIcon className="w-5 h-5 text-primary" />
                      </div>
                    );
                  })()}
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-xl font-display font-bold text-foreground outline-none"
                    data-testid="text-step-heading"
                  >
                    {stepInfo[currentStep - 1].label}
                  </h2>
                </div>

                {currentStep === 1 && (
                  <div className="space-y-4" data-testid="step-business-info">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-legal-business-name" className="text-sm font-medium text-foreground mb-1 block">Legal Business Name *</label>
                        {fieldProblem("app-input-legal-business-name")}
                        <Input id="app-input-legal-business-name" {...marked("app-input-legal-business-name")} autoComplete="organization"
                          value={legalBusinessName}
                          onChange={(e) => setLegalBusinessName(e.target.value)}
                          placeholder="ABC Company LLC"
                          data-testid="input-legal-business-name"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-dba" className="text-sm font-medium text-foreground mb-1 block">DBA (Doing Business As)</label>
                        <Input id="app-input-dba"
                          value={dba}
                          onChange={(e) => setDba(e.target.value)}
                          placeholder="ABC Company"
                          data-testid="input-dba"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-select-business-type" className="text-sm font-medium text-foreground mb-1 block">Business Type *</label>
                        {fieldProblem("app-select-business-type")}
                        <Select value={businessType} onValueChange={setBusinessType}>
                          <SelectTrigger id="app-select-business-type" {...marked("app-select-business-type")} data-testid="select-business-type">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            {BUSINESS_TYPES.map((type) => (
                              <SelectItem key={type} value={type} data-testid={`option-business-type-${type.toLowerCase().replace(/\s+/g, "-")}`}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <label htmlFor="app-input-ein" className="text-sm font-medium text-foreground mb-1 block">EIN *</label>
                        {fieldProblem("app-input-ein")}
                        <Input id="app-input-ein" {...marked("app-input-ein")} inputMode="numeric" autoComplete="off"
                          value={ein}
                          onChange={(e) => setEin(e.target.value)}
                          placeholder="XX-XXXXXXX"
                          data-testid="input-ein"
                        />
                        <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Your 9-digit Employer Identification Number (format: XX-XXXXXXX). Required for underwriting. Found on tax filings or IRS correspondence.
                        </p>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-input-business-start-date" className="text-sm font-medium text-foreground mb-1 block">Business Start Date</label>
                      <Input id="app-input-business-start-date" inputMode="numeric"
                        value={businessStartDate}
                        onChange={(e) => setBusinessStartDate(e.target.value)}
                        placeholder="MM/DD/YYYY"
                        data-testid="input-business-start-date"
                      />
                    </div>
                    <div>
                      <label htmlFor="app-input-business-address" className="text-sm font-medium text-foreground mb-1 block">Business Address *</label>
                      {fieldProblem("app-input-business-address")}
                      <Input id="app-input-business-address" {...marked("app-input-business-address")} autoComplete="street-address"
                        value={businessAddress}
                        onChange={(e) => setBusinessAddress(e.target.value)}
                        placeholder="123 Main St"
                        data-testid="input-business-address"
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="app-input-business-city" className="text-sm font-medium text-foreground mb-1 block">City *</label>
                        {fieldProblem("app-input-business-city")}
                        <Input id="app-input-business-city" {...marked("app-input-business-city")} autoComplete="address-level2"
                          value={businessCity}
                          onChange={(e) => setBusinessCity(e.target.value)}
                          placeholder="City"
                          data-testid="input-business-city"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-business-state" className="text-sm font-medium text-foreground mb-1 block">State *</label>
                        {fieldProblem("app-input-business-state")}
                        <Input id="app-input-business-state" {...marked("app-input-business-state")} autoComplete="address-level1"
                          value={businessState}
                          onChange={(e) => setBusinessState(e.target.value)}
                          placeholder="FL"
                          data-testid="input-business-state"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-business-zip" className="text-sm font-medium text-foreground mb-1 block">ZIP *</label>
                        {fieldProblem("app-input-business-zip")}
                        <Input id="app-input-business-zip" {...marked("app-input-business-zip")} inputMode="numeric" autoComplete="postal-code"
                          value={businessZip}
                          onChange={(e) => setBusinessZip(e.target.value)}
                          placeholder="33301"
                          data-testid="input-business-zip"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-business-phone" className="text-sm font-medium text-foreground mb-1 block">Business Phone *</label>
                        {fieldProblem("app-input-business-phone")}
                        <Input id="app-input-business-phone" {...marked("app-input-business-phone")} type="tel" autoComplete="tel"
                          value={businessPhone}
                          onChange={(e) => setBusinessPhone(e.target.value)}
                          placeholder="(954) 555-1234"
                          data-testid="input-business-phone"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-business-email" className="text-sm font-medium text-foreground mb-1 block">Business Email *</label>
                        {fieldProblem("app-input-business-email")}
                        <Input id="app-input-business-email" {...marked("app-input-business-email")} autoComplete="email"
                          type="email"
                          value={businessEmail}
                          onChange={(e) => setBusinessEmail(e.target.value)}
                          placeholder="info@company.com"
                          data-testid="input-business-email"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-input-website" className="text-sm font-medium text-foreground mb-1 block">Website</label>
                      <Input id="app-input-website" inputMode="url" autoCapitalize="none"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://www.company.com"
                        data-testid="input-website"
                      />
                    </div>
                    <div>
                      <label htmlFor="app-select-vertical" className="text-sm font-medium text-foreground mb-1 block">Industry *</label>
                      {fieldProblem("app-select-vertical")}
                      <Select value={vertical} onValueChange={setVertical}>
                        <SelectTrigger id="app-select-vertical" {...marked("app-select-vertical")} data-testid="select-vertical">
                          <SelectValue placeholder="Select industry" />
                        </SelectTrigger>
                        <SelectContent>
                          {VERTICALS.map((v) => (
                            <SelectItem key={v} value={v} data-testid={`option-vertical-${v.toLowerCase().replace(/[/\s]+/g, "-")}`}>
                              {v}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {currentStep === 2 && (
                  <div className="space-y-4" data-testid="step-owner-info">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-owner-first-name" className="text-sm font-medium text-foreground mb-1 block">First Name *</label>
                        {fieldProblem("app-input-owner-first-name")}
                        <Input id="app-input-owner-first-name" {...marked("app-input-owner-first-name")} autoComplete="given-name"
                          value={ownerFirstName}
                          onChange={(e) => setOwnerFirstName(e.target.value)}
                          placeholder="John"
                          data-testid="input-owner-first-name"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-owner-last-name" className="text-sm font-medium text-foreground mb-1 block">Last Name *</label>
                        {fieldProblem("app-input-owner-last-name")}
                        <Input id="app-input-owner-last-name" {...marked("app-input-owner-last-name")} autoComplete="family-name"
                          value={ownerLastName}
                          onChange={(e) => setOwnerLastName(e.target.value)}
                          placeholder="Smith"
                          data-testid="input-owner-last-name"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-owner-email" className="text-sm font-medium text-foreground mb-1 block">Email *</label>
                        {fieldProblem("app-input-owner-email")}
                        <Input id="app-input-owner-email" {...marked("app-input-owner-email")} autoComplete="email"
                          type="email"
                          value={ownerEmail}
                          onChange={(e) => setOwnerEmail(e.target.value)}
                          placeholder="john@company.com"
                          data-testid="input-owner-email"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-owner-phone" className="text-sm font-medium text-foreground mb-1 block">Phone *</label>
                        {fieldProblem("app-input-owner-phone")}
                        <Input id="app-input-owner-phone" {...marked("app-input-owner-phone")} type="tel" autoComplete="tel"
                          value={ownerPhone}
                          onChange={(e) => setOwnerPhone(e.target.value)}
                          placeholder="(954) 555-1234"
                          data-testid="input-owner-phone"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-owner-dob" className="text-sm font-medium text-foreground mb-1 block">Date of Birth *</label>
                        {fieldProblem("app-input-owner-dob")}
                        <Input id="app-input-owner-dob" {...marked("app-input-owner-dob")} inputMode="numeric" autoComplete="off"
                          value={ownerDob}
                          onChange={(e) => setOwnerDob(e.target.value)}
                          placeholder="MM/DD/YYYY"
                          data-testid="input-owner-dob"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-owner-ssn" className="text-sm font-medium text-foreground mb-1 block">SSN *</label>
                        {fieldProblem("app-input-owner-ssn")}
                        <Input id="app-input-owner-ssn" {...marked("app-input-owner-ssn")} inputMode="numeric" autoComplete="off"
                          value={ownerSsn}
                          onChange={(e) => setOwnerSsn(maskSsn(e.target.value))}
                          placeholder="XXX-XX-XXXX"
                          data-testid="input-owner-ssn"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-input-owner-address" className="text-sm font-medium text-foreground mb-1 block">Home Address *</label>
                      {fieldProblem("app-input-owner-address")}
                      <Input id="app-input-owner-address" {...marked("app-input-owner-address")}
                        value={ownerAddress}
                        onChange={(e) => setOwnerAddress(e.target.value)}
                        placeholder="456 Oak Ave"
                        data-testid="input-owner-address"
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="app-input-owner-city" className="text-sm font-medium text-foreground mb-1 block">City *</label>
                        {fieldProblem("app-input-owner-city")}
                        <Input id="app-input-owner-city" {...marked("app-input-owner-city")}
                          value={ownerCity}
                          onChange={(e) => setOwnerCity(e.target.value)}
                          placeholder="City"
                          data-testid="input-owner-city"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-owner-state" className="text-sm font-medium text-foreground mb-1 block">State *</label>
                        {fieldProblem("app-input-owner-state")}
                        <Input id="app-input-owner-state" {...marked("app-input-owner-state")}
                          value={ownerState}
                          onChange={(e) => setOwnerState(e.target.value)}
                          placeholder="FL"
                          data-testid="input-owner-state"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-owner-zip" className="text-sm font-medium text-foreground mb-1 block">ZIP *</label>
                        {fieldProblem("app-input-owner-zip")}
                        <Input id="app-input-owner-zip" {...marked("app-input-owner-zip")} inputMode="numeric"
                          value={ownerZip}
                          onChange={(e) => setOwnerZip(e.target.value)}
                          placeholder="33301"
                          data-testid="input-owner-zip"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-input-ownership-percent" className="text-sm font-medium text-foreground mb-1 block">Ownership Percentage *</label>
                      {fieldProblem("app-input-ownership-percent")}
                      <Input id="app-input-ownership-percent" {...marked("app-input-ownership-percent")}
                        type="number"
                        value={ownershipPercent}
                        onChange={(e) => setOwnershipPercent(e.target.value)}
                        placeholder="100"
                        min="1"
                        max="100"
                        data-testid="input-ownership-percent"
                      />
                    </div>
                  </div>
                )}

                {currentStep === 3 && (
                  <div className="space-y-4" data-testid="step-bank-info">
                    <div className="flex items-start gap-2 p-3 rounded-md bg-muted/50 border" data-testid="bank-info-notice">
                      <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <p className="text-sm text-muted-foreground">
                        Your bank details are encrypted and used only for deposit settlement. We recommend having a voided check handy to verify your routing and account numbers.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="app-input-bank-name" className="text-sm font-medium text-foreground mb-1 block">Bank Name *</label>
                      {fieldProblem("app-input-bank-name")}
                      <Input id="app-input-bank-name" {...marked("app-input-bank-name")}
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="First National Bank"
                        data-testid="input-bank-name"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-routing-number" className="text-sm font-medium text-foreground mb-1 block">Routing Number *</label>
                        {fieldProblem("app-input-routing-number")}
                        <Input id="app-input-routing-number" {...marked("app-input-routing-number")} inputMode="numeric" autoComplete="off"
                          value={bankRoutingNumber}
                          onChange={(e) => setBankRoutingNumber(e.target.value)}
                          placeholder="XXXXXXXXX"
                          data-testid="input-routing-number"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-account-number" className="text-sm font-medium text-foreground mb-1 block">Account Number *</label>
                        {fieldProblem("app-input-account-number")}
                        <Input id="app-input-account-number" {...marked("app-input-account-number")} inputMode="numeric" autoComplete="off"
                          value={bankAccountNumber}
                          onChange={(e) => setBankAccountNumber(e.target.value)}
                          placeholder="XXXXXXXXXXXX"
                          data-testid="input-account-number"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-select-account-type" className="text-sm font-medium text-foreground mb-1 block">Account Type *</label>
                      {fieldProblem("app-select-account-type")}
                      <Select value={bankAccountType} onValueChange={setBankAccountType}>
                        <SelectTrigger id="app-select-account-type" {...marked("app-select-account-type")} data-testid="select-account-type">
                          <SelectValue placeholder="Select account type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Checking" data-testid="option-account-checking">Checking</SelectItem>
                          <SelectItem value="Savings" data-testid="option-account-savings">Savings</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {currentStep === 4 && (
                  <div className="space-y-4" data-testid="step-processing-details">
                    <p className="text-sm text-muted-foreground -mt-2 mb-2">
                      These figures help us match you to the right program and determine your rate. Use your most recent month's statement as a reference.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="app-input-monthly-volume" className="text-sm font-medium text-foreground mb-1 block">Est. Monthly Volume *</label>
                        {fieldProblem("app-input-monthly-volume")}
                        <Input id="app-input-monthly-volume" {...marked("app-input-monthly-volume")} inputMode="decimal"
                          value={estimatedMonthlyVolume}
                          onChange={(e) => setEstimatedMonthlyVolume(e.target.value)}
                          placeholder="$25,000"
                          data-testid="input-monthly-volume"
                        />
                        <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Total credit card sales per month (from your statement's "Total Sales" line)
                        </p>
                      </div>
                      <div>
                        <label htmlFor="app-input-avg-ticket" className="text-sm font-medium text-foreground mb-1 block">Average Ticket *</label>
                        {fieldProblem("app-input-avg-ticket")}
                        <Input id="app-input-avg-ticket" {...marked("app-input-avg-ticket")} inputMode="decimal"
                          value={estimatedAvgTicket}
                          onChange={(e) => setEstimatedAvgTicket(e.target.value)}
                          placeholder="$75"
                          data-testid="input-avg-ticket"
                        />
                        <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Typical transaction amount per customer visit
                        </p>
                      </div>
                      <div>
                        <label htmlFor="app-input-highest-ticket" className="text-sm font-medium text-foreground mb-1 block">Highest Ticket *</label>
                        {fieldProblem("app-input-highest-ticket")}
                        <Input id="app-input-highest-ticket" {...marked("app-input-highest-ticket")} inputMode="decimal"
                          value={highestTicket}
                          onChange={(e) => setHighestTicket(e.target.value)}
                          placeholder="$500"
                          data-testid="input-highest-ticket"
                        />
                        <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                          <Info className="w-3 h-3 shrink-0 mt-0.5" />
                          Largest single transaction you process (used for risk assessment)
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="app-input-current-processor" className="text-sm font-medium text-foreground mb-1 block">Current Processor</label>
                        <Input id="app-input-current-processor"
                          value={currentProcessor}
                          onChange={(e) => setCurrentProcessor(e.target.value)}
                          placeholder="Optional"
                          data-testid="input-current-processor"
                        />
                      </div>
                      <div>
                        <label htmlFor="app-input-current-rate" className="text-sm font-medium text-foreground mb-1 block">Current Rate</label>
                        <Input id="app-input-current-rate" inputMode="decimal"
                          value={currentRate}
                          onChange={(e) => setCurrentRate(e.target.value)}
                          placeholder="Optional (e.g., 2.9%)"
                          data-testid="input-current-rate"
                        />
                      </div>
                    </div>
                    <div>
                      <p id="app-group-card-types" className="text-sm font-medium text-foreground mb-2 block">Card Types Accepted *</p>
                      {fieldProblem("app-group-card-types")}
                      <div role="group" aria-labelledby="app-group-card-types" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {CARD_TYPES.map((type) => (
                          <label
                            key={type}
                            className="public-application-check flex items-center gap-2 cursor-pointer"
                            data-testid={`checkbox-card-type-${type.toLowerCase()}`}
                          >
                            <Checkbox
                              checked={acceptedCardTypes.includes(type)}
                              onCheckedChange={() => toggleCardType(type)}
                            />
                            <span className="text-sm text-foreground">{type}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {currentStep === 5 && (
                  <div className="space-y-4" data-testid="step-equipment-program">
                    <div>
                      <p id="app-group-terminal" className="text-sm font-medium text-foreground mb-2 block">Do you need a terminal? *</p>
                      {fieldProblem("app-group-terminal")}
                      <div role="group" aria-labelledby="app-group-terminal" className="grid grid-cols-2 gap-4">
                        <Button
                          variant={terminalNeeded === true ? "default" : "outline"}
                          onClick={() => setTerminalNeeded(true)}
                          className="public-application-choice"
                          data-testid="button-terminal-yes"
                        >
                          Yes
                        </Button>
                        <Button
                          variant={terminalNeeded === false ? "default" : "outline"}
                          onClick={() => setTerminalNeeded(false)}
                          className="public-application-choice"
                          data-testid="button-terminal-no"
                        >
                          No
                        </Button>
                      </div>
                    </div>
                    {terminalNeeded && (
                      <>
                        <div>
                          <label htmlFor="app-select-terminal-type" className="text-sm font-medium text-foreground mb-1 block">Terminal Type *</label>
                          {fieldProblem("app-select-terminal-type")}
                          <Select value={terminalType} onValueChange={setTerminalType}>
                            <SelectTrigger id="app-select-terminal-type" {...marked("app-select-terminal-type")} data-testid="select-terminal-type">
                              <SelectValue placeholder="Select terminal" />
                            </SelectTrigger>
                            <SelectContent>
                              {TERMINAL_TYPES.map((t) => (
                                <SelectItem key={t} value={t} data-testid={`option-terminal-${t.toLowerCase().replace(/\s+/g, "-")}`}>
                                  {t}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label htmlFor="app-input-terminal-quantity" className="text-sm font-medium text-foreground mb-1 block">Quantity *</label>
                          {fieldProblem("app-input-terminal-quantity")}
                          <Input id="app-input-terminal-quantity" {...marked("app-input-terminal-quantity")}
                            type="number"
                            value={terminalQuantity}
                            onChange={(e) => setTerminalQuantity(e.target.value)}
                            min="1"
                            placeholder="1"
                            data-testid="input-terminal-quantity"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <p id="app-group-ecommerce" className="text-sm font-medium text-foreground mb-2 block">Do you need e-commerce processing? *</p>
                      {fieldProblem("app-group-ecommerce")}
                      <div role="group" aria-labelledby="app-group-ecommerce" className="grid grid-cols-2 gap-4">
                        <Button
                          variant={ecommerceNeeded === true ? "default" : "outline"}
                          onClick={() => setEcommerceNeeded(true)}
                          className="public-application-choice"
                          data-testid="button-ecommerce-yes"
                        >
                          Yes
                        </Button>
                        <Button
                          variant={ecommerceNeeded === false ? "default" : "outline"}
                          onClick={() => setEcommerceNeeded(false)}
                          className="public-application-choice"
                          data-testid="button-ecommerce-no"
                        >
                          No
                        </Button>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="app-select-preferred-program" className="text-sm font-medium text-foreground mb-1 block">Preferred Program *</label>
                      {fieldProblem("app-select-preferred-program")}
                      <Select value={preferredProgram} onValueChange={setPreferredProgram}>
                        <SelectTrigger id="app-select-preferred-program" {...marked("app-select-preferred-program")} data-testid="select-preferred-program">
                          <SelectValue placeholder="Select program" />
                        </SelectTrigger>
                        <SelectContent>
                          {PREFERRED_PROGRAMS.map((p) => (
                            <SelectItem key={p} value={p} data-testid={`option-program-${p.toLowerCase().replace(/\s+/g, "-")}`}>
                              {p}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {currentStep === 6 && (
                  <div className="space-y-6" data-testid="step-review-submit">
                    <p className="text-sm text-muted-foreground">
                      Please review your application details below before submitting.
                    </p>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Business Information</h3>
                      {renderSummaryRow("Legal Name", legalBusinessName, "summary-legal-name")}
                      {renderSummaryRow("DBA", dba, "summary-dba")}
                      {renderSummaryRow("Business Type", businessType, "summary-business-type")}
                      {renderSummaryRow("EIN", ein, "summary-ein")}
                      {renderSummaryRow("Start Date", businessStartDate, "summary-start-date")}
                      {renderSummaryRow("Address", `${businessAddress}, ${businessCity}, ${businessState} ${businessZip}`, "summary-business-address")}
                      {renderSummaryRow("Phone", businessPhone, "summary-business-phone")}
                      {renderSummaryRow("Email", businessEmail, "summary-business-email")}
                      {renderSummaryRow("Website", website, "summary-website")}
                      {renderSummaryRow("Industry", vertical, "summary-vertical")}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Owner Information</h3>
                      {renderSummaryRow("Name", `${ownerFirstName} ${ownerLastName}`, "summary-owner-name")}
                      {renderSummaryRow("Email", ownerEmail, "summary-owner-email")}
                      {renderSummaryRow("Phone", ownerPhone, "summary-owner-phone")}
                      {renderSummaryRow("DOB", ownerDob, "summary-owner-dob")}
                      {renderSummaryRow("SSN", "***-**-" + ownerSsn.replace(/\D/g, "").slice(-4), "summary-owner-ssn")}
                      {renderSummaryRow("Address", `${ownerAddress}, ${ownerCity}, ${ownerState} ${ownerZip}`, "summary-owner-address")}
                      {renderSummaryRow("Ownership", `${ownershipPercent}%`, "summary-ownership")}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Bank Information</h3>
                      {renderSummaryRow("Bank Name", bankName, "summary-bank-name")}
                      {renderSummaryRow("Routing", "****" + bankRoutingNumber.slice(-4), "summary-routing")}
                      {renderSummaryRow("Account", "****" + bankAccountNumber.slice(-4), "summary-account")}
                      {renderSummaryRow("Account Type", bankAccountType, "summary-account-type")}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Processing Details</h3>
                      {renderSummaryRow("Monthly card sales", asMoney(estimatedMonthlyVolume), "summary-monthly-volume")}
                      {renderSummaryRow("Average ticket", asMoney(estimatedAvgTicket), "summary-avg-ticket")}
                      {renderSummaryRow("Highest ticket", asMoney(highestTicket), "summary-highest-ticket")}
                      {renderSummaryRow("Current Processor", currentProcessor, "summary-current-processor")}
                      {renderSummaryRow("Current Rate", currentRate, "summary-current-rate")}
                      {renderSummaryRow("Card Types", acceptedCardTypes.join(", "), "summary-card-types")}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Equipment & Program</h3>
                      {renderSummaryRow("Terminal Needed", terminalNeeded, "summary-terminal-needed")}
                      {terminalNeeded && renderSummaryRow("Terminal Type", terminalType, "summary-terminal-type")}
                      {terminalNeeded && renderSummaryRow("Quantity", terminalQuantity, "summary-terminal-qty")}
                      {renderSummaryRow("E-commerce", ecommerceNeeded, "summary-ecommerce")}
                      {renderSummaryRow("Preferred Program", preferredProgram, "summary-program")}
                    </div>

                    {serverDraftId && serverDraftToken && (
                      <div>
                        <h3 className="text-sm font-semibold text-foreground mb-2 border-b pb-1">Documents (you can also add these after you submit)</h3>
                        <ApplicationDocuments proof={{ applicationId: serverDraftId, draftToken: serverDraftToken }} />
                      </div>
                    )}

                    <div className="bg-muted/50 rounded-md p-4 space-y-3">
                      <p className="text-xs text-muted-foreground leading-relaxed" data-testid="text-compliance-disclaimer">
                        Liberty Bancard is a registered ISO of our acquiring bank partner(s). All applications are subject to underwriting approval.
                        Eligibility, underwriting, card brand rules, and applicable laws apply. By submitting this application, 
                        you consent to a background and credit check as part of the underwriting process.
                      </p>
                      <label className="public-application-check flex items-start gap-3 cursor-pointer" data-testid="checkbox-review-confirm">
                        <Checkbox
                          checked={reviewConfirmed}
                          onCheckedChange={(checked) => setReviewConfirmed(checked === true)}
                          className="mt-0.5"
                        />
                        <span className="text-sm text-foreground leading-relaxed">
                          I confirm that all information provided is accurate and complete. I understand that a Merchant Processing 
                          Agreement will be sent to my email via GoHighLevel for electronic signature after submission.
                        </span>
                      </label>
                      <label className="public-application-check flex items-start gap-3 cursor-pointer" data-testid="checkbox-pewc-consent">
                        <Checkbox
                          checked={pewcConsent}
                          onCheckedChange={(checked) => setPewcConsent(checked === true)}
                          className="mt-0.5"
                        />
                        <span className="text-sm text-foreground leading-relaxed">
                          <strong>Text and call consent (optional):</strong> {PEWC_DISCLOSURE_TEXT}
                        </span>
                      </label>
                    </div>
                  </div>
                )}

                {gaps.length > 0 && (
                  <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-destructive/40 p-3 text-sm" role="status" data-testid="text-step-missing">
                    <p className="font-medium">{gaps.length === 1 ? "1 answer is still needed on this step." : `${gaps.length} answers are still needed on this step.`}</p>
                    <Button type="button" variant="outline" className="public-application-action min-h-11" onClick={() => focusField(gaps[0].id)} data-testid="button-focus-first-missing">
                      Go to {gaps[0].label}
                    </Button>
                  </div>
                )}

                {currentStep === TOTAL_STEPS && discovery.field}
                <div className={`flex gap-3 mt-8 pt-4 border-t sm:flex-row sm:items-center sm:justify-between ${currentStep === TOTAL_STEPS ? "flex-col-reverse" : "items-center justify-between"}`}>
                  {currentStep > 1 ? (
                    <Button
                      variant="outline"
                      onClick={handleBack}
                      className="public-application-action gap-2"
                      data-testid="button-back"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Back
                    </Button>
                  ) : (
                    <div />
                  )}

                  {currentStep < TOTAL_STEPS ? (
                    <Button
                      onClick={handleNext}
                      className="public-application-action gap-2"
                      data-testid="button-next"
                    >
                      Next
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  ) : (
                    <Button
                      onClick={handleSubmit}
                      disabled={!canProceed() || submitting}
                      className="public-application-action gap-2"
                      data-testid="button-submit-application"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {esignSending ? "Sending for E-Signature..." : "Submitting..."}
                        </>
                      ) : (
                        <>
                          <FileCheck className="w-4 h-4" />
                          Submit & Send for E-Signature
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-col items-center gap-1.5 mt-6 py-4 border-t border-border" data-testid="section-no-lockin">
              <div className="inline-flex items-center gap-2 text-sm text-foreground font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Terms are set in your written agreement.
              </div>
              <p className="text-xs text-muted-foreground text-center max-w-sm">
                {claimText("equipment.agreement.summary")}{" "}
                <Link href="/terms" className="underline text-primary">See merchant terms →</Link>
              </p>
            </div>

            <p className="text-xs text-muted-foreground text-center mt-4" data-testid="text-footer-disclaimer">
              Your information is encrypted and secure. Liberty Bancard is a registered ISO of our acquiring bank partner(s).
              All applications are subject to underwriting approval.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
