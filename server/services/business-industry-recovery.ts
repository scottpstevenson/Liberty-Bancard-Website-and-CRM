/** Offline proposals only. This module has no DB, provider, SFP or outreach dependencies. */
import { isIP } from "node:net";
import { isDirectoryOrGovernmentDomain } from "../../shared/source-domain-provenance.ts";

export const BUSINESS_RECOVERY_VERSION = "business-recovery-v2";
export const INDUSTRY_ALIASES = {
  automotive: ["automotive", "auto repair", "automotive repair", "car repair", "auto body shop", "tire shop", "car wash", "car dealer"],
  healthcare: ["healthcare", "medical", "dentist", "dental", "dentistry", "medical clinic", "physical therapy", "chiropractor", "urgent care"],
  medical_spa: ["med spa", "medspa", "medical spa"],
  beauty_personal_care: ["beauty spa", "salon spa", "hair salon", "nail salon", "beauty salon", "barber shop", "barbershop", "day spa", "massage therapy"],
  construction_home_services: ["construction", "construction trades home services", "general contractor", "roofing", "plumbing", "plumber", "electrician", "electrical contractor", "hvac", "hvac contractor", "air conditioning contractor", "landscaping", "cleaning service", "cleaning services", "home services", "pest control"],
  fitness_recreation: ["fitness", "fitness recreation", "fitness center", "gym", "yoga studio", "pilates studio", "martial arts", "personal training", "recreation center"],
  food_service: ["restaurant", "restaurants", "cafe", "coffee shop", "food truck", "catering", "pizzeria", "bar"],
  retail: ["retail", "retail store", "clothing store", "gift shop", "grocery store", "liquor store"],
  legal: ["legal services", "law firm", "attorney", "attorneys at law", "law offices"],
  real_estate: ["real estate", "real estate agency", "realty", "property management"],
  insurance: ["insurance", "insurance agency", "insurance broker"],
  finance: ["bank", "credit union", "financial services", "mortgage", "mortgage broker"],
  accounting: ["accounting", "accounting firm", "bookkeeping", "cpa"],
  hospitality: ["hotel", "motel", "lodging"],
  education: ["school", "education", "daycare", "child care"],
  nonprofit: ["nonprofit", "non profit", "charity", "church"],
  technology: ["software", "software company", "information technology", "it services"],
  manufacturing: ["manufacturing", "manufacturer"],
  wholesale_distribution: ["wholesale", "wholesale distributor", "distribution"],
  transportation: ["transportation", "trucking", "freight", "courier service"],
} as const;
export type IndustryId = keyof typeof INDUSTRY_ALIASES;
export type EvidenceSource = "business_record" | "retained_import" | "retained_website" | "source_history" | "corporate_email" | "sunbiz" | "linked_website";
export type EvidenceKind = "category" | "description" | "website" | "corporate_email_domain";
export interface BusinessRecoveryEvidence {
  kind: EvidenceKind;
  value: string;
  source: EvidenceSource;
  sourceRef: string;
  /** Verified means the exporting owner checked the source's binding to THIS business.
   * Unchecked joins, contact-derived fields and name-only matches must be unverified. */
  binding: "verified" | "unverified" | "conflicting";
  proofRefs: string[];
}
export interface BusinessRecoveryRecord {
  type: "business";
  businessId: string;
  recordClass: string;
  storedVerticalStatus?: "mapped" | "excluded" | "missing" | "unresolved" | "conflicting" | "unset" | "other";
  name: string;
  industryPrimary?: string | null;
  industrySecondary?: string | null;
  description?: string | null;
  website?: string | null;
  corporateEmailDomains?: string[];
  existingIndustry?: { label: string; authority: "manual" | "supported"; sourceRef: string } | null;
  evidence: BusinessRecoveryEvidence[];
}
export type IndustryStatus = "preserved_manual" | "preserved_supported" | "substantiated" | "suggestion" | "conflicting" | "missing_evidence" | "unresolved_evidence" | "excluded";
export type DomainStatus = "preserved_existing" | "existing_needs_review" | "recoverable_recorded_domain" | "suggestion" | "conflicting" | "shared_host_review" | "rejected_evidence" | "missing_evidence" | "excluded";
export interface BusinessRecoveryDecision {
  industry: { confidence: "preserved" | "high" | "suggestion" | "hold"; status: IndustryStatus; industryId: IndustryId | null; candidates: IndustryId[]; conflicting: boolean; sourceRefs: string[] };
  domain: { status: DomainStatus; host: string | null; candidates: string[]; sourceRefs: string[]; liveness: "not_checked" };
  deduplicatedEvidenceCount: number;
}

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const placeholder = (s: string) => /^(?:|other|unknown|none|n a|uncategorized|not specified)$/.test(normalize(s));
const aliases = new Map<string, IndustryId>();
for (const [id, labels] of Object.entries(INDUSTRY_ALIASES)) {
  aliases.set(normalize(id), id as IndustryId);
  for (const label of labels) aliases.set(normalize(label), id as IndustryId);
}
export const industryForLabel = (label: string): IndustryId | null => aliases.get(normalize(label)) ?? null;

