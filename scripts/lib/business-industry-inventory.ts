/** Local-file inventory contract and aggregate runner. Does not import application startup or DB code. */
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import {
  BUSINESS_RECOVERY_VERSION, INDUSTRY_ALIASES, classifyBusinessRecovery,
  deduplicateBusinessEvidence, industryForLabel, recordedBusinessHosts,
  type BusinessRecoveryRecord, type EvidenceKind, type EvidenceSource,
} from "../../server/services/business-industry-recovery.ts";

export interface BusinessInventoryHeader {
  type: "inventory";
  schemaVersion: 1;
  snapshotAt: string;
  expectedBusinesses: number;
}
const SOURCES = ["business_record", "retained_import", "retained_website", "source_history", "corporate_email", "sunbiz", "linked_website"] as const;
const KINDS: EvidenceKind[] = ["category", "description", "website", "corporate_email_domain"];
const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === "object" && !Array.isArray(v));
function invalid(): never { throw new Error("BUSINESS_INVENTORY_INVALID_INPUT"); }
function string(v: unknown, max = 2048): v is string { return typeof v === "string" && v.length <= max; }
function nonempty(v: unknown, max = 2048): v is string { return string(v, max) && v.trim().length > 0; }
function onlyKeys(v: Record<string, unknown>, allowed: string[]) { if (Object.keys(v).some(k => !allowed.includes(k))) invalid(); }
function optionalString(v: unknown, max = 2048) { if (v !== undefined && v !== null && !string(v, max)) invalid(); }
function strings(v: unknown, maxItems: number, maxLength = 2048): v is string[] {
  return Array.isArray(v) && v.length <= maxItems && v.every(s => nonempty(s, maxLength));
}
export function validateBusinessInventoryRecord(v: unknown): BusinessRecoveryRecord {
  if (!object(v)) invalid();
  onlyKeys(v, ["type", "businessId", "recordClass", "storedVerticalStatus", "name", "industryPrimary", "industrySecondary", "description", "website", "corporateEmailDomains", "existingIndustry", "evidence"]);
  if (v.type !== "business" || !nonempty(v.businessId, 128) || v.businessId !== v.businessId.trim() ||
    !["canonical", "production", "unknown", "test", "demo", "synthetic", "archived"].includes(String(v.recordClass)) || !string(v.name)) invalid();
  if (v.storedVerticalStatus !== undefined && (typeof v.storedVerticalStatus !== "string" ||
    !["mapped", "excluded", "missing", "unresolved", "conflicting", "unset", "other"].includes(v.storedVerticalStatus))) invalid();
  for (const key of ["industryPrimary", "industrySecondary", "website"]) optionalString(v[key]);
  optionalString(v.description, 20_000);
  if (v.corporateEmailDomains !== undefined && (!strings(v.corporateEmailDomains, 100, 253) ||
    v.corporateEmailDomains.some(domain => /@/.test(domain)))) invalid();
  if (v.existingIndustry !== undefined && v.existingIndustry !== null) {
    const e = v.existingIndustry;
    if (!object(e)) invalid();
    onlyKeys(e, ["label", "authority", "sourceRef"]);
    if (!nonempty(e.label) || !["manual", "supported"].includes(String(e.authority)) || !nonempty(e.sourceRef)) invalid();
  }
  if (!Array.isArray(v.evidence) || v.evidence.length > 1000) invalid();
  for (const e of v.evidence) {
    if (!object(e)) invalid();
    onlyKeys(e, ["kind", "value", "source", "sourceRef", "binding", "proofRefs"]);
    if (!KINDS.includes(e.kind as EvidenceKind) || !SOURCES.includes(e.source as EvidenceSource) ||
      !nonempty(e.value, 20_000) || !nonempty(e.sourceRef) ||
      !["verified", "unverified", "conflicting"].includes(String(e.binding)) || !strings(e.proofRefs, 50) ||
      (e.binding === "verified" && e.proofRefs.length === 0)) invalid();
    if ((e.source === "sunbiz" && e.kind !== "category") || (e.source === "linked_website" && e.kind !== "website") ||
      (["sunbiz", "linked_website", "corporate_email", "business_record"].includes(String(e.source)) && e.binding === "verified")) invalid();
    if (e.kind === "corporate_email_domain" && /@/.test(String(e.value))) invalid();
  }
  return v as unknown as BusinessRecoveryRecord;
}
function validateHeader(v: unknown): BusinessInventoryHeader {
  if (!object(v)) invalid();
  onlyKeys(v, ["type", "schemaVersion", "snapshotAt", "expectedBusinesses"]);
  if (v.type !== "inventory" || v.schemaVersion !== 1 || !string(v.snapshotAt, 64) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v.snapshotAt) || !Number.isFinite(Date.parse(v.snapshotAt)) ||
    !Number.isSafeInteger(v.expectedBusinesses) || Number(v.expectedBusinesses) < 0) invalid();
  return v as unknown as BusinessInventoryHeader;
}
async function readInventory(path: string, consume: (row: BusinessRecoveryRecord) => void) {
  const stream = createReadStream(path, { encoding: "utf8" });
  const hash = createHash("sha256");
  stream.on("data", chunk => hash.update(chunk));
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let header: BusinessInventoryHeader | null = null;
  const ids = new Set<string>();
  try {
    for await (const line of lines) {
      if (!line.trim() || Buffer.byteLength(line) > 1_000_000) invalid();
      let value: unknown;
      try { value = JSON.parse(line); } catch { invalid(); }
      if (!header) { header = validateHeader(value); continue; }
      const row = validateBusinessInventoryRecord(value);
      if (ids.has(row.businessId)) throw new Error("BUSINESS_INVENTORY_DUPLICATE_BUSINESS");
      ids.add(row.businessId);
      if (ids.size > header.expectedBusinesses) throw new Error("BUSINESS_INVENTORY_COUNT_MISMATCH");
      consume(row);
    }
    if (!header || ids.size !== header.expectedBusinesses) throw new Error("BUSINESS_INVENTORY_COUNT_MISMATCH");
    return { header, hash: hash.digest("hex"), count: ids.size };
  } finally { lines.close(); stream.destroy(); }
}
const increment = (bucket: Record<string, number>, key: string) => { bucket[key] = (bucket[key] ?? 0) + 1; };
const sorted = (bucket: Record<string, number>) => Object.fromEntries(Object.entries(bucket).sort(([a], [b]) => a.localeCompare(b)));

