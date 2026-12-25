/**
 * Turns the free evidence held for one business into: assigned, held (evidence disagrees, a person
 * decides), unresolved (something is there, but not enough; AI may help) or no_evidence. Pure.
 */
import { classifyBusinessName, classifyIndustryLabel, classifyJsonLdTypes, type RuleResult } from "./industry-taxonomy";

/**
 * manual                    a person chose the industry for this business
 * manual_contact            a person chose it on a contact with a verified link to this business
 * google_category           category of a Google listing already matched to this business
 * accepted_classification   an accepted outreach classification with retained proof
 * website_type              the schema.org type the business's own site declares
 * imported_label            industry label on a contact with a verified link
 * imported_company_label    industry labels the import grouped by company website (import-derived, not independently verified)
 * business_record           raw industry text on the business (businesses.industry_primary/secondary)
 * name                      name rule
 * unverified_contact_label  label on a contact whose link nobody has verified (weak)
 * derived_vertical          contacts.vertical / businesses.vertical: guessed by the import tool from keywords (weak)
 */
export type EvidenceSource = "manual" | "manual_contact" | "google_category" | "accepted_classification" | "website_type"
  | "imported_label" | "imported_company_label" | "business_record" | "name" | "unverified_contact_label" | "derived_vertical";
export interface IndustryEvidence { source: EvidenceSource; text: string; ref: string; specialty?: string | null }
export type IndustryStatus = "assigned" | "held" | "unresolved" | "no_evidence";
export interface ReadEvidence extends IndustryEvidence { reading: RuleResult["kind"]; industry: string | null; oneOf: string[]; rule: string | null }
export interface IndustryDecision {
  status: IndustryStatus; industry: string | null; specialty: string | null;
  source: string | null; confidence: number | null; reasonCodes: string[]; evidence: ReadEvidence[];
}

const CONFIDENCE: Partial<Record<EvidenceSource, number>> = {
  manual: 1, manual_contact: 0.99, google_category: 0.95, accepted_classification: 0.95, website_type: 0.92,
  imported_label: 0.9, imported_company_label: 0.88, business_record: 0.85, name: 0.8,
};
/** These are copies of the same imported lead files, so they count once when sources agree. */
const originOf = (source: EvidenceSource) => source === "imported_company_label" || source === "business_record" ? "imported_label" : source;
/** The specific industry stands for the pair: a restaurant is also in food, and restaurants are often filed under hospitality. */
const REFINES: ReadonlyArray<readonly [broad: string, specific: string]> = [["Food/Beverage", "Restaurant"], ["Hospitality", "Restaurant"]];

function read(e: IndustryEvidence): ReadEvidence {
  const r = e.source === "manual" ? { kind: "match", industry: e.text, specialty: e.specialty ?? null, rule: "manual" } as RuleResult
    : e.source === "name" ? classifyBusinessName(e.text)
    : e.source === "website_type" ? classifyJsonLdTypes(e.text.split(","))
    : classifyIndustryLabel(e.text);
  return { ...e, text: e.text.slice(0, 200), reading: r.kind, industry: r.kind === "match" ? r.industry : null,
    specialty: r.kind === "match" ? r.specialty : null, oneOf: r.kind === "ambiguous" ? r.oneOf : [], rule: "rule" in r ? r.rule : null };
}

export function refineIndustries(industries: string[]): string[] {
  const set = new Set(industries);
  for (const [broad, specific] of REFINES) if (set.has(broad) && set.has(specific)) set.delete(broad);
  return [...set];
}

/** True when a broad label (or any firm label) cannot be squared with this answer. */
export function contradicts(e: ReadEvidence, industry: string): boolean {
  if (e.reading === "ambiguous") return e.oneOf.length > 0 && !e.oneOf.includes(industry);
  return e.industry !== null && refineIndustries([e.industry, industry]).length > 1;
}

const isWeak = (e: ReadEvidence) => CONFIDENCE[e.source] === undefined;

