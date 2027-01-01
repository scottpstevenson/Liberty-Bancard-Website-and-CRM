import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { EDUCATION_COPY } from "@shared/education-emails";
import { followUpSequences, sequenceSteps } from "@shared/schema";
import { auditChange } from "./audit-change";

/** The paused copy of the education emails on the Sequences page, for review only. Lead follow-up is what sends them. */
export const EDUCATION_PROGRAM = "education_v1";
const link = (text: string) => text.replace(/https:\/\/libertybancard\.com\/[a-z-]*[a-z]/g, (url) => `<a href="${url}">${url}</a>`);
export const EDUCATION_EMAILS = EDUCATION_COPY.map(({ delayDays, subject, paragraphs }) => ({ delayDays, subject,
  body: ["Hi {{firstName}},", ...paragraphs, "Thanks,<br>{{agentName}}"].map(text => `<p>${link(text)}</p>`).join("") }));

/** Creates the paused draft once. Asking again returns the one already there, edits and all. */
export async function loadEducationDrafts(actor: { id: string; email?: string | null }): Promise<{ id: number; created: boolean }> {
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`load:${EDUCATION_PROGRAM}`},0))`);
    const [existing] = (await tx.execute(sql`SELECT id FROM follow_up_sequences WHERE trigger_config->>'program'=${EDUCATION_PROGRAM} ORDER BY id LIMIT 1`)).rows as { id: number }[];
    if (existing) return { id: Number(existing.id), created: false };
    const [sequence] = await tx.insert(followUpSequences).values({
      name: "Education emails (10, draft)",
      description: "Ten short emails over six weeks for people whose quote form said we would send tips, or who asked for them. Paused, with nobody in it.",
      triggerType: "manual", status: "paused", totalSteps: EDUCATION_EMAILS.length, createdBy: actor.email ?? actor.id,
      channelsAllowed: ["email"],
      triggerConfig: { program: EDUCATION_PROGRAM, category: "nurture", vertical: "all", communicationPurpose: "promotional", requiresEmailOptIn: true },
    }).returning();
    await tx.insert(sequenceSteps).values(EDUCATION_EMAILS.map((email, index) => ({ sequenceId: sequence.id, stepOrder: index + 1, actionType: "email", delayHours: 0, ...email })));
    await auditChange({ userId: actor.id, actorType: "user", action: "education_drafts_loaded", entityType: "sequence", entityId: sequence.id, details: { steps: EDUCATION_EMAILS.length, status: "paused" } }, tx);
    return { id: sequence.id, created: true };
  });
}

export const requiresEmailOptIn = (sequence: { triggerConfig?: unknown }) =>
  (sequence.triggerConfig as Record<string, unknown> | null | undefined)?.requiresEmailOptIn === true;

/** Why this person must not get an education email right now. `stop` ends their run; otherwise it is tried again later. */
export async function educationHold(contactId: number): Promise<{ reason: "no_opt_in" | "call_booked" | "statement_received" | "active_case"; stop: boolean } | null> {
  const { readEmailPreference } = await import("./email-preferences");
  if (await readEmailPreference(contactId) !== "on") return { reason: "no_opt_in", stop: true };
  const { rows: [row] } = await pool.query(`
    SELECT EXISTS (SELECT 1 FROM ghl_appointment_state a WHERE a.ghl_contact_id=nullif(btrim(c.ghl_contact_id),'') AND a.start_time>now() AND a.status NOT IN ('canceled','no_show')) AS booked,
      EXISTS (SELECT 1 FROM statement_upload_commands s WHERE s.document_id IS NOT NULL AND (s.contact_id=c.id OR s.deal_id IN (SELECT id FROM deals WHERE contact_id=c.id))) AS statement,
      EXISTS (SELECT 1 FROM merchant_applications m WHERE m.contact_id=c.id OR m.deal_id IN (SELECT id FROM deals WHERE contact_id=c.id))
        OR EXISTS (SELECT 1 FROM deals d WHERE d.contact_id=c.id AND nullif(btrim(d.mid),'') IS NOT NULL) AS active_case
    FROM contacts c WHERE c.id=$1`, [contactId]);
  if (row?.active_case) return { reason: "active_case", stop: true };
  if (row?.statement) return { reason: "statement_received", stop: true };
  if (row?.booked) return { reason: "call_booked", stop: false };
  return null;
}
