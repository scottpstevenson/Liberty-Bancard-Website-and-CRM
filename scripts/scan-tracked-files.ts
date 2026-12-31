#!/usr/bin/env tsx
/**
 * scripts/scan-tracked-files.ts — Repository file-exposure gate (BT-01)
 *
 * Fails (exit 1) when `git ls-files` contains any prohibited path:
 *   - anything under backups/                          (reason: BACKUP_DIR)
 *   - *.sql.gz / *.gz / *.tgz                          (reason: COMPRESSED_DUMP)
 *   - *.dump / *.bak                                   (reason: DB_DUMP)
 *   - *.sql outside migrations/                        (reason: RAW_SQL_OUTSIDE_MIGRATIONS)
 *   - *.xlsx / *.xls                                   (reason: SPREADSHEET_EXPORT)
 *   - *.zip                                            (reason: ARCHIVE)
 *   - *.csv outside allowlisted skill/data dirs        (reason: CSV_EXPORT)
 *
 * Prints only file paths and reason codes — never file contents.
 * Deterministic: output is sorted; repeated runs on the same tree are identical.
 * Read-only: never deletes or modifies any file.
 *
 * Usage: npx tsx scripts/scan-tracked-files.ts [--dir <repoRoot>]
 */

import { execFileSync } from "child_process";
import fs from "fs";
import pathModule from "path";
import { fileURLToPath } from "url";
import { resolve } from "path";

// Directory prefixes whose CSV files are approved (static reference data or
// synthetic test fixtures, not exports). fixtures/ contains only synthetic
// records ("Reconcile Fixture Alpha LLC", 555 phones) used by import tests.
const CSV_ALLOWLIST_PREFIXES = [".agents/skills/ui-ux-pro-max/data/"];
const CSV_EXACT_ALLOWLIST = new Set([
  "fixtures/csv-import/outscraper_missing_emails.csv",
  "fixtures/csv-import/reconciliation_all_invalid.csv",
  "fixtures/csv-import/reconciliation_mixed.csv",
  // Reviewed public registry fixture snapshots used by the source-registry
  // import path; these are reference inputs, not runtime exports.
  "scripts/fixtures/source-registry/dbpr-hr.csv",
  "scripts/fixtures/source-registry/mdade-lbt.csv",
]);

// SQL is only allowed inside the migrations tree
const SQL_ALLOWLIST_PREFIXES = ["migrations/"];

