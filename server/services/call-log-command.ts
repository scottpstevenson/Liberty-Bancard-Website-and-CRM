import { eq, sql } from "drizzle-orm";
import { callLogs, contacts, deals, tasks, type CallLog, type InsertCallLog } from "@shared/schema";
import { businessInputToInstant } from "@shared/business-time";
import { db } from "../db";
import { storage } from "../storage";
import { auditChange } from "./audit-change";
import { sameOwnerEmail } from "./owner-email";
import { resolveWorkAssignee, WorkCommandError } from "./work-item-command";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type CallFollowUpTask = { id: number; dueDate: Date | null; assignedTo: string | null };

/** The time a rep picked, or the end of the working day when they picked only a day. Null when it is not a real date and time. */
export function followUpDue(day: string, time?: unknown): Date | null {
  if (time != null && (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return null;
  return businessInputToInstant(`${day}T${time ?? "17:00"}`);
}

/** The contact's owner does the follow-up. Without a current owner it goes to the person who logged the call. */
async function followUpAssignee(tx: Tx, owner: string | null, actorEmail: string) {
  if (owner?.trim()) {
    try { return await resolveWorkAssignee(owner, tx); }
    catch (error) { if (!(error instanceof WorkCommandError)) throw error; }
  }
  return resolveWorkAssignee(actorEmail, tx);
}

/**
 * Save one call. The call, the contact's last contact date and the follow-up task are saved together or not at all, and
 * repeating a save with the same idempotency key returns the first one. The caller has already authorized the contact and deal.
 */
export async function saveCall(input: {
  log: InsertCallLog;
  actor: { id: string; email?: string | null };
  followUp?: { due: Date; description?: string } | null;
}): Promise<{ log: CallLog; followUpTask: CallFollowUpTask | null; replayed: boolean }> {
  const { log, actor, followUp } = input;
  return db.transaction(async tx => {
    if (log.idempotencyKey) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`call-log:${log.idempotencyKey}`}, 0))`);
      const [saved] = await tx.select().from(callLogs).where(eq(callLogs.idempotencyKey, log.idempotencyKey)).limit(1);
      if (saved) {
        if (saved.contactId !== (log.contactId ?? null)) throw new WorkCommandError("This save was already used for another call. Log the call again.", 409);
        const [task] = await tx.select({ id: tasks.id, dueDate: tasks.dueDate, assignedTo: tasks.assignedTo }).from(tasks)
          .where(eq(tasks.commandKey, `call-log:${saved.id}:follow-up`)).limit(1);
        return { log: saved, followUpTask: task ?? null, replayed: true };
      }
    }
    const [saved] = await tx.insert(callLogs).values({ ...log, metadata: { ...(log.metadata as Record<string, unknown> | null ?? {}), loggedBy: actor.id, source: "staff_call_log" } }).returning();
    // The phone's quick log also keeps texts here, and it cannot see whether one was sent.
    if (!saved.contactId || saved.outcome === "SMS Draft") return { log: saved, followUpTask: null, replayed: false };

    const [before] = await tx.select().from(contacts).where(eq(contacts.id, saved.contactId)).for("update");
    const [after] = await tx.update(contacts).set({
      lastContactedAt: new Date(), lastContactChannel: "call", contactAttempts: sql`COALESCE(${contacts.contactAttempts}, 0) + 1`,
    }).where(eq(contacts.id, saved.contactId)).returning();
    const facts = (row: typeof before) => ({ lastContactedAt: row.lastContactedAt, lastContactChannel: row.lastContactChannel, contactAttempts: row.contactAttempts });
    await auditChange({ actorType: "user", userId: actor.id, action: "contact_activity_logged", entityType: "contact", entityId: saved.contactId,
      before: facts(before), after: facts(after) }, tx);
    if (!followUp) return { log: saved, followUpTask: null, replayed: false };

    const assignee = await followUpAssignee(tx, before.assignedTo, actor.email ?? "");
    const [deal] = saved.dealId ? await tx.select({ id: deals.id, owner: deals.owner }).from(deals).where(eq(deals.id, saved.dealId)) : [];
    const name = [before.firstName, before.lastName].filter(Boolean).join(" ").trim();
    const commandKey = `call-log:${saved.id}:follow-up`;
    const task = await storage.createAuthorityTask({
      contactId: saved.contactId,
      // A rep cannot open a task linked to a deal somebody else owns.
      dealId: deal && (assignee.role !== "agent" || sameOwnerEmail(deal.owner, assignee.email)) ? deal.id : undefined,
      title: `Follow up${name ? ` with ${name}` : ""}`,
      description: followUp.description || [saved.outcome && `Last call: ${saved.outcome}`, saved.summary].filter(Boolean).join("\n") || undefined,
      dueDate: followUp.due, assignedTo: assignee.email!, status: "pending", priority: "normal",
    }, { producer: "human", commandKey, issueKey: commandKey, actorId: actor.id }, tx);
    return { log: saved, followUpTask: { id: task.id, dueDate: task.dueDate, assignedTo: task.assignedTo }, replayed: false };
  });
}
