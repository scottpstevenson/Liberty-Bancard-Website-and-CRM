/** What a visitor originally sent us, for the contact, company or deal it created. Read-only and scoped to the reader. */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { submittedIntakeAnswers, type SubmittedAnswer } from "@shared/intake-safe-summary";
import { requestSourceLabel } from "@shared/new-requests";
import { companyPredicate } from "./company-authority";
import { inboundShortRef } from "./inbound-request-authority";
import { outsideRequestTrash } from "./inbound-request-summary";
import { recordRows, recordsActor } from "./records-command";
import { revenuePredicateSql } from "./revenue-read-authority";
import type { WorkActor } from "./work-item-command";

export interface OriginalRequest { metaFeedback?:boolean; requestId: string; shortRef: string; source: string; receivedAt: string; submittedEmail: string | null; answers: SubmittedAnswer[] }

export async function readOriginalRequests(actor: WorkActor, target: { contactId?: number; companyId?: number; dealId?: number }): Promise<{ data: OriginalRequest[]; canOpen: boolean }> {
  return db.transaction(async (tx) => {
    const principal = await recordsActor(tx, actor);
    const management = principal.role === "admin" || principal.role === "manager";
    const user = { role: principal.role, email: principal.email };
    // Managers also open records that are still waiting for approval; an agent only ever reads their own approved records.
    const contact = management ? sql`TRUE` : revenuePredicateSql(user, "contact", { recordClass: "production" });
    const deal = management ? sql`TRUE` : revenuePredicateSql(user, "deal");
    const where: SQL = target.contactId !== undefined
      ? sql`r.contact_id=${target.contactId} AND EXISTS (SELECT 1 FROM contacts WHERE contacts.id=r.contact_id AND ${contact})`
      : target.dealId !== undefined
        ? sql`EXISTS (SELECT 1 FROM deals WHERE deals.id=${target.dealId} AND (deals.inbound_request_id=r.id OR r.deal_id=deals.id) AND deals.contact_id=r.contact_id AND ${deal})`
        : sql`EXISTS (SELECT 1 FROM companies WHERE companies.id=${target.companyId} AND ${companyPredicate(principal)})
            AND EXISTS (SELECT 1 FROM contacts WHERE contacts.id=r.contact_id AND ${contact} AND (
              EXISTS (SELECT 1 FROM contact_companies cc WHERE cc.contact_id=contacts.id AND cc.company_id=${target.companyId})
              OR EXISTS (SELECT 1 FROM deals d WHERE d.contact_id=contacts.id AND d.inbound_request_id=r.id AND d.company_id=${target.companyId})))`;
    const rows = recordRows(await tx.execute(sql`SELECT r.id::text AS id, r.caller_scope, r.deal_id, r.source_type, r.attribution_refs, r.source_received_at, r.submitted_email
      FROM inbound_requests r WHERE ${where} AND r.source_category IN ('website_form','partner_referral')
        AND r.source_class IN ('sales_request','support_request','fulfillment_request') AND ${outsideRequestTrash(sql`r.id`)}
      ORDER BY r.source_received_at ASC, r.id LIMIT 5`));
    return { canOpen: management, data: rows.map((row) => ({ ...(principal.role==="admin" && target.dealId && target.dealId===row.deal_id && row.caller_scope==="provider:liberty-meta" ? {metaFeedback:true}:{}), requestId: row.id, shortRef: inboundShortRef(row.id),
      source: requestSourceLabel(row.source_type, row.attribution_refs?.attribution?.utmSource), receivedAt: new Date(row.source_received_at).toISOString(),
      submittedEmail: row.submitted_email ?? null, answers: submittedIntakeAnswers(row.attribution_refs) })) };
  });
}