// Reviewed source resources used by the canonical-native certification
// harness, not query results, dumps or operational exports. Pin their Git
// blobs: changing a resource or using the same name for a dump fails closed.
const REVIEWED_SQL_RESOURCES: Record<string, string> = {
  // Historical Phase 8 SELECT-only catalog/aggregate query, independently reviewed
  // during consolidation. Pin the source blob; this does not allow query exports.
  "docs/tasks/phase8-evidence/production-catalog-query.sql": "713417709f7d91293e8d36aeb97b5c3bb1702a34",
  // Single aggregate SELECT read by test-crm-contact-priority.ts; no writes, no contact identifiers in its output.
  "scripts/reports/crm-contact-priority.sql": "a73d7bb9e9528ed10945f3f608d577283a0155cd",
  "docs/certification/canonical-enrichment-native-before.sql": "b6042155865a5db03a50fa984e35876a7c9553d5",
  "docs/certification/canonical-enrichment-native-console.sql": "883c4b565adced5fc8abc344b6c9876b164f6a48",
  "docs/certification/canonical-enrichment-native-verify.sql": "343395c0873e2e23ba5ea36d9a8c4e4f00c0d6e8",
  // December 2026 database reconciliation. Reviewed 2026-12-30: guarded repair and check statements, schema contracts
  // and migration hashes. No customer rows, contact details or credentials; the one address is the company mailbox.
  "scripts/db-reconcile/analytics-index.sql": "99f32879587f027f4c8b60a7881f646a42af2d67",
  "scripts/db-reconcile/covering-index.sql": "05d2f5c7dc1ac6886bb8b5c760b199498d0db8d6",
  "scripts/db-reconcile/current-effects.sql": "5cd9ce6df6a2bea82197270fa8dc0abad50c78e9",
  "scripts/db-reconcile/development-1228.sql": "f805b134fbadf3fa66fb60d05e2792a8d8e4d4be",
  "scripts/db-reconcile/history/catalog-contracts.sql": "3666f727cbb86c494c55cf510b2340c220520134",
  "scripts/db-reconcile/history/data-checks.sql": "d05a6183f5edd10ff0ba6c1de05cdcb3233a6746",
  "scripts/db-reconcile/history/expected-ledger.sql": "c1acbd87a6f866506562750dd154742e9022d61d",
  "scripts/db-reconcile/history/repair.sql": "81add84fa7ecea7b9c350c6882dec093c7f6caf0",
  "scripts/db-reconcile/history/verify.sql": "57e7467598a386b967a5ab913e5a58b50b2deac9",
  "scripts/db-reconcile/hold.sql": "a1e2d746dec5e7bbf83bb29a495cd6959ff4a070",
  "scripts/db-reconcile/legacy-hold.sql": "a63ff216ae15b8c4d6b9bee24359f6efae2371b9",
  "scripts/db-reconcile/metadata.sql": "b9c98f55ce27855805081ba9f578a847b09534a5",
  "scripts/db-reconcile/native/repair.sql": "b097b22ce99e0cab211fc7dd0b9ab12baa350a90",
  "scripts/db-reconcile/native/row-checks.sql": "9b3d4874ad34b88bfdcec1c62d71d81debbf9db1",
  "scripts/db-reconcile/native/runtime-checks.sql": "937d55fecccde195fa8438d4bf36eb02a5e35442",
  "scripts/db-reconcile/reader.sql": "a99e7e6f8117a7f9693cf6265cc3136c6b387bb5",
  "scripts/db-reconcile/recipient-rule.sql": "21866fa730d50276d7cca850965a627329a4f69e",
  "scripts/db-reconcile/rehearse.sql": "efba459c1b245e491265484c96142fddd65e58c0",
  "scripts/db-reconcile/structures/repair.sql": "ba562c76b0558ae9108fa92f46f01ddf8905c080",
  "scripts/db-reconcile/test-effects.sql": "03f68f3fcadced1eed55637ad36328721b8ef8a1",
};
export function isReviewedSqlResource(path: string, blobSha: string): boolean {
  const expected = REVIEWED_SQL_RESOURCES[normalizeRepoPath(path)];
  return expected !== undefined && expected === blobSha;
}

// Explicit approved file paths (reviewed individually — contain no PII/dump data)
const EXACT_ALLOWLIST = new Set([
  "exports/ghl-workflow-checklist.csv", // GHL setup checklist doc, not a data export
  "server/add-indexes.sql", // DDL index script, no data
]);

interface Finding {
  path: string;
  reason: string;
}

export interface PastedDebtManifest {
  version: 1;
  owner: string;
  expiresOn: string;
  expiryTimeZone: "America/New_York";
  baselinePathCount: number;
  entries: Array<{ path: string; blobSha: string }>;
}

export interface TrackedFile {
  path: string;
  blobSha: string;
}

export interface PastedDebtSummary {
  baselineCount: number;
  unchangedCount: number;
  removedCount: number;
  changedOrConflictingCount: number;
  newProhibitedCount: number;
  owner: string;
  expiry: string;
}

const PASTED_DEBT_MANIFEST_PATH = "scripts/tracked-pasted-text-debt-manifest.json";
const SHA1_RE = /^[0-9a-f]{40}$/;
const MANIFEST_KEYS = ["baselinePathCount", "entries", "expiresOn", "expiryTimeZone", "owner", "version"];

