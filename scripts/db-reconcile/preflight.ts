// Release build runs before the candidate replaces any serving instance.
// Never silently use the workspace DATABASE_URL (development on Replit).
import pg from "pg";
import {verifyPublishSource} from "./publish-source";
import {verifyBuild,verifyTarget} from "../../server/database-release";
import {createHash} from "node:crypto";
export async function preflight() {
  verifyBuild();
  verifyPublishSource();
  const url=process.env.LIBERTY_RELEASE_DATABASE_URL;
  const pin=process.env.LIBERTY_RELEASE_TARGET_SHA256;
  if (!url || !pin) throw Error("Missing dedicated read-only production connection or target pin");
  const target=new URL(url);
  if (target.protocol!=="postgresql:" && target.protocol!=="postgres:") throw Error("Invalid production connection");
  if (target.search || target.hash || !target.hostname || target.pathname.length<2) throw Error("Use an explicit release endpoint without overrides");
  const identity=target.hostname+":"+(target.port||"5432")+target.pathname;
  if (createHash("sha256").update(identity).digest("hex")!==pin) throw Error("Release target identity mismatch");
  const pool=new pg.Pool({connectionString:url,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,
    options:"-c default_transaction_read_only=on -c statement_timeout=12000"});
  try {
    const pending=await verifyTarget(pool,true,"preflight");
    console.log("[DatabaseRelease] Reviewed migrations pending:",pending);
  } finally {await pool.end();}
}
preflight().then(()=>console.log("[DatabaseRelease] Candidate preflight passed")).catch(error=>{
  console.error("[DatabaseRelease] ALERT release blocked",error instanceof Error && /^(Database release blocked:|Missing dedicated|Release target identity|Database release contract stale)/.test(error.message)?error.message:"verification incomplete");
  process.exitCode=1;
});
