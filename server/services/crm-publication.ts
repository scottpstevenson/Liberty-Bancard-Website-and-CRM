import type pg from "pg";
import { CRM_NATIVE_ENTRY } from "../native-objects/crm";
import { recordMovementBatch } from "./movement-baseline";

// Publish synchronizes schema only. Initialize local reporting/checkpoint data
// once, without copying development rows or advancing the migration ledger.
export async function preparePublishedCrm(client:pg.ClientBase) {
  for (let attempt=0;;attempt++) {
    if ((await client.query(CRM_NATIVE_ENTRY.verifySql)).rows[0]?.repair_verified) break;
    if (attempt>=4) throw new Error("CRM publication missing required database protections");
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  await initializePublishedCrm(client);
}
/** Baseline rows only. Callers must have checked the protections first. */
export async function initializePublishedCrm(client:pg.ClientBase) {
  for (let retry=0;;) {
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='30s'");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('crm:publication-baseline',0))");
      const {rows:[state]}=await client.query("SELECT complete FROM crm_movement_baseline_progress WHERE singleton FOR UPDATE");
      if (!state) {
        // Do not invent a new history boundary if the checkpoint was lost.
        const {rows:[prior]}=await client.query("SELECT EXISTS(SELECT FROM crm_movement_coverage) OR EXISTS(SELECT FROM crm_deal_movements WHERE event_kind='baseline') AS found");
        if (prior.found) throw new Error("Missing CRM movement checkpoint with existing history");
        await client.query("INSERT INTO crm_movement_coverage(singleton,started_at) VALUES(true,clock_timestamp())");
        await client.query("INSERT INTO crm_movement_baseline_progress(singleton,high_water) SELECT true,coalesce(max(id),0) FROM deals");
      }
      if (state && !(await client.query("SELECT FROM crm_movement_coverage WHERE singleton")).rowCount)
        throw new Error("Missing CRM movement coverage with existing checkpoint");
      await client.query("INSERT INTO crm_attribution_coverage(singleton) VALUES(true) ON CONFLICT DO NOTHING");
      await client.query("INSERT INTO crm_inbox_backfill_progress(source) VALUES('canonical'),('audit'),('site') ON CONFLICT DO NOTHING");
      if (state?.complete) {
        await client.query("COMMIT");
        return;
      }
      // Complete the same bounded stewardship backfill before marking the
      // movement checkpoint complete. Later intentional unassignments persist.
      const stewards=await client.query(`WITH batch AS (
        SELECT id FROM companies WHERE steward_user_id IS NULL AND created_by_user_id IS NOT NULL
        ORDER BY id LIMIT 1000 FOR UPDATE)
        UPDATE companies c SET steward_user_id=c.created_by_user_id FROM batch WHERE c.id=batch.id`);
      const done=!stewards.rowCount && await recordMovementBatch(client,1000);
      await client.query("COMMIT");
      if (done) return;
      retry=0;
    } catch (error:any) {
      await client.query("ROLLBACK").catch(()=>undefined);
      if (!["55P03","40P01","40001"].includes(error.code)||++retry>=5) throw error;
      await new Promise(resolve=>setTimeout(resolve,150*retry));
    }
  }
}
