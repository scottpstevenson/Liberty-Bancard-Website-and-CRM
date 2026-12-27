import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
export interface WebLedger {
  claim(name: string, id: string): Promise<"done" | "busy" | { lease: string }>;
  finish(
    name: string,
    id: string,
    lease: string,
    delivered: boolean,
  ): Promise<void>;
}

// Atomic cross-process ownership. A crash after Graph accepted the event reuses
// its exact event_name/event_id. A request in progress is never acknowledged as delivered.
export function websiteLedger(pool: Pool): WebLedger {
  return {
    async claim(name, id) {
      const lease = randomUUID();
      const result = await pool.query(
        `
        WITH purge AS (DELETE FROM meta_website_delivery WHERE first_attempt < now()-interval '7 days'
          AND (event_name,event_id) <> ($1,$2::uuid))
        INSERT INTO meta_website_delivery AS d(event_name,event_id,lease_token,lease_until)
        VALUES ($1,$2,$3,now()+interval '15 seconds')
        ON CONFLICT (event_name,event_id) DO UPDATE
          SET attempts=d.attempts+1,lease_token=$3,lease_until=now()+interval '15 seconds',last_result='sending'
          WHERE d.delivered_at IS NULL AND (d.lease_until IS NULL OR d.lease_until <= now())
        RETURNING event_id`,
        [name, id, lease],
      );
      if (result.rowCount) return { lease };
      const existing = await pool.query(
        "SELECT delivered_at FROM meta_website_delivery WHERE event_name=$1 AND event_id=$2",
        [name, id],
      );
      return existing.rows[0]?.delivered_at ? "done" : "busy";
    },
    async finish(name, id, lease, delivered) {
      const result = await pool.query(
        `
        UPDATE meta_website_delivery SET lease_until=NULL,lease_token=NULL,
          delivered_at=CASE WHEN $4 THEN now() END,last_result=CASE WHEN $4 THEN 'delivered' ELSE 'provider_failure' END
        WHERE event_name=$1 AND event_id=$2 AND lease_token=$3`,
        [name, id, lease, delivered],
      );
      if (!result.rowCount) throw Error("Delivery lease lost");
    },
  };
}
