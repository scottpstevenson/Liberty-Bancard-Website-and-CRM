/**
 * Connects imported contacts to their company's business record.
 *
 * For each company website the policy accepts, this finds the one existing business it belongs to, or creates the
 * business from the imported facts, and then links the contacts through the existing audited relationship writer.
 * What was imported (industry label, address text, lead file) is kept on the business's source link as evidence for
 * the industry step; no industry is accepted here. Nothing is validated, enrolled, sent or bought.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { sanitizeAuditPayload } from "./audit-sanitizer";
import { decideContactBusinessLink } from "./commercial-link-authority";
import { resolveOrganization } from "./organization-resolver";
import {
  IMPORT_COMPANY_LEAD_SOURCES, IMPORT_COMPANY_RULE, companyIdentity, contactCompanyDomain, evaluateImportedCompany,
  isAssignable, streetNumber, usStateCode, type ImportedCompanyGroup, type ImportedContactFacts,
} from "./contact-import-company-policy";

const rows = (result: any): any[] => result?.rows ?? result ?? [];
const SOURCE = { sourceSystem: "crm", sourceType: "imported_company_website" } as const;
type Executor = { execute(q: any): Promise<any> };
/** Plain parameters, not a subquery: only then can the lookup use contacts_company_website_idx and contacts_company_email_host_idx. */
const list = (values: readonly string[]) => sql.join(values.map((v) => sql`${v}`), sql`,`);

const FACTS = sql`c.id,c.company_name,c.website,c.email,c.phone,c.address,c.state,c.industry,c.vertical,c.lead_source,c.business_id,
  EXISTS(SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.superseded_at IS NULL) has_decision`;
const LIVE = sql`c.archived_at IS NULL AND COALESCE(c.record_class,'unknown') NOT IN ('test','demo','synthetic')`;
const facts = (r: any): ImportedContactFacts => ({
  id: Number(r.id), companyName: r.company_name, website: r.website, email: r.email, phone: r.phone, address: r.address,
  state: r.state, industry: r.industry, vertical: r.vertical, leadSource: r.lead_source,
  businessId: r.business_id == null ? null : Number(r.business_id), hasDecision: r.has_decision === true,
});

/** Everyone whose website or email is on one of these domains (or a subdomain's email), from any source. */
async function loadMembers(executor: Executor, domains: string[]): Promise<Map<string, ImportedContactFacts[]>> {
  const byDomain = new Map<string, ImportedContactFacts[]>(domains.map((d) => [d, []]));
  if (!domains.length) return byDomain;
  const result = rows(await executor.execute(sql`SELECT ${FACTS} FROM contacts c WHERE ${LIVE}
    AND (crm_identity_domain(c.website) IN (${list(domains)}) OR lower(split_part(btrim(c.email),'@',2)) IN (${list(domains)}))`));
  for (const row of result) {
    const c = facts(row), d = contactCompanyDomain(c).domain;
    if (d) byDomain.get(d)?.push(c);
  }
  return byDomain;
}

export interface ImportedCompanyWindow {
  /** Companies whose first waiting contact is in this window, so each company is handled once per pass. */
  groups: Array<{ firstContactId: number; group: ImportedCompanyGroup }>;
  contactsRead: number;
  /** Contacts in the window that have no usable company website, by reason. */
  ungrouped: Record<string, number>;
  throughContactId: number;
  done: boolean;
}

/** Reads the next imported contacts that have no business. Writes nothing. */
export async function readImportedCompanyWindow(afterContactId: number, limit: number, executor: Executor = db): Promise<ImportedCompanyWindow> {
  const page = rows(await executor.execute(sql`SELECT ${FACTS} FROM contacts c WHERE c.id>${afterContactId} AND ${LIVE}
    AND c.business_id IS NULL AND c.lead_source IN (${list(IMPORT_COMPANY_LEAD_SOURCES)})
    ORDER BY c.id LIMIT ${limit}`)).map(facts);
  const ungrouped: Record<string, number> = {};
  const domains = new Set<string>();
  for (const c of page) {
    if (!isAssignable(c)) { ungrouped.existing_link_decision = (ungrouped.existing_link_decision ?? 0) + 1; continue; }
    const d = contactCompanyDomain(c);
    if (d.domain) domains.add(d.domain); else if ("reason" in d) ungrouped[d.reason] = (ungrouped[d.reason] ?? 0) + 1;
  }
  const members = await loadMembers(executor, [...domains]);
  const first = (all: ImportedContactFacts[]) => Math.min(...all.filter(isAssignable).map((c) => c.id));
  const groups = [...members].map(([domain, all]) => ({ firstContactId: first(all), group: evaluateImportedCompany(domain, all) }))
    .filter((g) => Number.isFinite(g.firstContactId) && g.firstContactId > afterContactId).sort((a, b) => a.firstContactId - b.firstContactId);
  return { groups, contactsRead: page.length, ungrouped, throughContactId: page.at(-1)?.id ?? afterContactId, done: page.length < limit };
}

