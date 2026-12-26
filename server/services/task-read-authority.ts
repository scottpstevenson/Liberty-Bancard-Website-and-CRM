import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { tasks } from "@shared/schema";
import { db } from "../db";
import { syntheticQaIdentitySql } from "@shared/synthetic-qa-identity";
import { STAFF_TEST_TASK_SOURCE } from "@shared/staff-test-label";
import { ownerEmailSql } from "./owner-email";

export type TaskReadScope = {
  actor?: { id?: string; role?: string; email?: string | null };
  /** Only work assigned to the actor, not everything they may read. */
  assignedToActor?: boolean;
  intakeReviewTaskId?: number;
  recordClass?: "production" | "test" | "demo" | "all";
  states?: readonly ("open" | "in_progress" | "completed" | "cancelled")[];
  asOf: Date;
  timezone: string;
  dueFrom?: Date; dueBefore?: Date;
  dealId?: number; source?: "sla" | "manual";
  /** Checklist tasks may link only the deal. Mirror validateLinks for its contact. */
  requireDealContactAccess?: boolean;
  /** Retained command receipt authorization only; never exposed by list APIs. */
  includeDeletedForCommand?: boolean;
};

/** Authority state wins; legacy values are only a fallback for unmigrated rows. */
export const taskStateSql = sql`COALESCE(${tasks.authorityState}, CASE
  WHEN lower(${tasks.status}) IN ('completed','complete','done') THEN 'completed'
  WHEN lower(${tasks.status}) IN ('cancelled','canceled') THEN 'cancelled'
  WHEN lower(${tasks.status}) IN ('in progress','in_progress') THEN 'in_progress' ELSE 'open' END)`;

/** Contract v1: nondeleted tasks, all linked objects in selected class and not
 * archived; linked agent ownership is the same person (capitals and surrounding
 * spaces ignored), unlinked tasks require the agent as the task assignee. Counts are successful DB reads, never
 * error fallbacks. asOf freezes date comparisons, not concurrent DB snapshots.
 */
export function taskReadPredicate(scope: TaskReadScope): SQL {
  if (!Number.isFinite(scope.asOf.getTime())) throw new Error("TASK_ASOF_INVALID");
  new Intl.DateTimeFormat("en", { timeZone: scope.timezone }).format(scope.asOf);
  const recordClass = scope.recordClass ?? "production";
  const agent = scope.actor?.role === "agent";
  const owner = scope.actor?.email ?? "";
  // An explicit staff-only exact-task read may follow the durable intake task
  // link before orchestration is ready or has stamped its request receipt.
  const review = scope.intakeReviewTaskId && ["admin", "manager"].includes(scope.actor?.role ?? "")
    ? sql`(${tasks.id}=${scope.intakeReviewTaskId} AND ${tasks.source}=${STAFF_TEST_TASK_SOURCE} AND EXISTS
        (SELECT 1 FROM intake_operations io WHERE io.task_id=${tasks.id}))`
    : sql`false`;
  const contactFilter = (alias: string) => sql`
    ${sql.raw(`${alias}.archived_at`)} IS NULL
    ${recordClass !== "all" ? sql`AND (${sql.raw(`${alias}.record_class`)}=${recordClass} OR ${review})` : sql``}
    ${recordClass === "production" ? sql`AND (NOT ${sql.raw(syntheticQaIdentitySql(alias))} OR ${review})` : sql``}
    ${agent ? sql`AND ${ownerEmailSql(sql.raw(`${alias}.assigned_to`), owner)}` : sql``}`;
  return and(
    scope.includeDeletedForCommand ? undefined : sql`${tasks.deletedAt} IS NULL`,
    // Work created for a labelled staff-test submission keeps its history but never shows in production queues.
    recordClass === "production" ? sql`(COALESCE(${tasks.source}, '') <> ${STAFF_TEST_TASK_SOURCE} OR ${review})` : undefined,
    sql`(${tasks.contactId} IS NULL OR EXISTS(SELECT 1 FROM contacts tc
      WHERE tc.id=${tasks.contactId} AND ${contactFilter("tc")}))`,
    sql`(${tasks.dealId} IS NULL OR EXISTS(SELECT 1 FROM deals td WHERE td.id=${tasks.dealId}
      AND td.archived_at IS NULL
      ${recordClass !== "all" ? sql`AND (td.record_class=${recordClass} OR ${review})` : sql``}
      ${scope.requireDealContactAccess ? sql`
        AND (${tasks.contactId} IS NULL OR ${tasks.contactId}=td.contact_id)
        AND (td.contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts tdc
          WHERE tdc.id=td.contact_id AND ${contactFilter("tdc")}))` : sql``}
      ${agent ? sql`AND ${ownerEmailSql(sql`td.owner`, owner)}` : sql``}))`,
    sql`(${tasks.ticketId} IS NULL OR EXISTS(SELECT 1 FROM tickets tt JOIN contacts ttc ON ttc.id=tt.contact_id
      WHERE tt.id=${tasks.ticketId} AND ${contactFilter("ttc")}))`,
    agent ? sql`(${tasks.contactId} IS NOT NULL OR ${tasks.dealId} IS NOT NULL OR ${tasks.ticketId} IS NOT NULL
      OR ${ownerEmailSql(sql`COALESCE(${tasks.canonicalAssignee},${tasks.assignedTo})`, owner)})` : undefined,
    scope.assignedToActor ? sql`(${ownerEmailSql(sql`COALESCE(${tasks.canonicalAssignee},${tasks.assignedTo})`, owner)}
      OR COALESCE(${tasks.canonicalAssignee},${tasks.assignedTo})=${scope.actor?.id ?? null})` : undefined,
    scope.states ? (scope.states.length
      ? sql`${taskStateSql} IN (${sql.join(scope.states.map(state => sql`${state}`), sql`,`)})`
      : sql`FALSE`) : undefined,
    scope.dueFrom ? sql`${tasks.dueDate} >= ${scope.dueFrom}` : undefined,
    scope.dueBefore ? sql`${tasks.dueDate} < ${scope.dueBefore}` : undefined,
    scope.dealId ? eq(tasks.dealId, scope.dealId) : undefined,
    scope.source === "sla" ? eq(tasks.source, "sla") : scope.source === "manual" ? sql`${tasks.source} IS NULL` : undefined,
  )!;
}

