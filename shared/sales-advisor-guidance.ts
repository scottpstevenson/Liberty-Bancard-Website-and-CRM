import { claimText } from "./public-claims";
import { getIndustryContent } from "./public-industry-content";

export interface AdvisorReference {
  title: string;
  href: string;
}

export const ADVISOR_INDUSTRIES = [
  ["restaurant", "Restaurant", "restaurant-payment-processing"],
  ["med_spa", "Med Spa", "med-spa-payment-processing"],
  ["dental", "Dental", "dental-payment-processing"],
  ["auto_repair", "Auto Repair", "auto-repair-payment-processing"],
  ["salon", "Salon / Beauty", "salon-spa-payment-processing"],
  ["gym", "Gym / Fitness", "fitness-payment-processing"],
  ["hotel", "Hotel / Lodging", "hospitality-payment-processing"],
  ["landscaping", "Landscaping", "professional-services-payment-processing"],
  ["construction", "Construction", "construction-payment-processing"],
  ["legal", "Legal", "legal-payment-processing"],
  ["retail", "Retail", "retail-payment-processing"],
  ["ecommerce", "Ecommerce", "ecommerce-payment-processing"],
  ["home_services", "Home Services", "professional-services-payment-processing"],
] as const;

export const ADVISOR_DEPARTMENTS = ["sales", "support", "onboarding", "marketing", "finance", "compliance", "executive"] as const;

export function normalizeAdvisorIndustry(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const key = value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const aliases: Record<string, string> = {
    restaurants: "restaurant", food_service: "restaurant", cafe: "restaurant",
    medical_dental_medspa: "med_spa", medspa: "med_spa", auto_shop: "auto_repair",
    automotive: "auto_repair", beauty: "salon", fitness: "gym", lodging: "hotel",
    hospitality: "hotel", landscape: "landscaping", law: "legal",
  };
  return ADVISOR_INDUSTRIES.find(([slug]) => slug === (aliases[key] ?? key))?.[0];
}

function resolveIndustry(message: string, vertical: string | undefined) {
  const mentioned = /\b(?:restaurants?|cafes?|food service)\b|cafés?/i.test(message)
    ? "restaurant" : /\b(?:auto (?:repair|shops?)|automotive)\b/i.test(message) ? "auto_repair" : undefined;
  return ADVISOR_INDUSTRIES.find(([slug]) => slug === (mentioned ?? vertical));
}

const statement = { title: "Liberty statement review and secure upload", href: "/upload-statement#statement-review-form" };
const integrations = { title: "Liberty integrations and compatibility", href: "/integrations" };
const booking = { title: "Book a Liberty review", href: "/book" };
const pipeline = { title: "Liberty CRM pipeline", href: "/dashboard/pipeline" };
const training = { title: "Liberty Sales Training Guides", href: "/dashboard/training?tab=docs" };

export interface AdvisorGuidance {
  answer: string;
  references: AdvisorReference[];
  script?: SalesScript;
}

function guidance(say: string, ask: string, next: string, ...references: AdvisorReference[]): AdvisorGuidance {
  return {
    answer: ["What to say", say, "What to ask next", ask, "Next step", next].join("\n\n"),
    references: references.filter((reference, index) => references.findIndex(item => item.href === reference.href) === index),
  };
}

const money = "(?<![\\w.,+\\-])\\$?((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)([kK])?(?![\\w,%]|\\.\\d)";

function amountCents(value: string, thousands?: string): bigint {
  const [whole, fraction = ""] = value.replaceAll(",", "").split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return thousands ? cents * 1000n : cents;
}

function amounts(message: string, label: string, trailingLabel: string): Set<bigint> {
  const before = new RegExp("\\b(?:" + label + ")\\b(?:\\s*[:=]\\s*|\\s+)" + money, "gi");
  const after = new RegExp(money + "\\s+(?:in\\s+)?(?:" + trailingLabel + ")\\b", "gi");
  return new Set([...message.matchAll(before), ...message.matchAll(after)].map(match => amountCents(match[1], match[2])));
}

export function calculateEffectiveRate(feesCents: bigint, volumeCents: bigint): string | undefined {
  if (feesCents < 0n || volumeCents <= 0n) return;
  const scaled = (feesCents * 10_000n * 2n + volumeCents) / (2n * volumeCents);
  return String(scaled / 100n) + "." + String(scaled % 100n).padStart(2, "0") + "%";
}