export function normalizeRepoPath(input: string): string {
  const normalized = input.replace(/\\/g, "/");
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
      else parts.push(part);
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function isPastedTextPath(path: string): boolean {
  const normalized = normalizeRepoPath(path);
  const lower = normalized.toLowerCase();
  const basename = lower.slice(lower.lastIndexOf("/") + 1);
  return lower.startsWith("attached_assets/") && basename.startsWith("pasted") && basename.endsWith(".txt");
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
}

export function isRatchetExpired(expiresOn: string, today: string): boolean {
  return expiresOn <= today;
}

function listTrackedFiles(repoDir: string): TrackedFile[] {
  const raw = execFileSync("git", ["ls-files", "-s", "-z"], {
    cwd: repoDir,
    maxBuffer: 64 * 1024 * 1024,
  }).toString("utf8");
  return raw.split("\0").filter(Boolean).map((record) => {
    const tab = record.indexOf("\t");
    const metadata = record.slice(0, tab).split(/\s+/);
    return { path: normalizeRepoPath(record.slice(tab + 1)), blobSha: metadata[1] ?? "" };
  });
}

function loadPastedDebtManifest(repoDir: string): { manifest: PastedDebtManifest | null; valid: boolean } {
  const manifestPath = pathModule.join(repoDir, PASTED_DEBT_MANIFEST_PATH);
  if (!fs.existsSync(manifestPath)) return { manifest: null, valid: false };
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Partial<PastedDebtManifest>;
    const entries = parsed.entries;
    const valid =
      Object.keys(parsed).sort().join(",") === MANIFEST_KEYS.join(",") &&
      parsed.version === 1 &&
      typeof parsed.owner === "string" &&
      parsed.owner.length > 0 &&
      typeof parsed.expiresOn === "string" &&
      isValidDateOnly(parsed.expiresOn) &&
      parsed.expiryTimeZone === "America/New_York" &&
      Number.isInteger(parsed.baselinePathCount) &&
      Array.isArray(entries) &&
      entries.length === parsed.baselinePathCount &&
      entries.every((entry) =>
        entry &&
        Object.keys(entry).sort().join(",") === "blobSha,path" &&
        typeof entry.path === "string" &&
        entry.path === normalizeRepoPath(entry.path) &&
        /^attached_assets\/Pasted[^/]*\.txt$/.test(entry.path) &&
        typeof entry.blobSha === "string" &&
        SHA1_RE.test(entry.blobSha)
      ) &&
      new Set(entries.map((entry) => entry.path)).size === entries.length &&
      new Set(entries.map((entry) => `${entry.path}\0${entry.blobSha}`)).size === entries.length &&
      entries.every((entry, index) => index === 0 || entries[index - 1].path.localeCompare(entry.path) < 0);
    return { manifest: valid ? parsed as PastedDebtManifest : null, valid };
  } catch {
    return { manifest: null, valid: false };
  }
}

