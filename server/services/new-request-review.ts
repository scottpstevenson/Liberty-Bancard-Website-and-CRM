/**
 * New requests to review. Every website lead creates an unclassified contact and deal, and the Pipeline only lists approved
 * ones, so until a person decides, the lead is invisible there. This module is the one place that lists those requests and
 * records the decision.
 *
 * Approving is one transaction: the request's own contact, deal and company become production through the classification
 * authority, the chosen owner is written to the contact, deal and request together, and the existing follow-up task is
 * handed to that owner. Rejecting closes the request, stops its website follow-up and deletes nothing. Neither sends, enrolls or
 * syncs anything itself. An approved contact is a real contact, so the separate website follow-up lane may later consider it under
 * its own rules (open lane, consent, pause, approved wording). Manual decisions require a named reviewer. The separate verified Meta policy records a system decision.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { readFormSignals, spamReasons } from "@shared/form-spam";
import { submittedRequestIdentity } from "@shared/submitted-request";
import {
  NEW_REQUEST_REJECT_REASONS, requestSourceLabel, type CompanySuggestion, type NewRequestCompanyChoice, type NewRequestDecision,
  type NewRequestPage, type NewRequestPreview, type NewRequestPreviewPage, type NewRequestRejectReason, type NewRequestRow,
} from "@shared/new-requests";
import type { InboundRequest } from "@shared/schema";
import { eligibleMetaSource, verifiedMetaSource } from "./meta-crm-feedback";
import { automated } from "./meta-outcomes";
import { auditChange } from "./audit-change";
import { applyClassification, classifyReviewedRequestRecord } from "./commercial-classification-authority";
import { lockCommercialGraphNodes } from "./commercial-graph-locks";
import { closeReviewedRejection, completeReviewedApproval, inboundShortRef, REVIEW_REJECTED_PREFIX } from "./inbound-request-authority";
import { resolveDefaultOwnerEmail } from "./inbound-default-owner";
import { inboundStaffTestEvidence, outsideRequestTrash } from "./inbound-request-summary";
import { activeMasterSql, assertActiveMaster } from "./master-retention-state";
import { recordRows, recordsActor, recordsCommand, type RecordsTx } from "./records-command";
import { possibleTestRequest } from "./possible-staff-test";
import { revenuePredicateSql } from "./revenue-read-authority";
import { resolveWorkAssignee, WorkCommandError, type WorkActor } from "./work-item-command";

const LANE_SOURCES = sql`r.source_class='sales_request' AND r.source_category IN ('website_form','partner_referral')`;
const REJECTED = `${REVIEW_REJECTED_PREFIX}%`;
/** The request's own deals: created by this request for this contact, and still open. Never another request's deal. */
const OWN_DEALS = sql`d.inbound_request_id=r.id AND d.contact_id=r.contact_id AND d.archived_at IS NULL`;
const TEST_NAME = possibleTestRequest(sql`r.id`, sql`r.contact_id`, sql`r.attribution_refs`);
const LANE_LIMIT = 5000;