function effectiveRateGuidance(message: string): AdvisorGuidance {
  const fees = amounts(message, "paid|(?:total )?(?:processing )?fees(?: (?:were|of))?", "processing fees|total fees|fees");
  const volumes = amounts(message, "processed|processing volume(?: (?:was|of))?|(?:card |monthly )?volume(?: (?:was|of))?", "card volume|processing volume|volume");
  const rate = fees.size === 1 && volumes.size === 1
    ? calculateEffectiveRate([...fees][0], [...volumes][0])
    : undefined;
  return guidance(
    rate ? "The effective rate for those figures is " + rate + ". Divide total fees by card volume for the same statement period."
      : "Effective rate is total fees divided by card volume for the same period. I need one fee total and one positive card-volume total to calculate it.",
    "Can we confirm the statement dates and check which equipment, gateway or other charges are included or billed separately?",
    "Compare the same fee categories and time period before drawing a savings conclusion.", statement,
  );
}

export const SALES_SCRIPT_TITLES = {
  opener: "Call opener",
  comparison: "The 5-Minute Comparison Call Script",
  contract: "Existing processor and contract objections",
  statement: "Secure statement request",
  pos: "POS compatibility",
  fleet: "Fleet-card verification",
  follow_up: "Statement review follow-up",
  booking: "Book the review call",
  offer: "Choose an offer path",
} as const;

export type SalesScriptId = keyof typeof SALES_SCRIPT_TITLES;

export interface SalesScript {
  id: SalesScriptId;
  title: string;
  say: string;
  ask: string;
  next: string;
  references: AdvisorReference[];
}

export function getSalesScript(id: SalesScriptId, vertical?: string): SalesScript {
  const industry = resolveIndustry("", vertical);
  const industryRef = industry ? { title: industry[1] + " payment processing guide", href: "/industries/" + industry[2] } : statement;
  const restaurant = industry?.[0] === "restaurant";
  const discovery = restaurant
    ? "Which POS do you use, is processing bundled, and how do you handle tips, split checks and online or keyed orders?"
    : "How do you take most card payments today, and what would you change about the setup?";
  const scripts: Record<SalesScriptId, [string, string, string, AdvisorReference[]]> = {
    opener: ["Hi, this is [name] with Liberty Bancard. We help businesses understand what they pay to accept cards. Do you have a minute for a quick question about your current setup?",
      discovery, "If there is a fit, offer a free statement review and agree on a time to go over it.", [training, industryRef]],
    comparison: ["Thanks for taking a few minutes. I’d like to understand how you take payments, then see whether a statement comparison would help.",
      discovery + " What fees, contract obligations or equipment do you most want to understand?",
      "Confirm the merchant’s goal. Offer a secure statement upload, then use the booking link so you can review costs and terms together.", [statement, booking, industryRef]],
    contract: ["I understand. We can review your costs and agreement so you know your options. There’s no obligation to switch.",
      "When does your agreement end, and does it list an early termination fee or an equipment lease?",
      "Ask for a recent statement and the applicable agreement terms. Check the timing and total cost before proposing a change.", [statement, training]],
    statement: ["Would you be comfortable uploading a recent processing statement through Liberty’s secure form? We can review the charges and walk you through what we find.",
      "Could you share one full month with the totals and fee lines? You can redact account numbers.",
      "Send the secure upload link and agree on a time to review the statement together.", [statement, booking]],
    pos: ["We can check whether a change would work with your current POS. I’ll confirm the supported setup before recommending anything.",
      "What POS model, plan and payment agreement do you have? Which features have to stay, such as tips, refunds or reporting?",
      "Verify whether the platform permits an outside processor and which features would work. Compare a standalone terminal only if it meets the workflow.", [integrations, industryRef]],
    fleet: ["I’ll verify that exact fleet-card program before we recommend a setup.",
      "Which fleet card or program do you accept today, and do you run it through the shop software or a separate terminal?",
      "Confirm support with the processor and equipment team for that program and workflow before making any promise.", [integrations, industryRef]],
    follow_up: ["Thanks for sending your statement. Would you have 10 minutes to go over the costs and next steps?",
      "What time works to review it, and is there a specific cost or issue you’d like us to look at?",
      "Confirm the statement is attached and belongs to the deal. Use Statement Received when the verified deal has reached that stage. Preserve any later stage. Assign the owner a task to review fees and offer a time to compare options. Record Call Booked when the booking is confirmed.", [pipeline, booking]],
    booking: ["Would you have 10 minutes to go over your current setup and what we’ll compare?",
      "What time works for you, and is there a cost or workflow you’d like me to focus on?",
      "Share the Liberty booking link. Record the booking in the CRM after it’s confirmed.", [booking, pipeline]],
    offer: ["Let’s start with a statement review. That will show which costs and terms we should compare.",
      restaurant ? discovery : "What do you want to improve, and is processing tied to your equipment or software agreement?",
      "Compare the current setup with a standard processing quote. Review program eligibility separately if the merchant asks about cash discount or surcharging. " +
        claimText("offer.review.hero-qualification", "home"), [statement, industryRef]],
  };
  const [say, ask, next, references] = scripts[id];
  return { id, title: SALES_SCRIPT_TITLES[id], say, ask, next,
    references: references.filter((reference, index) => references.findIndex(item => item.href === reference.href) === index) };
}

