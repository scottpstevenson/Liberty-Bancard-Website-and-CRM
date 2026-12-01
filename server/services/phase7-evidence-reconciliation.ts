import { pool } from "../db";

export const CONVERSION_RECONCILIATION_CHECKPOINT = "phase7_explicit_link_reconciliation";

/** Reconcile exact CRM relationships only. This owner records evidence and never calls providers. */
export async function reconcilePhase7ConversionEvidence(limit = 100) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new Error("PHASE7_RECONCILIATION_LIMIT");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='5000'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [CONVERSION_RECONCILIATION_CHECKPOINT]);
    const candidates = (await client.query(`
      WITH source_links AS (
        SELECT 'inbound_request' AS source_type, r.id::text AS source_id, 'lead' AS stage,
          r.contact_id, r.deal_id, r.source_received_at AS occurred_at, r.source_category AS source
        FROM inbound_requests r
        WHERE r.source_class='sales_request' AND r.lifecycle_state IN ('accepted','completed')
          AND r.contact_id IS NOT NULL AND r.deal_id IS NOT NULL
        UNION ALL
        SELECT 'statement_request', r.id::text, 'statement_requested', r.contact_id, r.deal_id,
          r.requested_at AT TIME ZONE 'UTC', NULL::text
        FROM statement_requests r WHERE r.contact_id IS NOT NULL AND r.deal_id IS NOT NULL
        UNION ALL
        SELECT 'statement_upload', r.id::text||':document:'||r.document_id, 'statement_received', r.contact_id, r.deal_id,
          COALESCE(r.completed_at,r.created_at), NULL::text
        FROM statement_upload_commands r WHERE r.document_id IS NOT NULL AND r.contact_id IS NOT NULL AND r.deal_id IS NOT NULL
        UNION ALL
        SELECT 'ghl_appointment_booked', a.appointment_id, 'engaged', r.contact_id, r.deal_id,
          receipt.event_at, 'ghl_webhook'
        FROM inbound_requests r
        JOIN ghl_appointment_state a ON r.occurrence_key='ghl:appointment_booked:'||a.appointment_id
        JOIN ghl_provider_event_receipts receipt ON receipt.id=a.booked_effect_receipt_id
        WHERE r.source_category='ghl_webhook' AND r.source_type='appointment_booked'
          AND r.caller_scope='provider:ghl:verified' AND r.contact_id IS NOT NULL AND r.deal_id IS NOT NULL
          AND (r.lifecycle_state IN ('accepted','completed') OR r.terminal_reason='BOOKING_BUSINESS_UNLINKED')
          AND receipt.event_at IS NOT NULL
        UNION ALL
        SELECT e.source_type,e.source_id,e.stage,e.contact_id,e.deal_id,e.occurred_at,e.dimensions->>'source'
        FROM conversion_journey_evidence e
        WHERE e.source_type IN ('proposal_send','merchant_application','deal_transition','qualified_mailbox_reply')
          AND e.journey_key IS NULL AND e.contact_id IS NOT NULL AND e.deal_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM conversion_journey_evidence newer WHERE newer.source_type=e.source_type
              AND newer.source_id=e.source_id AND newer.stage=e.stage AND newer.source_version>e.source_version
          )
      )
      SELECT link.* FROM source_links link
      JOIN contacts c ON c.id=link.contact_id AND c.record_class='production' AND c.archived_at IS NULL
      JOIN businesses b ON b.id=c.business_id AND b.record_class='canonical'
      JOIN deals d ON d.id=link.deal_id AND d.record_class='production' AND d.archived_at IS NULL AND d.pipeline='sales'
      JOIN contacts dc ON dc.id=d.contact_id
      LEFT JOIN LATERAL (
        SELECT e.journey_key,e.record_class FROM conversion_journey_evidence e
        WHERE e.source_type=link.source_type AND e.source_id=link.source_id AND e.stage=link.stage
        ORDER BY e.source_version DESC LIMIT 1
      ) latest ON true
      WHERE (d.contact_id=c.id OR dc.business_id=c.business_id)
        AND latest.journey_key IS NULL AND latest.record_class IS DISTINCT FROM 'test'
        AND link.occurred_at IS NOT NULL
      ORDER BY link.occurred_at,link.source_type,link.source_id LIMIT $1
    `, [limit])).rows;

    for (const row of candidates) {
      await client.query("SELECT phase7_emit_conversion($1,$2,$3,$4,$5,$6,$7)", [
        row.source_type, row.source_id, row.stage, row.contact_id, row.deal_id,
        row.occurred_at, JSON.stringify({ source: row.source ?? "unknown" }),
      ]);
    }
    const hasMore = candidates.length === limit;
    await client.query(`
      INSERT INTO conversion_evidence_checkpoints(source_type,status,reason,observed_at)
      VALUES ($1,'partial',$2,clock_timestamp()) ON CONFLICT(source_type) DO UPDATE
      SET reason=EXCLUDED.reason,observed_at=EXCLUDED.observed_at
    `, [CONVERSION_RECONCILIATION_CHECKPOINT, hasMore
      ? "Processed a full batch of exact CRM links. Run another batch to check for more."
      : "Exact CRM links checked. Records without a proven relationship remain outside the funnel."]);
    await client.query("COMMIT");
    return { examined: candidates.length, repaired: candidates.length, complete: !hasMore, historicalReplay: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