/** Requests waiting for a decision (or, for the restore view, rejected ones). Shared by the list, preview and count. */
function laneRows(filter: { ids?: readonly string[]; rejected?: boolean; owned?: SQL }) {
  return sql`SELECT r.id::text AS id, r.caller_scope, r.source_type, r.attribution_refs, r.submitted_email, r.source_received_at, r.terminal_reason,
      c.id AS contact_id, c.first_name, c.last_name, c.company_name, c.phone, c.email, c.assigned_to, c.monthly_volume, c.record_class AS contact_class,
      own.id AS deal_id, own.record_class AS deal_class, ${TEST_NAME} AS possible_test,
      (SELECT max(decision_ordinal) FROM inbound_assignment_decisions a WHERE a.request_id=r.id) AS version,
      e.facts->>'form' AS form_signals,
      CASE WHEN e.network_token IS NULL THEN 0 ELSE (SELECT count(*)::int FROM intake_evidence n WHERE n.network_token=e.network_token
        AND n.receipt<>e.receipt AND n.received_at BETWEEN e.received_at - interval '1 hour' AND e.received_at + interval '1 hour') END AS same_network,
      (SELECT count(DISTINCT r2.submitted_email)::int FROM inbound_requests r2 LEFT JOIN intake_evidence e2 ON e2.receipt=r2.id::text
        WHERE r2.id<>r.id AND r2.submitted_email IS DISTINCT FROM r.submitted_email
          AND r2.source_received_at BETWEEN r.source_received_at - interval '1 day' AND r.source_received_at + interval '1 day'
          AND ((coalesce(r.attribution_refs->>'submittedPhone','')<>'' AND r2.attribution_refs->>'submittedPhone'=r.attribution_refs->>'submittedPhone')
            OR (e.wording_token IS NOT NULL AND e2.wording_token=e.wording_token))) AS same_details
    FROM inbound_requests r
    JOIN contacts c ON c.id=r.contact_id AND c.archived_at IS NULL
    LEFT JOIN intake_evidence e ON e.receipt=r.id::text
    LEFT JOIN LATERAL (SELECT d.id, d.record_class FROM deals d WHERE ${OWN_DEALS}
      ORDER BY (d.record_class='unknown') DESC, d.id LIMIT 1) own ON TRUE
    WHERE ${LANE_SOURCES} AND ${outsideRequestTrash(sql`r.id`)}
      ${filter.rejected
        ? sql`AND r.lifecycle_state='cancelled' AND r.terminal_reason LIKE ${REJECTED}`
        : sql`AND r.lifecycle_state<>'cancelled' AND c.record_class IN ('unknown','production')
            AND (c.record_class='unknown' OR own.record_class='unknown')
            AND NOT ${inboundStaffTestEvidence(sql`r.id`, sql`r.contact_id`, sql`r.attribution_refs`)}`}
      ${filter.ids ? sql`AND r.id::text IN (${sql.join(filter.ids.map((id) => sql`${id}`), sql`,`)})` : sql``}
      ${filter.owned ? sql`AND EXISTS (SELECT 1 FROM contacts WHERE contacts.id=c.id AND ${filter.owned})` : sql``}
    ORDER BY r.source_received_at DESC, r.id LIMIT ${LANE_LIMIT}`;
}

function toRow(raw: any): NewRequestRow {
  const { contactName, businessName, phone, email, statedVolume } = submittedRequestIdentity({ attributionRefs: raw.attribution_refs, submittedEmail: raw.submitted_email,
    contact: { firstName: raw.first_name, lastName: raw.last_name, companyName: raw.company_name, phone: raw.phone, email: raw.email, monthlyVolume: raw.monthly_volume } });
  const reasons = spamReasons({ businessName, contactName, email, signals: readFormSignals(raw.form_signals),
    sameNetwork: Number(raw.same_network), sameDetails: Number(raw.same_details) });
  const rejected = String(raw.terminal_reason ?? "").replace(REVIEW_REJECTED_PREFIX, "").toLowerCase();
  return {
    requestId: raw.id, shortRef: inboundShortRef(raw.id), contactId: Number(raw.contact_id), dealId: raw.deal_id == null ? null : Number(raw.deal_id),
    contactName, businessName, phone, email, statedVolume,
    source: requestSourceLabel(raw.source_type, raw.attribution_refs?.attribution?.utmSource), owner: raw.assigned_to?.trim() || null,
    createdAt: new Date(raw.source_received_at).toISOString(), contactClass: raw.contact_class, dealClass: raw.deal_class ?? null,
    likelySpam: reasons.length > 0, spamReasons: reasons, possibleTest: Boolean(raw.possible_test),
    version: raw.version == null ? null : Number(raw.version), dealOnly: raw.contact_class === "production" && raw.deal_class === "unknown",
    rejectedReason: (NEW_REQUEST_REJECT_REASONS as readonly string[]).includes(rejected) ? rejected as NewRequestRejectReason : null,
  };
}

/** Real leads first (newest first); probable spam after them, and records that look like staff tests last. */
export async function automaticReviewScreen(tx: RecordsTx, requestId: string) {
  const [raw]=recordRows(await tx.execute(laneRows({ids:[requestId]})));
  if (!raw) return false;
  const row=toRow(raw);
  return !row.likelySpam && !row.possibleTest && !row.rejectedReason && !!row.dealId;
}

const laneOrder = (row: NewRequestRow) => (row.possibleTest ? 2 : row.likelySpam ? 1 : 0);