const MAIL_AND_SHARED_HOSTS = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "aol.com",
  "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "mail.com", "gmx.com", "gmx.net", "fastmail.com",
  "yahoo.com", "ymail.com", "comcast.net", "att.net", "bellsouth.net", "verizon.net", "sbcglobal.net", "cox.net",
  "business.site", "linktr.ee", "bit.ly", "t.co", "tinyurl.com", "waze.com",
  "wixsite.com", "wordpress.com", "blogspot.com", "square.site", "squarespace.com", "weebly.com",
  "godaddysites.com", "myshopify.com", "github.io", "pages.dev", "netlify.app", "vercel.app", "example.com", "example.org", "example.net",
];
/** No DNS or liveness inference. Returns only an explicitly recorded, plausible public host.
 * Uses exact hosts, not guessed registrable domains; no suffix/parent expansion. */
export function recoverableBusinessHost(value: string): string | null {
  const input = value.trim();
  if (!input || /[\s\\@]/.test(input)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (isIP(host.replace(/^\[|\]$/g, "")) || host.length > 253 || !host.includes(".") ||
      !host.split(".").every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label)) ||
      !/[a-z]{2,}$/.test(host) || /\.(?:local|localhost|localdomain|internal|invalid|test|example|home|lan|onion|arpa)$/.test(host)) return null;
    if (isDirectoryOrGovernmentDomain(host) || MAIL_AND_SHARED_HOSTS.some(d => host === d || host.endsWith(`.${d}`)) ||
      /(^|\.)(?:yahoo|hotmail|outlook|live)\.(?:[a-z]{2,3}\.)?[a-z]{2}$/.test(host)) return null;
    return host;
  } catch { return null; }
}

