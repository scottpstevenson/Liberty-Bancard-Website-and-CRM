import { sql } from "drizzle-orm";
import { db } from "../db";
import { inboundStaffTestEvidence, outsideRequestTrash } from "./inbound-request-summary";
import { quoteTicket } from "./meta-capi";

// Called only for fresh website saves. Recovery/replay never mints an extra ticket.
// Measurement errors must never undo a durable intake or fail open for a test.
export async function websiteMeasurement(result: unknown, database: Pick<typeof db, "execute"> = db): Promise<{ metaLeadEligible?: true; metaLeadTicket?: string }> {
  const saved = result as { requestReceipt?: string; success?: boolean; status?: string };
  if (!saved?.requestReceipt || !saved.success || !["accepted","completed"].includes(saved.status ?? "")) return {};
  try {
    const rows = await database.execute(sql`
      SELECT 1 FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id
      WHERE r.id=${saved.requestReceipt} AND r.caller_scope LIKE 'public:%'
        AND r.lifecycle_state IN ('accepted','completed') AND c.archived_at IS NULL
        AND ${outsideRequestTrash(sql`r.id`)}
        AND NOT ${inboundStaffTestEvidence(sql`r.id`,sql`r.contact_id`,sql`r.attribution_refs`)}
    `);
    if (rows.rows.length === 1) return { metaLeadEligible: true, ...quoteTicket(saved) };
  } catch {
    console.warn("[Meta web] intake eligibility unavailable");
  }
  return {};
}