export async function listNewRequests(actor: WorkActor, input: { limit: number; offset: number; rejected?: boolean }): Promise<NewRequestPage> {
  const { rows, canReview } = await db.transaction(async (tx) => {
    const principal = await recordsActor(tx, actor);
    const review = principal.role === "admin" || principal.role === "manager";
    if (!review && input.rejected) return { rows: [], canReview: false };
    const owned = review ? undefined : revenuePredicateSql({ role: principal.role, email: principal.email }, "contact", { recordClass: "production" });
    return { rows: recordRows(await tx.execute(laneRows({ rejected: input.rejected, owned }))), canReview: review };
  });
  const all = rows.map(toRow).sort((a, b) => laneOrder(a) - laneOrder(b));
  return { data: all.slice(input.offset, input.offset + input.limit), total: all.length, canReview,
    defaultOwnerEmail: canReview ? await resolveDefaultOwnerEmail().catch(() => null) : null };
}

const normalizedName = (column: SQL) => sql`btrim(regexp_replace(regexp_replace(lower(coalesce(${column},'')),'[^a-z0-9 ]','','g'),
  '( (llc|inc|incorporated|corp|corporation|co|company|ltd|pllc|pa))+$',''))`;

/** Companies this request very probably belongs to: already linked, the same name, or the website of the sender's domain. */
async function suggestCompanies(tx: RecordsTx, row: NewRequestRow): Promise<CompanySuggestion[]> {
  const domain = row.email?.split("@")[1]?.toLowerCase() ?? "";
  const shared = /^(gmail|googlemail|yahoo|hotmail|outlook|live|msn|aol|icloud|me|proton|protonmail|comcast|att|bellsouth)\.(com|net|me)$/.test(domain);
  const found = recordRows(await tx.execute(sql`SELECT co.id, coalesce(nullif(co.dba,''),co.legal_name) AS name, co.record_class,
      CASE WHEN linked.ok THEN 'linked' WHEN named.ok THEN 'name' ELSE 'website' END AS match
    FROM companies co
    CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM contact_companies cc WHERE cc.company_id=co.id AND cc.contact_id=${row.contactId})
      OR EXISTS (SELECT 1 FROM deals d WHERE d.company_id=co.id AND d.id=${row.dealId}::int) AS ok) linked
    CROSS JOIN LATERAL (SELECT ${normalizedName(sql`${row.businessName}::text`)}<>'' AND ${normalizedName(sql`${row.businessName}::text`)}
      IN (${normalizedName(sql`co.legal_name`)},${normalizedName(sql`co.dba`)}) AS ok) named
    WHERE co.record_class IN ('production','unknown') AND ${activeMasterSql("company", sql`co.id`)}
      AND (linked.ok OR named.ok OR (${Boolean(domain) && !shared} AND
        regexp_replace(regexp_replace(lower(coalesce(co.website,'')),'^https?://(www\\.)?',''),'[/:?].*$','')=${domain}))
    ORDER BY linked.ok DESC, named.ok DESC, (co.record_class='production') DESC, co.id LIMIT 5`));
  return found.map((company) => ({ id: Number(company.id), name: company.name, match: company.match, approved: company.record_class === "production" }));
}

/** What approving would change, for one request or a reviewed selection. Read-only. */
export async function previewNewRequests(actor: WorkActor, ids: readonly string[]): Promise<NewRequestPreviewPage> {
  const items = await db.transaction(async (tx) => {
    const principal = await recordsActor(tx, actor, true);
    const rows = new Map([
      ...recordRows(await tx.execute(laneRows({ ids, rejected: true }))), ...recordRows(await tx.execute(laneRows({ ids }))),
    ].map((raw) => { const row = toRow(raw);
      row.canShareMeta = principal.role === "admin" && automated() && raw.caller_scope === "provider:liberty-meta" && !!row.dealId;
      return [row.requestId, row] as const; }));
    const out: NewRequestPreview[] = [];
    for (const requestId of ids) {
      const row = rows.get(requestId) ?? null;
      if (!row) { out.push({ requestId, row, blocked: "This request was already reviewed or is no longer available.", changes: [], companies: [] }); continue; }
      const companies = await suggestCompanies(tx, row);
      const linked = companies.find((company) => company.match === "linked");
      const changes: string[] = [];
      if (row.contactClass === "unknown") changes.push(`${row.contactName ?? "The contact"} becomes an approved contact`);
      if (row.dealId && row.dealClass === "unknown") changes.push("The deal appears in the Pipeline");
      if (linked && !linked.approved) changes.push(`${linked.name} becomes an approved company`);
      changes.push("The chosen owner is set on the contact, deal and follow-up task");
      const blocked = ["test", "demo", "synthetic"].includes(row.contactClass) || (row.dealClass && ["test", "demo", "synthetic"].includes(row.dealClass))
        ? "This request is marked as a test. Change its record type in Data quality before approving it." : null;
      out.push({ requestId, row, blocked, changes, companies });
    }
    return out;
  });
  return { items, defaultOwnerEmail: await resolveDefaultOwnerEmail().catch(() => null) };
}

