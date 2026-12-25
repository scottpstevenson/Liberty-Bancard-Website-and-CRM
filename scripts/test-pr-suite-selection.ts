/** The pull request selection keeps the right suites, respects its time budget and never drops one silently. */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { SUITE_MANIFEST } from "./ci-suite-manifest";
import { CORE_SUITES, selectSuites } from "./pr-suite-selection";

const suites = SUITE_MANIFEST.filter((suite) => suite.capability === "deterministic-integration").map((suite) => suite.script);
const recovery = "scripts/certification/test-audited-retained-import-recovery.ts";
const worker = "server/services/canonical-import-recovery-worker.ts";
const older = "scripts/test-stage3-c5-performance.ts";
const wrapped = "scripts/test-stage3-c2-browser.mjs";
for (const file of [...CORE_SUITES, recovery, worker, older, wrapped]) assert.ok(existsSync(file), `${file} exists`);

const none = await selectSuites(suites, ["replit.md"], 100);
assert.deepEqual([...none.selected].sort(), [...CORE_SUITES].sort());
console.log("✓ A change no suite reaches still runs the core suites");

const direct = await selectSuites(suites, [worker], 100);
assert.ok(direct.selected.includes(recovery));
assert.ok(direct.estimatedSeconds <= 100);
assert.ok(direct.deferred.length > 0 && direct.deferred.every((script) => !direct.selected.includes(script)));
console.log("✓ A service change runs its own suite, stays in budget and lists what it left out");

const edited = await selectSuites(suites, [older, "scripts/test-stage3-c2-browser.ts"], 100_000);
assert.ok(edited.deferred.includes(older));
assert.ok(edited.selected.includes(wrapped));
console.log("✓ Speed comparisons wait for the full run, and a launched suite is matched through its launcher");

const untimed = await selectSuites([...CORE_SUITES, recovery], [recovery], 25, Object.fromEntries(CORE_SUITES.map((script) => [script, 5])));
assert.deepEqual(untimed.deferred, [recovery]);
console.log("✓ A suite with no recorded time counts against the budget");
