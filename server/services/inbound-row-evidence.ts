/**
 * Recorded facts about an inbound request that live outside its own row: the review task created through the intake
 * ledger, the canonical partner application, and the staff alert. The operator list reads these so an owner or receipt
 * badge never says "waiting" or "none" over evidence that already exists. Read-only; nothing is written or sent.
 */
import { inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { staffAlertProblem, type StaffAlertProblem } from "@shared/staff-alert";
import { intakeOperations, partnerApplications, tasks, teamIntakeAlerts } from "@shared/schema";

export interface InboundRowEvidence {
  work: Map<string, { taskId: number; title: string | null; status: string | null; assignedTo: string | null; dueAt: Date | null }>;
  application: Map<string, { reviewStatus: string }>;
  teamAlert: Map<string, { state: string; dispatchedAt: Date | null; problem: StaffAlertProblem | null }>;
}

export async function readInboundRowEvidence(requestIds: readonly string[]): Promise<InboundRowEvidence> {
  const out: InboundRowEvidence = { work: new Map(), application: new Map(), teamAlert: new Map() };
  if (requestIds.length === 0) return out;
  const ids = [...requestIds];

  const ledger = await db.select({
    requestId: intakeOperations.requestId, taskId: intakeOperations.taskId,
    title: tasks.title, status: tasks.status, assignedTo: tasks.assignedTo, dueAt: tasks.dueDate,
  }).from(intakeOperations).innerJoin(tasks, sql`${tasks.id} = ${intakeOperations.taskId} AND ${tasks.deletedAt} IS NULL`)
    .where(inArray(intakeOperations.requestId, ids));
  for (const row of ledger) {
    if (row.requestId && row.taskId != null && !out.work.has(row.requestId)) {
      out.work.set(row.requestId, { taskId: row.taskId, title: row.title ?? null, status: row.status ?? null, assignedTo: row.assignedTo ?? null, dueAt: row.dueAt ?? null });
    }
  }

  const apps = await db.select({ id: partnerApplications.id, requestId: partnerApplications.inboundRequestId, reviewStatus: partnerApplications.reviewStatus })
    .from(partnerApplications).where(inArray(partnerApplications.inboundRequestId, ids));
  const appByRequest = new Map<string, string>();
  for (const app of apps) {
    if (!app.requestId) continue;
    out.application.set(app.requestId, { reviewStatus: app.reviewStatus });
    appByRequest.set(app.requestId, app.id);
  }

  const keysByRequest = new Map<string, string[]>(ids.map((id) => {
    const keys = [`ghl_booking:${id}`, `inbound:${id}`];
    const appId = appByRequest.get(id);
    if (appId) keys.push(`application:${appId}`);
    return [id, keys];
  }));
  const alerts = await db.select({ eventKey: teamIntakeAlerts.eventKey, state: teamIntakeAlerts.state, dispatchedAt: teamIntakeAlerts.dispatchedAt, createdAt: teamIntakeAlerts.createdAt })
    .from(teamIntakeAlerts).where(inArray(teamIntakeAlerts.eventKey, [...keysByRequest.values()].flat()));
  const alertByKey = new Map(alerts.map((a) => [a.eventKey, a]));
  for (const [requestId, keys] of keysByRequest) {
    const alert = keys.map((k) => alertByKey.get(k)).find(Boolean);
    if (alert) out.teamAlert.set(requestId, { state: alert.state, dispatchedAt: alert.dispatchedAt ?? null, problem: staffAlertProblem(alert) });
  }
  return out;
}
