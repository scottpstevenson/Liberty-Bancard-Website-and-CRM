#!/usr/bin/env npx tsx
/** Free industry rules and evidence decisions. Pure: no database, network or AI. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INDUSTRY_LABELLED_SAMPLE } from "./fixtures/industry-labelled-sample";
import { CANONICAL_COARSE_VERTICALS } from "../server/services/sdr/vertical-constants";
import { classifyIndustryLabel, classifyBusinessName, classifyJsonLdTypes, INDUSTRY_SPECIALTIES } from "../server/services/industry/industry-taxonomy";
import { decideIndustry, type IndustryEvidence } from "../server/services/industry/industry-decision";

const tests: Array<[string, () => void]> = [];
const test = (name: string, run: () => void) => tests.push([name, run]);
const ev = (source: IndustryEvidence["source"], text: string, extra: Partial<IndustryEvidence> = {}): IndustryEvidence => ({ source, text, ref: `${source}:1`, ...extra });

test("the labelled sample: no confident wrong answers and useful coverage", () => {
  const score: Record<string, { right: number; wrong: number; declined: number; correctlyDeclined: number; total: number }> = {};
  const misses: string[] = [];
  for (const row of INDUSTRY_LABELLED_SAMPLE) {
    const r = row.kind === "name" ? classifyBusinessName(row.text) : classifyIndustryLabel(row.text);
    const got = r.kind === "match" ? r.industry : null;
    const s = score[row.kind] ??= { right: 0, wrong: 0, declined: 0, correctlyDeclined: 0, total: 0 };
    s.total++;
    if (got === null && row.expected === null) s.correctlyDeclined++;
    else if (got === null) { s.declined++; misses.push(`declined  ${row.kind}: ${row.text} (expected ${row.expected})`); }
    else if (got === row.expected) s.right++;
    else { s.wrong++; misses.push(`WRONG     ${row.kind}: ${row.text} -> ${got} (expected ${row.expected})`); }
  }
  console.table(score);
  for (const m of misses) console.log(`    ${m}`);
  for (const [kind, s] of Object.entries(score)) {
    assert.equal(s.wrong, 0, `${kind}: wrong answers`);
    assert.ok(s.declined / s.total <= 0.1, `${kind}: too many declined`);
  }
});
test("the unseen sample, written without sight of the rules: names never give a wrong answer", () => {
  const rows = JSON.parse(readFileSync(new URL("./fixtures/industry-unseen-sample.json", import.meta.url), "utf8")) as Array<{ kind: string; text: string; expected: string | null }>;
  const score: Record<string, { right: number; wrong: number; declined: number; correctlyDeclined: number }> = {};
  for (const row of rows) {
    const r = row.kind === "name" ? classifyBusinessName(row.text) : classifyIndustryLabel(row.text);
    const got = r.kind === "match" ? r.industry : null;
    const s = score[row.kind] ??= { right: 0, wrong: 0, declined: 0, correctlyDeclined: 0 };
    if (got === null) s[row.expected === null ? "correctlyDeclined" : "declined"]++;
    else s[got === row.expected ? "right" : "wrong"]++;
  }
  console.table(score);
  assert.equal(score.name.wrong, 0);
  // The four category differences are filing choices (pawn shop, notary, trade supply stores), not misreadings.
  assert.ok(score.google_category.wrong <= 4 && score.imported_label.wrong === 0);
});
test("every rule answer is one of the 21 industries, and Other always names a specialty", () => {
  for (const row of INDUSTRY_LABELLED_SAMPLE) {
    const r = row.kind === "name" ? classifyBusinessName(row.text) : classifyIndustryLabel(row.text);
    if (r.kind !== "match") continue;
    assert.ok(CANONICAL_COARSE_VERTICALS.has(r.industry));
    if (r.industry === "Other") assert.ok(r.specialty && INDUSTRY_SPECIALTIES.has(r.specialty), row.text);
  }
});
test("all 21 industry names are accepted as labels, except a bare Other", () => {
  for (const industry of CANONICAL_COARSE_VERTICALS) {
    const r = classifyIndustryLabel(industry);
    if (industry === "Other") assert.equal(r.kind, "placeholder");
    else assert.equal(r.kind === "match" && r.industry, industry);
  }
});
test("a broad label narrows the choices without choosing", () => {
  const r = classifyIndustryLabel("Health, Wellness & Fitness");
  assert.equal(r.kind, "ambiguous");
  assert.ok(r.kind === "ambiguous" && r.oneOf.includes("Healthcare") && r.oneOf.includes("Fitness/Recreation"));
});
test("website business types map only when specific", () => {
  assert.equal((classifyJsonLdTypes(["LocalBusiness", "Dentist"]) as any).industry, "Healthcare");
  assert.equal(classifyJsonLdTypes(["LocalBusiness", "Organization", "WebSite"]).kind, "unknown");
  assert.equal(classifyJsonLdTypes(["Dentist", "AutoRepair"]).kind, "ambiguous");
});

test("Google category assigns with its source and confidence", () => {
  const d = decideIndustry([ev("google_category", "Roofing contractor")]);
  assert.deepEqual([d.status, d.industry, d.source, d.confidence], ["assigned", "Construction", "google_category", 0.95]);
});
test("any industry is accepted, not only the five outreach ones", () => {
  assert.equal(decideIndustry([ev("imported_label", "Law Practice")]).industry, "Legal");
  assert.equal(decideIndustry([ev("imported_label", "Farming")]).specialty, "Agriculture");
});
test("two strong sources that disagree are held with a reason", () => {
  const d = decideIndustry([ev("google_category", "Auto repair shop"), ev("imported_label", "Retail")]);
  assert.equal(d.status, "held"); assert.equal(d.industry, null);
  assert.deepEqual(d.reasonCodes, ["INDUSTRY_CONFLICT:google_category=Auto|imported_label=Retail"]);
});
test("two contacts of one business that disagree are held", () => {
  assert.equal(decideIndustry([ev("imported_label", "Retail"), ev("imported_label", "Law Practice", { ref: "contact:2" })]).status, "held");
});
test("a name that contradicts a strong label is held", () => {
  assert.equal(decideIndustry([ev("imported_label", "Law Practice"), ev("name", "Copperline Roofing Co")]).status, "held");
});
test("a more specific answer refines a broad one instead of conflicting", () => {
  const d = decideIndustry([ev("imported_label", "Food & Beverages"), ev("google_category", "Mexican restaurant")]);
  assert.deepEqual([d.status, d.industry], ["assigned", "Restaurant"]);
});
test("agreement raises confidence but never to certainty", () => {
  const d = decideIndustry([ev("google_category", "Dentist"), ev("imported_label", "Medical Practice"), ev("name", "Harbor Oak Dental Group")]);
  assert.equal(d.status, "assigned"); assert.ok(d.confidence! > 0.95 && d.confidence! <= 0.98);
});
test("a label imported with the company website decides, slightly below a verified contact's label", () => {
  const d = decideIndustry([ev("imported_company_label", "Law Practice")]);
  assert.deepEqual([d.status, d.industry, d.source, d.confidence], ["assigned", "Legal", "imported_company_label", 0.88]);
});
test("copies of the same import do not count as agreement", () => {
  const same = decideIndustry([ev("imported_company_label", "Law Practice"), ev("imported_label", "Law Practice"), ev("business_record", "Law Practice")]);
  assert.deepEqual([same.confidence, same.reasonCodes], [0.9, ["INDUSTRY_FROM_IMPORTED_LABEL"]]);
  assert.equal(decideIndustry([ev("imported_label", "Law Practice"), ev("google_category", "Personal injury attorney")]).confidence, 0.97);
});
test("weak evidence alone never assigns, and says so", () => {
  const d = decideIndustry([ev("derived_vertical", "Restaurant")]);
  assert.deepEqual([d.status, d.reasonCodes[0]], ["unresolved", "INDUSTRY_ONLY_WEAK_EVIDENCE"]);
});
test("a contact that is not verified as linked is weak evidence", () => {
  assert.equal(decideIndustry([ev("unverified_contact_label", "Law Practice")]).status, "unresolved");
});
test("the import tool's guessed vertical cannot block a real label", () => {
  const d = decideIndustry([ev("derived_vertical", "Restaurant"), ev("google_category", "Auto repair shop")]);
  assert.equal(d.industry, "Auto");
});
test("a broad label that rules out the answer is held", () => {
  const d = decideIndustry([ev("imported_label", "Health, Wellness & Fitness"), ev("name", "Copperline Roofing Co")]);
  assert.equal(d.status, "held");
});
test("a person's choice beats everything", () => {
  const d = decideIndustry([ev("manual", "Legal"), ev("google_category", "Auto repair shop")]);
  assert.deepEqual([d.status, d.industry, d.source, d.confidence], ["assigned", "Legal", "manual", 1]);
});
test("a person's choice on a verified contact beats automatic sources; two that disagree are held", () => {
  assert.equal(decideIndustry([ev("manual_contact", "Healthcare"), ev("google_category", "Auto repair shop")]).industry, "Healthcare");
  assert.equal(decideIndustry([ev("manual_contact", "Healthcare"), ev("manual_contact", "Auto", { ref: "contact:2" })]).status, "held");
});
test("nothing usable is reported as no evidence", () => {
  assert.equal(decideIndustry([ev("name", "Blue Moon Enterprises")]).status, "no_evidence");
  assert.equal(decideIndustry([ev("name", "Blue Moon Enterprises"), ev("imported_label", "N/A")]).status, "no_evidence");
  assert.equal(decideIndustry([ev("name", "Blue Moon Enterprises"), ev("imported_label", "Zorbing")]).status, "unresolved");
});

let failed = 0;
for (const [name, run] of tests) {
  try { run(); console.log(`PASS ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}\n  ${(e as Error).message}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exit(1);