export type CompanyMatch =
  | { kind: "matched"; businessId: number; how: "website" | "existing_colleague" | "name_and_city"; fillWebsite: boolean }
  | { kind: "create" }
  | { kind: "held"; reason: string; businessIds: number[] };

const BUSINESS = sql`b.id,b.canonical_name,b.record_class,b.street_address,b.city,b.state,crm_identity_domain(b.website_domain) domain`;
const sameCity = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Decides which business the company is. Reads only; `applyImportedCompany` repeats it under the resolver's lock. */
export async function matchImportedCompany(executor: Executor, group: ImportedCompanyGroup): Promise<CompanyMatch> {
  const held = (reason: string, found: any[] = []): CompanyMatch => ({ kind: "held", reason, businessIds: found.map((b) => Number(b.id)).slice(0, 10) });
  const locationConflict = (b: any) => {
    const state = usStateCode(b.state);
    if (!state) return false;
    if (!group.address) return group.peopleStates.length > 0 && !group.peopleStates.includes(state);
    return group.address.state !== state || !!(String(b.city ?? "").trim() && !sameCity(b.city, group.address.city));
  };
  const onSite = rows(await executor.execute(sql`SELECT ${BUSINESS} FROM businesses b
    WHERE b.record_class='canonical' AND crm_identity_domain(b.website_domain)=${group.domain} ORDER BY b.id LIMIT 11`));
  if (onSite.length > 1) return held("several_businesses_on_website", onSite);

  let match: any = onSite[0], how: "website" | "existing_colleague" | "name_and_city" = "website";
  if (!match && group.assignedBusinessIds.length === 1) {
    match = rows(await executor.execute(sql`SELECT ${BUSINESS} FROM businesses b WHERE b.id=${group.assignedBusinessIds[0]}`))[0];
    how = "existing_colleague";
    if (match?.record_class !== "canonical") return held("colleague_business_not_usable", match ? [match] : []);
    if (match.domain) return held("colleague_business_has_another_website", [match]);
  }
  if (!match && group.address) {
    // A registry or directory business that has no website yet. The name must be the only one like it in the state.
    const alike = rows(await executor.execute(sql`SELECT ${BUSINESS} FROM businesses b
      WHERE b.record_class='canonical' AND crm_identity_name(b.canonical_name)=${group.identity} ORDER BY b.id LIMIT 201`))
      .filter((b) => usStateCode(b.state) === group.address!.state);
    const here = alike.filter((b) => sameCity(b.city, group.address!.city));
    if (here.length) {
      if (alike.length > 1 || here[0].domain) return held("similar_business_in_same_city", alike);
      const a = streetNumber(here[0].street_address), b = streetNumber(group.address.street);
      if (a && b && a !== b) return held("same_name_different_street", here);
      match = here[0]; how = "name_and_city";
    }
  }
  if (group.assignedBusinessIds.some((id) => id !== Number(match?.id)))
    return held("colleagues_linked_to_another_business", group.assignedBusinessIds.map((id) => ({ id })));
  if (!match) return { kind: "create" };
  if (companyIdentity(match.canonical_name) !== group.identity) return held("business_has_a_different_name", [match]);
  // A linked colleague already settles which business it is; a remote employee's own state does not undo that.
  if (how !== "existing_colleague" && locationConflict(match)) return held("business_is_in_a_different_place", [match]);
  return { kind: "matched", businessId: Number(match.id), how, fillWebsite: !match.domain };
}

