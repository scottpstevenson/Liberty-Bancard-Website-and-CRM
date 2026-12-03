/**
 * Review ownership for submitted applications.
 *
 * Every application review needs a named owner and a business-time deadline on the record staff actually work from
 * (the inbound request and its review task), not only on a notification. This module:
 *   - stamps an inbound request with its owner and deadline, only while it has no owner (an existing owner is a decision),
 *   - repairs open applications that were received before the fallback owner existed.
 * It never touches completed reviews, never changes another person's assignment, and sends nothing to anyone.
 */
import { pool } from "../db";
import { auditChange } from "./audit-change";
import { commandWorkItems, WorkCommandError } from "./work-item-command";
import { reconcileReviewAssignments, resolveReviewAssignment, reviewBusinessDayDeadline, REVIEW_FALLBACK_BUSINESS_DAYS, type ReviewAssignment } from "./inbound-review-policy";

export interface OwnerStampInput { ownerEmail: string; dueAt: Date | string | null }

/** Guarded: only a request with no owner is stamped. Returns true when this call set the owner. */
export async function stampInboundReviewOwner(requestId: string, input: OwnerStampInput, via: string, actorUserId?: string | null): Promise<boolean> {
  const due = input.dueAt ? new Date(input.dueAt) : null;
  const { rows } = await pool.query(
    `UPDATE inbound_requests SET assigned_to=$2, assignment_status='assigned', sla_due_at=COALESCE(sla_due_at,$3::timestamptz), updated_at=now()
     WHERE id=$1 AND assigned_to IS NULL AND assignment_status IN ('pending','unassigned_policy_missing')
     RETURNING id`, [requestId, input.ownerEmail.toLowerCase(), due ? due.toISOString() : null]);
  if (!rows.length) return false;
  await auditChange({ actorType: actorUserId ? "user" : "system", userId: actorUserId ?? null, action: "inbound_review_owner_stamped",
    entityType: "inbound_request", entityKey: requestId, details: { via, owner: input.ownerEmail.toLowerCase(), dueAt: due?.toISOString() ?? null } });
  return true;
}

/** Stamps from a resolved assignment (configured policy or fallback). A not_configured assignment stamps nothing. */
export async function stampFromAssignment(requestId: string, assignment: ReviewAssignment): Promise<boolean> {
  if (assignment.policy === "not_configured" || !assignment.ownerUserId) return false;
  const { rows } = await pool.query(`SELECT email FROM users WHERE id=$1`, [assignment.ownerUserId]);
  if (!rows[0]?.email) return false;
  return stampInboundReviewOwner(requestId, { ownerEmail: rows[0].email, dueAt: assignment.dueAt }, `review_assignment:${assignment.policy}`);
}

export interface ReviewOwnershipRepair {
  dryRun: boolean;
  examined: number;
  requestsStamped: number;
  tasksAssigned: number;
  tasksDueDateSet: number;
  skippedHasOwner: number;
  skippedNoReviewer: number;
  skippedTaskConflict: number;
  notificationReconcile: { assigned: number; preserved: number; stillUnassigned: number } | null;
  stampedRequestIds: string[];
  updatedTaskIds: number[];
}

/**
 * Repairs open (pending_review / needs_info) partner applications. Declined, accepted, withdrawn and superseded
 * applications are completed reviews and are never touched. Deadlines come from each application's own receipt time.
 */
