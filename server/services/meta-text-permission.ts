/**
 * Reads the "text me" checkbox of Facebook and Instagram leads straight from Meta, because HighLevel does not pass it on.
 * Look-ups only (GET), with the read-only lead credential the CRM already uses. Forms are listed in LIBERTY_META_TEXT_FORMS
 * (form ids separated by commas); with none listed, or no credential, nothing is read and nobody is texted.
 */
import { META_TEXT_NOTICE, metaTextAnswer, metaTextCheckboxKey } from "@shared/meta-text-permission";
import { pool } from "../db";
import { applyConsentCommand, disclosureHash } from "./consent-authority";
import { libertyPage } from "./meta-direct-form";

const GRAPH = "https://graph.facebook.com/v25.0/";
/** The first text waits this long for Meta's answer. After that the lead carries on by email. */
const WAIT_MS = 30 * 60_000;
const RECHECK_FORM_MS = 30 * 60_000;
const answered = new Map<string, number>();
const formKeys = new Map<string, { key: string | null; at: number }>();

/** Keeps the words shown, the form, the lead and the number together. Repeats of the same request change nothing. */
export async function recordMetaTextPermission(i: { contactId: number; requestId: string; phone: string; formId: string; leadId: string; at: Date }): Promise<void> {
  await applyConsentCommand({
    subject: { type: "contact", id: i.contactId }, kind: "opt_in", channel: "sms", purpose: "outreach", effectiveAt: i.at,
    eventNamespace: "public_form", eventKey: `meta_text:${i.requestId}`, source: "meta_instant_form",
    evidence: {
      submissionId: i.requestId, formId: i.formId, leadId: i.leadId, consentedPhone: i.phone, disclosureVersion: META_TEXT_NOTICE.version,
      disclosureText: `${META_TEXT_NOTICE.body} ${META_TEXT_NOTICE.checkbox}`, disclosureHash: disclosureHash(`${META_TEXT_NOTICE.body} ${META_TEXT_NOTICE.checkbox}`),
    },
  });
}

/** Saves new answers. Returns the requests whose answer is not known yet, so their first text can wait a little. */
export async function readMetaTextPermissions(now: Date, read: typeof fetch = fetch): Promise<Set<string>> {
  const waiting = new Set<string>();
  const token = process.env.META_CRM_LEADS_READ_TOKEN?.trim();
  const forms = (process.env.LIBERTY_META_TEXT_FORMS ?? "").split(",").map((s) => s.trim()).filter((s) => /^\d{6,24}$/.test(s));
  if (!token || !forms.length) return waiting;
  for (const [id, at] of answered) if (now.getTime() - at > 864e5) answered.delete(id);
  const { rows } = await pool.query(`SELECT r.id, r.contact_id, r.source_received_at AS received, r.attribution_refs->>'submittedPhone' AS phone,
      substring(r.attribution_refs->>'note' from 'Meta lead (\\d+) / form \\d+$') AS lead_id, substring(r.attribution_refs->'attribution'->>'landingPage' from '^meta:instant-form/(\\d+)$') AS form_id
    FROM inbound_requests r WHERE r.caller_scope='provider:liberty-meta' AND r.contact_id IS NOT NULL AND r.lifecycle_state<>'cancelled'
      AND r.source_received_at >= $1::timestamptz - interval '24 hours' AND NOT (r.id::text = ANY($2::text[]))
      AND r.attribution_refs->'attribution'->>'landingPage' = ANY($3::text[])
      AND NOT EXISTS (SELECT 1 FROM consent_audit_logs p WHERE p.event_namespace='public_form' AND p.event_key='meta_text:'||r.id::text)
    ORDER BY r.source_received_at DESC LIMIT 20`, [now.toISOString(), [...answered.keys()], forms.map((f) => `meta:instant-form/${f}`)]);
  const get = async (path: string) => {
    const res = await read(GRAPH + path, { method: "GET", headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(3500) });
    if (!res.ok) throw new Error("meta_read_failed");
    return res.json() as Promise<unknown>;
  };
  for (const r of rows) {
    const received = new Date(r.received);
    if (now.getTime() - received.getTime() < WAIT_MS) waiting.add(r.id);
    if (!r.phone || !r.lead_id) continue;
    try {
      let form = formKeys.get(r.form_id);
      if (!form || (!form.key && now.getTime() - form.at > RECHECK_FORM_MS)) {
        form = { key: metaTextCheckboxKey(await get(`${r.form_id}?fields=id,page_id,status,legal_content`), r.form_id, libertyPage), at: now.getTime() };
        formKeys.set(r.form_id, form);
        if (!form.key) console.warn("[Meta texts] A listed form does not show the approved text checkbox", { formId: r.form_id });
      }
      if (!form.key) continue;
      const result = metaTextAnswer(await get(`${r.lead_id}?fields=id,form_id,created_time,custom_disclaimer_responses,field_data`),
        { leadId: r.lead_id, formId: r.form_id, key: form.key, phone: r.phone, received });
      if (result === "unclear") continue;
      if (result.answer === "yes") await recordMetaTextPermission({ contactId: r.contact_id, requestId: r.id, phone: r.phone, formId: r.form_id, leadId: r.lead_id, at: result.at });
      answered.set(r.id, now.getTime());
      waiting.delete(r.id);
    } catch { /* Meta could not be read. The next pass asks again; nothing about the lead is logged. */ }
  }
  return waiting;
}
