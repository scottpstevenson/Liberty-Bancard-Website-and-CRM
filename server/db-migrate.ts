/**
 * db-migrate.ts
 *
 * Drizzle-kit native migration runner with baseline support for existing databases.
 *
 * How the drizzle migrator works:
 *   It reads the most recent row from `drizzle.__drizzle_migrations` (by created_at DESC).
 *   For each migration in the journal, it applies the migration only if
 *   `migration.folderMillis > lastApplied.created_at`.
 *
 * Baseline strategy (for databases that pre-date the drizzle migration system):
 *   All journal entries with `when <= BASELINE_WHEN` represent migrations that were
 *   already applied to the database via the old raw-SQL startup runner. We insert
 *   their SHA-256 hashes into `drizzle.__drizzle_migrations` so the migrator treats
 *   them as already applied.
 *
 *   The highest `when` value among pre-existing migrations is BASELINE_WHEN
 *   (1777739833710, from journal entry 0005_shallow_stepford_cuckoos). The
 *   consolidation migration `0014_startup_sql_consolidation` has `when =
 *   BASELINE_WHEN + 1` so it is the only migration that runs on an existing DB.
 *
 *   The consolidation migration itself uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS
 *   throughout, including coverage for `user_sessions` and `ai_audit_logs` extensions
 *   from journal entries 0012_user_sessions and 0013_ai_audit_observability, so schema
 *   convergence is guaranteed regardless of which individual pre-drizzle migrations
 *   were applied.
 *
 *   On a fresh database (no contacts table), all migrations run in order — no
 *   baselining occurs.
 *
 *   On subsequent runs after the baseline is established, no new rows are inserted
 *   and the migrator finds `lastApplied.created_at >= BASELINE_WHEN`, so nothing runs
 *   until a genuinely new migration file is added to the journal.
 *
 * Guarded Phase 3 migration (0054):
 *   Migration 0054 (tasks_sla_stalling_active_unique partial unique index) is NOT in
 *   the Drizzle journal. It is applied by applyPhase3IndexIfReady() ONLY after verifying
 *   zero active+incomplete SLA task conflicts exist. If conflicts remain (Phase 2 backfill
 *   not yet run), the migration is deferred with a startup warning and the SLA worker
 *   continues on its pre-Phase-4 path. This enforces the deployment order requirement:
 *     Phase 1 (0053) → Phase 2 (backfill) → Phase 3 (0054) → Phase 4 (ON CONFLICT).
 */

import { drizzle } from "drizzle-orm/node-postgres";
import { applyJournalPhases } from "./migration-phases";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import pg from "pg";
import { pool } from "./db";
import {
  assertSnapshotTargetIsEmpty,
  verifyOrCompleteFreshSnapshotFoundation,
} from "./fresh-snapshot-completion";

const { Client: PgClient } = pg;

const db = drizzle(pool);

const MIGRATIONS_FOLDER = path.join(process.cwd(), "migrations");
// Guarded migrations are SQL files intentionally kept outside the Drizzle journal
// because they have runtime precondition checks. drizzle-kit does not scan
// subdirectories, so files here are invisible to automatic migration generation.
const GUARDED_MIGRATIONS_FOLDER = path.join(MIGRATIONS_FOLDER, "guarded");

const DRIZZLE_SCHEMA = "drizzle";
const DRIZZLE_TABLE = "__drizzle_migrations";

/**
 * The maximum `when` value among all journal entries that already exist in the
 * database (i.e., all entries except `0014_startup_sql_consolidation`).
 * The consolidation migration's `when` = BASELINE_WHEN + 1 in the journal.
 */
const BASELINE_WHEN = 1777739833710;
const CI_SNAPSHOT_TAG = "0109_fearless_starhawk";
const DEFERRED_GHL_MIGRATION_TAG = "0106_deferred_ghl_enrollments";

// Synthetic `when` value used to record 0054 in drizzle_migrations when we
// apply it manually. Must be higher than 0053's `when` (1784600000000).
const PHASE3_INDEX_WHEN = 1784700000000;

const PHASE3_INDEX_TAG = "0054_sla_task_stalling_unique_index";
const PHASE3_INDEX_NAME = "tasks_sla_stalling_active_unique";