export function classify(path: string): string | null {
  const normalized = normalizeRepoPath(path);
  if (EXACT_ALLOWLIST.has(normalized)) return null;
  const lower = normalized.toLowerCase();
  if (lower.startsWith("uploads/statement-command/")) return "STATEMENT_COMMAND_RUNTIME_FILE";
  if (lower.startsWith("backups/") || lower.includes("/backups/")) return "BACKUP_DIR";
  if (lower.endsWith(".sql.gz")) return "COMPRESSED_DUMP";
  if (lower.endsWith(".gz") || lower.endsWith(".tgz")) return "COMPRESSED_DUMP";
  if (lower.endsWith(".dump") || lower.endsWith(".bak")) return "DB_DUMP";
  if (lower.endsWith(".sql")) {
    if (SQL_ALLOWLIST_PREFIXES.some((p) => lower.startsWith(p))) return null;
    return "RAW_SQL_OUTSIDE_MIGRATIONS";
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "SPREADSHEET_EXPORT";
  if (lower.endsWith(".zip")) return "ARCHIVE";
  if (lower.endsWith(".csv")) {
    if (CSV_EXACT_ALLOWLIST.has(normalized)) return null;
    if (CSV_ALLOWLIST_PREFIXES.some((p) => normalized.startsWith(p))) return null;
    return "CSV_EXPORT";
  }
  return null;
}

export function scanTree(repoDir: string): Finding[] {
  const files = listTrackedFiles(repoDir);
  const findings: Finding[] = [];
  const loaded = loadPastedDebtManifest(repoDir);
  const manifest = loaded.manifest;
  const trackedByPath = new Map(files.map((file) => [file.path, file]));
  const manifestByPath = new Map(manifest?.entries.map((entry) => [entry.path, entry]) ?? []);
  const manifestBySha = new Map<string, string[]>();
  for (const entry of manifest?.entries ?? []) {
    manifestBySha.set(entry.blobSha, [...(manifestBySha.get(entry.blobSha) ?? []), entry.path]);
  }

  let unchangedCount = 0;
  let removedCount = 0;
  let changedOrConflictingCount = 0;
  let newProhibitedCount = 0;

  if (!loaded.valid && files.some((file) => isPastedTextPath(file.path))) {
    findings.push({ path: PASTED_DEBT_MANIFEST_PATH, reason: "GENERATED_TEXT_DEBT_MANIFEST_INVALID" });
  }
  const expiry = manifest?.expiresOn ?? "";
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: manifest?.expiryTimeZone ?? "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  // The date limits how long listed files may stay. With none listed there is nothing to expire, and new ones are refused anyway.
  const expired = !!manifest && manifest.entries.length > 0 && isRatchetExpired(expiry, today);
  if (expired) {
    findings.push({ path: PASTED_DEBT_MANIFEST_PATH, reason: "GENERATED_TEXT_DEBT_RATCHET_EXPIRED" });
  }

  for (const entry of manifest?.entries ?? []) {
    const tracked = trackedByPath.get(entry.path);
    if (!tracked) removedCount++;
    else if (tracked.blobSha === entry.blobSha) unchangedCount++;
    else changedOrConflictingCount++;
  }

  for (const file of files) {
    const reason = isReviewedSqlResource(file.path, file.blobSha) ? null : classify(file.path);
    if (reason) findings.push({ path: file.path, reason });

    const exactDebt = manifestByPath.get(file.path);
    const knownBlobAtOtherPath = (manifestBySha.get(file.blobSha) ?? []).some((p) => p !== file.path);
    if (exactDebt) {
      if (file.blobSha !== exactDebt.blobSha) {
        findings.push({ path: file.path, reason: "GENERATED_TEXT_DEBT_CHANGED" });
      }
    } else if (knownBlobAtOtherPath) {
      findings.push({ path: file.path, reason: "GENERATED_TEXT_DEBT_RELOCATED" });
      changedOrConflictingCount++;
    } else if (isPastedTextPath(file.path)) {
      findings.push({ path: file.path, reason: "GENERATED_TEXT_NEW_PROHIBITED" });
      newProhibitedCount++;
    }
  }

  if (manifest && manifest.entries.some((entry) => !trackedByPath.has(entry.path))) {
    findings.push({ path: PASTED_DEBT_MANIFEST_PATH, reason: "GENERATED_TEXT_DEBT_MANIFEST_MISSING_PATH" });
  }

  const summary: PastedDebtSummary | null = manifest ? {
    baselineCount: manifest.baselinePathCount,
    unchangedCount,
    removedCount,
    changedOrConflictingCount,
    newProhibitedCount,
    owner: manifest.owner,
    expiry: manifest.expiresOn,
  } : null;
  if (summary) lastPastedDebtSummary = summary;

  const unique = new Map(findings.map((finding) => [`${finding.reason}\0${finding.path}`, finding]));
  findings.length = 0;
  findings.push(...unique.values());
  findings.sort((a, b) => a.path.localeCompare(b.path) || a.reason.localeCompare(b.reason));
  return findings;
}

let lastPastedDebtSummary: PastedDebtSummary | null = null;

export function getLastPastedDebtSummary(): PastedDebtSummary | null {
  return lastPastedDebtSummary;
}

function main() {
  const dirIdx = process.argv.indexOf("--dir");
  const repoDir = dirIdx !== -1 ? process.argv[dirIdx + 1] : process.cwd();

  const findings = scanTree(repoDir);
  const summary = getLastPastedDebtSummary();
  if (summary) {
    console.log(
      `pasted-text debt: baseline=${summary.baselineCount} unchanged=${summary.unchangedCount} ` +
      `removed=${summary.removedCount} changed_or_conflicting=${summary.changedOrConflictingCount} ` +
      `new_prohibited=${summary.newProhibitedCount} owner=${JSON.stringify(summary.owner)} expiry=${summary.expiry}`,
    );
  }

  if (findings.length === 0) {
    console.log("scan-tracked-files: PASS — no prohibited tracked files found");
    process.exit(0);
  }

  console.error(`scan-tracked-files: FAIL — ${findings.length} prohibited tracked file(s):`);
  for (const f of findings) {
    console.error(`  [${f.reason}] ${f.path}`);
  }
  console.error(
    "\nRemove with `git rm --cached <path>` and ensure the pattern is in .gitignore.",
  );
  process.exit(1);
}

// Run only when executed directly (exact entrypoint match; never on import)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
