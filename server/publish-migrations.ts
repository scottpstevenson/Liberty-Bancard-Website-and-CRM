import pg, { type PoolClient } from "pg";
import { checkIndexNames, readCatalog, releaseStage, productionBase } from "./database-release";
import { checkPlan, digest, publishPlan, statements, type Step } from "./publish-plan";

// Public identity pins, never credentials. A Neon proxy terminates client TLS,
// so verify the peer in node-postgres and the actual branch in the transaction.
const endpoint = "e4480e7bc7e6323afc2c3e1bba63b41ca390e828b9056cf70c6f5b24d94c5bfd";
const branch = "929818275fd198d4fa52f51ff6f776bbd056ffbdc1bb2e948cca6603dc315486";
export function writerOptions(url:string) {
  const u = new URL(url);
  if (!["postgresql:","postgres:"].includes(u.protocol) || u.hash || (u.port && u.port !== "5432")
    || u.pathname !== "/neondb" || u.username !== "neondb_owner" || !u.password
    || digest(u.hostname.replace("-pooler.", ".")) !== endpoint
    || Array.from(u.searchParams).some(([k,v])=>!(k==="sslmode" && ["require","verify-full"].includes(v))
      && !(k==="channel_binding" && v==="require"))) throw Error("Unrecognized deployment endpoint");
  return {host:u.hostname,port:5432,database:"neondb",user:u.username,password:decodeURIComponent(u.password),
    ssl:{rejectUnauthorized:true},enableChannelBinding:true,connectionTimeoutMillis:5000,max:1};
}

export async function pinTarget(c:PoolClient) {
  const result = await c.query(`SELECT current_setting('neon.project_id') AS project,
    current_setting('neon.branch_id') AS branch, current_database() AS db, current_user AS owner`);
  const row = result.rows[0];
  if (row.owner!=="neondb_owner" || digest([row.project,row.branch,row.db].join("/"))!==branch)
    throw Error("Production branch mismatch");
}

async function hold(c:PoolClient) {
  await c.query("SELECT pg_advisory_xact_lock(73190421)");
  await c.query(`LOCK TABLE public.contact_provider_projections, public.ghl_projection_operations,
    public.system_settings IN SHARE MODE NOWAIT`);
  const {rows} = await c.query(`SELECT EXISTS(SELECT FROM pg_event_trigger WHERE evtenabled<>'D')
    OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='drizzle.__drizzle_migrations'::regclass AND NOT tgisinternal)
    OR EXISTS(SELECT FROM pg_rewrite WHERE ev_class='drizzle.__drizzle_migrations'::regclass)
    OR (SELECT count(*)<>3 OR count(*) FILTER (WHERE
        (a.attname='id' AND a.atttypid='integer'::regtype AND
          pg_get_expr(d.adbin,d.adrelid)=$$nextval('drizzle.__drizzle_migrations_id_seq'::regclass)$$)
        OR (a.attname='hash' AND a.atttypid='text'::regtype AND d.oid IS NULL)
        OR (a.attname='created_at' AND a.atttypid='bigint'::regtype AND d.oid IS NULL))<>3
      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE a.attrelid='drizzle.__drizzle_migrations'::regclass AND a.attnum>0 AND NOT a.attisdropped)
    OR NOT EXISTS(SELECT FROM pg_class WHERE oid='drizzle.__drizzle_migrations'::regclass
       AND relkind='r' AND NOT relrowsecurity AND NOT relhassubclass)
    AS unsafe`);
  if (rows[0].unsafe) throw Error("Unexpected database hooks");
}

async function queue(c:PoolClient) {
  const {rows} = await c.query(`SELECT
    (SELECT md5(string_agg(concat_ws('/',id,contact_id,dispatch_count,state),',' ORDER BY id))
      FROM public.contact_provider_projections WHERE provider='ghl') AS dispatches,
    (SELECT md5(string_agg(concat_ws('/',id,projection_id,contact_id,state),',' ORDER BY id))
      FROM public.ghl_projection_operations) AS operations,
    (SELECT md5(string_agg(key || value::text,',' ORDER BY key)) FROM public.system_settings
      WHERE key IN ('ghlSyncControl','ghl_export_policy')) AS controls`);
  return JSON.stringify(rows[0]);
}

// The deployment entry point below always supplies the embedded plan and live pins.
// Tests exercise this transaction with a disposable database and synthetic evidence.
export async function migrateTransaction(c:PoolClient, plan:Step[], identify:(c:PoolClient)=>Promise<void>,
  base=productionBase, inspect=readCatalog) {
  const steps = checkPlan(plan);
  await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  try {
    await c.query(`SET LOCAL search_path=pg_catalog,public; SET LOCAL lock_timeout='3s';
      SET LOCAL statement_timeout='12s'; SET LOCAL idle_in_transaction_session_timeout='15s'`);
    await identify(c);
    // Wait for a competing publisher before taking the first history snapshot.
    await c.query("SET LOCAL lock_timeout='35s'; SET LOCAL statement_timeout='36s'");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended('liberty:journal-migrations',0))");
    await c.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='12s'");
    await c.query("LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE");
    const start = releaseStage(await inspect(c),steps,base);
    await checkIndexNames(c,steps.slice(0,start));
    if (start < steps.length) {
      const deadline = Date.now()+30000;
      await hold(c);
      const before = await queue(c);
      if (releaseStage(await inspect(c),steps,base)!==start) throw Error("State changed while locking");
      for (let i=start;i<steps.length;i++) {
        const step = steps[i];
        for (const sql of statements(step.operations)) {
          if (Date.now()>deadline) throw Error("Publish transaction budget exceeded");
          await c.query(sql);
        }
        const {rowCount} = await c.query(
          "INSERT INTO drizzle.__drizzle_migrations (hash,created_at) VALUES ($1,$2)",[step.hash,step.when]);
        if (rowCount!==1 || releaseStage(await inspect(c),steps,base)!==i+1)
          throw Error("Migration postcondition failed");
        await checkIndexNames(c,[step]);
      }
      if (await queue(c)!==before || Date.now()>deadline) throw Error("Publish transaction postcondition failed");
    }
    if ((await c.query("COMMIT")).command!=="COMMIT") throw Error("Commit refused");
    return steps.length-start;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  }
}

export async function migratePublishedDatabase(alert:(message:string)=>void) {
  if (!publishPlan.length) return 0;
  try {
    const sha = process.env.SFP_PUBLISH_ARTIFACT_SHA;
    if (process.env.NODE_ENV!=="production" || process.env.REPLIT_DEPLOYMENT!=="1"
        || !sha || !/^[a-f0-9]{40}$/.test(sha) || process.env.RELEASE_SHA!==sha)
      throw Error("Unverified production artifact");
    const pool = new pg.Pool(writerOptions(process.env.DATABASE_URL ?? ""));
    try {
      const c = await pool.connect();
      try { return await migrateTransaction(c,publishPlan,pinTarget); }
      finally { c.release(true); }
    } finally { await pool.end(); }
  } catch (error) {
    const code = (error as {code?:string})?.code;
    const detail = error instanceof Error && error.message.startsWith("Database release blocked:")
      ? error.message : "Database release blocked: reviewed production migration failed" +
        (code && /^[0-9A-Z]{5}$/.test(code) ? " ("+code+")" : "");
    alert(detail);
    throw Error(detail);
  }
}
