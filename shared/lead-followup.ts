/**
 * Lead follow-up: every rule and every word, with no database, clock or network of its own.
 *
 * A person asks for something on the website or in a form inside Facebook or Instagram. They get one personal email straight away, one text if they agreed to
 * texts, then a few short follow-ups over two weeks. The series ends as soon as they answer, book, apply or opt out, or
 * a colleague takes over. People who were told about our tips then get ten education emails over six weeks, under the
 * same rules. A reply that nobody answers within the staffed deadline goes to the backup person,
 * or is repeated to the owner when there is no backup.
 */
import { z } from "zod";
import { BUSINESS_TIMEZONE } from "./business-time";
import { EDUCATION_COPY } from "./education-emails";
import { INQUIRY_VOLUME_BANDS } from "./public-inquiry";

export const LEAD_FOLLOWUP_SETTINGS_KEY = "lead_followup_settings";
export const LEAD_FOLLOWUP_OWNER_KIND = "lead_followup";

/**
 * Forms a merchant fills in for themselves. Staff-typed contacts and referral lists typed by someone else are left out:
 * those people never contacted us, so "thanks for reaching out" would be untrue.
 */
export const LEAD_FOLLOWUP_SOURCES: readonly string[] = [
  "website_form|estimate_form", "website_form|get_started_form", "website_form|callback_form", "website_form|free_analysis",
  "website_form|statement_upload", "website_form|integration_request", "website_form|equipment_inquiry",
  "website_form|general_inquiry", "partner_referral|partner_portal",
];
export const isLeadFollowupSource = (category: string, type: string) => LEAD_FOLLOWUP_SOURCES.includes(`${category}|${type}`);

// ── Settings ─────────────────────────────────────────────────────────────────

const HALF_HOURS = "Choose a time on the hour or half hour.";
export const leadFollowupInputSchema = z.object({
  enabled: z.boolean(),
  textsEnabled: z.boolean(),
  /** Education emails after the two-week series, only for people who were told about them or asked for them. */
  tipsEnabled: z.boolean().default(false),
  senderFirstName: z.string().trim().regex(/^[A-Za-z][A-Za-z' -]{0,29}$/, "Enter the first name that signs these messages."),
  staffedDays: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one working day.").max(7),
  /** New York hours. 17.5 is 5:30 PM. */
  staffedStartHour: z.number().min(0).max(23.5).multipleOf(0.5, HALF_HOURS),
  staffedEndHour: z.number().min(0.5).max(24).multipleOf(0.5, HALF_HOURS),
  responseMinutes: z.number().int().min(5).max(480),
  backupUserId: z.string().trim().min(1).nullable(),
  /** Follow up with one chosen person only. Everyone else is treated as if follow-up were off. */
  testOnly: z.boolean().default(false),
  testEmail: z.string().trim().toLowerCase().email("Enter a full email address for the test.").nullable().default(null),
  testPhone: z.string().trim().refine((p) => /^1?\d{10}$/.test(p.replace(/\D/g, "")), "Enter a 10-digit US phone number for the test.").nullable().default(null),
}).strict().refine((s) => s.staffedEndHour > s.staffedStartHour, "The day must end after it starts.")
  .refine((s) => !s.testOnly || (!!s.testEmail && !!s.testPhone), "Enter the email address and phone number to test with.");
export type LeadFollowupInput = z.infer<typeof leadFollowupInputSchema>;
export type LeadFollowupSettings = LeadFollowupInput & { enabledAt: string | null; tipsEnabledAt: string | null };

export const LEAD_FOLLOWUP_DEFAULTS: LeadFollowupSettings = Object.freeze({
  enabled: false, textsEnabled: false, tipsEnabled: false, senderFirstName: "Scott", staffedDays: [1, 2, 3, 4, 5], staffedStartHour: 8,
  staffedEndHour: 17, responseMinutes: 15, backupUserId: null, testOnly: false, testEmail: null, testPhone: null, enabledAt: null, tipsEnabledAt: null,
});

/** Anything incomplete or unreadable is "off"; a damaged setting can never start sending. */
export function parseLeadFollowupSettings(raw: unknown): LeadFollowupSettings {
  let value = raw;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return LEAD_FOLLOWUP_DEFAULTS; } }
  if (!value || typeof value !== "object") return LEAD_FOLLOWUP_DEFAULTS;
  const { enabledAt, tipsEnabledAt, ...rest } = value as Record<string, unknown>;
  const parsed = leadFollowupInputSchema.safeParse(rest);
  if (!parsed.success) return LEAD_FOLLOWUP_DEFAULTS;
  const time = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
  const since = time(enabledAt), tipsSince = time(tipsEnabledAt);
  return { ...parsed.data, enabled: parsed.data.enabled && since !== null, enabledAt: since, tipsEnabled: parsed.data.tipsEnabled && tipsSince !== null, tipsEnabledAt: tipsSince };
}