export interface ImportedCompanyOutcome {
  status: "created" | "matched" | "held";
  reason?: string;
  businessId?: number;
  linked: number;
  /** Contacts the relationship writer refused, by its code. */
  refused: Record<string, number>;
}

/** One company, start to finish. Safe to repeat: a second run finds the business and links whoever is left. */
export async function applyImportedCompany(expected: ImportedCompanyGroup, reviewerId: string): Promise<ImportedCompanyOutcome> {
  const reviewer = rows(await db.execute(sql`SELECT role FROM users WHERE id=${reviewerId}`))[0];
  if (reviewer?.role !== "admin") throw new Error("IMPORT_COMPANY_ADMIN_REQUIRED");
  const settled = await db.transaction(async (tx) => {
    // Same key and hash as the organization resolver, so no other path can create this website's business meanwhile.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`domain:${expected.domain}`}::text,1642))`);
    const group = evaluateImportedCompany(expected.domain, (await loadMembers(tx, [expected.domain])).get(expected.domain)!);
    if (group.snapshotHash !== expected.snapshotHash) return { status: "held" as const, reason: "facts_changed_since_read" };
    if (!group.ready) return { status: "held" as const, reason: group.reasons[0] };
    const match = await matchImportedCompany(tx, group);
    if (match.kind === "held") return { status: "held" as const, reason: match.reason };

    let businessId: number, created = false, how: string;
    if (match.kind === "matched") {
      businessId = match.businessId; how = match.how;
      if (match.fillWebsite) {
        const filled = rows(await tx.execute(sql`UPDATE businesses SET website_domain=${group.domain},updated_at=now()
          WHERE id=${businessId} AND NULLIF(btrim(website_domain),'') IS NULL RETURNING id`));
        if (!filled.length) return { status: "held" as const, reason: "facts_changed_since_read" };
      }
    } else {
      const made = await resolveOrganization({
        canonicalName: group.companyName, websiteDomain: group.domain, mainPhone: group.mainPhone,
        streetAddress: group.address?.street ?? null, city: group.address?.city ?? null, state: group.address?.state ?? null,
        sourceIdentity: { ...SOURCE, stableKey: group.domain }, transaction: tx,
        create: { recordClass: "canonical", lastSourceType: "legacy_lead_import", postalCode: group.address?.postalCode ?? null },
      });
      if (made.kind === "deferred") return { status: "held" as const, reason: `resolver_${made.reasonCode.toLowerCase()}` };
      // The resolver also weighs phone numbers. Anything it matched that this policy did not find needs a person.
      if (made.kind === "matched") return { status: "held" as const, reason: "phone_or_address_belongs_to_another_business" };
      businessId = made.business.id; created = true; how = "created";
    }
    const evidence = {
      rule: IMPORT_COMPANY_RULE, verification: "import_derived_not_independently_verified", companyName: group.companyName,
      websiteDomain: group.domain, address: group.address, mainPhone: group.mainPhone, leadSources: group.leadSources,
      contacts: group.contactIds.length, industryLabels: group.industryLabels, verticalLabels: group.verticalLabels,
    };
    const link = rows(await tx.execute(sql`INSERT INTO canonical_source_links(business_id,source_system,source_type,stable_key,raw_evidence)
      VALUES(${businessId},${SOURCE.sourceSystem},${SOURCE.sourceType},${group.domain},${JSON.stringify(evidence)}::jsonb)
      ON CONFLICT(source_system,source_type,stable_key) DO UPDATE SET last_confirmed_at=clock_timestamp(),updated_at=clock_timestamp()
      RETURNING business_id`))[0];
    if (Number(link.business_id) !== businessId) throw new Error("IMPORT_COMPANY_SOURCE_LINK_CONFLICT");
    await tx.execute(sql`INSERT INTO audit_logs(action,entity_type,entity_key,details,actor_type,actor_id)
      VALUES('imported_company_business_settled','business',${String(businessId)},${JSON.stringify(sanitizeAuditPayload({
        rule: IMPORT_COMPANY_RULE, created, how, websiteFilled: match.kind === "matched" && match.fillWebsite,
        contacts: group.contactIds.length, authorizedBy: reviewerId, paidProviderCalls: 0, outboundChanges: 0,
      }))}::jsonb,'system','system:imported-company-links')`);
    return { status: created ? "created" as const : "matched" as const, businessId, how, group };
  });
  if (settled.status === "held") return { status: "held", reason: settled.reason, linked: 0, refused: {} };

  const { businessId, group } = settled;
  let linked = 0;
  const refused: Record<string, number> = {};
  for (const contactId of group.contactIds) {
    const decisionKey = `${IMPORT_COMPANY_RULE}:${contactId}:${businessId}`;
    const stillTrue = async (executor: Executor) => {
      const c = rows(await executor.execute(sql`SELECT ${FACTS} FROM contacts c WHERE c.id=${contactId} AND ${LIVE}`)).map(facts)[0];
      const b = rows(await executor.execute(sql`SELECT ${BUSINESS} FROM businesses b WHERE b.id=${businessId}`))[0];
      return !!c && isAssignable(c) && contactCompanyDomain(c).domain === group.domain && companyIdentity(c.companyName) === group.identity
        && b?.record_class === "canonical" && b.domain === group.domain && companyIdentity(b.canonical_name) === group.identity;
    };
    try {
      if (!(await stillTrue(db))) throw new Error("CONTACT_CHANGED");
      const eventKey = `identity_match:${decisionKey}`;
      await db.execute(sql`INSERT INTO contact_source_events
        (contact_id,event_key,source_category,source_type,source_external_id,actor_type,actor_id,metadata)
        VALUES(${contactId},${eventKey},'identity_matching',${IMPORT_COMPANY_RULE},${String(businessId)},'system','imported-company-policy',
          ${JSON.stringify({ businessId, rule: IMPORT_COMPANY_RULE, factsHash: group.snapshotHash,
            evidenceKind: "imported_company_website_and_name_agreement", how: settled.how, matchingFacts: { domain: group.domain } })}::jsonb)
        ON CONFLICT(contact_id,event_key) DO NOTHING`);
      const event = rows(await db.execute(sql`SELECT id FROM contact_source_events WHERE contact_id=${contactId} AND event_key=${eventKey}`))[0];
      await decideContactBusinessLink({
        contactId, businessId, decision: "verified", decisionKey, reviewerId, evidenceSourceEventId: Number(event.id),
        expectedRevision: 0, authorityCheck: stillTrue,
      });
      linked++;
    } catch (error: any) {
      // Only our own codes are kept; a database message could quote contact details.
      const code = /^[A-Z][A-Z0-9_]{2,79}$/.test(String(error?.message)) ? String(error.message) : "LINK_FAILED";
      refused[code] = (refused[code] ?? 0) + 1;
    }
  }
  return { status: settled.status, businessId, linked, refused };
}

