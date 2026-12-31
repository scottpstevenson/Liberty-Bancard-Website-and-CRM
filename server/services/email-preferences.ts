import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { consentAuditLogs, contacts } from "@shared/schema";
import { applyConsentCommand } from "./consent-authority";
import { generateUnsubscribeToken, unsubscribeTokenIsFor } from "./unsubscribe-token";
import { EMAIL_TIPS_ACTION, tipsAddressHash } from "./email-tips-notice";

/**
 * The email choice a person makes for themselves, later than the form they first filled in. It uses the same signed
 * link as unsubscribing and the same permission record as the website forms, so there is one answer per person.
 * Changing the wording means a new version: every recorded yes keeps pointing at the text the person saw.
 */
export const PREFERENCE_DISCLOSURE = {
  id: "email_preferences_marketing@1",
  version: "1",
  text: "Yes, email me occasional card-processing tips and updates from Liberty Bancard. I can unsubscribe at any time.",
} as const;
const DISCLOSURE_HASH = crypto.createHash("sha256").update(PREFERENCE_DISCLOSURE.text).digest("hex");

export type EmailPreference = "on" | "off" | "blocked" | "unknown_contact";

/** `on` is a yes, or a quote form that told them about the tips, and either counts only for the address we hold now. `blocked` is a stop this page may not lift: do-not-contact, or a stop recorded by other means. */
export async function readEmailPreference(contactId: number): Promise<EmailPreference> {
  const { pool } = await import("../db");
  const { rows: [row] } = await pool.query(`
    SELECT c.do_not_contact IS TRUE OR c.opt_out_status='opted_out' OR c.unsubscribe_status='unsubscribed' OR c.complaint_status='reported'
        OR EXISTS (SELECT 1 FROM consent_subject_global_suppressions g WHERE g.subject_id=s.id AND g.is_suppressed) AS stopped,
      c.opted_out_email IS TRUE OR c.email_status IN ('opted_out','unsubscribed') AS refused,
      -- A yes given for another address is no answer for this one. A yes saved before the address was kept with it is
      -- matched to the form it came from. A stop always follows the person.
      CASE WHEN p.permission_state='permitted' AND NOT coalesce(p.evidence->>'addressHash'=h.hash, EXISTS (SELECT 1 FROM inbound_requests r
          WHERE r.contact_id=c.id AND r.id::text=coalesce(p.evidence->>'requestId',p.evidence->>'submissionId') AND lower(btrim(r.submitted_email))=lower(btrim(c.email))))
        THEN 'unknown' ELSE p.permission_state END AS permission,
      EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type='contact' AND a.entity_id=c.id AND a.action=$2
        AND a.details->>'addressHash'=h.hash) AS told
    FROM contacts c CROSS JOIN LATERAL (SELECT coalesce(encode(sha256(convert_to(lower(btrim(c.email)),'UTF8')),'hex'),'') AS hash) h
    LEFT JOIN consent_subjects s ON s.subject_type='contact' AND s.subject_record_id=c.id
    LEFT JOIN consent_subject_channel_states p ON p.subject_id=s.id AND p.channel='email' AND p.purpose='outreach'
    WHERE c.id=$1`, [contactId, EMAIL_TIPS_ACTION]);
  if (!row) return "unknown_contact";
  if (row.stopped || row.permission === "suppressed" || (row.refused && !row.permission)) return "blocked";
  if (row.refused) return "off";
  // Any answer the person gave decides. Without one, a quote form that said we would send tips is enough.
  return row.permission === "permitted" || ((!row.permission || row.permission === "unknown") && row.told) ? "on" : "off";
}

