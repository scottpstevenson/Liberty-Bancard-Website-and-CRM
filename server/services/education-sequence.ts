import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { followUpSequences, sequenceSteps } from "@shared/schema";
import { auditChange } from "./audit-change";

/**
 * The ten education emails, loaded for review only. Loading creates a paused sequence with nobody in it.
 * Differences from the reviewed draft: no claim that equipment can come without upfront cost, no "glad you reached out"
 * weeks after the inquiry, and the business name replaces an interest the CRM cannot fill in.
 */
export const EDUCATION_PROGRAM = "education_v1";
const UPLOAD = '<a href="https://libertybancard.com/upload-statement">https://libertybancard.com/upload-statement</a>';
const mail = (delayDays: number, subject: string, ...paragraphs: string[]) => ({ delayDays, subject,
  body: ["Hi {{firstName}},", ...paragraphs, "Thanks,<br>{{agentName}}"].map(text => `<p>${text}</p>`).join("") });

/** Waits add up to days 0, 2, 5, 8, 12, 16, 21, 27, 34 and 42. */
export const EDUCATION_EMAILS = [
  mail(0, "What are you actually paying to take cards?",
    "Before we talk rates, I'd like to understand what {{companyName}} is actually paying now. Interchange, network charges and the processor's own fees aren't the same thing. I'll separate them for you.",
    `Would you like me to take a look at a recent statement? You can upload it securely here: ${UPLOAD}`),
  mail(2, "One simple calculation every owner should know",
    "One thing I always suggest to owners: divide the processing fees by the card sales on the same statement. If you paid $3,000 on $100,000, that's 3% all in. The actual rate may look very different from the one you were quoted.",
    "If you know roughly what {{companyName}} processes each month, reply with the range. I can help you put the numbers in context."),
  mail(3, "Before you compare two processing quotes",
    "Before you compare two quotes, check whether both include the same fees: interchange, assessments, markup, monthly charges, equipment and gateways. A lower headline percentage isn't always a lower bill.",
    `If you'd like me to compare quotes like-for-like, use our secure upload at ${UPLOAD}. Please don't email a statement or financial document.`),
  mail(3, "A terminal should fit your business",
    "I don't want you buying a terminal that doesn't fit how your customers pay. A busy counter, a mobile service business and an online shop need different setups.",
    "What are you using at {{companyName}} now? Just reply with the terminal or POS name."),
  mail(4, "Why your $2,000 invoice deserves a closer look",
    "On a $2,000 card payment, 3% is $60. At 2.5% it's $50. That's an illustration, not my quote to you, but it's why I ask about average tickets and how you take cards before suggesting a rate.",
    "What's a typical sale at {{companyName}}? A rough range is fine."),
  mail(4, "Cash discount and surcharging aren't the same",
    "I get asked about cash discounting a lot. It's not the same as surcharging: debit and prepaid cannot be surcharged, and location, signage and the card mix matter. I'd rather explain the rules than sell you a \"zero fee\" promise.",
    "Are you looking to lower your current cost or change how the fee is presented to customers?"),
  mail(5, "What happens when a payment is disputed?",
    "If a customer disputes a payment, you need to know exactly where the record is and who's going to help you meet the deadline. Nobody can honestly guarantee a win.",
    "Has {{companyName}} had any chargebacks recently? If so, let's discuss how the current process works."),
  mail(6, "How quickly do card sales reach your bank?",
    "Getting paid promptly is important, especially when you're covering payroll or buying inventory. Funding depends on cutoffs, weekends, bank timing and approval; I want you to know the actual terms upfront.",
    "How long does it normally take for your card sales to hit your account?"),
  mail(7, "Switching processors shouldn't mean starting over",
    "Switching shouldn't mean starting from scratch. Before anything changes, I want to check what can stay: POS, terminal, gateway, payment links, recurring billing and reporting. Compatibility is specific to your setup.",
    "What's the one piece of your payment setup you absolutely need to keep?"),
  mail(8, "Still want a second opinion on your payment costs?",
    "I know running a business leaves little time to revisit processing. If you still want a second opinion, I'll take a look at the actual costs and explain the options. No obligation to switch.",
    `If the timing is better later, just let me know. Or upload a statement securely whenever you're ready: ${UPLOAD}`),
] as const;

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
