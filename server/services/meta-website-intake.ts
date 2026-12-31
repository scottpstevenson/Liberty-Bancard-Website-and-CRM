import { sql } from "drizzle-orm";
import { db } from "../db";
import { inboundStaffTestEvidence, outsideRequestTrash } from "./inbound-request-summary";
import { quoteTicket } from "./meta-capi";
import { COMPANY_MAILBOX_DOMAIN } from "../../shared/staff-test-label";

// Called only for fresh website saves. Recovery/replay never mints an extra ticket.
// Measurement errors must never undo a durable intake or fail open for a test.
// `leadCountable`: a real person saved this request. It is true while a new contact still waits for review, and false for a staff test.
export async function websiteMeasurement(result: unknown, database: Pick<typeof db, "execute"> = db): Promise<{ leadCountable?: true; metaLeadEligible?: true; metaLeadTicket?: string }> {
  const saved = result as { requestReceipt?: string; success?: boolean; status?: string };
  if (!saved?.requestReceipt || !saved.success || !["accepted","completed","review_required"].includes(saved.status ?? "")) return {};
  try {
    const rows = await database.execute(sql`
      SELECT r.lifecycle_state AS state FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
      WHERE r.id=${saved.requestReceipt} AND r.caller_scope LIKE 'public:%'
        AND r.lifecycle_state IN ('accepted','completed','review_required') AND c.archived_at IS NULL
        AND ${outsideRequestTrash(sql`r.id`)}
        AND split_part(lower(coalesce(c.email,'')),'@',2) <> ${COMPANY_MAILBOX_DOMAIN}
        AND NOT ${inboundStaffTestEvidence(sql`r.id`,sql`r.contact_id`,sql`r.attribution_refs`)}
    `);
    if (rows.rows.length !== 1) return {};
    const reviewed = saved.status !== "review_required" && rows.rows[0].state !== "review_required";
    return { leadCountable: true, ...(reviewed ? { metaLeadEligible: true as const, ...quoteTicket(saved) } : {}) };
  } catch {
    console.warn("[Meta web] intake eligibility unavailable");
  }
  return {};
}
