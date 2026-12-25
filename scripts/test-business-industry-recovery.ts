import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { classifyBusinessRecovery, recoverableBusinessHost, type BusinessRecoveryEvidence, type BusinessRecoveryRecord } from "../server/services/business-industry-recovery.ts";
import { businessEvidenceFromRetainedImport } from "../server/services/business-industry-import-evidence.ts";
import { runBusinessIndustryInventory, validateBusinessInventoryRecord } from "./lib/business-industry-inventory.ts";

let checks = 0;
function check(name: string, fn: () => void) { fn(); checks++; console.log(`PASS ${name}`); }
const evidence = (value: string, options: Partial<BusinessRecoveryEvidence> = {}): BusinessRecoveryEvidence => ({
  kind: "category", value, source: "retained_import", sourceRef: "synthetic:row:1", binding: "verified", proofRefs: ["synthetic:identity:1"], ...options,
});
const business = (options: Partial<BusinessRecoveryRecord> = {}): BusinessRecoveryRecord => ({
  type: "business", businessId: "synthetic-1", recordClass: "canonical", name: "Fictional Enterprise", evidence: [], ...options,
});
const decide = (b: BusinessRecoveryRecord, shared = new Set<string>()) => classifyBusinessRecovery(b, shared);

check("general industry includes known non-SFP industries", () => {
  assert.equal(decide(business({ evidence: [evidence("Law Firm")] })).industry.industryId, "legal");
  assert.equal(decide(business({ evidence: [evidence("Restaurant")] })).industry.status, "substantiated");
});
check("normalization and medical spa are independent of SFP tables", () => {
  for (const label of ["auto_repair", "AUTO-REPAIR", " auto repair "]) assert.equal(decide(business({ evidence: [evidence(label)] })).industry.industryId, "automotive");
  assert.equal(decide(business({ evidence: [evidence("Med Spa")] })).industry.industryId, "medical_spa");
  assert.equal(decide(business({ name: "Fictional Medical Spa", evidence: [evidence("Med Spa")] })).industry.status, "substantiated");
  assert.equal(decide(business({ evidence: [evidence("Cleaning Services")] })).industry.industryId, "construction_home_services");
});
check("name and unsupported fields never substantiate", () => {
  assert.equal(decide(business({ name: "Fictional Auto Repair LLC" })).industry.status, "suggestion");
  assert.equal(decide(business({ industryPrimary: "Dentist" })).industry.status, "suggestion");
  assert.equal(decide(business({ name: "Healthcare Realty LLC" })).industry.status, "conflicting");
  assert.equal(decide(business({ description: "We do not provide dental services" })).industry.industryId, null);
  assert.equal(decide(business({ name: "Roofing Materials Supply" })).industry.industryId, null);
  assert.equal(decide(business({ description: "Marketing for dental practices" })).industry.industryId, null);
});
check("manual and supported decisions are preserved with conflicts visible", () => {
  for (const authority of ["manual", "supported"] as const) {
    const d = decide(business({ existingIndustry: { label: "Legal services", authority, sourceRef: "synthetic:decision" }, evidence: [evidence("Dentist")] }));
    assert.equal(d.industry.status, `preserved_${authority}`);
    assert.equal(d.industry.industryId, "legal"); assert.equal(d.industry.conflicting, true);
    assert.ok(d.industry.sourceRefs.includes("synthetic:decision"));
  }
  assert.equal(decide(business({ existingIndustry: { label: "Specific manual label", authority: "manual", sourceRef: "synthetic:decision" } })).industry.status, "preserved_manual");
});
check("conflicting source categories and explicit identity conflicts fail closed", () => {
  assert.equal(decide(business({ evidence: [evidence("Dentist"), evidence("Plumber", { sourceRef: "synthetic:row:2" })] })).industry.status, "conflicting");
  assert.equal(decide(business({ evidence: [evidence("Dentist"), evidence("Plumber", { sourceRef: "synthetic:row:2", binding: "unverified" })] })).industry.status, "conflicting");
  assert.equal(decide(business({ evidence: [evidence("Dentist", { binding: "conflicting" })] })).industry.status, "conflicting");
  assert.equal(decide(business({ evidence: [evidence("Dentist", { proofRefs: [] })] })).industry.status, "suggestion");
});
check("repeated imports cannot vote away conflicting evidence and retain provenance", () => {
  const dental = evidence("Dentist"), plumbing = evidence("Plumber", { sourceRef: "synthetic:row:2" });
  const once = decide(business({ evidence: [dental, plumbing] }));
  const repeated = decide(business({ evidence: [...Array(100).fill(dental), plumbing] }));
  assert.deepEqual(repeated, once);
  assert.deepEqual(once.industry.sourceRefs, ["synthetic:row:1", "synthetic:row:2"]);
});
check("raw import adapter uses existing maps without elevating unchecked identities", () => {
  const e = businessEvidenceFromRetainedImport({ rawRow: { name: "Synthetic", category: "Dentist", website: "synthetic-dental.biz", email: "private@example.invalid", email_status: "valid", consent_tier: "approved" },
    sourceFormat: "google_maps_outscraper", sourceRef: "synthetic:execution:row", binding: "unverified", proofRefs: [] });
  assert.equal(e.length, 2); assert.ok(e.every(row => row.binding === "unverified"));
  assert.equal(decide(business({ evidence: e })).industry.status, "suggestion");
  assert.equal(JSON.stringify(e).includes("private@"), false);
});
check("recorded verified domain recovery does not construct a URL or claim liveness", () => {
  const d = decide(business({ evidence: [evidence("https://www.synthetic-dental.biz/services", { kind: "website" })] }));
  assert.equal(d.domain.status, "recoverable_recorded_domain"); assert.equal(d.domain.host, "synthetic-dental.biz");
  assert.equal(d.domain.liveness, "not_checked"); assert.equal(d.domain.host?.startsWith("https"), false);
});
check("corporate email domains are suggestions and conflicts are held", () => {
  assert.equal(decide(business({ corporateEmailDomains: ["synthetic-dental.biz"] })).domain.status, "suggestion");
  const d = decide(business({ corporateEmailDomains: ["different-corporate.biz"], evidence: [evidence("synthetic-dental.biz", { kind: "website" })] }));
  assert.equal(d.domain.status, "conflicting"); assert.equal(d.domain.host, null);
});
check("existing website and shared brand are held without replacement or branch assignment", () => {
  const d = decide(business({ website: "https://synthetic-chain.biz", evidence: [evidence("different-corporate.biz", { kind: "website" })] }));
  assert.equal(d.domain.status, "existing_needs_review"); assert.equal(d.domain.host, "synthetic-chain.biz");
  const shared = decide(business({ evidence: [evidence("synthetic-chain.biz", { kind: "website" })] }), new Set(["synthetic-chain.biz"]));
  assert.equal(shared.domain.status, "shared_host_review"); assert.equal(shared.domain.host, null);
});
check("directory, government, generic mail, shared hosting, private and invalid hosts are rejected", () => {
  for (const host of ["yelp.com", "listing.yelp.com", "agency.gov", "agency.state.fl.us", "gmail.com", "gmail.com.attacker.invalid", "yahoo.co.uk", "me.wixsite.com", "127.0.0.1", "[::1]", "localhost", "example.com", "ftp://synthetic.biz", "https://user:pass@synthetic.biz", "person@synthetic.biz", "synthetic.biz:8080", "foo.local", "bad-.biz", "linktr.ee", "synthetic.business.site", "cox.net"]) {
    assert.equal(recoverableBusinessHost(host), null, host);
  }
  assert.equal(recoverableBusinessHost("https://WWW.synthetic-dental.biz/about"), "synthetic-dental.biz");
  assert.equal(recoverableBusinessHost("notyelp.com"), "notyelp.com");
});
check("exclusions do not become industry or domain proposals", () => {
  const d = decide(business({ recordClass: "test", evidence: [evidence("Dentist"), evidence("synthetic-dental.biz", { kind: "website" })] }));
  assert.equal(d.industry.status, "excluded"); assert.equal(d.domain.status, "excluded");
  assert.equal(d.industry.industryId, null); assert.equal(d.domain.host, null);
});
check("missing evidence and unknown labels remain unresolved", () => {
  assert.equal(decide(business({ name: "" })).industry.status, "missing_evidence");
  assert.equal(decide(business({ evidence: [evidence("Unrecognized specific category")] })).industry.status, "unresolved_evidence");
  assert.equal(decide(business()).domain.status, "missing_evidence");
  assert.equal(decide(business({ website: "yelp.com" })).domain.status, "existing_needs_review");
});
check("registry and linked contacts cannot self-certify evidence", () => {
  const sun = evidence("Dentist", {source: "sunbiz"});
  const linked = evidence("synthetic-dental.biz", {source: "linked_website", kind: "website"});
  const d = decide(business({evidence: [sun, linked]}));
  assert.equal(d.industry.confidence, "suggestion");
  assert.equal(d.domain.status, "suggestion");
  for (const e of [sun, linked]) assert.throws(() => validateBusinessInventoryRecord(business({evidence: [e]})));
  assert.throws(() => validateBusinessInventoryRecord({...business(), storedVerticalStatus: "untrusted-label"}));
  assert.equal(decide(business({evidence: [evidence("Dentist")]})).industry.confidence, "high");
  assert.equal(decide(business({evidence: [sun, evidence("Plumber")]})).industry.confidence, "hold");
});
check("input contract rejects silent manual-field loss and unverifiable assertions", () => {
  assert.throws(() => validateBusinessInventoryRecord({ ...business(), manualVertical: "Dentist" }));
  assert.throws(() => validateBusinessInventoryRecord(business({ evidence: [evidence("Dentist", { proofRefs: [] })] })));
  assert.throws(() => validateBusinessInventoryRecord(business({ evidence: [evidence("person@synthetic.biz", { kind: "corporate_email_domain" })] })));
  assert.throws(() => validateBusinessInventoryRecord(business({ corporateEmailDomains: ["person@synthetic.biz"] })));
});

