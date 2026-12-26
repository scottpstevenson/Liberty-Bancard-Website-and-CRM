import { sql, type SQL } from "drizzle-orm";
import { STAFF_TEST_LABEL_PATTERN } from "@shared/staff-test-label";
import { db } from "../db";

/**
 * Operator-facing populations for website submissions. Each number answers ONE question and fails on its own to null
 * ("unavailable"), so a slow section can never read as zero or as an all-clear.
 *
 *  - received            website requests that arrived in the window (production + unknown records)
 *  - needsReview         requests still waiting for an owner or a review decision (all time, not windowed)
 *  - statementAttention  statement uploads whose automatic processing did not start or finish (all time)
 *  - tasksDueToday /
 *    tasksOverdue        OPEN request-linked work, split by Eastern-time day boundaries (never one merged number)
 *
 * Exclusions are counted: archived contacts and requests with retained staff-test evidence. An unknown contact
 * classification alone remains in the operational population.
 */
export interface InboundRequestSummary {
  asOf: string;
  windowDays: number;
  timezone: "America/New_York";
  received: number | null;
  needsReview: number | null;
  statementAttention: number | null;
  tasksDueToday: number | null;
  tasksOverdue: number | null;
  excluded: { nonProduction: number | null; archived: number | null };
}

/** Only exact retained markers and stored labels in the submitted business name, never comments or mailbox heuristics. */
export function inboundStaffTestEvidence(id: SQL, contactId: SQL, attributionRefs: SQL) {
  return sql<boolean>`(
    coalesce((${attributionRefs}->>'businessName') ~* ${STAFF_TEST_LABEL_PATTERN}, false)
    OR EXISTS (SELECT 1 FROM staff_test_records m WHERE (m.source_kind='forms' AND m.source_id=${id}::text)
      OR (m.source_kind='contacts' AND m.source_id=${contactId}::text))
    OR EXISTS (SELECT 1 FROM contacts known WHERE known.id=${contactId} AND known.record_class IN ('test','demo','synthetic'))
    OR EXISTS (SELECT 1 FROM inbound_request_work_links w JOIN tasks work ON work.id=w.task_id
      WHERE w.request_id=${id} AND work.source='staff_test')
  )`;
}

export function outsideRequestTrash(id: SQL) {
  return sql<boolean>`NOT EXISTS (SELECT 1 FROM crm_intake_accountability removed
    WHERE removed.source_kind='forms' AND removed.source_id=${id}::text AND removed.trashed_at IS NOT NULL)`;
}
const VISIBLE_REQUEST = outsideRequestTrash(sql`r.id`);
const NON_PRODUCTION = inboundStaffTestEvidence(sql`r.id`, sql`r.contact_id`, sql`r.attribution_refs`);
const INCLUDED = sql`NOT ${NON_PRODUCTION} AND (c.id IS NULL OR c.archived_at IS NULL)`;

/** Intake populations. The summary counts them and the Intake list filters to them with this one definition. */
export const INBOUND_INTAKE_COHORTS = ["received", "needs_review", "statement_attention", "new_leads"] as const;
export type InboundIntakeCohort = typeof INBOUND_INTAKE_COHORTS[number];
export const INBOUND_TASK_COHORTS = ["due_today", "overdue"] as const;
export type InboundTaskCohort = typeof INBOUND_TASK_COHORTS[number];
export const clampSummaryWindowDays = (windowDays: unknown) => Math.min(Math.max(Math.trunc(Number(windowDays)) || 7, 1), 90);

/** Request ids in one intake population (aliases: r = inbound_requests, c = contacts, e = statement_review effect). */
export function inboundIntakeCohortIds(cohort: InboundIntakeCohort, windowDays = 7) {
  const days = clampSummaryWindowDays(windowDays);
  switch (cohort) {
    case "received":
      return sql`SELECT DISTINCT r.id FROM inbound_requests r LEFT JOIN contacts c ON c.id = r.contact_id
        WHERE r.source_category = 'website_form' AND r.created_at >= now() - make_interval(days => ${days}) AND ${VISIBLE_REQUEST} AND ${INCLUDED}`;
    case "needs_review":
      return sql`SELECT DISTINCT r.id FROM inbound_requests r LEFT JOIN contacts c ON c.id = r.contact_id
        WHERE r.source_category = 'website_form' AND ${VISIBLE_REQUEST} AND ${INCLUDED}
          AND r.lifecycle_state NOT IN ('failed', 'cancelled', 'completed')
          AND (r.lifecycle_state = 'review_required' OR r.assignment_status IN ('review_required', 'unassigned_policy_missing'))`;
    // New business: every sales request a person sent us, from the website or through a partner. Support, orders and
    // account mail are not leads, and neither is a contact we imported or found ourselves.
    case "new_leads":
      return sql`SELECT DISTINCT r.id FROM inbound_requests r LEFT JOIN contacts c ON c.id = r.contact_id
        WHERE r.source_category IN ('website_form', 'partner_referral') AND r.source_class = 'sales_request'
          AND r.created_at >= now() - make_interval(days => ${days}) AND ${VISIBLE_REQUEST} AND ${INCLUDED}`;
    case "statement_attention":
      return sql`SELECT DISTINCT r.id FROM inbound_requests r
        JOIN inbound_request_effects e ON e.request_id = r.id AND e.effect_key = 'statement_review'
        LEFT JOIN contacts c ON c.id = r.contact_id
        WHERE r.source_type = 'statement_upload' AND ${VISIBLE_REQUEST} AND ${INCLUDED} AND e.state IN ('held', 'failed')
          AND r.lifecycle_state NOT IN ('cancelled')`;
  }
}

