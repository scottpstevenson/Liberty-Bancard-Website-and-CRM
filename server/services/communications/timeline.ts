import { sql, type SQL } from "drizzle-orm";
import { db, pool } from "../../db";
import { revenuePredicateSql } from "../revenue-read-authority";
import { pinActor, pinCompany } from "../company-authority";
import type { WorkActor } from "../work-item-command";
import { communicationVisibilityPredicate } from "./message-visibility";
import { privateHistory } from "./contact-mail-history";
import { TIMELINE_KINDS, TIMELINE_LIMIT, timelineKind, type TimelineFilter, type TimelineItem } from "../../../shared/communication-timeline";

/**
 * Everything said with a contact or a company, newest first: recorded messages, calls and appointments. This reads the
 * records the CRM already keeps and stores nothing. The owner's Gmail is shown only to its owner, on a company too.
 */
type Executor = { execute: (query: SQL) => Promise<{ rows: Record<string, unknown>[] }> };

/** `people` lists the contacts this account may open; `deals` is null for one contact, where every deal of theirs counts. */
async function readRows(tx: Executor, scope: { people: SQL; deals: SQL | null }, actorId: string, filter: TimelineFilter, limit: number): Promise<TimelineItem[]> {
  const onScope = (row: SQL) => scope.deals
    ? sql`((${row}.contact_id IN (SELECT id FROM people) AND (${row}.deal_id IS NULL OR ${row}.deal_id IN (${scope.deals})))
        OR (${row}.contact_id IS NULL AND ${row}.deal_id IN (${scope.deals})))`
    : sql`${row}.contact_id IN (SELECT id FROM people)`;
  const channels = filter.kind === "all" ? null : TIMELINE_KINDS[filter.kind].channels;
  const { rows } = await tx.execute(sql`
    WITH people AS MATERIALIZED (${scope.people}), found AS (
      SELECT e.id::text AS id, 'message' AS source, e.contact_id, e.deal_id, e.direction, e.channel, e.provider, e.subject, e.body, e.status,
        e.intent_classification, e.automation_stopped, e.automation_stop_reason, e.sent_by, e.metadata,
        coalesce(e.metadata->>'sentByUserId', e.metadata->>'loggedByUserId', e.metadata->>'repliedBy') AS actor_id, e.created_at AT TIME ZONE 'UTC' AS at
      FROM communication_events e WHERE ${onScope(sql`e`)} AND ${communicationVisibilityPredicate(sql`e`, actorId)}
      UNION ALL
      SELECT 'call-'||l.id, 'call_log', l.contact_id, l.deal_id, coalesce(l.direction,'outbound'), 'call', 'manual', NULL, coalesce(nullif(btrim(l.summary),''), nullif(btrim(l.ai_summary),'')), 'completed',
        NULL, false, NULL, 'human', jsonb_build_object('callStatus', l.outcome, 'durationSeconds', l.duration), l.metadata->>'loggedBy', l.created_at AT TIME ZONE 'UTC'
      FROM call_logs l WHERE ${onScope(sql`l`)} AND l.outcome IS DISTINCT FROM 'SMS Draft'
      UNION ALL
      SELECT 'voice-'||v.id, 'phone', v.contact_id, NULL::int, 'inbound', CASE WHEN v.call_state='voicemail' THEN 'voicemail' ELSE 'call' END, v.provider, NULL, NULL, 'received',
        NULL, false, NULL, 'human', jsonb_build_object('callStatus', CASE WHEN v.call_state IN ('missed','answered') THEN v.call_state END, 'durationSeconds', v.duration_seconds), NULL, v.occurred_at
      FROM voice_call_events v WHERE v.contact_id IN (SELECT id FROM people)
        AND NOT EXISTS (SELECT 1 FROM communication_events seen WHERE v.provider='ghl' AND seen.contact_id=v.contact_id AND seen.ghl_message_id=v.provider_message_id)
      UNION ALL
      SELECT 'appointment-'||a.appointment_id, 'appointment', p.id, NULL::int, 'both', 'appointment', 'ghl', NULL, NULL, a.status,
        NULL, false, NULL, 'unknown', jsonb_build_object('startTime', a.start_time), NULL, a.last_event_at
      FROM ghl_appointment_state a JOIN LATERAL (SELECT id FROM people WHERE gid=a.ghl_contact_id ORDER BY id LIMIT 1) p ON true
    )
    SELECT found.*, nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') AS contact_name,
      coalesce(nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) AS sender_name
    FROM found LEFT JOIN contacts c ON c.id=found.contact_id LEFT JOIN users u ON u.id=found.actor_id
    WHERE ${channels ? sql`found.channel IN (${sql.join(channels.map(channel => sql`${channel}`), sql`,`)})` : sql`TRUE`}
      AND ${filter.from === "all" ? sql`TRUE` : sql`found.direction=${filter.from === "them" ? "inbound" : "outbound"}`}
    ORDER BY found.at DESC, found.id DESC LIMIT ${limit}`);
  return rows.map(row => ({
    id: row.source === "message" ? Number(row.id) : String(row.id), source: row.source as TimelineItem["source"], contactId: row.contact_id as number | null, contactName: row.contact_name as string | null,
    dealId: row.deal_id as number | null, direction: String(row.direction), channel: String(row.channel), provider: row.provider as string | null,
    subject: row.subject as string | null, body: row.channel === "email" ? plainText(row.body as string | null) : row.body as string | null, status: String(row.status),
    intentClassification: row.intent_classification as string | null, automationStopped: row.automation_stopped === true,
    automationStopReason: row.automation_stop_reason as string | null, sentBy: String(row.sent_by),
    // Older staff messages were stored as automatic although they name the person who sent them.
    senderName: row.sender_name as string | null,
    visibility: row.provider === "gmail" || (row.metadata as Record<string, unknown> | null)?.visibility === "Restricted" ? "Restricted" : "Team",
    metadata: row.metadata as Record<string, unknown> | null, createdAt: new Date(row.at as string).toISOString(),
  }));
}