/** The contact's address when this link was made for it, otherwise null. An older address's link can stop emails but not start them. */
export async function linkAddress(contactId: number, token: string): Promise<string | null> {
  const [row] = await db.select({ email: contacts.email }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
  return row?.email && unsubscribeTokenIsFor(token, row.email) ? row.email : null;
}

/** Records a yes from the person holding the signed link, for the address that link proved. Repeating it changes nothing. */
export async function recordEmailOptIn(input: { contactId: number; email: string; occurrenceId: string; ipAddress: string | null; userAgent: string | null }): Promise<EmailPreference> {
  const before = await readEmailPreference(input.contactId);
  if (before !== "off") return before;
  const [last] = await db.select({ id: consentAuditLogs.id }).from(consentAuditLogs)
    .where(eq(consentAuditLogs.contactId, input.contactId)).orderBy(desc(consentAuditLogs.id)).limit(1);
  const result = await applyConsentCommand({
    subject: { type: "contact", id: input.contactId }, kind: "opt_in", channel: "email", purpose: "outreach",
    eventNamespace: "email_preferences", eventKey: `contact:${input.contactId}:occurrence:${input.occurrenceId}:after:${last?.id ?? 0}`,
    source: "email_preferences_page", ipAddress: input.ipAddress, userAgent: input.userAgent,
    evidence: { tokenVerified: true, addressHash: tipsAddressHash(input.email), disclosureId: PREFERENCE_DISCLOSURE.id, disclosureVersion: PREFERENCE_DISCLOSURE.version,
      disclosureHash: DISCLOSURE_HASH, disclosureText: PREFERENCE_DISCLOSURE.text, emailMarketing: true },
  });
  // Unsubscribing also marks the contact's overall tier; a new yes to email returns it to the starting tier, never higher.
  if (result.applied) await db.update(contacts).set({ consentTier: "cold_no_consent" })
    .where(and(eq(contacts.id, input.contactId), eq(contacts.consentTier, "opted_out"), eq(contacts.smsStatus, "active")));
  return readEmailPreference(input.contactId);
}

export function emailPreferencesUrl(contactId: number, email: string): string {
  const base = new URL(process.env.APP_URL?.trim() || "https://libertybancard.com");
  return `${base.origin}/email-preferences?t=${encodeURIComponent(generateUnsubscribeToken(contactId, email))}`;
}

const page = (title: string, body: string) =>
  "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><meta name='robots' content='noindex'>" +
  `<title>${title}</title><style>body{font-family:Arial,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;color:#333;line-height:1.5}h1{font-size:24px;line-height:1.25;margin:0 0 12px}p{color:#555;margin:0 0 16px}` +
  "form{margin:0 0 12px}label{display:flex;gap:12px;align-items:flex-start;margin:0 0 16px;min-height:44px}input[type=checkbox]{width:22px;height:22px;flex:none;margin:2px 0 0}" +
  "button{min-height:48px;padding:12px 28px;border:1px solid #0a1f5c;border-radius:6px;background:#0a1f5c;color:#fff;font-size:16px;cursor:pointer}button.quiet{background:#fff;color:#0a1f5c}button:focus-visible,input:focus-visible{outline:3px solid #7a9cff;outline-offset:2px}</style></head>" +
  `<body><main><h1>${title}</h1>${body}</main></body></html>`;

export const invalidPreferencesPage = () => page("This link is not valid", "<p>Please reply to any email we sent you and tell us what you would like to receive.</p>");
export const failedPreferencesPage = () => page("Your choice was not saved", "<p>Something went wrong on our side. Please try again, or reply to any email we sent you.</p>");

export function preferencesPage(state: EmailPreference, token: string, options: { canSignUp: boolean; saved?: boolean; missed?: boolean }): string {
  const t = encodeURIComponent(token);
  const service = "<p>We will still write to you about a request, a call or an application you have with us.</p>";
  if (state === "blocked" || state === "unknown_contact") return page("Your marketing emails are off",
    "<p>We are not sending you marketing emails. To start receiving them again, reply to any email we sent you and tell us.</p>");
  if (state === "on") return page(options.saved ? "You're on the list" : "Your email choices",
    `<p>You are getting occasional card-processing tips from Liberty Bancard.</p>${service}` +
    `<form method='post' action='/unsubscribe?t=${t}'><input type='hidden' name='confirm' value='yes'><button type='submit' class='quiet'>Stop marketing emails</button></form>`);
  if (!options.canSignUp) return page("Your email choices",
    `<p>You are not getting marketing emails from Liberty Bancard.</p>${service}<p>This link cannot sign up your current email address. To get our tips, reply to any email we sent you and tell us.</p>`);
  return page("Your email choices",
    `<p>You are not getting marketing emails from Liberty Bancard.</p>${service}` +
    (options.missed ? "<p role='alert' style='color:#a11'>Check the box first if you would like our tips.</p>" : "") +
    `<form method='post' action='/email-preferences?t=${t}'><label><input type='checkbox' name='tips' value='yes' required><span>${PREFERENCE_DISCLOSURE.text}</span></label>` +
    "<button type='submit'>Save my choice</button></form>");
}
