import shapes from "./restore-shapes.json";
import { verifyEffects } from "./verify-effects";
import { readFileSync } from "node:fs";
import type { PoolClient } from "pg";
import { compare, digest, readCatalog, verifyBuild } from "../../server/database-release";
import census from "./census.json";
import adoption from "../../server/database-adoption.json";

const body = (file:string) => readFileSync("scripts/db-reconcile/"+file+".sql","utf8");
export async function repair(c:PoolClient, mode:"rehearse"|"apply") {
  verifyBuild();
  if (mode === "apply" && !adoption.review.trim()) throw Error("Independent reconciliation review missing");
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='60s'; SET LOCAL idle_in_transaction_session_timeout='30s'; SET LOCAL search_path=pg_catalog,public");
    const target=(await c.query("SELECT inet_server_addr() IS NULL AND current_database() ~ '^restored_[a-f0-9]{20}$' AS local")).rows[0];
    if (mode==="rehearse") {
      if (!target.local) throw Error("Rehearsal requires private restored database");
    }
    await c.query(body("hold"));
    await c.query("LOCK TABLE drizzle.__drizzle_migrations IN SHARE MODE");
    const before = await c.query("SELECT created_at::text||'/'||hash AS pair FROM drizzle.__drizzle_migrations");
    if(digest(JSON.stringify(before.rows.map(x=>x.pair).sort()))!==census.ledger) throw Error("Unexpected migration history");
    for (let i=0;i<(mode==="rehearse"?2:1);i++) {
      for(const file of ["structures/repair","metadata","native/repair","current-effects","legacy-hold","covering-index","recipient-rule","analytics-index"]) {
        await c.query(body(file));
      }
    }
    await c.query(body("reader"));
    const evidence=await verifyEffects(c);
    const groups=await readCatalog(c);
    if (!groups.effects.includes("protected_queue") || digest(JSON.stringify(groups.journal))!==census.ledger)
      throw Error("Protected cohort or history changed");
    // PostgreSQL 16 gives a nonsuperuser creator ADMIN but not SET.
    const needsSet=!(await c.query("SELECT pg_has_role(current_user,'liberty_release_reader','SET') AS permitted")).rows[0].permitted;
    if(needsSet) await c.query("GRANT liberty_release_reader TO CURRENT_USER WITH SET TRUE, INHERIT FALSE");
    await c.query("SET LOCAL ROLE liberty_release_reader");
    const limited=await readCatalog(c,true);
    const authority=await c.query(`SELECT has_schema_privilege(current_user,'public','CREATE') OR
      EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m')
      AND has_table_privilege(current_user,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')) AS broad`);
    if(authority.rows[0].broad!==false || JSON.stringify(limited)!==JSON.stringify(groups))
      throw Error("Excessive reader access or mismatched reader results");
    await c.query("RESET ROLE");
    if(needsSet) await c.query("REVOKE SET OPTION FOR liberty_release_reader FROM CURRENT_USER");
    await c.query(body("hold"));
    if(mode==="rehearse") {
      // Project only the six verified pg_dump render changes back to their
      // original production fingerprints. Never loosen the live comparison.
      for(const kind of ["trig","types"] as const) {
        for(const pair of shapes[kind]) {
          const ix=groups[kind].indexOf(digest(JSON.stringify(pair.restored)));
          if(ix<0) throw Error("Restored catalog shape changed");
          groups[kind][ix]=digest(JSON.stringify(pair.source));
        }
        groups[kind].sort();
      }
    }
    if(mode==="apply") {
      compare(groups);
      await c.query("COMMIT");
    } else {
      await c.query("ROLLBACK");
    }
    return {groups,evidence};
  } catch(e) {
    await c.query("ROLLBACK").catch(()=>{});
    throw e;
  }
}