export async function repairApplicationReviewOwnership(actorUserId: string | null, opts: { dryRun?: boolean; skipNotificationReconcile?: boolean } = {}): Promise<ReviewOwnershipRepair> {
  const dryRun = opts.dryRun === true;
  const out: ReviewOwnershipRepair = { dryRun, examined: 0, requestsStamped: 0, tasksAssigned: 0, tasksDueDateSet: 0, skippedHasOwner: 0, skippedNoReviewer: 0, skippedTaskConflict: 0, notificationReconcile: null, stampedRequestIds: [], updatedTaskIds: [] };

  const { rows } = await pool.query<{ app_id: string; request_id: string; received_at: Date; assigned_to: string | null; assignment_status: string }>(`
    SELECT a.id::text AS app_id, r.id::text AS request_id, r.source_received_at AS received_at, r.assigned_to, r.assignment_status
    FROM partner_applications a JOIN inbound_requests r ON r.id=a.inbound_request_id
    WHERE a.review_status IN ('pending_review','needs_info') AND r.lifecycle_state <> 'failed'
    ORDER BY a.created_at, a.id LIMIT 200`);

  for (const app of rows) {
    out.examined++;
    const assignment = await resolveReviewAssignment("partner_application_request", new Date(app.received_at));
    const owner = assignment.ownerUserId
      ? (await pool.query(`SELECT email FROM users WHERE id=$1`, [assignment.ownerUserId])).rows[0]?.email as string | undefined
      : undefined;
    if (assignment.policy === "not_configured" || !owner) { out.skippedNoReviewer++; continue; }

    // The review task(s) for this application. due_date is a UTC wall-clock timestamp, so it is read back as an instant.
    const { rows: allTasks } = await pool.query<{ id: number; authority_fence: number; assigned_to: string | null; due_date: Date | null; due_at: Date | null }>(`
      SELECT DISTINCT t.id, t.authority_fence, t.assigned_to, t.due_date, (t.due_date AT TIME ZONE 'UTC') AS due_at FROM tasks t
      WHERE t.deleted_at IS NULL AND t.authority_state IN ('open','in_progress')
        AND (t.id IN (SELECT o.task_id FROM intake_operations o WHERE o.source_kind='applications' AND o.source_id=$1 AND o.task_id IS NOT NULL)
          OR t.id IN (SELECT w.task_id FROM inbound_request_work_links w WHERE w.request_id=$2::uuid AND w.task_id IS NOT NULL))
      ORDER BY t.id`, [app.app_id, app.request_id]);
    // An existing review task deadline (including one a person chose) is the deadline of record: the request carries the same
    // one so the Intake row and the task never disagree. Only a review with no deadline anywhere gets the policy deadline.
    const taskDeadline = allTasks.find((t) => t.due_at)?.due_at ?? null;

    // 1. The inbound request: owner and deadline, only when it has none.
    if (app.assigned_to) out.skippedHasOwner++;
    else {
      out.requestsStamped++; out.stampedRequestIds.push(app.request_id);
      if (!dryRun) await stampInboundReviewOwner(app.request_id, { ownerEmail: owner, dueAt: taskDeadline ?? assignment.dueAt }, "repair_open_application", actorUserId);
    }

    // 2. Fill a missing assignee or due date on the review task(s); never replace either.
    const tasks = allTasks.filter((t) => !t.assigned_to || !t.due_date);
    for (const task of tasks) {
      const updates: Record<string, unknown> = {};
      if (!task.assigned_to) updates.assignedTo = owner;
      if (!task.due_date) updates.dueDate = taskDeadline ?? (assignment.dueAt ? new Date(assignment.dueAt) : reviewBusinessDayDeadline(new Date(app.received_at), REVIEW_FALLBACK_BUSINESS_DAYS));
      if (!Object.keys(updates).length) continue;
      if (dryRun) { if (updates.assignedTo) out.tasksAssigned++; if (updates.dueDate) out.tasksDueDateSet++; out.updatedTaskIds.push(task.id); continue; }
      try {
        const result = await commandWorkItems({
          kind: "task", items: [{ id: task.id, expectedFence: task.authority_fence }],
          commandId: `review-ownership:${task.id}:${task.authority_fence}`, producer: "review_ownership_repair",
          recordClass: "all", updates,
        });
        if (result.changed > 0) { if (updates.assignedTo) out.tasksAssigned++; if (updates.dueDate) out.tasksDueDateSet++; out.updatedTaskIds.push(task.id); }
      } catch (err) {
        if (err instanceof WorkCommandError) { out.skippedTaskConflict++; continue; }
        throw err;
      }
    }
  }

  if (!dryRun) {
    // Same supported routine that keeps the review notification's owner and due time in step. The automatic pass skips it:
    // it also writes notifications for legacy partner rows, which only an administrator should trigger.
    if (!opts.skipNotificationReconcile) {
      const n = await reconcileReviewAssignments(actorUserId ?? "system");
      out.notificationReconcile = { assigned: n.assigned + n.reassigned, preserved: n.preserved, stillUnassigned: n.stillUnassigned };
    }
    const changed = out.requestsStamped + out.tasksAssigned + out.tasksDueDateSet;
    // An administrator's run is always recorded; the automatic pass records only a pass that changed something.
    if (actorUserId !== null || changed > 0) {
      await auditChange({ actorType: actorUserId ? "user" : "system", userId: actorUserId, action: "application_review_ownership_repaired", entityType: "system",
        details: { examined: out.examined, requestsStamped: out.requestsStamped, tasksAssigned: out.tasksAssigned, tasksDueDateSet: out.tasksDueDateSet, automatic: actorUserId === null } });
    }
  }
  return out;
}

const OWNERSHIP_CONVERGE_INTERVAL_MS = 10 * 60_000;
let lastOwnershipConvergeAt = 0;

/**
 * Called from the recovery heartbeat. Every open application review gets its owner, deadline and review task assignee
 * without anyone calling a repair route, so a row received while the fallback owner could not be resolved (or before it
 * existed) does not stay "Waiting for owner / No deadline". Bounded, idempotent, never touches a decided review, never
 * replaces an existing owner, sends nothing, and never throws into the heartbeat.
 */
export async function tickReviewOwnershipConvergence(): Promise<ReviewOwnershipRepair | { skipped: true } | { error: string }> {
  if (Date.now() - lastOwnershipConvergeAt < OWNERSHIP_CONVERGE_INTERVAL_MS) return { skipped: true };
  lastOwnershipConvergeAt = Date.now();
  try { return await repairApplicationReviewOwnership(null, { skipNotificationReconcile: true }); }
  catch (err) { return { error: err instanceof Error ? err.name : "NonError" }; }
}
