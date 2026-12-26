import { and, asc, eq, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { contactNba, contacts, deals, tasks, users } from "@shared/schema";
import { crmDayWindow } from "@shared/crm-time-window";
import { businessInputToInstant } from "@shared/business-time";
import { followUpAt } from "@shared/follow-up-at";
import type { HomeQueue, HomeQueueItem, HomeStep } from "@shared/home-queue";
import { APP_TIMEZONE } from "../config";
import { db } from "../db";
import { normalizeOwnerEmail, ownerEmailSql } from "./owner-email";
import { revenuePredicateSql } from "./revenue-read-authority";
import { taskReadPredicate } from "./task-read-authority";

type Actor = { id: string; role?: string; email?: string | null };
const READ_LIMIT = 200;

/** Suggestions about our own work rather than a message or a call. Anything else follows the channel it names. */
const deskWork = new Set(["REVIEW_STATEMENT", "PREPARE_PROPOSAL", "REVIEW_APPLICATION", "FOLLOW_UP_UNDERWRITING", "REVIEW_APPROVAL", "BOARD_MERCHANT", "CHECK_ACTIVATION"]);
const suggestedAction = (type: string, channel: string | null) => deskWork.has(type) ? "open" as const : channel === "email" ? "email" as const : "call" as const;

/** A task says what to do in its title. "Email", "Send" and "Reply" are written; most other work with a person is a call. */
export const actionForTitle = (title: string): "call" | "email" => /^\s*(e-?mail|send|reply|write)\b/i.test(title) ? "email" : "call";

type Raw = { key: string; step: HomeStep; title: string; wants: "call" | "email" | "open"; dueAt: Date | null; contactId: number | null; dealId: number | null; owner: string | null };

/**
 * Everything that is due by the end of tomorrow, most urgent first, one line per person: open tasks, deal follow-ups and
 * suggested actions. A rep sees their own. A manager may also look at the whole team. Reading it changes nothing.
 */
export async function readHomeQueue(actor: Actor, options: { team?: boolean; limit?: number; now?: Date } = {}): Promise<HomeQueue> {
  const now = options.now ?? new Date(), manager = actor.role === "admin" || actor.role === "manager", team = manager && !!options.team;
  const today = crmDayWindow(now, APP_TIMEZONE), tomorrow = crmDayWindow(today.endExclusive, APP_TIMEZONE), until = tomorrow.endExclusive;
  const taskScope = { actor, asOf: now, timezone: APP_TIMEZONE, states: ["open", "in_progress"] as const, dueBefore: until };
  const mineContact = team ? undefined : ownerEmailSql(contacts.assignedTo, actor.email), mineDeal = team ? undefined : ownerEmailSql(deals.owner, actor.email);

  const [taskRows, dealRows, suggestionRows, colleagueRows] = await Promise.all([
    db.select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, contactId: tasks.contactId, dealId: tasks.dealId, fence: tasks.authorityFence, owner: sql<string | null>`coalesce(${tasks.canonicalAssignee}, ${tasks.assignedTo})` })
      .from(tasks).where(taskReadPredicate({ ...taskScope, assignedToActor: !team })).orderBy(asc(tasks.dueDate), asc(tasks.id)).limit(READ_LIMIT),
    db.select({ id: deals.id, name: deals.name, at: deals.nextFollowUp, contactId: deals.contactId, owner: deals.owner }).from(deals)
      .where(and(revenuePredicateSql(actor as any, "deal"), isNull(deals.archivedAt), notInArray(deals.stage, ["Closed Won", "Closed Lost"]), lt(deals.nextFollowUp, until), mineDeal))
      .orderBy(asc(deals.nextFollowUp), asc(deals.id)).limit(READ_LIMIT),
    db.select({ contactId: contactNba.contactId, actionType: contactNba.actionType, channel: contactNba.channel, explanation: contactNba.explanation, dueAt: contactNba.dueAt, owner: contacts.assignedTo })
      .from(contactNba).innerJoin(contacts, eq(contacts.id, contactNba.contactId))
      .where(and(eq(contactNba.status, "OPEN"), sql`${contactNba.actionType} <> 'NO_ACTION' AND ${contacts.doNotContact} IS NOT TRUE`, revenuePredicateSql(actor as any, "contact"), isNull(contacts.archivedAt), or(isNull(contactNba.dueAt), lt(contactNba.dueAt, until)), mineContact))
      .orderBy(sql`${contactNba.dueAt} ASC NULLS LAST`, asc(contactNba.id)).limit(READ_LIMIT),
    actor.role === "agent"
      ? db.select({ owner: sql<string | null>`coalesce(${tasks.canonicalAssignee}, ${tasks.assignedTo})`, count: sql<number>`count(*)::int` }).from(tasks)
        .where(and(taskReadPredicate({ ...taskScope, dueBefore: today.endExclusive }), sql`NOT coalesce(${taskReadPredicate({ ...taskScope, assignedToActor: true })}, false)`)).groupBy(sql`1`)
      : Promise.resolve([]),
  ]);

  const raw: Raw[] = [
    ...taskRows.map((row): Raw => ({ key: `task-${row.id}`, step: { kind: "task", id: row.id, authorityFence: row.fence }, title: row.title || "Untitled task", wants: actionForTitle(row.title ?? ""), dueAt: row.dueDate, contactId: row.contactId, dealId: row.dealId, owner: row.owner })),
    ...dealRows.map((row): Raw => ({ key: `deal-${row.id}`, step: { kind: "follow-up", dealId: row.id, at: row.at!.toISOString() }, title: row.name ? `Follow up on ${row.name}` : "Follow up on the deal", wants: "call", dueAt: row.at, contactId: row.contactId, dealId: row.id, owner: row.owner })),
    ...suggestionRows.map((row): Raw => ({ key: `suggestion-${row.contactId}`, step: { kind: "suggestion", contactId: row.contactId }, title: row.explanation?.trim() || "Suggested next step", wants: suggestedAction(row.actionType, row.channel), dueAt: row.dueAt, contactId: row.contactId, dealId: null, owner: row.owner })),
  ].sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) || a.key.localeCompare(b.key));

  // One line per person: their most urgent step, and how many more are behind it.
  const lines = new Map<string, Raw & { more: number }>();
  for (const row of raw) {
    const person = row.contactId ? `contact-${row.contactId}` : row.key, seen = lines.get(person);
    if (seen) seen.more++; else lines.set(person, { ...row, more: 0 });
  }
  const shown = [...lines.values()].slice(0, options.limit ?? 25);
  const contactIds = shown.flatMap(row => row.contactId ?? []), owners = team ? shown.map(row => row.owner) : colleagueRows.map(row => row.owner);
  const emails = [...new Set(owners.map(normalizeOwnerEmail).filter(Boolean))];
  const [people, openDeals, staff] = await Promise.all([
    contactIds.length ? db.select({ id: contacts.id, first: contacts.firstName, last: contacts.lastName, company: contacts.companyName, phone: contacts.phone, email: contacts.email,
      doNotContact: contacts.doNotContact, dncReason: contacts.dncReason, optOutStatus: contacts.optOutStatus, optOutChannel: contacts.optOutChannel, optedOutEmail: contacts.optedOutEmail, unsubscribeStatus: contacts.unsubscribeStatus,
      emailStatus: contacts.emailStatus, complaintStatus: contacts.complaintStatus, bounceStatus: contacts.bounceStatus, smsStatus: contacts.smsStatus, smsConsentStatus: contacts.smsConsentStatus, suppressionReason: contacts.suppressionReason,
    }).from(contacts).where(and(inArray(contacts.id, contactIds), revenuePredicateSql(actor as any, "contact"))) : [],
    contactIds.length ? db.select({ id: deals.id, name: deals.name, stage: deals.stage, contactId: deals.contactId }).from(deals)
      .where(and(inArray(deals.contactId, contactIds), revenuePredicateSql(actor as any, "deal"), isNull(deals.archivedAt), notInArray(deals.stage, ["Closed Won", "Closed Lost"]))).orderBy(sql`${deals.updatedAt} DESC NULLS LAST`) : [],
    emails.length ? db.select({ email: users.email, first: users.firstName, last: users.lastName }).from(users).where(inArray(sql`lower(btrim(${users.email}))`, emails)) : [],
  ]);
  const nameOf = (email: string | null) => { const person = staff.find(row => normalizeOwnerEmail(row.email) === normalizeOwnerEmail(email)); return [person?.first, person?.last].filter(Boolean).join(" ") || null; };

  const items = shown.map((row): HomeQueueItem => {
    const person = people.find(entry => entry.id === row.contactId), deal = openDeals.find(entry => entry.id === row.dealId) ?? openDeals.find(entry => entry.contactId === row.contactId);
    const due = row.dueAt?.getTime();
    let contact: HomeQueueItem["contact"] = null;
    if (person) { const { first, last, ...rest } = person; contact = { ...rest, name: [first, last].filter(Boolean).join(" ").trim() || person.company || "Name not recorded" }; }
    return {
      key: row.key, step: row.step, title: row.title, dueAt: row.dueAt?.toISOString() ?? null, more: row.more,
      action: !contact || row.wants === "open" ? "open" : row.wants === "email" ? (contact.email ? "email" : "open") : contact.phone ? "call" : "open",
      urgency: due === undefined ? null : due < now.getTime() ? "overdue" : due < today.endExclusive.getTime() ? "today" : "tomorrow",
      contact, deal: deal ? { id: deal.id, name: deal.name, stage: deal.stage } : null, owner: team ? nameOf(row.owner) ?? (row.owner ? "Former colleague" : "No owner") : null,
    };
  });
  return {
    items, total: lines.size, capped: [taskRows, dealRows, suggestionRows].some(rows => rows.length === READ_LIMIT), scope: team ? "team" : "mine",
    colleagues: { total: colleagueRows.reduce((sum, row) => sum + row.count, 0), names: [...new Set(colleagueRows.map(row => row.owner ? nameOf(row.owner) ?? "a former colleague" : "nobody yet"))] },
    asOf: now.toISOString(),
  };
}

/** Later: the suggestion comes back at 9:00 on the next working day. Returns null when there is nothing open to move. */
export async function moveSuggestion(contactId: number, now = new Date()): Promise<Date | null> {
  const dueAt = businessInputToInstant(followUpAt(1, now))!;
  const moved = await db.update(contactNba).set({ dueAt, updatedAt: now }).where(and(eq(contactNba.contactId, contactId), eq(contactNba.status, "OPEN"))).returning({ id: contactNba.id });
  return moved.length ? dueAt : null;
}