const dir = await mkdtemp(join(tmpdir(), "business-industry-synthetic-"));
const file = join(dir, "inventory.jsonl");
const header = (n: number) => ({ type: "inventory", schemaVersion: 1, snapshotAt: "2026-12-24T17:00:00Z", expectedBusinesses: n });
async function save(rows: BusinessRecoveryRecord[], count = rows.length) {
  await writeFile(file, [header(count), ...rows].map(row => JSON.stringify(row)).join("\n") + "\n");
}
try {
  const rows = [
    business({ businessId: "1", evidence: [evidence("Dentist"), evidence("synthetic-shared.biz", { kind: "website" })] }),
    business({ businessId: "2", evidence: [evidence("Law firm"), evidence("synthetic-shared.biz", { kind: "website" })] }),
    business({ businessId: "3", recordClass: "test", evidence: [evidence("Restaurant")] }),
    business({ businessId: "4", industryPrimary: "Dentist" }),
  ];
  await save(rows);
  const original = await readFile(file);
  const first = await runBusinessIndustryInventory(file);
  assert.equal(first.businessesRead, 4); assert.equal(first.industryRowsAccounted, 4); assert.equal(first.domainRowsAccounted, 4);
  assert.equal(first.domain.byStatus.shared_host_review, 2); assert.equal(first.domain.sharedHosts, 1);
  assert.deepEqual(first.industry.substantiatedProposalsByIndustry, { healthcare: 1, legal: 1 });
  assert.equal(first.industry.excludedBusinesses, 1); assert.equal(first.industry.unresolvedBusinesses, 1);
  assert.deepEqual(await runBusinessIndustryInventory(file), first);
  assert.deepEqual(await readFile(file), original);
  checks++; console.log("PASS full inventory counts, late shared-host discovery, no writes and identical reruns");

  const cli = fileURLToPath(new URL("./business-industry-dry-run.ts", import.meta.url));
  const run = (path = file) => spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--experimental-strip-types", cli, path], { encoding: "utf8" });
  const output = run(); assert.equal(output.status, 0, output.stderr);
  assert.deepEqual(JSON.parse(output.stdout), first);
  for (const row of rows) { assert.equal(output.stdout.includes(row.name), false); }
  assert.equal(output.stdout.includes("synthetic-shared.biz"), false); assert.equal(output.stdout.includes("synthetic:row"), false);
  checks++; console.log("PASS CLI emits aggregate JSON without names, hosts or evidence references");

  await save([rows[0], rows[0]]);
  await assert.rejects(runBusinessIndustryInventory(file), /DUPLICATE_BUSINESS/);
  await save(rows, 5); await assert.rejects(runBusinessIndustryInventory(file), /COUNT_MISMATCH/);
  const failed = run(); assert.equal(failed.status, 1); assert.equal(failed.stdout, ""); assert.match(failed.stderr, /COUNT_MISMATCH/);
  await writeFile(file, JSON.stringify(header(1)) + '\n{"private":"must-not-leak",BROKEN}\n');
  const invalid = run(); assert.equal(invalid.status, 1); assert.equal(invalid.stdout, ""); assert.equal(invalid.stderr.includes("must-not-leak"), false);
  const missing = run(join(dir, "private-name-no-such-file.jsonl")); assert.equal(missing.status, 1); assert.equal(missing.stderr.includes("private-name"), false);
  checks++; console.log("PASS duplicate/truncated/malformed/missing inventories fail without partial or private output");

  // Separately requested scale check is opt-in; does not assume the reported production total.
  if (process.argv.includes("--scale")) {
    const count = 80_003;
    const { createWriteStream } = await import("node:fs");
    const out = createWriteStream(file);
    out.write(JSON.stringify(header(count)) + "\n");
    for (let i = 0; i < count; i++) {
      const line = JSON.stringify(business({ businessId: String(i), evidence: [evidence(i % 2 ? "Dentist" : "Law firm")] })) + "\n";
      if (!out.write(line)) await once(out, "drain");
    }
    out.end(); await once(out, "finish");
    const result = await runBusinessIndustryInventory(file);
    assert.equal(result.businessesRead, count); assert.equal(result.industryRowsAccounted, count); assert.equal(result.domainRowsAccounted, count);
    assert.equal(result.industry.byStatus.substantiated, count); assert.equal(result.appliedChanges, 0);
    checks++; console.log(`PASS synthetic scale: ${count} businesses reconciled exactly once`);
  }
} finally { await rm(dir, { recursive: true, force: true }); }
console.log(`${checks} focused checks passed`);