export function decideIndustry(input: readonly IndustryEvidence[]): IndustryDecision {
  const evidence = input.map(read);
  const none = { industry: null, specialty: null, source: null, confidence: null, evidence };
  for (const authority of ["manual", "manual_contact"] as const) {
    const choices = evidence.filter((e) => e.source === authority && e.industry);
    const distinct = [...new Set(choices.map((c) => c.industry!))];
    if (distinct.length > 1) return { ...none, status: "held", reasonCodes: [`INDUSTRY_MANUAL_CHOICES_DISAGREE:${distinct.sort().join("|")}`] };
    if (distinct.length === 1) {
      return { ...none, status: "assigned", industry: distinct[0], specialty: choices[0].specialty ?? null, source: authority,
        confidence: CONFIDENCE[authority]!, reasonCodes: [authority === "manual" ? "INDUSTRY_CHOSEN_BY_PERSON" : "INDUSTRY_CHOSEN_BY_PERSON_ON_CONTACT"] };
    }
  }
  const strong = evidence.filter((e) => e.industry && !isWeak(e)).sort((a, b) => CONFIDENCE[b.source]! - CONFIDENCE[a.source]!);
  const industries = refineIndustries(strong.map((e) => e.industry!));
  if (industries.length > 1) {
    const sides = [...new Set(strong.map((e) => `${e.source}=${e.industry}`))].slice(0, 6).join("|");
    return { ...none, status: "held", reasonCodes: [`INDUSTRY_CONFLICT:${sides}`] };
  }
  if (industries.length === 1) {
    const industry = industries[0];
    const against = evidence.find((e) => !isWeak(e) && e.reading === "ambiguous" && contradicts(e, industry));
    if (against) return { ...none, status: "held", reasonCodes: [`INDUSTRY_CONFLICT:${strong[0].source}=${industry}|${against.source}=${against.oneOf.join("/")}`] };
    const supporting = strong.filter((e) => e.industry === industry);
    const lead = supporting[0];
    const agreeing = new Set(supporting.map((e) => originOf(e.source))).size - 1;
    return { ...none, status: "assigned", industry, specialty: supporting.find((e) => e.specialty)?.specialty ?? null, source: lead.source,
      confidence: Math.min(0.98, Math.round((CONFIDENCE[lead.source]! + agreeing * 0.02) * 1000) / 1000),
      reasonCodes: [`INDUSTRY_FROM_${lead.source.toUpperCase()}`, ...(agreeing ? ["INDUSTRY_SOURCES_AGREE"] : [])] };
  }
  const useful = evidence.filter((e) => e.source !== "name" && e.reading !== "placeholder");
  if (!useful.length) return { ...none, status: "no_evidence", reasonCodes: ["INDUSTRY_NAME_ONLY"] };
  const reason = useful.some((e) => e.industry) ? "INDUSTRY_ONLY_WEAK_EVIDENCE" : useful.some((e) => e.reading === "ambiguous") ? "INDUSTRY_LABEL_TOO_BROAD" : "INDUSTRY_LABEL_NOT_RECOGNISED";
  return { ...none, status: "unresolved", reasonCodes: [reason] };
}

export interface StoredAiAnswer { step: "held" | "website"; industry: string; specialty: string | null; confidence: number; quote: string; model: string; domain: string | null }

/** An AI answer only ever fills a gap. Firm evidence that disagrees with it holds the business for a person. */
export function combineWithAi(free: IndustryDecision, answer: StoredAiAnswer | null): IndustryDecision {
  if (!answer || free.status === "held" || free.source === "manual" || free.source === "manual_contact") return free;
  const source = answer.step === "held" ? "ai_held_info" : "ai_website_text";
  const against = free.evidence.find((e) => !isWeak(e) && contradicts(e, answer.industry));
  if (against) {
    return { ...free, status: "held", industry: null, specialty: null, source: null, confidence: null,
      reasonCodes: [`INDUSTRY_CONFLICT:${against.source}=${against.industry ?? against.oneOf.join("/")}|${source}=${answer.industry}`] };
  }
  if (free.status === "assigned") return free;
  return { ...free, status: "assigned", industry: answer.industry, specialty: answer.specialty, source, confidence: answer.confidence, reasonCodes: [`INDUSTRY_FROM_${source.toUpperCase()}`] };
}