/** Task ids of OPEN request-linked work due today (Eastern) or before today. One definition for the count and the Work list. */
export function inboundTaskCohortIds(cohort: InboundTaskCohort) {
  const ET = sql`'America/New_York'`;
  const todayStart = sql`(date_trunc('day', now() AT TIME ZONE ${ET}) AT TIME ZONE ${ET})`;
  const tomorrowStart = sql`((date_trunc('day', now() AT TIME ZONE ${ET}) + interval '1 day') AT TIME ZONE ${ET})`;
  const openTasks = sql`t.deleted_at IS NULL AND t.authority_state = 'open' AND COALESCE(t.status, 'pending') NOT IN ('completed', 'cancelled')`;
  const due = cohort === "due_today"
    ? sql`t.due_date IS NOT NULL AND (t.due_date AT TIME ZONE 'UTC') >= ${todayStart} AND (t.due_date AT TIME ZONE 'UTC') < ${tomorrowStart}`
    : sql`t.due_date IS NOT NULL AND (t.due_date AT TIME ZONE 'UTC') < ${todayStart}`;
  return sql`SELECT DISTINCT t.id
    FROM inbound_request_work_links l
    JOIN inbound_requests r ON r.id = l.request_id AND r.source_category = 'website_form'
    JOIN tasks t ON t.id = l.task_id
    LEFT JOIN contacts c ON c.id = r.contact_id
    WHERE l.work_type = 'task' AND ${INCLUDED} AND ${openTasks} AND ${due}`;
}

/** Task ids of one cohort, for the Work list to select exactly the counted tasks. Throws when the read fails (never an empty list). */
export async function readInboundTaskCohort(cohort: InboundTaskCohort): Promise<{ cohort: InboundTaskCohort; asOf: string; timezone: "America/New_York"; taskIds: number[] }> {
  const result = await db.execute(inboundTaskCohortIds(cohort));
  const taskIds = (result.rows as Array<{ id: number | string }>).map((row) => Number(row.id)).filter((id) => Number.isSafeInteger(id));
  return { cohort, asOf: new Date().toISOString(), timezone: "America/New_York", taskIds: taskIds.sort((a, b) => a - b) };
}

async function count(query: ReturnType<typeof sql>): Promise<number | null> {
  try {
    const result = await db.execute(query);
    const value = (result.rows[0] as { n?: string | number } | undefined)?.n;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  } catch (error) {
    console.error("[InboundSummary] population unavailable:", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

/** One population's size, or null when it could not be read. */
export const countInboundIntakeCohort = (cohort: InboundIntakeCohort, windowDays = 7) =>
  count(sql`SELECT count(*)::int AS n FROM (${inboundIntakeCohortIds(cohort, windowDays)}) cohort`);

export async function getInboundRequestSummary(windowDays = 7): Promise<InboundRequestSummary> {
  const days = clampSummaryWindowDays(windowDays);
  const countOf = (ids: ReturnType<typeof sql>) => count(sql`SELECT count(*)::int AS n FROM (${ids}) cohort`);
  const [received, needsReview, statementAttention, tasksDueToday, tasksOverdue, nonProduction, archived] = await Promise.all([
    countOf(inboundIntakeCohortIds("received", days)),
    countOf(inboundIntakeCohortIds("needs_review", days)),
    countOf(inboundIntakeCohortIds("statement_attention", days)),
    countOf(inboundTaskCohortIds("due_today")),
    countOf(inboundTaskCohortIds("overdue")),
    count(sql`SELECT count(*)::int AS n FROM inbound_requests r
      WHERE ${VISIBLE_REQUEST} AND r.source_category = 'website_form' AND r.created_at >= now() - make_interval(days => ${days}) AND ${NON_PRODUCTION}`),
    count(sql`SELECT count(*)::int AS n FROM inbound_requests r JOIN contacts c ON c.id = r.contact_id
      WHERE ${VISIBLE_REQUEST} AND r.source_category = 'website_form' AND r.created_at >= now() - make_interval(days => ${days})
        AND c.archived_at IS NOT NULL AND NOT ${NON_PRODUCTION}`),
  ]);
  return {
    asOf: new Date().toISOString(),
    windowDays: days,
    timezone: "America/New_York",
    received, needsReview, statementAttention, tasksDueToday, tasksOverdue,
    excluded: { nonProduction, archived },
  };
}
