/**
 * Delivers one lead follow-up text through GoHighLevel. The timing and the decision to send belong to lead-followup.ts;
 * this file only proves that the text may go to this number right now, then hands it over once.
 */
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { storage } from "../storage";
import { authorizeCommercialUse } from "./commercial-resolution";
import { normalizeConsentPhone } from "./consent-authority";
import { denyCro03OrCro08aForbiddenEffect } from "./cro03/cro08a-effect-fence";
import type { EffectSendResult } from "./followup-effects";
import { getLatestAttestation } from "./ghl-channel-probes";
import type { LeadRecord } from "./lead-followup";
import { deregisterInflight, registerInflight } from "./outbound-control-service";
import { getPauseState, recheckSeedLeaseEpoch } from "./outbound-pause-authority";
import { resolveSmsRecipient, smsDenialDetail } from "./sms-recipient-authority";

const GHL_API = "https://services.leadconnectorhq.com";
const connection = () => {
  const token = process.env.GHL_PRIVATE_INTEGRATION_TOKEN?.trim(), locationId = process.env.GHL_LOCATION_ID?.trim();
  return token && locationId ? { token, locationId } : null;
};
const carrierApproved = async () => !!(await getLatestAttestation("ghl_sms_a2p_approved") ?? await getLatestAttestation("a2p_campaign_approved"));

export async function describeLeadTexting(): Promise<"ready" | "not_connected" | "carrier_approval_required"> {
  if (!connection()) return "not_connected";
  return (await carrierApproved()) ? "ready" : "carrier_approval_required";
}

/** The number and opt-out held by the provider must match ours: it texts the number on ITS record. */
async function providerAllows(c: { token: string; locationId: string }, ghlContactId: string, phone: string): Promise<boolean> {
  const response = await fetch(`${GHL_API}/contacts/${encodeURIComponent(ghlContactId)}`, {
    headers: { Authorization: `Bearer ${c.token}`, Version: "2021-07-28" }, redirect: "error", signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return false;
  const remote = ((await response.json()) as { contact?: Record<string, any> } | null)?.contact;
  return !!remote && remote.id === ghlContactId && remote.locationId === c.locationId && remote.dnd !== true
    && normalizeConsentPhone(remote.phone) === phone
    && !Object.entries(remote.dndSettings ?? {}).some(([key, v]) => ["sms", "all"].includes(key.toLowerCase()) && String((v as any)?.status ?? "").toLowerCase() !== "inactive");
}

export async function sendLeadText(i: { lead: LeadRecord; body: string; stillDue: () => Promise<boolean> }): Promise<EffectSendResult> {
  const { lead, body } = i;
  const refuse = (error: string): EffectSendResult => ({ success: false, error });
  await denyCro03OrCro08aForbiddenEffect("sms");
  const c = connection();
  if (!c) return refuse("texting_not_connected");
  if (!await carrierApproved()) return refuse("carrier_approval_required");
  const pause = await getPauseState();
  if (pause.source !== "database" || pause.state === "activating") return refuse("pause_authority_unavailable");
  const token = randomUUID();
  await registerInflight(token, pause.epoch);
  try {
    const allowed = async () => resolveSmsRecipient({ contactId: lead.contactId, purpose: "lead_followup", boundPhone: lead.phone,
      commercialPurpose: "transactional_response", inboundRequestId: lead.requestId, intendedRecipientContactId: lead.contactId });
    const first = await allowed();
    if (!first.allowed) return refuse(smsDenialDetail(first));
    const commercial = await authorizeCommercialUse({ subjectType: "contact", subjectId: lead.contactId, effect: "inbound_transactional_acknowledgement",
      inboundRequestId: lead.requestId, intendedRecipientId: lead.contactId });
    if (!commercial.effectiveDecision.allowed) return refuse("commercial_authority_denied");
    let ghlContactId = lead.ghlContactId;
    if (!ghlContactId) {
      const contact = await storage.getContact(lead.contactId);
      if (!contact) return refuse("contact_missing");
      ghlContactId = contact.ghlContactId;
      if (!ghlContactId) {
        // The same rule as every other contact copied to HighLevel: someone marked to stay out is not created there for a text.
        const { mayExportContact } = await import("./ghl-projection-authority");
        if (!await mayExportContact(db, lead.contactId)) return refuse("contact_kept_out_of_highlevel");
        const { upsertGhlContact } = await import("./ghl");
        ghlContactId = await upsertGhlContact(contact);
      }
    }
    if (!await providerAllows(c, ghlContactId, first.phone)) return refuse("provider_number_mismatch");
    // Last look before sending: a STOP, a reply, a booking or the off switch may have arrived in the meantime.
    const last = await allowed();
    if (!last.allowed) return refuse(smsDenialDetail(last));
    if (!await i.stillDue()) return refuse("no_longer_due");
    if (!await recheckSeedLeaseEpoch(pause.epoch)) return refuse("pause_epoch_changed");
    try {
      const response = await fetch(`${GHL_API}/conversations/messages`, {
        method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json", Version: "v3" },
        body: JSON.stringify({ type: "SMS", status: "pending", toNumber: last.phone, contactId: ghlContactId, message: body }),
        redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) {
        return refuse(response.status >= 500 || [408, 409].includes(response.status) ? `GHL_AMBIGUOUS_DISPATCH: lead text HTTP ${response.status}` : `lead_text_http_${response.status}`);
      }
      const result = (await response.json()) as { messageId?: unknown } | null;
      return typeof result?.messageId === "string" && result.messageId.trim() ? { success: true, detail: result.messageId }
        : refuse("GHL_AMBIGUOUS_DISPATCH: lead text response missing message ID");
    } catch { return refuse("GHL_AMBIGUOUS_DISPATCH: lead text response unavailable"); }
  } finally { deregisterInflight(token); }
}