const lastTen = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
/** Whether follow-up covers this person. In a test both the email address and the phone number must match. */
export function coversLead(s: LeadFollowupSettings, p: { email: string | null | undefined; phone: string | null | undefined }): boolean {
  if (!s.testOnly) return true;
  return !!s.testEmail && p.email?.trim().toLowerCase() === s.testEmail && lastTen(s.testPhone).length === 10 && lastTen(p.phone) === lastTen(s.testPhone);
}

// ── Clock ────────────────────────────────────────────────────────────────────

const zoneFormats = new Map<string, Intl.DateTimeFormat>();
function wall(at: Date, timeZone: string): { day: string; weekday: number; hour: number } {
  let format = zoneFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    zoneFormats.set(timeZone, format);
  }
  const p = Object.fromEntries(format.formatToParts(at).map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, weekday: new Date(`${day}T12:00:00Z`).getUTCDay(), hour: Number(p.hour) + Number(p.minute) / 60 };
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const nth = (y: number, m: number, weekday: number, n: number) => {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  return iso(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
};
/** US federal holidays, on the day they are observed. */
function isUsHoliday(day: string): boolean {
  const y = Number(day.slice(0, 4));
  const fixed = [[y, 0, 1], [y, 5, 19], [y, 6, 4], [y, 10, 11], [y, 11, 25], [y + 1, 0, 1]].flatMap(([yy, m, d]) => {
    const w = new Date(Date.UTC(yy, m, d)).getUTCDay();
    return [iso(yy, m, d), ...(w === 6 ? [iso(yy, m, d - 1)] : w === 0 ? [iso(yy, m, d + 1)] : [])];
  });
  const lastMay = new Date(Date.UTC(y, 4, 31)).getUTCDay();
  return [...fixed, nth(y, 0, 1, 3), nth(y, 1, 1, 3), iso(y, 4, 31 - ((lastMay + 6) % 7)), nth(y, 8, 1, 1), nth(y, 9, 1, 2), nth(y, 10, 4, 4)].includes(day);
}

type StaffedHours = Pick<LeadFollowupSettings, "staffedDays" | "staffedStartHour" | "staffedEndHour">;
export function isStaffedTime(at: Date, s: StaffedHours): boolean {
  const w = wall(at, BUSINESS_TIMEZONE);
  return s.staffedDays.includes(w.weekday) && w.hour >= s.staffedStartHour && w.hour < s.staffedEndHour && !isUsHoliday(w.day);
}

/** The instant after `minutes` of staffed time. Closed hours, weekends and holidays do not count. */
export function addStaffedMinutes(from: Date, minutes: number, s: StaffedHours): Date {
  const MIN = 60_000, HALF_HOUR = 30 * MIN;
  let t = from.getTime(), left = minutes * MIN;
  // Hours are set in half hours and New York is a whole number of hours from UTC, so nothing changes between boundaries.
  for (let guard = 0; guard < 48 * 60; guard++) {
    const boundary = (Math.floor(t / HALF_HOUR) + 1) * HALF_HOUR;
    if (isStaffedTime(new Date(t), s)) {
      if (t + left <= boundary) return new Date(t + left);
      left -= boundary - t;
    }
    t = boundary;
  }
  return new Date(8.64e15); // No staffed time in 60 days: never due.
}

/**
 * Texts also need a reasonable hour where the person is: 8 AM to 8 PM on their clock, never on Sunday or a holiday. With no
 * known zone, only hours that are fine on both coasts.
 */
export function textWindowOpen(at: Date, timeZone: string | null): boolean {
  try {
    return (timeZone ? [timeZone] : ["America/New_York", "America/Los_Angeles"]).every((zone) => {
      const w = wall(at, zone);
      return w.weekday !== 0 && w.hour >= 8 && w.hour < 20 && !isUsHoliday(w.day);
    });
  } catch { return false; }
}

// ── Names typed by the visitor ───────────────────────────────────────────────

const NOT_A_NAME = /^(unknown|n\/?a|none|null|test|guest|customer|merchant|owner|no name|not (sure|provided))$/i;

/** First name for a greeting, or null. Anything that is not plainly a name is dropped, so nobody can put words in our email. */
export function safeFirstName(value: string | null | undefined): string | null {
  const word = (value ?? "").trim().split(/\s+/)[0] ?? "";
  if (!/^\p{L}[\p{L}'’.-]{0,24}$/u.test(word) || NOT_A_NAME.test(word)) return null;
  return word === word.toLowerCase() || (word.length > 2 && word === word.toUpperCase())
    ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word;
}

export function safeBusinessName(value: string | null | undefined): string | null {
  const name = (value ?? "").trim();
  if (!name || name.length > 60 || NOT_A_NAME.test(name)) return null;
  if (!/^[\p{L}\p{N} &'’.,#()+-]+$/u.test(name)) return null;
  if ((name.match(/\d/g) ?? []).length > 6) return null;
  // A web address inside a name is a link in most mail apps.
  if (/\p{L}\.\p{L}{2,}/u.test(name) || /\b(www|http)/i.test(name)) return null;
  return name;
}

// ── Wording ──────────────────────────────────────────────────────────────────

export const BOOKING_URL = "https://libertybancard.com/book";
export const STATEMENT_UPLOAD_URL = "https://libertybancard.com/upload-statement";
const STOP = "Reply STOP to opt out.";

export interface LeadMessageInput {
  sourceType: string;
  /** General inquiry choice: processing, equipment or new_business. */
  intent: string | null;
  firstName: string | null;
  businessName: string | null;
  statementReceived: boolean;
  senderFirstName: string;
  /** What the person told us on the form. A message never asks for something that is already here. */
  answers?: LeadAnswers;
  /** Education emails come next, so the last follow-up must not say goodbye. */
  tipsFollow?: boolean;
}
export type LeadInterest = "callback" | "statement" | "costs" | "equipment" | "software" | "new_business" | "not_taking_cards" | "general";
export interface LeadMessage { subject?: string; body: string }

export interface LeadAnswers {
  /** The lead came through a form inside Facebook or Instagram, not through our website. */
  meta: boolean;
  wants: "costs" | "equipment" | null;
  /** Ready to follow "take payments". */
  takesPayments: "in person" | "online" | "in person and online" | null;
  /** Ready to stand before "a month". */
  monthlyVolume: string | null;
  notTakingCards: boolean;
  provider: string | null;
}
export const NO_ANSWERS: LeadAnswers = { meta: false, wants: null, takesPayments: null, monthlyVolume: null, notTakingCards: false, provider: null };

const META_NOTE = /^Meta Instant Form • (\w+)\nBusiness: [^\n]+\nPayments: ([^\n]+)\nRequest: ([^\n]+)\n(?:Monthly card volume: ([^\n]+)\n)?Meta lead \d+ \/ form (\d+)$/;
const NOT_TAKING = /^(not[_ ]processing([_ ]yet)?|i.?m not taking cards yet)$/i;

/** Only recognized amounts are repeated back. Anything else a stranger typed is left out. */
function volumePhrase(raw: string | undefined): string | null {
  const v = (raw ?? "").trim().replace(/–/g, "-").replace(/^under-/i, "under ").replace(/-plus$/i, "+");
  if (/^\d{3,8}$/.test(v)) return `about $${Number(v).toLocaleString("en-US")}`;
  const m = /^(under )?\$?([\d,]{1,9}k?)(?:\s*(?:-|to under|to)\s*\$?([\d,]{1,9}k?))?(\+| or more)?$/i.exec(v);
  if (!m || (!m[1] && !m[3] && !m[4])) return null;
  if (m[1]) return `under $${m[2]}`;
  return m[3] ? `$${m[2]} to $${m[3]}` : `$${m[2]} or more`;
}

function paymentPhrase(raw: string): LeadAnswers["takesPayments"] {
  const online = /online|website|e-?commerce/i.test(raw), inPerson = /in.?person|counter|in.?store|on.?site/i.test(raw);
  if (/\bboth\b/i.test(raw) || (online && inPerson)) return "in person and online";
  return online ? "online" : inPerson ? "in person" : null;
}

/** Reads the answers kept with the request (`context` is the safe copy from intake-safe-summary). */
export function leadAnswers(context: Record<string, string>, attributionRefs: unknown): LeadAnswers {
  const refs = attributionRefs as { note?: unknown; attribution?: { landingPage?: unknown } | null } | null | undefined;
  const meta = META_NOTE.exec(String(refs?.note ?? ""));
  if (meta && refs?.attribution?.landingPage === `meta:instant-form/${meta[5]}`) {
    const [, family, payments, request, volume] = meta;
    return { meta: true, wants: family === "FREE_TERMINAL" || /terminal|\bpos\b|equipment/i.test(request) ? "equipment" : "costs",
      takesPayments: paymentPhrase(payments), monthlyVolume: volumePhrase(volume), notTakingCards: NOT_TAKING.test(volume ?? "") || (/^i.?m getting started$/i.test(payments.trim()) && !volumePhrase(volume)), provider: null };
  }
  const volume = context.volumeBand ? INQUIRY_VOLUME_BANDS.find((b) => b.code === context.volumeBand)?.label : context.statedMonthlyVolume;
  const provider = safeBusinessName(context.currentProvider);
  const goal = context.goal ?? "";
  return { meta: false, wants: /terminal/i.test(goal) ? "equipment" : /fees|flat-rate|deposit|0%/i.test(goal) ? "costs" : null, takesPayments: null,
    monthlyVolume: volumePhrase(volume), notTakingCards: NOT_TAKING.test(context.volumeBand ?? "") || /^no$/i.test(context.acceptingCards ?? ""),
    provider: provider && !/^(other|not sure|unsure|i don.?t know|not[ _-]|no\b)/i.test(provider) ? provider[0].toUpperCase() + provider.slice(1) : null };
}

export function leadInterest(i: Pick<LeadMessageInput, "sourceType" | "intent" | "statementReceived" | "answers">): LeadInterest {
  if (i.sourceType === "callback_form") return "callback";
  if (i.sourceType === "statement_upload" && i.statementReceived) return "statement";
  if (i.answers?.notTakingCards && i.answers.wants !== "equipment" && i.intent !== "new_business") return "not_taking_cards";
  if (i.answers?.wants) return i.answers.wants;
  if (["estimate_form", "free_analysis", "statement_upload"].includes(i.sourceType)) return "costs";
  if (i.sourceType === "equipment_inquiry" || i.intent === "equipment") return "equipment";
  if (i.sourceType === "integration_request") return "software";
  if (i.intent === "new_business") return "new_business";
  return "general";
}

function parts(i: LeadMessageInput) {
  const first = safeFirstName(i.firstName), business = safeBusinessName(i.businessName);
  return {
    hi: `Hi ${first ?? "there"}`, forBusiness: `for ${business ?? "your business"}`, atBusiness: `at ${business ?? "your business"}`,
    signed: `${i.senderFirstName}\nLiberty Bancard`,
    a: i.answers ?? NO_ANSWERS,
    // "it's" keeps the text ASCII, so it stays a normal-length message.
    textIntro: `Hi ${first ?? "there"}, it's ${i.senderFirstName} with Liberty Bancard.`,
  };
}

/** The first email. It replaces the old "We received your request (ref …)" receipt for sales requests. */
export function firstEmail(i: LeadMessageInput): Required<LeadMessage> {
  const p = parts(i);
  const book = `If it's easier, pick a time here: ${BOOKING_URL}`;
  const { a } = p;
  const thanks = a.meta ? "Thanks for filling out our form on Facebook or Instagram" : "Thanks for asking";
  const facts = [
    ...(a.takesPayments ? [`take payments ${a.takesPayments}`] : []), ...(a.monthlyVolume ? [`process ${a.monthlyVolume} a month in card sales`] : []),
    ...(a.provider ? [`use ${a.provider} now`] : []),
  ];
  const told = facts.length ? `You mentioned that you ${facts.length > 1 ? `${facts.slice(0, -1).join(", ")} and ${facts.at(-1)}` : facts[0]}. ` : "";
  const known = !!told;
  const copy: Record<LeadInterest, { subject: string; lines: string[] }> = {
    callback: { subject: "Your call with Liberty Bancard", lines: [
      `Thanks for asking us to call about payments ${p.forBusiness}. We'll use the number you gave us.`,
      `Is there a time that suits you best? Just reply and let me know. ${book}`] },
    statement: { subject: "I have your statement", lines: [
      `Thanks for sending your statement ${p.forBusiness}. It came through fine.`,
      "I'll go through it to see what you're paying now and what an alternative would look like. Then I'll walk you through it, so you can decide if a change makes sense.",
      `When's a good time for a quick call? ${book}`] },
    costs: { subject: a.meta ? "Your card processing quote" : "What you're paying to take cards", lines: [
      a.meta ? `${thanks} and asking for a card processing quote ${p.forBusiness}.` : `Thanks for asking us to look at card processing costs ${p.forBusiness}.`,
      `${told}I can go through your current fees and show you what an alternative would look like.`,
      ...(known ? [`The quickest way to get real numbers is a recent processing statement. You can upload one securely here: ${STATEMENT_UPLOAD_URL}`] : []),
      `${a.takesPayments || a.provider ? "When's a good time for a quick call?" : a.monthlyVolume ? "Who handles your card payments now, and when's a good time for a quick call?"
        : "How do you take payments today, and when's a good time for a quick call?"} Just reply here. ${book}`] },
    not_taking_cards: { subject: "Getting set up to take cards", lines: [
      `${thanks} about taking cards ${p.atBusiness}.`,
      "You mentioned that you're not taking cards yet. I can help you get set up without paying for things you don't need.",
      `When would you like to start${a.takesPayments ? "" : ", and will you take payments in person, online or both"}? Just reply here. ${book}`] },
    equipment: { subject: "Finding the right card terminal", lines: [
      `${thanks} about ${a.meta ? "a card terminal" : "equipment"} ${p.forBusiness}.`,
      `${told}I can help you work out which setup fits how your customers pay.`,
      `${a.provider ? "What don't you like about your setup today" : a.notTakingCards ? "When do you want to start taking cards" : "What are you using now"}${a.takesPayments ? "" : ", and do you mostly take payments at a counter, on the go or online"}? Just reply here. ${book}`] },
    software: { subject: "Connecting payments to your software", lines: [
      `Thanks for asking about connecting payments to the software you use ${p.atBusiness}. I'll check what works with it and what your options are.`,
      `When's a good time for a quick call? Just reply here. ${book}`] },
    new_business: { subject: "Getting set up to take payments", lines: [
      `Congratulations on the new business. I can help you get payments set up ${p.forBusiness} without paying for things you don't need.`,
      `When do you plan to open, and will you take payments in person, online or both? Just reply here. ${book}`] },
    general: { subject: "A quick call about your payments", lines: [
      `Thanks for reaching out about payments ${p.forBusiness}. ${told}I'd like to learn ${known ? "more about your setup" : "how you take payments today"} and see what we can do for you.`,
      `When's a good time for a quick call? Just reply here. ${book}`] },
  };
  const c = copy[leadInterest(i)];
  return { subject: c.subject, body: [`${p.hi},`, ...c.lines, `Thanks,\n${p.signed}`].join("\n\n") };
}

type TipKey = `tip${number}`;
export type LeadStepKey = "text1" | "day1" | "day3" | "day6" | "day10" | "day14" | TipKey;
export type LeadChannel = "sms" | "email";
/** Channels in order of preference. A step with only "sms" is skipped for people who did not agree to texts. */
interface LeadStep { key: LeadStepKey; day: number; channels: readonly LeadChannel[] }
export const LEAD_FOLLOWUP_STEPS: readonly LeadStep[] = [
  { key: "text1", day: 0, channels: ["sms"] },
  { key: "day1", day: 1, channels: ["sms", "email"] },
  { key: "day3", day: 3, channels: ["email"] },
  { key: "day6", day: 6, channels: ["sms"] },
  { key: "day10", day: 10, channels: ["email"] },
  { key: "day14", day: 14, channels: ["email"] },
];
const LAST_FOLLOWUP_DAY = 14, FIRST_TIP_DAY = 17;
/** The education emails: days 17 to 59 after the request. */
export const LEAD_TIP_STEPS: readonly LeadStep[] = EDUCATION_COPY.map((_, i) => ({
  key: `tip${i + 1}` as const, day: EDUCATION_COPY.slice(0, i + 1).reduce((day, e) => day + e.delayDays, FIRST_TIP_DAY), channels: ["email"] as const,
}));
export const ALL_LEAD_STEPS: readonly LeadStep[] = [...LEAD_FOLLOWUP_STEPS, ...LEAD_TIP_STEPS];
/** Only people whose last follow-up is still ahead when tips are switched on, so nobody hears from us after a goodbye. */
export const tipsCover = (s: LeadFollowupSettings, receivedAt: Date) =>
  s.tipsEnabled && !!s.tipsEnabledAt && receivedAt.getTime() + LAST_FOLLOWUP_DAY * 864e5 > Date.parse(s.tipsEnabledAt);
/** The tips are about fees people already pay, so they make no sense to someone who takes no cards yet. */
export const tipsFit = (i: LeadMessageInput) => !["not_taking_cards", "new_business"].includes(leadInterest(i));

const TEXT_TOPIC: Record<LeadInterest, string> = {
  callback: "Thanks for asking us to call.", statement: "Thanks for sending your statement.",
  costs: "Thanks for asking about your card processing costs.", equipment: "Thanks for asking about a card terminal.",
  software: "Thanks for asking about connecting payments to your software.", new_business: "Thanks for asking about payments for your new business.",
  not_taking_cards: "Thanks for asking about taking cards.",
  general: "Thanks for reaching out about payments.",
};

export function stepMessage(step: LeadStepKey, channel: LeadChannel, i: LeadMessageInput): LeadMessage {
  const p = parts(i);
  const text = (line: string): LeadMessage => ({ body: `${p.textIntro} ${line} ${STOP}` });
  const email = (subject: string, ...lines: string[]): LeadMessage => ({ subject, body: [`${p.hi},`, ...lines, `Thanks,\n${p.signed}`].join("\n\n") });
  const tip = LEAD_TIP_STEPS.findIndex((x) => x.key === step);
  if (tip >= 0) {
    const business = safeBusinessName(i.businessName) ?? "your business";
    return email(EDUCATION_COPY[tip].subject, ...EDUCATION_COPY[tip].paragraphs.map((line) => line.replaceAll("{{companyName}}", business)));
  }
  if (step === "text1") return text(`${p.a.meta && leadInterest(i) === "costs" ? "Thanks for asking for a card processing quote." : TEXT_TOPIC[leadInterest(i)]} What's a good time to talk?`);
  if (step === "day1") {
    return channel === "sms" ? text("Would morning or afternoon be better for a short call?")
      : email("Morning or afternoon?", `I'd be happy to look at how you take payments ${p.atBusiness}. Would morning or afternoon work better for a short call?`,
        `You can reply here or pick a time: ${BOOKING_URL}`);
  }
  if (step === "day3") {
    if (leadInterest(i) === "not_taking_cards" || leadInterest(i) === "new_business") {
      return email("When would you like to start?", `Do you have a date in mind to start taking cards ${p.atBusiness}?`,
        "Tell me roughly when, and I'll let you know what you'd need and how long it takes to set up.");
    }
    const ask = p.a.provider ? `Are you still using ${p.a.provider} ${p.atBusiness}?` : `What system or terminal are you using ${p.atBusiness} today?`;
    return i.statementReceived
      ? email("What are you using to take cards?", `${ask} It helps me see what would carry over if you changed anything.`,
        "A one-line reply is plenty.")
      : email("What are you using to take cards?", ask,
        `If you'd like a second opinion on your costs, you can upload a recent statement securely here: ${STATEMENT_UPLOAD_URL}`,
        "Or we can just talk it through first. Which works better for you?");
  }
  if (step === "day6") return text(p.a.takesPayments ? "Are you still looking at options for taking cards? I can help narrow them down."
    : `${["not_taking_cards", "new_business"].includes(leadInterest(i)) ? "Will" : "Do"} you mostly take payments in person or online? I can help narrow down your options.`);
  if (step === "day10") {
    return email("Still thinking it over?", "If you're still considering a change, I'm happy to go through the numbers with you.",
      "If now isn't the right time, just tell me when is better.");
  }
  if (i.tipsFollow) {
    return email("I'll stop asking about a call", "I know you're busy, so I won't keep asking about a call. I'll send you a few short tips on card processing instead, and you can unsubscribe at any time.",
      `If you'd like to talk, just reply to this email or pick a time that suits you: ${BOOKING_URL}`);
  }
  return email("I'll leave it here for now", "I know you're busy, so I won't keep following up.",
    `If you'd like to talk later, just reply to this email or pick a time that suits you: ${BOOKING_URL}`);
}

// ── What happens next ────────────────────────────────────────────────────────

export interface LeadFacts {
  receivedAt: Date;
  firstEmailAccepted: boolean;
  replied: boolean; booked: boolean; applied: boolean; newerRequest: boolean; staffReplied: boolean; stoppedByStaff: boolean;
  dealMovedOn: boolean; blocked: boolean; otherLaneActive: boolean;
  canText: boolean; canEmail: boolean;
  /** They were told about our tips or asked for them, and nothing they did since makes tips out of place. */
  canTip: boolean;
  /** Email replies are being read, so an answer would stop the series. */
  replyCheckReady: boolean;
  /** Steps already sent, skipped or uncertain. None of them is ever tried again. */
  done: Partial<Record<LeadStepKey, true>>;
  lastTouchAt: Date | null;
  /** Automatic messages of any kind in the last 7 days, not counting the first email and first text. */
  touchesLast7Days: number;
}
export type StopReason = "replied" | "booked" | "applied" | "newer_request" | "staff_replied" | "stopped_by_staff" | "deal_moved_on" | "blocked" | "other_series";

export function stopReason(f: LeadFacts): StopReason | null {
  if (f.stoppedByStaff) return "stopped_by_staff";
  if (f.replied) return "replied";
  if (f.booked) return "booked";
  if (f.applied) return "applied";
  if (f.staffReplied) return "staff_replied";
  if (f.dealMovedOn) return "deal_moved_on";
  if (f.newerRequest) return "newer_request";
  if (f.blocked) return "blocked";
  if (f.otherLaneActive) return "other_series";
  return null;
}

export const MAX_TOUCHES_7_DAYS = 3;
const DAY = 864e5, SAME_DAY_GAP = 20 * 36e5, TOO_LATE = 4 * DAY + 12 * 36e5;

export type LeadDecision =
  | { kind: "stop"; reason: StopReason | "before_start" | "finished" }
  | { kind: "send"; step: LeadStepKey; channel: LeadChannel }
  | { kind: "skip"; step: LeadStepKey; reason: "no_channel" | "too_late" }
  | { kind: "wait"; step: LeadStepKey; reason: "not_due" | "first_email" | "reply_check" | "limit" | "hours" };

export function nextStep(f: LeadFacts, now: Date, s: LeadFollowupSettings, timeZone: string | null): LeadDecision {
  if (!s.enabled || !s.enabledAt || f.receivedAt.getTime() < Date.parse(s.enabledAt)) return { kind: "stop", reason: "before_start" };
  const stop = stopReason(f);
  if (stop) return { kind: "stop", reason: stop };
  const step = (tipsCover(s, f.receivedAt) && f.canTip ? ALL_LEAD_STEPS : LEAD_FOLLOWUP_STEPS).find((x) => !f.done[x.key]);
  if (!step) return { kind: "stop", reason: "finished" };
  const wait = (reason: Extract<LeadDecision, { kind: "wait" }>["reason"]): LeadDecision => ({ kind: "wait", step: step.key, reason });
  const due = f.receivedAt.getTime() + step.day * DAY;
  if (now.getTime() < due) return wait("not_due");
  if (now.getTime() - due > TOO_LATE) return { kind: "skip", step: step.key, reason: "too_late" };
  const channel = step.channels.find((c) => (c === "sms" ? s.textsEnabled && f.canText : f.canEmail));
  if (!channel) return { kind: "skip", step: step.key, reason: "no_channel" };
  if (step.key !== "text1") {
    // With no usable email there is no first email to wait for.
    if (f.canEmail && !f.firstEmailAccepted) return wait("first_email");
    if (f.canEmail && !f.replyCheckReady) return wait("reply_check");
    if (f.lastTouchAt && now.getTime() - f.lastTouchAt.getTime() < SAME_DAY_GAP) return wait("limit");
    if (f.touchesLast7Days >= MAX_TOUCHES_7_DAYS) return wait("limit");
  }
  if (!isStaffedTime(now, s) || (channel === "sms" && !textWindowOpen(now, timeZone))) return wait("hours");
  return { kind: "send", step: step.key, channel };
}

/** Who should have been told by now that a person is waiting. With no backup person, the owner gets the second message too. */
export function alertsDue(i: { needAt: Date; answered: boolean; now: Date; settings: LeadFollowupSettings }): Array<"owner" | "backup"> {
  const { settings: s } = i;
  if (!s.enabled || !s.enabledAt || i.answered || i.needAt.getTime() < Date.parse(s.enabledAt) || i.now < i.needAt) return [];
  return i.now >= addStaffedMinutes(i.needAt, s.responseMinutes, s) ? ["owner", "backup"] : ["owner"];
}

export function alertMessage(i: { to: "owner" | "backup"; kind: "reply" | "call_request"; name: string | null; businessName: string | null; minutes: number; link: string; hasBackup: boolean }): Required<LeadMessage> {
  const who = [safeFirstName(i.name) ?? "A website lead", safeBusinessName(i.businessName) ? `from ${safeBusinessName(i.businessName)}` : ""].filter(Boolean).join(" ");
  const what = i.kind === "reply" ? "replied" : "asked for a call";
  return i.to === "owner"
    ? { subject: `${who} ${what}`, body: `${who} ${what} and is waiting for you. Automatic follow-ups have stopped.\n\nIf nobody answers within ${i.minutes} working minutes, ${i.hasBackup ? "the backup person is told" : "you'll get one reminder"}.\n\nOpen the contact: ${i.link}` }
    : { subject: `Not answered yet: ${who} ${what}`, body: `${who} ${what} more than ${i.minutes} working minutes ago and nobody has answered yet.\n\nPlease call or reply now.\n\nOpen the contact: ${i.link}` };
}