/** The parts of a script in the order a rep uses them. Every page that shows a script reads these. */
export const salesScriptParts = (script: SalesScript) =>
  [["What to say", script.say], ["What to ask next", script.ask], ["Next step", script.next]] as const;
export const salesScriptText = (script: SalesScript) =>
  [script.title, ...salesScriptParts(script).flat()].join("\n\n");

export function salesScriptGuidance(script: SalesScript): AdvisorGuidance {
  const ref = { title: script.title, href: "/dashboard/training?tab=scripts&script=" + script.id };
  return { ...guidance(script.say, script.ask, script.next, ref, ...script.references), script };
}

export function matchSalesScript(message: string): SalesScriptId | undefined {
  const title = normalizeScriptTitle(message);
  const exact = (Object.keys(SALES_SCRIPT_TITLES) as SalesScriptId[])
    .find(id => title.includes(normalizeScriptTitle(SALES_SCRIPT_TITLES[id])));
  if (exact) return exact;
  if (/\b(?:5 minute|five minute) comparison(?: call)?\b/.test(title)) return "comparison";
  if (/\b(?:opener|opening line|start (?:a |the )?call)\b/i.test(message)) return "opener";
  if (/\b(?:locked (?:in|into)|(?:contract|termination) objection|already have a processor|early termination fee)\b/i.test(message)) return "contract";
  if (/\b(?:fleet cards?|wex|voyager)\b/i.test(message)) return "fleet";
  if (/\b(?:toast|tekmetric|integrated processor|pos compatibility|keep (?:their|my|the|our|its) (?:current )?pos)\b/i.test(message)) return "pos";
  if (/\bstatement\b/i.test(message) && /\b(?:stage|pipeline|crm)\b/i.test(message) && /\b(?:sent|received|uploaded|receipt|review task)\b/i.test(message)) return "follow_up";
  if (/\b(?:ask|request|send|share|upload|link|review|analysis)\b/i.test(message) && /\bstatement\b/i.test(message)) return "statement";
  if (/\b(?:book|schedul\w*)\b/i.test(message) && /\b(?:call|review|meeting)\b/i.test(message)) return "booking";
  if (/\boffer path\b/i.test(message) || (/\b(?:which|recommend|suggest|best|should)\b/i.test(message)
    && /\b(?:offer|pricing (?:option|model|plan)|processing (?:option|plan))s?\b/i.test(message))) return "offer";
}

function normalizeScriptTitle(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function getSalesAdvisorGuidance(message: string, vertical?: string, previousQuestion?: string): AdvisorGuidance | undefined {
  const asksForRate = /\beffective (?:rate|cost)\b/i.test(message) && /\b(?:calculate|what|fees|math|compute)\b/i.test(message);
  const suppliesRateInputs = /\beffective (?:rate|cost)\b/i.test(previousQuestion ?? "")
    && /\b(?:fees|paid)\b/i.test(message) && /\b(?:volume|processed)\b/i.test(message);
  if (asksForRate || suppliesRateInputs) return effectiveRateGuidance(message);
  if (/\b(?:draft|email|shorter|rewrite|revise|make it)\b/i.test(message)) return;
  const id = matchSalesScript(message);
  if (id) return salesScriptGuidance(getSalesScript(id, resolveIndustry(message, vertical)?.[0]));
}

export function buildSalesAdvisorContext(message: string, vertical?: string): string {
  const industry = resolveIndustry(message, vertical);
  const details = industry && getIndustryContent(industry[2]);
  return [
    "Use the Sales Advisor context to draft short, plain-language scripts, ask one practical discovery question and give a concrete next step. Write customer emails so they can be pasted as-is after replacing placeholders. Keep source links and internal notes outside the draft, except for any customer action link. For edits, revise the previous draft and keep requested details. Do not say that work started unless the user says so.",
    "Liberty statement review: " + claimText("offer.review.inquiry") + " Use https://libertybancard.com/upload-statement for uploads and https://libertybancard.com/book to propose a review call.",
    "Verify compatibility using the exact software version, payment agreement and workflows. Confirm the specific fleet program and equipment support before making a commitment. Use https://libertybancard.com/integrations.",
    details ? "Industry guidance from Liberty’s " + details.name + " page: " +
      details.considerations.map(item => item.description).join(" ") + " https://libertybancard.com/industries/" + details.slug : "",
  ].filter(Boolean).join("\n");
}