/** Words of an email for reading in a list. The tags are dropped, never rendered. */
export function plainText(body: string | null): string | null {
  if (!body || !/<[a-z!/][^>]*>/i.test(body)) return body;
  return body.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'").replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function withPrivateHistory(rows: TimelineItem[], contacts: Array<{ id: number; name: string | null }>, actorId: string, filter: TimelineFilter, limit: number) {
  const history: TimelineItem[] = [];
  for (const contact of contacts) {
    for (const item of await privateHistory(pool, contact.id, actorId, TIMELINE_LIMIT)) {
      history.push({
        ...item, source: "message", contactName: contact.name, dealId: null, visibility: "Restricted", senderName: null, intentClassification: null,
        automationStopped: false, automationStopReason: null, createdAt: new Date(item.createdAt).toISOString(),
      } as TimelineItem);
    }
  }
  const wanted = history.filter(item => (filter.kind === "all" || timelineKind(item.channel) === filter.kind)
    && (filter.from === "all" || item.direction === (filter.from === "them" ? "inbound" : "outbound")));
  return [...rows, ...wanted].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit);
}

/** The caller has already checked that this account may open the contact. */
export async function readContactTimeline(contactId: number, actorId: string, filter: TimelineFilter, limit: number) {
  const people = sql`SELECT id, nullif(btrim(ghl_contact_id),'') AS gid FROM contacts WHERE id=${contactId}`;
  const rows = await readRows(db as unknown as Executor, { people, deals: null }, actorId, filter, limit);
  return withPrivateHistory(rows, [{ id: contactId, name: null }], actorId, filter, limit);
}

/** Only the people and deals of this company that the account may open. More people than this is not one company's staff. */
const COMPANY_PEOPLE = 25;
export async function readCompanyTimeline(actor: WorkActor, companyId: number, filter: TimelineFilter, limit: number) {
  const { rows, contacts, actorId } = await db.transaction(async tx => {
    const principal = await pinActor(tx, actor);
    await pinCompany(tx, principal, companyId);
    const people = sql`SELECT contacts.id, nullif(btrim(contacts.ghl_contact_id),'') AS gid FROM contacts JOIN contact_companies cc ON cc.contact_id=contacts.id
      WHERE cc.company_id=${companyId} AND ${revenuePredicateSql(principal, "contact", { recordClass: "production" })}`;
    const deals = sql`SELECT deals.id FROM deals WHERE ${revenuePredicateSql(principal, "deal")}
      AND (deals.company_id=${companyId} OR (deals.company_id IS NULL AND deals.contact_id IN (SELECT id FROM people)))`;
    const rows = await readRows(tx as unknown as Executor, { people, deals }, principal.id, filter, limit);
    const contacts = (await tx.execute(sql`WITH people AS (${people}) SELECT c.id, nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') AS name
      FROM contacts c WHERE c.id IN (SELECT id FROM people) ORDER BY c.id LIMIT ${COMPANY_PEOPLE}`)).rows as Array<{ id: number; name: string | null }>;
    return { rows, contacts, actorId: principal.id };
  });
  return withPrivateHistory(rows, contacts, actorId, filter, limit);
}