/** Two bounded-memory file passes: discover every host collision before proposing any recovery.
 * Only host ownership and IDs are retained, never whole records or raw evidence. */
export async function runBusinessIndustryInventory(path: string) {
  // Compare both passes on the same business population. The baseline excludes
  // the newly introduced registry labels and contact websites, even for collisions.
  const baseline = (b: BusinessRecoveryRecord) => ({
    ...b, evidence: b.evidence.filter(e => e.source !== "sunbiz" && e.source !== "linked_website"),
  });
  const owners = new Map<string, string>();
  const priorOwners = new Map<string, string>();
  const priorShared = new Set<string>();
  const sharedHosts = new Set<string>();
  const first = await readInventory(path, b => {
    for (const host of recordedBusinessHosts(baseline(b))) {
      const owner = priorOwners.get(host);
      if (owner !== undefined && owner !== b.businessId) priorShared.add(host);
      else priorOwners.set(host, b.businessId);
    }
    for (const host of recordedBusinessHosts(b)) {
      const owner = owners.get(host);
      if (owner !== undefined && owner !== b.businessId) sharedHosts.add(host);
      else owners.set(host, b.businessId);
    }
  });
  owners.clear();
  priorOwners.clear();
  const baselineIndustry: Record<string, number> = {};
  const baselineDomain: Record<string, number> = {};
  const byStoredStatus: Record<string, { businesses: number; baseline: Record<string, number>; current: Record<string, number> }> = {};
  const confidence: Record<string, number> = {};
  const registryEffects: Record<string, number> = {};
  const websiteEffects: Record<string, number> = {};
  const industryStatus: Record<string, number> = {};
  const domainStatus: Record<string, number> = {};
  const currentIndustries: Record<string, number> = {};
  const substantiatedProposals: Record<string, number> = {};
  const suggestedIndustries: Record<string, number> = {};
  const evidenceBySource: Record<string, number> = {};
  let preservedIndustryConflicts = 0;
  let deduplicatedEvidence = 0;
  const second = await readInventory(path, b => {
    const d = classifyBusinessRecovery(b, sharedHosts);
    const before = classifyBusinessRecovery(baseline(b), priorShared);
    increment(baselineIndustry, before.industry.status);
    increment(baselineDomain, before.domain.status);
    increment(industryStatus, d.industry.status);
    increment(domainStatus, d.domain.status);
    if (b.recordClass !== "canonical") return;
    const bucket = byStoredStatus[b.storedVerticalStatus ?? "unset"] ??= { businesses: 0, baseline: {}, current: {} };
    bucket.businesses++;
    increment(bucket.baseline, before.industry.status);
    increment(bucket.current, d.industry.status);
    increment(confidence, d.industry.confidence);
    if (b.evidence.some(e => e.source === "sunbiz")) increment(registryEffects, before.industry.status + " -> " + d.industry.status);
    if (b.evidence.some(e => e.source === "linked_website") || before.domain.status !== d.domain.status)
      increment(websiteEffects, before.domain.status + " -> " + d.domain.status);
    if (b.existingIndustry) {
      increment(currentIndustries, industryForLabel(b.existingIndustry.label) ?? "unmapped_existing");
      if (d.industry.conflicting) preservedIndustryConflicts++;
    }
    if (d.industry.status === "substantiated" && d.industry.industryId) increment(substantiatedProposals, d.industry.industryId);
    if (d.industry.status === "suggestion" && d.industry.industryId) increment(suggestedIndustries, d.industry.industryId);
    deduplicatedEvidence += d.deduplicatedEvidenceCount;
    for (const e of deduplicateBusinessEvidence(b)) increment(evidenceBySource, e.source);
  });
  if (first.hash !== second.hash) throw new Error("BUSINESS_INVENTORY_CHANGED_DURING_READ");
  const industryAccounted = Object.values(industryStatus).reduce((a, b) => a + b, 0);
  const domainAccounted = Object.values(domainStatus).reduce((a, b) => a + b, 0);
  if (industryAccounted !== first.count || domainAccounted !== first.count) throw new Error("BUSINESS_INVENTORY_ACCOUNTING_MISMATCH");
  return {
    version: BUSINESS_RECOVERY_VERSION,
    schemaVersion: 1,
    snapshotAt: first.header.snapshotAt,
    inventorySha256: first.hash,
    expectedBusinesses: first.header.expectedBusinesses,
    businessesRead: first.count,
    industryRowsAccounted: industryAccounted,
    domainRowsAccounted: domainAccounted,
    mode: "offline_aggregate_dry_run",
    appliedChanges: 0,
    websiteLiveness: "not_checked",
    industryTaxonomy: Object.keys(INDUSTRY_ALIASES).sort(),
    industry: {
      baselineByStatus: sorted(baselineIndustry), byStoredStatus, canonicalConfidence: sorted(confidence),
      registryTransitions: sorted(registryEffects),
      byStatus: sorted(industryStatus), preservedByIndustry: sorted(currentIndustries),
      substantiatedProposalsByIndustry: sorted(substantiatedProposals), suggestionsByIndustry: sorted(suggestedIndustries),
      unresolvedBusinesses: ["suggestion", "conflicting", "missing_evidence", "unresolved_evidence"].reduce((n, key) => n + (industryStatus[key] ?? 0), 0),
      excludedBusinesses: industryStatus.excluded ?? 0,
      preservedWithConflictingEvidence: preservedIndustryConflicts,
    },
    domain: { baselineByStatus: sorted(baselineDomain), linkedWebsiteTransitions: sorted(websiteEffects), byStatus: sorted(domainStatus), sharedHosts: sharedHosts.size },
    evidence: { deduplicatedCount: deduplicatedEvidence, bySource: sorted(evidenceBySource) },
  };
}
