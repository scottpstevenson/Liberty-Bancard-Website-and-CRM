import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { callLogs, notes, users } from "@shared/schema";
import { otherContact } from "@shared/call-outcomes";
import type { LatestEvent } from "@shared/latest-event";
import { db } from "../db";
import { getContactCommunicationEvents } from "./communication-events";

const LIMIT = 8;
const kindOf: Record<string, LatestEvent["kind"]> = { sms: "text", email: "email" };
const clip = (text: string | null | undefined) => text?.replace(/\s+/g, " ").trim().slice(0, 400) || null;

/** The caller has already checked that this account may open the contact. */
export async function readLatestContactEvents(contactId: number, actor: { id: string; email?: string | null }): Promise<LatestEvent[]> {
  const [noteRows, callRows, messages] = await Promise.all([
    db.select({ id: notes.id, content: notes.content, authorId: notes.authorId, first: users.firstName, last: users.lastName, at: notes.createdAt })
      .from(notes).leftJoin(users, eq(users.id, notes.authorId))
      .where(and(eq(notes.entityType, "contact"), eq(notes.entityId, contactId), isNull(notes.deletedAt))).orderBy(desc(notes.createdAt)).limit(LIMIT),
    // Calls saved before the caller was recorded have no name.
    db.select({ id: callLogs.id, direction: callLogs.direction, outcome: callLogs.outcome, summary: callLogs.summary, userId: users.id, first: users.firstName, last: users.lastName, at: callLogs.createdAt })
      .from(callLogs).leftJoin(users, sql`${users.id} = ${callLogs.metadata}->>'loggedBy'`)
      .where(and(eq(callLogs.contactId, contactId), or(isNull(callLogs.outcome), sql`${callLogs.outcome} <> 'SMS Draft'`))).orderBy(desc(callLogs.createdAt)).limit(LIMIT),
    getContactCommunicationEvents(contactId, LIMIT * 2, actor.id),
  ]);
  const person = (id: string | null, first: string | null, last: string | null) => id === actor.id ? "you" : [first, last].filter(Boolean).join(" ").trim() || null;
  const events: Array<Omit<LatestEvent, "at"> & { at: Date | null }> = [
    ...noteRows.map(row => ({ id: `note-${row.id}`, kind: "note" as const, who: person(row.authorId, row.first, row.last), text: clip(row.content), at: row.at })),
    ...callRows.map(row => ({ id: `call-${row.id}`, kind: otherContact(row.outcome)?.kind ?? "call" as const, who: row.direction === "inbound" ? "them" : person(row.userId, row.first, row.last),
      text: clip(row.summary), outcome: otherContact(row.outcome) ? null : row.outcome, at: row.at })),
    // Calls come from the call log above; anything else in the message record that is a real message is shown.
    ...messages.filter(row => row.channel !== "call" && ["sent", "received", "delivered", "opened", "replied"].includes(row.status)).map(row => ({ id: `message-${row.id}`, kind: kindOf[row.channel] ?? "message" as const,
      who: row.direction === "inbound" ? "them" : null, text: clip(row.channel === "email" ? row.subject || row.body : row.body || row.subject), at: row.createdAt })),
  ];
  return events.filter(row => row.at).sort((a, b) => b.at!.getTime() - a.at!.getTime()).slice(0, LIMIT).map(row => ({ ...row, at: row.at!.toISOString() }));
}