/** Domains must already be extracted by the exporter. Never accept a person's email here. */
function hostForEvidence(e: BusinessRecoveryEvidence): string | null {
  if (e.kind === "corporate_email_domain" && /[/:?#]/.test(e.value)) return null;
  return recoverableBusinessHost(e.value);
}
function allEvidence(b: BusinessRecoveryRecord): BusinessRecoveryEvidence[] {
  const field = (kind: EvidenceKind, value: string, sourceRef: string): BusinessRecoveryEvidence => ({
    kind, value, source: "business_record", sourceRef, binding: "unverified", proofRefs: [],
  });
  return [
    ...b.evidence,
    ...(b.industryPrimary ? [field("category", b.industryPrimary, "businesses.industry_primary")] : []),
    ...(b.industrySecondary ? [field("category", b.industrySecondary, "businesses.industry_secondary")] : []),
    ...(b.description ? [field("description", b.description, "businesses.description")] : []),
    ...(b.website ? [field("website", b.website, "businesses.website_domain")] : []),
    ...(b.corporateEmailDomains ?? []).map(value => ({ ...field("corporate_email_domain", value, "corporate_email_domain"), source: "corporate_email" as const })),
  ];
}
export function deduplicateBusinessEvidence(b: BusinessRecoveryRecord): BusinessRecoveryEvidence[] {
  const unique = new Map<string, BusinessRecoveryEvidence>();
  for (const e of allEvidence(b)) {
    const value = e.kind === "website" || e.kind === "corporate_email_domain"
      ? hostForEvidence(e) ?? normalize(e.value) : normalize(e.value);
    // A replay is not new corroboration. Distinct retained origins remain available as provenance.
    const key = JSON.stringify([e.kind, value, e.source, e.sourceRef, e.binding, [...new Set(e.proofRefs)].sort()]);
    if (!unique.has(key)) unique.set(key, { ...e, proofRefs: [...new Set(e.proofRefs)].sort() });
  }
  return [...unique.values()].sort((a, z) => JSON.stringify(a).localeCompare(JSON.stringify(z)));
}

// A name or description can supply a suggestion; only an identity-bound exact category substantiates.
// Negated/audience/vendor prose never substantiates or creates industry assignments by itself.
const UNSAFE_CONTEXT = /\b(?:no|not|never|without|except|excluding|for|serving|supplies|supply|supplier|materials|equipment|parts|consulting|marketing|staffing|software|holdings|investments?)\b/i;
function textIndustries(text: string): IndustryId[] {
  if (UNSAFE_CONTEXT.test(text)) return [];
  const n = ` ${normalize(text)} `;
  const found = new Set<IndustryId>();
  const matches: Array<{ start: number; end: number; id: IndustryId }> = [];
  for (const [phrase, id] of aliases) {
    // Generic short tokens cause false positives in legal names and prose.
    if (phrase.length < 5) continue;
    let start = n.indexOf(` ${phrase} `);
    while (start !== -1) {
      matches.push({ start: start + 1, end: start + 1 + phrase.length, id });
      start = n.indexOf(` ${phrase} `, start + 1);
    }
  }
  // A specific phrase owns its span: "medical spa" must not also count as the
  // separate generic "medical" industry. Independent phrases can still disagree.
  const occupied: Array<{ start: number; end: number }> = [];
  for (const match of matches.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start)) {
    if (occupied.some(o => match.start < o.end && match.end > o.start)) continue;
    found.add(match.id); occupied.push(match);
  }
  return [...found].sort();
}
export function recordedBusinessHosts(b: BusinessRecoveryRecord): string[] {
  return [...new Set(allEvidence(b).filter(e => e.kind === "website" || e.kind === "corporate_email_domain")
    .map(hostForEvidence).filter((v): v is string => v !== null))].sort();
}

/** Shared hosts are computed over the entire inventory, including excluded records. */
export function classifyBusinessRecovery(b: BusinessRecoveryRecord, sharedHosts: ReadonlySet<string>): BusinessRecoveryDecision {
  const evidence = deduplicateBusinessEvidence(b);
  const verified = (e: BusinessRecoveryEvidence) => e.binding === "verified" &&
    ["retained_import", "retained_website", "source_history"].includes(e.source) && e.proofRefs.some(ref => ref.trim());
  const strong = new Set<IndustryId>();
  const suggested = new Set<IndustryId>(textIndustries(b.name));
  const industryRefs = new Set<string>();
  let evidenceConflict = false;
  let hasIndustryEvidence = false;
  for (const e of evidence) {
    if (e.kind !== "category" && e.kind !== "description") continue;
    if (placeholder(e.value)) continue;
    hasIndustryEvidence = true;
    const ids = e.kind === "category" ? [industryForLabel(e.value)].filter((id): id is IndustryId => id !== null) : textIndustries(e.value);
    if (ids.length) industryRefs.add(e.sourceRef);
    if (e.binding === "conflicting") evidenceConflict = true;
    for (const id of ids) {
      if (e.kind === "category" && verified(e)) strong.add(id);
      else suggested.add(id);
    }
  }
  const existingId = b.existingIndustry ? industryForLabel(b.existingIndustry.label) : null;
  const candidates = [...new Set([...strong, ...suggested])].sort();
  const conflicting = evidenceConflict || candidates.length > 1 || Boolean(b.existingIndustry && [...strong].some(id => id !== existingId));
  let industryStatus: IndustryStatus = "missing_evidence";
  let industryId: IndustryId | null = null;
  if (b.existingIndustry) {
    industryStatus = b.existingIndustry.authority === "manual" ? "preserved_manual" : "preserved_supported";
    industryId = existingId;
    industryRefs.add(b.existingIndustry.sourceRef);
  } else if (conflicting) industryStatus = "conflicting";
  else if (strong.size === 1) { industryStatus = "substantiated"; industryId = [...strong][0]; }
  else if (candidates.length === 1) { industryStatus = "suggestion"; industryId = candidates[0]; }
  else if (hasIndustryEvidence || b.name.trim()) industryStatus = "unresolved_evidence";

  const domainEvidence = evidence.filter(e => e.kind === "website" || e.kind === "corporate_email_domain");
  const hosts = new Set<string>();
  const recordedVerified = new Set<string>();
  const domainRefs = new Set<string>();
  let domainConflict = false;
  for (const e of domainEvidence) {
    const host = hostForEvidence(e);
    if (e.binding === "conflicting") domainConflict = true;
    if (!host) continue;
    hosts.add(host); domainRefs.add(e.sourceRef);
    if (e.kind === "website" && verified(e)) recordedVerified.add(host);
  }
  const domainCandidates = [...hosts].sort();
  const existingHost = b.website ? recoverableBusinessHost(b.website) : null;
  let domainStatus: DomainStatus;
  let host: string | null = null;
  if (b.website?.trim()) {
    host = existingHost;
    domainStatus = !existingHost || domainConflict || domainCandidates.some(h => h !== existingHost) || sharedHosts.has(existingHost)
      ? "existing_needs_review" : "preserved_existing";
  } else if (domainConflict || hosts.size > 1) domainStatus = "conflicting";
  else if (domainCandidates.some(h => sharedHosts.has(h))) domainStatus = "shared_host_review";
  else if (recordedVerified.size === 1) { domainStatus = "recoverable_recorded_domain"; host = [...recordedVerified][0]; }
  else if (hosts.size === 1) { domainStatus = "suggestion"; host = domainCandidates[0]; }
  else domainStatus = domainEvidence.length ? "rejected_evidence" : "missing_evidence";

  if (b.recordClass !== "canonical") { industryStatus = "excluded"; industryId = null; domainStatus = "excluded"; host = null; }
  return {
    industry: {
      confidence: industryStatus.startsWith("preserved_") ? "preserved" :
        industryStatus === "substantiated" ? "high" : industryStatus === "suggestion" ? "suggestion" : "hold",
      status: industryStatus, industryId, candidates, conflicting: conflicting || industryStatus === "conflicting", sourceRefs: [...industryRefs].sort() },
    domain: { status: domainStatus, host, candidates: domainCandidates, sourceRefs: [...domainRefs].sort(), liveness: "not_checked" },
    deduplicatedEvidenceCount: evidence.length,
  };
}