function computeMigrationHash(tag: string): string | null {
  // Check the guarded subfolder first (for intentionally-gated migrations like 0054).
  const guardedPath = path.join(GUARDED_MIGRATIONS_FOLDER, `${tag}.sql`);
  const filePath = fs.existsSync(guardedPath)
    ? guardedPath
    : path.join(MIGRATIONS_FOLDER, `${tag}.sql`);
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, "utf8");
  return crypto.createHash("sha256").update(content).digest("hex");
}

/**
 * Guarded Phase 3 migration: apply the partial unique index on tasks only when
 * Phase 2 backfill preconditions are verified (zero active+incomplete SLA conflicts).
 *
 * Precondition check (KILL LINE):
 *   SELECT deal_id, COUNT(*) FROM tasks
 *   WHERE source='sla' AND automation_key='stalling-deal-follow-up'
 *     AND deleted_at IS NULL AND completed_at IS NULL AND deal_id IS NOT NULL
 *   GROUP BY deal_id HAVING COUNT(*) > 1
 *   must return zero rows before 0054 is applied.
 *
 * Behaviour:
 *   - Index already present → logs confirmation, no-op.
 *   - Not present, zero conflicts → applies 0054 SQL, records hash in drizzle_migrations.
 *   - Not present, conflicts remain → logs STARTUP WARNING, defers; SLA worker stays
 *     on pre-Phase-4 path (isPhase3IndexPresent() returns false).
 */