/** The one task a contact header offers as its next action. Section-independent: it is read on every contact projection so the
 *  header says the same thing on Overview, Lifecycle, Conversations and Tasks. Open or in-progress work only, soonest due first
 *  (undated last), then lowest id; authorized with the same predicate as the Tasks section. A failed read is `unavailable`,
 *  never "no task". Carries no description, notes or other task payload. */
export type ContactNextTaskFacts =
  | { state: "known"; task: { id: number; title: string } | null }
  | { state: "unavailable" };
export async function readContactNextTask(scope: Pick<TaskReadScope, "actor" | "asOf" | "timezone">, contactId: number): Promise<ContactNextTaskFacts> {
  try {
    const [row] = await db.select({ id: tasks.id, title: tasks.title }).from(tasks)
      .where(and(eq(tasks.contactId, contactId), taskReadPredicate({ ...scope, states: ["open", "in_progress"] })))
      .orderBy(sql`${tasks.dueDate} ASC NULLS LAST`, asc(tasks.id)).limit(1);
    return { state: "known", task: row ? { id: row.id, title: row.title } : null };
  } catch (error) {
    console.error("[contact-header] next task read failed:", (error as Error)?.message ?? error);
    return { state: "unavailable" };
  }
}

export async function readTaskMetrics(scope: TaskReadScope) {
  const result = await db.execute(sql`SELECT COUNT(*)::int AS total,
    COUNT(*) FILTER(WHERE ${taskStateSql}='open')::int AS pending,
    COUNT(*) FILTER(WHERE ${taskStateSql}='in_progress')::int AS in_progress,
    COUNT(*) FILTER(WHERE ${taskStateSql}='completed')::int AS completed,
    COUNT(*) FILTER(WHERE ${taskStateSql}='cancelled')::int AS cancelled,
    COUNT(*) FILTER(WHERE ${taskStateSql} IN ('open','in_progress') AND ${tasks.dueDate}<${scope.asOf})::int AS overdue
    FROM ${tasks} WHERE ${taskReadPredicate(scope)}`);
  return { rows: result.rows as Array<{ total: number; pending: number; in_progress: number; completed: number; cancelled: number; overdue: number }>, meta: { contractVersion: 1, population: "scoped_non_deleted_tasks",
    recordClass: scope.recordClass ?? "production", actorScope: scope.assignedToActor ? "assigned_to_actor" : scope.actor?.role === "agent" ? "owned_linked_or_owned_unlinked" : "management",
    timezone: scope.timezone, asOf: scope.asOf.toISOString(), exact: true, snapshot: "statement" } };
}

/** Management digest rows/counts share ONE statement snapshot and the same
 * upstream predicate. No scheduler/delivery side effects or fallback zero. */
export async function readTaskDigestFacts(scope: TaskReadScope, completedSince: Date) {
  const result = await db.execute(sql`WITH scoped AS (
    SELECT ${tasks}.*, ${taskStateSql} AS effective_state FROM ${tasks}
    WHERE ${taskReadPredicate(scope)}
  ) SELECT
    COUNT(*) FILTER (WHERE effective_state='completed' AND completed_at>=${completedSince}
      AND completed_at<=${scope.asOf})::int AS completed,
    COUNT(*) FILTER (WHERE effective_state IN ('open','in_progress') AND due_date<${scope.asOf})::int AS overdue,
    (SELECT COALESCE(jsonb_agg(row_to_json(overdue_rows)), '[]'::jsonb) FROM (
      SELECT id,title,assigned_to,due_date FROM scoped WHERE effective_state IN ('open','in_progress')
        AND due_date<${scope.asOf} ORDER BY due_date,id LIMIT 10
    ) overdue_rows) AS overdue_rows
    FROM scoped`);
  const row = result.rows[0] as unknown as { completed: number; overdue: number;
    overdue_rows: Array<{ id: number; title: string; assigned_to: string | null; due_date: string | null }> };
  if (!row) throw new Error("TASK_DIGEST_FACTS_UNAVAILABLE");
  return { ...row, contract: { version: 1, population: "scoped_non_deleted_tasks", actorScope: "management",
    recordClass: scope.recordClass ?? "production", asOf: scope.asOf.toISOString(), timezone: scope.timezone,
    snapshot: "statement", completedSince: completedSince.toISOString() } };
}
/** Narrower than a generic task read. Apply before locking and receipt replay. */
export function underwritingTaskPredicate(dealId: number) {
  return and(eq(tasks.dealId,dealId),eq(tasks.source,"underwriting"),
    sql`${tasks.deletedAt} IS NULL AND crm_work_is_active('task',${tasks.id})
      AND (${tasks.ticketId} IS NULL OR crm_work_is_active('ticket',${tasks.ticketId}))`);
}
