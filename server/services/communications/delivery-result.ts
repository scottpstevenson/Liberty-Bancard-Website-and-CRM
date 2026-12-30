import { pool } from "../../db";

/** What the provider can report about a message we sent, in the words communication_events already allows. */
const RESULTS: Record<string, { status: string; note?: "complained" }> = {
  delivered: { status: "delivered" },
  read: { status: "opened" }, opened: { status: "opened" },
  clicked: { status: "clicked" },
  failed: { status: "failed" }, undelivered: { status: "failed" },
  bounced: { status: "bounced" },
  complained: { status: "delivered", note: "complained" },
};

/**
 * Applies one provider delivery report to the message it names, matched by the provider's own message id and never by
 * text or time. Results only move forward: a late "delivered" cannot hide a click, and nothing hides a failure or bounce.
 */
export async function applyDeliveryResult(input: { messageId: unknown; status: unknown }): Promise<"applied" | "unchanged" | "ignored"> {
  const id = typeof input.messageId === "string" ? input.messageId.trim() : "";
  const result = typeof input.status === "string" ? RESULTS[input.status.trim().toLowerCase()] : undefined;
  if (!id || !result) return "ignored";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const event = await client.query(`
      UPDATE communication_events SET updated_at=now(),
        status=CASE WHEN array_position(ARRAY['sent','delivered','opened','clicked','replied','failed','bounced'],status)
          < array_position(ARRAY['sent','delivered','opened','clicked','replied','failed','bounced'],$2::text) THEN $2::text ELSE status END,
        metadata=CASE WHEN $3::text IS NULL THEN metadata ELSE coalesce(metadata,'{}'::jsonb)||jsonb_build_object('deliveryResult',$3::text) END
      WHERE provider='ghl' AND direction='outbound' AND (ghl_message_id=$1 OR external_message_id=$1)
        AND (array_position(ARRAY['sent','delivered','opened','clicked','replied','failed','bounced'],status)
          < array_position(ARRAY['sent','delivered','opened','clicked','replied','failed','bounced'],$2::text)
          OR $3::text IS NOT NULL AND metadata->>'deliveryResult' IS DISTINCT FROM $3::text)`, [id, result.status, result.note ?? null]);
    const logStatus = result.note ?? (result.status === "bounced" ? "bounced" : result.status === "failed" ? "failed" : "delivered");
    const log = await client.query(`
      UPDATE outbound_send_log SET status=$2, updated_at=now(),
        delivered_at=CASE WHEN $2='delivered' THEN coalesce(delivered_at,now()) ELSE delivered_at END,
        failed_at=CASE WHEN $2 IN ('failed','bounced','complained') THEN coalesce(failed_at,now()) ELSE failed_at END
      WHERE provider_message_id=$1 AND channel IN ('email_ghl','sms_ghl')
        AND (status='sent' OR (status='delivered' AND $2<>'delivered'))`, [id, logStatus]);
    await client.query("COMMIT");
    return event.rowCount || log.rowCount ? "applied" : "unchanged";
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}