async function applyPhase3IndexIfReady(): Promise<void> {
  const client = await connectWithRetry() as any;
  try {
    // 1. Check if the index already exists (idempotent).
    const { rows: indexRows } = await client.query(`
      SELECT 1 AS exists FROM pg_indexes
      WHERE indexname = $1 LIMIT 1
    `, [PHASE3_INDEX_NAME]);

    if (indexRows.length > 0) {
      console.log(`[DB Migrate] Phase 3 index '${PHASE3_INDEX_NAME}' already present.`);
      return;
    }

    // 2. Check precondition: zero active+incomplete SLA stalling conflicts.
    const { rows: conflictRows } = await client.query(`
      SELECT deal_id, COUNT(*) AS cnt
      FROM tasks
      WHERE source = 'sla'
        AND automation_key = 'stalling-deal-follow-up'
        AND deleted_at IS NULL
        AND completed_at IS NULL
        AND deal_id IS NOT NULL
      GROUP BY deal_id
      HAVING COUNT(*) > 1
    `);

    if (conflictRows.length > 0) {
      // KILL LINE: do not apply 0054 while conflicts exist.
      console.warn(
        `[DB Migrate] PHASE 3 DEFERRED: ${conflictRows.length} deal(s) have multiple active+incomplete SLA stalling tasks. ` +
        `Migration 0054 (${PHASE3_INDEX_NAME}) will NOT be applied until conflicts are resolved. ` +
        `Run: npx tsx scripts/backfill-sla-task-identity.ts — then restart the application.`
      );
      console.warn(`[DB Migrate] Conflicting deal_id(s): ${conflictRows.map((r: any) => r.deal_id).join(", ")}`);
      return;
    }

    // Also check for legacy unclean rows (unstamped SLA tasks that would violate the index).
    const { rows: legacyRows } = await client.query(`
      SELECT COUNT(*) AS cnt FROM tasks
      WHERE title ~ '^Follow up on stalling Deal #[0-9]+$'
        AND source IS NULL
        AND deleted_at IS NULL
        AND completed_at IS NULL
    `);
    const legacyCount = parseInt(legacyRows[0]?.cnt ?? "0", 10);
    if (legacyCount > 0) {
      console.warn(
        `[DB Migrate] PHASE 3 DEFERRED: ${legacyCount} legacy SLA task(s) lack source/automation_key stamps. ` +
        `Run: npx tsx scripts/backfill-sla-task-identity.ts — then restart.`
      );
      return;
    }

    // 3. Precondition met: apply 0054 SQL directly (file lives in guarded/ subfolder).
    const sqlPath = path.join(GUARDED_MIGRATIONS_FOLDER, `${PHASE3_INDEX_TAG}.sql`);
    if (!fs.existsSync(sqlPath)) {
      console.error(`[DB Migrate] PHASE 3 ERROR: SQL file not found at ${sqlPath}`);
      return;
    }
    const sql = fs.readFileSync(sqlPath, "utf8");

    console.log(`[DB Migrate] Phase 3 preconditions verified (0 conflicts, 0 legacy rows). Applying ${PHASE3_INDEX_TAG}...`);
    await client.query(sql);

    // 4. Record the hash in drizzle_migrations so the migrator treats it as applied.
    const hash = computeMigrationHash(PHASE3_INDEX_TAG);
    if (hash) {
      await client.query(
        `INSERT INTO "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" (hash, created_at) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [hash, PHASE3_INDEX_WHEN]
      );
    }

    console.log(`[DB Migrate] Phase 3 index '${PHASE3_INDEX_NAME}' applied successfully. SLA worker will use conflict-safe ON CONFLICT path.`);
  } finally {
    client.release();
  }
}

/**
 * Attempt pool.connect() up to maxAttempts times, sleeping retryDelayMs between
 * tries. ETIMEDOUT / ECONNRESET / ECONNREFUSED are treated as transient — common
 * on Neon serverless where the first connection after an idle period can time out.
 */
async function connectWithRetry(
  maxAttempts = 4,
  retryDelayMs = 5000,
): Promise<any> {
  let lastErr: Error | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await pool.connect();
    } catch (err: any) {
      lastErr = err as Error;
      const msg: string = (err?.message ?? "").toLowerCase();
      const isTransient =
        msg.includes("etimedout") ||
        msg.includes("econnreset") ||
        msg.includes("econnrefused") ||
        msg.includes("connection terminated") ||
        msg.includes("timeout");
      if (!isTransient || attempt === maxAttempts) throw err;
      console.warn(
        `[DB Migrate] pool.connect() transient error on attempt ${attempt}/${maxAttempts}: ${err.message}. ` +
        `Retrying in ${retryDelayMs / 1000}s…`,
      );
      await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  throw lastErr;
}

export async function runDrizzleMigrations(): Promise<void> {
  const client = await connectWithRetry();
  try {
    // Ensure the drizzle schema and migrations tracking table exist.
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${DRIZZLE_SCHEMA}"`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" (
        id SERIAL PRIMARY KEY,
        hash TEXT NOT NULL,
        created_at BIGINT
      )
    `);

    // Only a complete canonical snapshot may be baselined. A partially upgraded
    // legacy schema is refused rather than silently skipping required DDL.
    const { rows: fingerprint } = await client.query(`
      SELECT
        to_regclass('public.contacts') IS NOT NULL AS contacts,
        to_regclass('public.deals') IS NOT NULL AS deals,
        to_regclass('public.users') IS NOT NULL AS users,
        to_regclass('public.tasks') IS NOT NULL AS tasks
    `);
    const snapshotTables = ["contacts", "deals", "users", "tasks"] as const;
    const presentCount = snapshotTables.filter((table) => fingerprint[0]?.[table]).length;
    if (presentCount > 0 && presentCount < snapshotTables.length) {
      throw new Error(
        `[DB Migrate] Refusing partial legacy schema (${presentCount}/${snapshotTables.length} snapshot tables present). ` +
        "Restore or explicitly upgrade the database before BT-06 migration baselining."
      );
    }
    let isExistingDatabase = presentCount === snapshotTables.length;
    let appliedFreshSnapshot = false;
    // A fresh database must start from the canonical snapshot too: both early
    // historical files and 0109 contain bare CREATE TABLE statements. Applying
    // the snapshot once, then journaling it by index, avoids replay collisions.
    if (!isExistingDatabase) {
      await assertSnapshotTargetIsEmpty(client);
      const snapshotPath = path.join(MIGRATIONS_FOLDER, `${CI_SNAPSHOT_TAG}.sql`);
      if (!fs.existsSync(snapshotPath)) throw new Error(`Snapshot SQL missing: ${snapshotPath}`);
      await client.query(fs.readFileSync(snapshotPath, "utf8"));
      isExistingDatabase = true;
      appliedFreshSnapshot = true;
      console.log(`[DB Migrate] Applied canonical ${CI_SNAPSHOT_TAG} snapshot to empty database.`);
    }

    // 0109 accidentally omitted the idempotent 0076 foundation tables. Complete
    // only a snapshot applied by this invocation. Existing databases are checked
    // for drift and fail closed rather than being silently repaired.
    await verifyOrCompleteFreshSnapshotFoundation(client, appliedFreshSnapshot);
    const { rows: deferredGhlFingerprint } = await client.query(
      `SELECT to_regclass('public.deferred_ghl_enrollments') IS NOT NULL AS present`,
    );
    if (!deferredGhlFingerprint[0]?.present) {
      if (!appliedFreshSnapshot) {
        throw new Error(
          "[DB Migrate] Existing database is missing deferred_ghl_enrollments; refusing silent repair.",
        );
      }
      const deferredGhlPath = path.join(
        MIGRATIONS_FOLDER,
        `${DEFERRED_GHL_MIGRATION_TAG}.sql`,
      );
      if (!fs.existsSync(deferredGhlPath)) {
        throw new Error(`Snapshot completion SQL missing: ${deferredGhlPath}`);
      }
      await client.query(fs.readFileSync(deferredGhlPath, "utf8"));
      console.log(
        `[DB Migrate] Completed fresh ${CI_SNAPSHOT_TAG} with ${DEFERRED_GHL_MIGRATION_TAG}.`,
      );
    }

    if (isExistingDatabase) {
      // Read the journal and baseline all entries with when <= BASELINE_WHEN.
      // These represent migrations applied by the old raw-SQL runner — we record
      // their hashes so the drizzle migrator treats them as already applied.
      const journalPath = path.join(MIGRATIONS_FOLDER, "meta/_journal.json");
      const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
        entries: Array<{ idx: number; tag: string; when: number }>;
      };

      // Existing databases already contain the canonical 0109 schema snapshot.
      // Baseline by journal position (not timestamp: the journal is historical
      // and non-monotonic) so Drizzle never replays its bare CREATE TABLEs.
      const snapshotEntry = journal.entries.find((e) => e.tag === CI_SNAPSHOT_TAG);
      // The journal was historically written out of timestamp order. A schema
      // snapshot represents all entries by journal position, not just entries
      // whose timestamp happens to precede its timestamp.
      if (!snapshotEntry) throw new Error(`Missing required snapshot migration '${CI_SNAPSHOT_TAG}'.`);
      const entriesToBaseline = journal.entries.filter((e) => e.idx <= snapshotEntry.idx);
      const baselineWhen = Math.max(...entriesToBaseline.map((entry) => entry.when));

      // Fetch all hashes already recorded so we can skip duplicates.
      const { rows: existing } = await client.query(
        `SELECT hash FROM "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}"`
      );
      const existingHashes = new Set(existing.map((r: any) => r.hash));

      let inserted = 0;
      for (const entry of entriesToBaseline) {
        const hash = computeMigrationHash(entry.tag);
        if (!hash || existingHashes.has(hash)) continue;

        await client.query(
          `INSERT INTO "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" (hash, created_at) VALUES ($1, $2)`,
          [hash, entry.when]
        );
        existingHashes.add(hash);
        inserted++;
      }

      if (inserted > 0) {
        console.log(`[DB Migrate] Baselined ${inserted} pre-existing migration(s) — only new migrations will be applied.`);
      }

      // Safety net: ensure the high-water mark is at BASELINE_WHEN so migrations
      // 0000–0005 (which have timestamps larger than 0006–0013) cannot slip through.
      const { rows: latestRow } = await client.query(
        `SELECT created_at FROM "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" ORDER BY created_at DESC LIMIT 1`
      );
      const latestWhen = latestRow[0]?.created_at ? Number(latestRow[0].created_at) : 0;

      if (latestWhen < baselineWhen) {
        // This happens when entriesToBaseline doesn't include an entry at BASELINE_WHEN
        // (e.g., the 0005 file is missing). Insert a synthetic sentinel so the migrator
        // does not attempt to apply any pre-consolidation migration.
        await client.query(
          `INSERT INTO "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" (hash, created_at) VALUES ($1, $2)`,
          [`baseline-sentinel-${baselineWhen}`, baselineWhen]
        );
        console.log(`[DB Migrate] Inserted baseline sentinel at ${baselineWhen}.`);
      }

      // Production convergence baseline (post-snapshot, pre-SFP).
      //
      // Some post-snapshot migrations may have been applied by earlier production
      // deploys without every corresponding ledger hash being recorded. Missing
      // hashes after the proven boundary remain pending so the Drizzle migrator
      // can apply genuine prerequisites in order (and fail visibly on real drift).
      //
      // Sentinel: `contact_business_link_candidates` was created by migration 0172.
      // Its presence proves only the conservative boundary through that migration.
      // It is not a schema fingerprint for later migrations (notably 0271–0274),
      // so never use it to baseline their hashes. Existing exact ledger hashes
      // remain authoritative; the migrator applies later missing journal entries
      // in order rather than hiding absent prerequisites behind fabricated rows.
      const PROD_CONVERGENCE_THROUGH_TAG = "0172_cro02_reviewed_contact_business_links";
      const convergenceBoundary = journal.entries.find(
        (entry) => entry.tag === PROD_CONVERGENCE_THROUGH_TAG,
      );
      if (!convergenceBoundary) {
        throw new Error(
          `[DB Migrate] Production convergence boundary migration '${PROD_CONVERGENCE_THROUGH_TAG}' is missing from the journal.`,
        );
      }
      const { rows: cblcSentinel } = await client.query(
        `SELECT to_regclass('public.contact_business_link_candidates') IS NOT NULL AS present`
      );
      if (cblcSentinel[0]?.present) {
        // Re-fetch existingHashes in case it was modified above.
        const { rows: existingNow } = await client.query(
          `SELECT hash FROM "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}"`
        );
        const existingHashesNow = new Set(existingNow.map((r: any) => r.hash));

        const postSnapshotEntries = journal.entries.filter(
          (e) => e.idx > snapshotEntry.idx && e.idx <= convergenceBoundary.idx
        );
        let convergenceInserted = 0;
        for (const entry of postSnapshotEntries) {
          const hash = computeMigrationHash(entry.tag);
          if (!hash || existingHashesNow.has(hash)) continue;
          await client.query(
            `INSERT INTO "${DRIZZLE_SCHEMA}"."${DRIZZLE_TABLE}" (hash, created_at) VALUES ($1, $2)`,
            [hash, entry.when]
          );
          existingHashesNow.add(hash);
          convergenceInserted++;
        }
        if (convergenceInserted > 0) {
          console.log(
            `[DB Migrate] Production convergence: baselined ${convergenceInserted} post-snapshot migration(s) through ${PROD_CONVERGENCE_THROUGH_TAG}.`
          );
        }
      }
    }
  } finally {
    client.release();
  }

  // Apply all journal-registered migrations using a dedicated Client (not the shared
  // pool) so we can disable the 30s statement_timeout that pool.on("connect") sets.
  // DDL operations like CREATE INDEX on large tables (150K+ contacts) can exceed
  // 30 s, causing a statement timeout that crashes the server before it can serve
  // the health probe — preventing every production deploy from succeeding.
  const migrationClient = new PgClient({
    connectionString: process.env.DATABASE_URL,
  });
  // A migration that skips a step says so with RAISE WARNING (code 01000), which would otherwise never be printed.
  migrationClient.on("notice", (notice: { code?: string; message?: string }) => {
    if (notice.code === "01000") console.warn("[DB Migrate] WARNING", notice.message);
  });
  await migrationClient.connect();
  try {
    await migrationClient.query("SET statement_timeout = 0");
    await applyJournalPhases(migrationClient, MIGRATIONS_FOLDER, { observe: event => {
      console.log("[DB Migrate] phase", JSON.stringify(event));
    } });
  } finally {
    await migrationClient.end().catch(() => {});
  }
  console.log("[DB Migrate] All Drizzle journal migrations up to date.");

  // Idempotent guard: ensure contacts.assigned_to exists regardless of migration history.
  // This column was added in 0110_contact_assigned_to.sql but the migration may have
  // been recorded as applied in drizzle.__drizzle_migrations without the DDL executing.
  try {
    const guard = await connectWithRetry();
    try {
      await guard.query("SET lock_timeout = '1500ms'");
      await guard.query(`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS "assigned_to" text`);
      await guard.query(`CREATE INDEX IF NOT EXISTS contacts_assigned_to_idx ON contacts ("assigned_to")`);
    } finally {
      await guard.query("SET lock_timeout = DEFAULT").catch(()=>{});
      guard.release();
    }
  } catch (e: any) {
    console.warn("[DB Migrate] contacts.assigned_to guard skipped:", e.message);
  }

  // Apply Phase 3 (0054) only after verifying Phase 2 backfill preconditions.
  // This call is a no-op if the index already exists or if conflicts remain.
  await applyPhase3IndexIfReady();

  // All canonical DDL/journal checks above still run in disposable certification.
  // Optional content bootstrap is not migration proof and can invoke embeddings.
  // Tests own their fixtures; never seed or call that provider boundary in test.
  if (process.env.NODE_ENV === "test") {
    console.log("[DB Migrate] Test schema complete; optional Knowledge content/embedding bootstrap not invoked.");
    return;
  }

  // Seed the AI assistant knowledge base (idempotent — skips if data exists).
  try {
    const { seedKnowledgeBase } = await import("./services/knowledge-seed");
    await seedKnowledgeBase();
  } catch (e: any) {
    // Non-fatal — assistant still works with keyword fallback
    console.warn("[DB Migrate] Knowledge base seed skipped:", e.message);
  }
}

/**
 * drizzle-orm wraps every failed migration statement in a DrizzleQueryError
 * whose own `.message` is just "Failed query: <sql text>" — the actual
 * Postgres failure (code, detail, hint, position) lives on `.cause` and was
 * previously dropped on the floor, leaving deploy logs with no way to tell
 * *why* a migration failed. Log every field we can find so a future failure
 * is diagnosable from the deployment log alone.
 */
export function logUnderlyingDbError(error: any): void {
  const cause = error?.cause;
  const fields = ["code", "detail", "hint", "position", "table", "column", "constraint", "schema", "routine"];
  if (cause) {
    const present = fields
      .map((f) => (cause?.[f] !== undefined ? `${f}=${cause[f]}` : null))
      .filter(Boolean);
    if (cause?.message) {
      console.error("[DB Migrate] Underlying DB error:", cause.message);
    }
    if (present.length > 0) {
      console.error("[DB Migrate] Underlying DB error detail:", present.join(" "));
    }
    if (cause?.stack) {
      console.error("[DB Migrate] Underlying DB error stack:", cause.stack);
    }
  } else {
    // No .cause was attached at all — the thrown error may not be a
    // DrizzleQueryError, or drizzle-orm's wrapping didn't preserve it. Dump
    // every own/enumerable property (including non-enumerable Error fields
    // like code/detail from the pg driver, if this error itself IS the raw
    // driver error) so the deploy log still shows something diagnosable.
    console.error("[DB Migrate] No .cause on thrown error; raw error dump:");
    try {
      const util = require("node:util");
      console.error(util.inspect(error, { depth: 6, showHidden: false, breakLength: 200 }));
    } catch {
      try {
        console.error(JSON.stringify(error, Object.getOwnPropertyNames(error ?? {})));
      } catch {
        console.error(String(error));
      }
    }
    const directFields = fields
      .map((f) => (error?.[f] !== undefined ? `${f}=${error[f]}` : null))
      .filter(Boolean);
    if (directFields.length > 0) {
      console.error("[DB Migrate] Direct error fields:", directFields.join(" "));
    }
  }
}

const directEntryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const canonicalEntryPath = path.resolve(process.cwd(), "server", "db-migrate.ts");
if (directEntryPath === canonicalEntryPath) {
  runDrizzleMigrations()
    .catch((error: any) => {
      console.error("[DB Migrate] Migration failed:", error?.message ?? error);
      logUnderlyingDbError(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}

// See scripts/migrate.ts's drainStdio() for why this exists: a forced
// process.exit() right after a burst of console.error() output can race the
// platform's async log shipper and truncate the deploy log before the
// underlying-DB-error detail is captured.
export function drainStdio(): Promise<void> {
  return new Promise((resolve) => {
    let pending = 0;
    let resolved = false;
    const done = () => {
      if (resolved) return;
      pending -= 1;
      if (pending <= 0) {
        resolved = true;
        resolve();
      }
    };
    for (const stream of [process.stdout, process.stderr]) {
      pending += 1;
      stream.write("", done);
    }
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    }, 2000);
  });
}