/** Counts what one window would do. No writes, no provider calls, no contact details in the result. */
export async function previewImportedCompanies(input: { afterContactId: number; limit?: number }) {
  const limit = Math.min(5000, Math.max(1, input.limit ?? 2000));
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await tx.execute(sql`SET LOCAL statement_timeout='90s'`);
    const window = await readImportedCompanyWindow(input.afterContactId, limit, tx);
    const total = { companies: 0, contacts: 0 };
    const add = (m: Record<string, { companies: number; contacts: number }>, key: string, g: ImportedCompanyGroup) => {
      m[key] ??= { ...total }; m[key].companies++; m[key].contacts += g.contactIds.length;
    };
    const outcomes: Record<string, { companies: number; contacts: number }> = {}, heldBy: Record<string, { companies: number; contacts: number }> = {};
    let withIndustryLabel = 0;
    for (const { group: g } of window.groups) {
      const match = g.ready ? await matchImportedCompany(tx, g) : { kind: "held" as const, reason: g.reasons[0] };
      add(outcomes, match.kind === "matched" ? `match_by_${match.how}` : match.kind, g);
      if (match.kind === "held") add(heldBy, match.reason, g);
      else if (g.industryLabels.length || g.verticalLabels.length) withIndustryLabel++;
    }
    return { rule: IMPORT_COMPANY_RULE, writes: 0, paidProviderCalls: 0, afterContactId: input.afterContactId, contactsRead: window.contactsRead,
      nextCursor: window.done ? null : window.throughContactId, outcomes, heldBy, contactsWithoutCompanyWebsite: window.ungrouped, companiesWithIndustryLabel: withIndustryLabel };
  });
}