type LockedDeal = { id: number; record_class: string; owner: string | null; company_id: number | null };
const isTestClass = (value: string) => value !== "unknown" && value !== "production";

/** Locks the request with its contact and own deals, and re-proves every link. Shared by both decisions. */
export async function lockRequest(tx: RecordsTx, requestId: string, expectedVersion: number | null | undefined, extraCompanyId?: number) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${requestId}))`);
  const raw = recordRows(await tx.execute(sql`SELECT r.*, (SELECT max(decision_ordinal) FROM inbound_assignment_decisions a WHERE a.request_id=r.id) AS version
    FROM inbound_requests r WHERE r.id=${requestId}::uuid AND ${LANE_SOURCES} AND ${outsideRequestTrash(sql`r.id`)} FOR UPDATE OF r`))[0];
  if (!raw || raw.contact_id == null) throw new WorkCommandError("This request is no longer available. Refresh the list.", 404);
  const version = raw.version == null ? null : Number(raw.version);
  if (expectedVersion !== undefined && expectedVersion !== version) {
    throw new WorkCommandError("Somebody else changed this request. Refresh the list and review it again.", 409);
  }
  const contactId = Number(raw.contact_id);
  const readDeals = async (lock: SQL) => recordRows(await tx.execute(sql`SELECT d.id, d.record_class, d.owner, d.company_id
    FROM deals d JOIN inbound_requests r ON r.id=d.inbound_request_id WHERE r.id=${requestId}::uuid AND ${OWN_DEALS} ORDER BY d.id ${lock}`)) as LockedDeal[];
  const hinted = await readDeals(sql``);
  await lockCommercialGraphNodes(tx, [
    { type: "contact", id: contactId }, ...hinted.map((deal) => ({ type: "deal" as const, id: Number(deal.id) })),
    ...[...new Set([...hinted.map((deal) => deal.company_id), extraCompanyId ?? null])].filter((id): id is number => id != null)
      .map((id) => ({ type: "company" as const, id: Number(id) })),
  ]);
  const contact = recordRows(await tx.execute(sql`SELECT id, record_class, assigned_to, archived_at, company_name,
    EXISTS (SELECT 1 FROM staff_test_records m WHERE (m.source_kind='contacts' AND m.source_id=contacts.id::text)
      OR (m.source_kind='forms' AND m.source_id=${requestId})) AS marked_test FROM contacts WHERE id=${contactId} FOR UPDATE`))[0];
  if (!contact || contact.archived_at) throw new WorkCommandError("The contact for this request is archived. Restore it before reviewing the request.", 409);
  const deals = await readDeals(sql`FOR UPDATE OF d`);
  if (deals.length !== hinted.length || deals.some((deal, i) => deal.id !== hinted[i].id || deal.company_id !== hinted[i].company_id)) {
    throw new WorkCommandError("This request changed while you were reviewing it. Refresh the list and try again.", 409);
  }
  const request = { id: raw.id, sourceType: raw.source_type, sourceCategory: raw.source_category, contactId, dealId: raw.deal_id == null ? null : Number(raw.deal_id),
    attributionRefs: raw.attribution_refs, assignedTo: raw.assigned_to, slaDueAt: raw.sla_due_at ? new Date(raw.sla_due_at) : null,
    sourceReceivedAt: new Date(raw.source_received_at), lifecycleState: raw.lifecycle_state, terminalReason: raw.terminal_reason } as InboundRequest;
  return { request, contact, deals };
}

async function linkChosenCompany(tx: RecordsTx, actor: WorkActor, choice: NewRequestCompanyChoice, contactId: number, deals: LockedDeal[]): Promise<number | null> {
  if (choice.mode === "none") return null;
  let companyId: number;
  if (choice.mode === "create") {
    const [created] = recordRows(await tx.execute(sql`INSERT INTO companies(legal_name,created_by_user_id,steward_user_id)
      VALUES(${choice.legalName},${actor.id},${actor.id}) RETURNING id, legal_name`));
    companyId = Number(created.id);
    await auditChange({ userId: actor.id, actorType: "user", action: "company_created", entityType: "company", entityId: companyId, after: created }, tx);
  } else {
    companyId = choice.companyId;
    const [company] = recordRows(await tx.execute(sql`SELECT record_class FROM companies WHERE id=${companyId} FOR UPDATE`));
    if (!company) throw new WorkCommandError("The chosen company no longer exists. Choose another company.", 409);
    if (isTestClass(company.record_class)) throw new WorkCommandError("The chosen company is marked as a test record. Choose another company.", 409);
    await assertActiveMaster(tx, "company", companyId);
  }
  if (deals.some((deal) => deal.company_id != null && Number(deal.company_id) !== companyId)) {
    throw new WorkCommandError("This request's deal is already linked to a different company. Change that link on the deal first.", 409);
  }
  const [prior] = recordRows(await tx.execute(sql`SELECT id FROM contact_companies WHERE contact_id=${contactId} AND company_id=${companyId} LIMIT 1`));
  if (!prior) {
    const [link] = recordRows(await tx.execute(sql`INSERT INTO contact_companies(contact_id,company_id,role,is_primary)
      VALUES(${contactId},${companyId},'Owner',NOT EXISTS (SELECT 1 FROM contact_companies WHERE contact_id=${contactId} AND is_primary)) RETURNING *`));
    await auditChange({ userId: actor.id, actorType: "user", action: "contact_company_linked", entityType: "contact_company", entityId: Number(link.id), after: link }, tx);
  }
  for (const deal of deals) {
    if (deal.company_id != null || isTestClass(deal.record_class)) continue;
    await tx.execute(sql`UPDATE deals SET company_id=${companyId}, updated_at=now() WHERE id=${deal.id}`);
    await auditChange({ userId: actor.id, actorType: "user", action: "deal_updated", entityType: "deal", entityId: Number(deal.id),
      before: { companyId: null }, after: { companyId } }, tx);
  }
  return companyId;
}

export function approveNewRequest(actor: WorkActor, requestId: string, input: {
  ownerEmail: string; metaSharing?: true; idempotencyKey: string; expectedVersion?: number | null; company?: NewRequestCompanyChoice;
}): Promise<NewRequestDecision> {
  const { idempotencyKey, ...choice } = input;
  return recordsCommand(actor, idempotencyKey, "new_request_approve", { requestId, ...choice }, async (tx,principal) => {
    const owner = await resolveWorkAssignee(input.ownerEmail, tx);
    const company = input.company ?? { mode: "none" as const };
    const { request, contact, deals } = await lockRequest(tx, requestId, input.expectedVersion, company.mode === "existing" ? company.companyId : undefined);
    if (request.lifecycleState === "cancelled" && !request.terminalReason?.startsWith(REVIEW_REJECTED_PREFIX)) {
      throw new WorkCommandError("This request was cancelled and cannot be approved.", 409);
    }
    if (isTestClass(contact.record_class) || contact.marked_test || deals.some((deal) => isTestClass(deal.record_class))) {
      throw new WorkCommandError("This request is marked as a test, so it cannot be approved. Change its record type in Data quality first.", 409);
    }
    const pending = deals.filter((deal) => deal.record_class === "unknown");
    if (contact.record_class === "production" && !pending.length && request.lifecycleState !== "cancelled") {
      throw new WorkCommandError("This request was already approved. Refresh the list.", 409);
    }
    const contactId = Number(contact.id);
    const chosenCompany = await linkChosenCompany(tx, actor, company, contactId, deals);
    const companyIds = [...new Set([chosenCompany, ...pending.map((deal) => deal.company_id)])].filter((id): id is number => id != null).map(Number);
    for (const id of companyIds) {
      const [row] = recordRows(await tx.execute(sql`SELECT record_class FROM companies WHERE id=${id}`));
      if (row?.record_class === "unknown") {
        await classifyReviewedRequestRecord({ requestId, subjectType: "company", subjectId: id, actorId: actor.id, commandId: idempotencyKey, transaction: tx });
      } else if (row?.record_class !== "production") {
        throw new WorkCommandError("The deal is linked to a company marked as a test record. Correct the company first.", 409);
      }
    }
    if (contact.record_class === "unknown") {
      await classifyReviewedRequestRecord({ requestId, subjectType: "contact", subjectId: contactId, actorId: actor.id, commandId: idempotencyKey, transaction: tx });
    }
    for (const deal of pending) {
      await classifyReviewedRequestRecord({ requestId, subjectType: "deal", subjectId: Number(deal.id), actorId: actor.id, commandId: idempotencyKey, transaction: tx });
    }

    const ownerEmail = owner.email!;
    if (contact.assigned_to !== ownerEmail) {
      await tx.execute(sql`UPDATE contacts SET assigned_to=${ownerEmail}, updated_at=now() WHERE id=${contactId}`);
      await auditChange({ userId: actor.id, actorType: "user", action: "contact_assigned", entityType: "contact", entityId: contactId,
        details: { assignedTo: ownerEmail, previousAssignedTo: contact.assigned_to ?? null, reason: "NEW_REQUEST_APPROVED", requestId } }, tx);
    }
    for (const deal of deals) {
      if (deal.owner === ownerEmail) continue;
      await tx.execute(sql`UPDATE deals SET owner=${ownerEmail}, updated_at=now() WHERE id=${deal.id}`);
      await auditChange({ userId: actor.id, actorType: "user", action: "deal_owner_assigned", entityType: "deal", entityId: Number(deal.id),
        details: { owner: ownerEmail, previousOwner: deal.owner ?? null, reason: "NEW_REQUEST_APPROVED", requestId } }, tx);
    }
    const dealId = deals.length ? Number((deals.find((deal) => Number(deal.id) === request.dealId) ?? deals[0]).id) : null;
    const done = await completeReviewedApproval(tx, { request, contactId, dealId, ownerEmail, actorId: actor.id });
    if (input.metaSharing) {
      if (principal.role !== "admin" || !automated()) throw new WorkCommandError("Meta permission requires an administrator.",409);
      const [source] = recordRows(await tx.execute(sql`${sql.raw(eligibleMetaSource)}${requestId}::uuid FOR SHARE OF r,c,d`));
      if (!verifiedMetaSource(source)) throw new WorkCommandError("This lead is ineligible for Meta. Review contact preferences or approve without sharing.",409);
      const [grant] = recordRows(await tx.execute(sql`INSERT INTO audit_logs
        (entity_type,entity_id,entity_key,action,user_id,actor_type,actor_id,details,created_at)
        SELECT 'meta_crm_authorization',r.deal_id,r.id::text,'grant',${actor.id},'user',${actor.id},
          jsonb_build_object('contact',r.contact_id,'claim',r.idempotency_key),clock_timestamp() AT TIME ZONE 'UTC'
        FROM inbound_requests r JOIN deals d ON d.id=r.deal_id AND d.inbound_request_id=r.id AND d.contact_id=r.contact_id
        WHERE r.id=${requestId}::uuid AND r.contact_id=${contactId} AND r.deal_id=${dealId}
          AND r.caller_scope='provider:liberty-meta' AND d.pipeline='sales' RETURNING id`));
      if (!grant) throw new WorkCommandError("Check the linked Meta request and deal before sharing.",409);
    }
    // The short reference stays readable when the audit log redacts a request ID whose digits resemble a phone number.
    await auditChange({ userId: actor.id, actorType: "user", action: "new_request_approved", entityType: "inbound_request", entityKey: requestId,
      before: { contactClass: contact.record_class, dealClasses: deals.map((deal) => deal.record_class), lifecycleState: request.lifecycleState },
      after: { ref: inboundShortRef(requestId), contactId, dealIds: deals.map((deal) => Number(deal.id)), companyId: chosenCompany, owner: ownerEmail, lifecycleState: done.lifecycleState } }, tx);
    return { requestId, decision: "approved", contactId, dealIds: deals.map((deal) => Number(deal.id)), companyId: chosenCompany,
      owner: ownerEmail, taskId: done.taskId, version: done.revision };
  }, true);
}

type RejectInput = { reason: NewRequestRejectReason; idempotencyKey: string; expectedVersion?: number | null };

export function rejectNewRequest(actor: WorkActor, requestId: string, input: RejectInput): Promise<NewRequestDecision> {
  const { idempotencyKey, ...choice } = input;
  return recordsCommand(actor, idempotencyKey, "new_request_reject", { requestId, ...choice }, (tx) => rejectInTransaction(tx, actor, requestId, input), true);
}

/**
 * A person confirms that a request is a staff test. A lead still waiting for review is closed through the same decision as
 * the lane; any other request only leaves the everyday queues. Its history, contact and work stay as they are.
 */
export function markRequestStaffTest(actor: WorkActor, requestId: string, idempotencyKey: string): Promise<{ requestId: string; closed: boolean }> {
  return recordsCommand(actor, idempotencyKey, "request_mark_staff_test", { requestId }, async (tx) => {
    if (recordRows(await tx.execute(laneRows({ ids: [requestId] }))).length) {
      await rejectInTransaction(tx, actor, requestId, { reason: "test", idempotencyKey });
      return { requestId, closed: true };
    }
    const [request] = recordRows(await tx.execute(sql`SELECT id FROM inbound_requests r WHERE r.id=${requestId}::uuid AND ${outsideRequestTrash(sql`r.id`)} FOR UPDATE`));
    if (!request) throw new WorkCommandError("This request is no longer available. Refresh the list.", 404);
    const added = recordRows(await tx.execute(sql`INSERT INTO staff_test_records(source_kind,source_id,reason,marked_by)
      VALUES('forms',${requestId},'reviewer_marked_staff_test',${actor.id}) ON CONFLICT DO NOTHING RETURNING source_id`));
    if (added.length) await auditChange({ userId: actor.id, actorType: "user", action: "request_marked_staff_test", entityType: "inbound_request", entityKey: requestId,
      before: { staffTest: false }, after: { ref: inboundShortRef(requestId), staffTest: true } }, tx);
    return { requestId, closed: false };
  }, true);
}

async function rejectInTransaction(tx: RecordsTx, actor: WorkActor, requestId: string, input: RejectInput): Promise<NewRequestDecision> {
  const { idempotencyKey } = input;
  const { request, contact, deals } = await lockRequest(tx, requestId, input.expectedVersion);
  if (request.lifecycleState === "cancelled") throw new WorkCommandError("This request was already closed. Refresh the list.", 409);
  if (contact.record_class === "production" && !deals.some((deal) => deal.record_class === "unknown")) {
    throw new WorkCommandError("This request was already approved, so it can no longer be rejected here.", 409);
  }
  const contactId = Number(contact.id);
  if (input.reason === "test") {
    const command = (subjectType: "contact" | "deal", subjectId: number) => applyClassification({ subjectType, subjectId, targetClass: "test",
      eventNamespace: "inbound-request-review", eventKey: `${idempotencyKey}:${subjectType}:${subjectId}`,
      evidenceFields: { review_source: "inbound_request_review", classification_reason: "reviewer_marked_staff_test", evidence_reference: requestId, command_id: idempotencyKey },
      actorId: actor.id, transaction: tx });
    // The person may also be a real lead elsewhere, so the contact follows only when this request is all we have of them.
    const [other] = recordRows(await tx.execute(sql`SELECT 1 FROM inbound_requests o WHERE o.contact_id=${contactId} AND o.id<>${requestId}::uuid
      UNION ALL SELECT 1 FROM deals o WHERE o.contact_id=${contactId} AND o.inbound_request_id IS DISTINCT FROM ${requestId}::uuid LIMIT 1`));
    if (contact.record_class === "unknown" && !other) await command("contact", contactId);
    for (const deal of deals) if (deal.record_class === "unknown") await command("deal", Number(deal.id));
    await tx.execute(sql`INSERT INTO staff_test_records(source_kind,source_id,reason,marked_by) VALUES('forms',${requestId},'reviewer_marked_staff_test',${actor.id}) ON CONFLICT DO NOTHING`);
  }
  const { revision } = await closeReviewedRejection(tx, { request, reason: input.reason, actorId: actor.id });
  await auditChange({ userId: actor.id, actorType: "user", action: "new_request_rejected", entityType: "inbound_request", entityKey: requestId,
    before: { lifecycleState: request.lifecycleState }, after: { ref: inboundShortRef(requestId), lifecycleState: "cancelled", reason: input.reason } }, tx);
  return { requestId, decision: "rejected", contactId, dealIds: deals.map((deal) => Number(deal.id)), companyId: null, owner: null, taskId: null, version: revision };
}
