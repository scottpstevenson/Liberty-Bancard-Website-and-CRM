import {readFileSync} from "node:fs";
import {pool} from "../../server/db";
import {getGhlSyncControl, patchGhlSyncControl} from "../../server/services/ghl-sync-control";
import {verifyBuild, digest} from "../../server/database-release";
import {repair} from "./repair";
import adoption from "../../server/database-adoption.json";
import census from "./census.json";
import assert from "node:assert/strict";

// Use the same epoch checks, drain and audit trail as the production control.
// Do not start the web server or provider jobs for a maintenance operation.
export async function operate(mode:"rehearse"|"apply") {
  verifyBuild();
  if(mode==="apply" && !adoption.review.trim()) throw Error("Unreviewed adoption");
  const c=await pool.connect();
  const actor="liberty-database-reconciliation-20261227";
  try {
    const guard=await c.query(`SELECT inet_server_addr() IS NULL AND current_database() ~ '^restored_[a-f0-9]{20}$' AND current_setting('listen_addresses')='' AS local`);
    if(mode==="rehearse" && guard.rows[0].local!==true) throw Error("Expected private restored target");
    if(mode==="apply"){
      const url=new URL(process.env.DATABASE_URL!);
      if(guard.rows[0].local || url.search!=="?sslmode=verify-full" ||
         digest(url.hostname+":"+(url.port||"5432")+url.pathname)!==process.env.LIBERTY_RELEASE_TARGET_SHA256)
        throw Error("Production target mismatch");
    }
    const ledger=await c.query("SELECT created_at::text||'/'||hash AS pair FROM drizzle.__drizzle_migrations");
    if(digest(JSON.stringify(ledger.rows.map(v=>v.pair).sort()))!==census.ledger)
      throw Error("Unrecognized history before pause");
    const view=readFileSync("scripts/db-reconcile/reader.sql","utf8");
    const proof=view.slice(view.indexOf("(WITH cohort AS MATERIALIZED"),view.indexOf(" AS protected_queue,"));
    if (!proof.startsWith("(WITH cohort AS MATERIALIZED") || !proof.endsWith("FROM cohort)")) throw Error("Missing protected cohort query");
    const verifyQueue=async()=>{
      const result=await c.query("SELECT "+proof+" AS intact");
      if(result.rows[0]?.intact!==true) throw Error("Protected queue changed");
    };
    await verifyQueue();
    const before=await getGhlSyncControl();
    const same=await c.query(`SELECT value=$1::jsonb AS same FROM system_settings WHERE key='ghlSyncControl'`,[JSON.stringify(before)]);
    if(same.rows[0]?.same!==true || before.enabled || !before.permissionsEnabled || before.transitioning)
      throw Error("Unexpected consent control state");
    const paused={...before,permissionsEnabled:false,epoch:before.epoch+2};
    const restored={...before,epoch:before.epoch+4};
    const start=Date.now();
    try {
      const current=await patchGhlSyncControl({expectedEpoch:before.epoch,permissionsEnabled:false},actor);
      assert.deepEqual(current,paused);
      return await repair(c,mode);
    } finally {
      const current=await getGhlSyncControl();
      if(current.epoch===paused.epoch && !current.transitioning && !current.enabled && !current.permissionsEnabled) {
        await patchGhlSyncControl({expectedEpoch:paused.epoch,permissionsEnabled:true},actor);
      } else if (current.epoch===before.epoch+1 && current.transitioning && !current.enabled && current.permissionsEnabled) {
        // A drain failure can leave the application's first transition committed.
        // Re-enter its supported CAS path only for the unchanged original state.
        assert.deepEqual(current,{...before,epoch:before.epoch+1,transitioning:true});
        await patchGhlSyncControl({expectedEpoch:current.epoch,permissionsEnabled:true},actor);
        restored.epoch=current.epoch+2;
      } else if(current.epoch===before.epoch) restored.epoch=before.epoch;
      const final=await getGhlSyncControl();
      assert.deepEqual(final,restored);
      await verifyQueue();
      console.log("Consent restored, CRM exports disabled. Pause window (ms)",Date.now()-start);
    }
  } finally {c.release();}
}
