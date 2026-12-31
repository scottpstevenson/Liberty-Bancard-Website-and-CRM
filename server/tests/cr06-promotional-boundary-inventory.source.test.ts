import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const walkTs = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  .flatMap(entry => entry.isDirectory()
    ? walkTs(path.join(dir, entry.name))
    : entry.isFile() && entry.name.endsWith(".ts")
      ? [path.join(dir, entry.name)]
      : []);

const authority = read("server/services/cr06-promotional-lifecycle-decision.ts");
assert.match(authority, /CR06_PROMOTIONAL_EXECUTION_DISABLED/);
assert.match(authority, /purpose\?: Cr06CommunicationPurpose/);
assert.match(authority, /purpose === "transactional" \|\| purpose === "human_response"/);

const boundaries: Record<string, readonly string[]> = {
  "server/services/promotional-enrollment-eligibility.ts": ["promotional_enrollment"],
  "server/services/campaign-engine.ts": ["campaign_queue", "campaign_claim", "campaign_transport"],
  "server/services/sequence-worker.ts": ["sequence_enrollment", "sequence_claim", "sequence_transport"],
  "server/services/bulk-enrollment-job.ts": ["bulk_enrollment"],
  "server/services/new-lead-enrollment-job.ts": ["new_lead_enrollment"],
  "server/services/workflow-executor.ts": ["workflow_enrollment"],
  "server/services/queue-manager.ts": ["queue_runner"],
  "server/services/sequence-enrollment-recovery.ts": ["legacy_release"],
};

for (const [file, requiredBoundaries] of Object.entries(boundaries)) {
  const source = read(file);
  assert.match(source, /cr06-promotional-lifecycle-decision/);
  for (const boundary of requiredBoundaries) {
    assert.match(
      source,
      new RegExp(`boundary:\\s*"${boundary}"|decideCr06SequenceLifecycle\\([^)]*,\\s*"${boundary}"\\)`),
      `${file} lacks CR-06 ${boundary} boundary`,
    );
  }
}

// Exhaustive inventory of production writers that create an active sequence
// enrollment. New direct storage, Drizzle, or raw-SQL writers fail this test
// until they are explicitly reviewed and added here.
const enrollmentMutationCounts: Record<string, number> = {
  "server/routes/activity.ts": 1,
  "server/routes/campaigns.ts": 2,
  "server/routes/contacts.ts": 1,
  "server/routes/deals.ts": 1,
  "server/services/abandoned-statement-worker.ts": 1,
  "server/services/bulk-enrollment-job.ts": 1,
  "server/services/canonical-recipient-preparation.ts": 1,
  "server/services/churn-score.ts": 1,
  "server/services/cro03/sfp-enrollment-bridge.ts": 1,
  "server/services/merchant-attrition-monitor.ts": 1,
  "server/services/merchant-success-sequences.ts": 1,
  "server/services/merchant-welcome.ts": 1,
  "server/services/new-lead-enrollment-job.ts": 2,
  "server/services/onboarding-reminder.ts": 1,
  "server/services/post-enrichment-worker.ts": 1,
  "server/services/sdr/voice-orchestrator.ts": 1,
  "server/services/sequence-worker.ts": 1,
  "server/services/sfp-seed-test.ts": 1,
  "server/services/statement-acquisition.ts": 1,
  "server/services/vas-upsell.ts": 1,
  "server/services/workflow-executor.ts": 1,
  "server/services/website-email-lane-store.ts": 1,
};
// The canonical preparation writer deliberately creates paused membership
// only. Include it in the exhaustive census without treating held staging as
// active promotional execution or reintroducing an activation gate.
const preparation = read("server/services/canonical-recipient-preparation.ts");
assert.match(preparation,
  /INSERT INTO sequence_enrollments[\s\S]*?VALUES \([\s\S]*?'paused',0,NULL,NOW\(\)/);
assert.match(preparation, /outboundAuthorized:\s*false/);
assert.match(preparation, /member\.status !== "paused"/);
assert.doesNotMatch(preparation, /SET\s+status\s*=\s*'active'/i);
// Website warm mail owns a separate durable admission. It cannot grant legacy
// promotional execution; the worker excludes websiteAdmissionId rows.
const warmLane = read("server/services/website-email-lane-store.ts");
assert.match(warmLane, /boundary: "creation"/);
assert.match(warmLane, /INSERT INTO website_lifecycle_admissions/);
assert.match(warmLane, /website_admission_id/);
assert.match(read("server/services/sequence-worker.ts"), /filter\(\s*(?:\(enrollment\)|enrollment)\s*=>\s*enrollment\.websiteAdmissionId\s*==\s*null\s*(?:&&\s*\(\s*!opts\.canonicalReleaseOnly\s*\|\||\))/);
const enrollmentMutationInventory = Object.keys(enrollmentMutationCounts).sort();

const mutationPattern =
  /^(?!\s*(?:\/\/|\*))(?:(?=[^\n]*\bstorage\.createSequenceEnrollment\s*\()[^\n]*|(?=[^\n]*\b(?:db|tx)\.insert\s*\(\s*sequenceEnrollments(?:Table)?\s*\))[^\n]*|(?=[^\n]*INSERT\s+INTO\s+sequence_enrollments)[^\n]*)/gim;
const discoveredMutations = [
  ...walkTs("server/routes"),
  ...walkTs("server/services"),
].filter(file => {
  mutationPattern.lastIndex = 0;
  return mutationPattern.test(read(file));
}).sort();

assert.deepEqual(
  discoveredMutations,
  enrollmentMutationInventory,
  "CR-06 active enrollment writer inventory changed; classify and fence every new boundary before updating this reviewed inventory",
);

for (const file of enrollmentMutationInventory) {
  const source = read(file);
  mutationPattern.lastIndex = 0;
  assert.equal(
    [...source.matchAll(mutationPattern)].length,
    enrollmentMutationCounts[file],
    `${file} enrollment mutation callsite count changed; every callsite requires a separate boundary review`,
  );
  if (file === "server/services/sfp-seed-test.ts") {
    // This single unscheduled, contactless row must never become a promotional admission.
    assert.match(source, /if \(input\.workerOnce && !message\.workerEligible\) throw/);
    assert.match(source, /workerEligible: permitsStaffEnrollment\(auth\.mailbox\) && packageKey === oncePackage && stepOrder === 1\s*&& ctx\.agentEmail\.toLowerCase\(\) === "sales@meetlibertybancard\.com"/);
    // A reviewed retest check added nested blocks. Restrict inspection to the
    // actual workerOnce AST branch rather than declaring any braces a bypass.
    const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
    const once:ts.IfStatement[]=[];
    const visit=(node:ts.Node)=>{if(ts.isIfStatement(node)&&node.expression.getText(ast)==='input.workerOnce')once.push(node);ts.forEachChild(node,visit);};visit(ast);
    assert.equal(once.length,1,'one worker-once admission branch');
    const admission=once[0].thenStatement.getText(ast);
    // Exact prior history only: none for the company mailbox, or the four recorded runs for a staff mailbox.
    assert.match(admission,/const expected = auth\.mailboxHash===corporateHash \? prior\.rows\.length===0 :\s+prior\.rows\.length===4 && releaseChecks\.get\(previous\.occurrence\)===prior\.rows\[1\]\.occurrence\s+&& startTlsChecks\.get\(prior\.rows\[1\]\.occurrence\)===prior\.rows\[2\]\.occurrence;/);
    assert.match(admission,/if\(!expected \|\| !prior\.rows\.every\(r=>r\.eligible\) \|\| live\.maxMessages!==1 \|\| live\.sentCount!==0 \|\|[\s\S]*?\?\.port!==587\)\s+throw new SeedTestError\("STAFF_DIRECT_HISTORY_OR_ROUTE",409\)/);
    // Cold email must be paused with no active prospects and the reviewed caps unchanged.
    assert.match(admission,/key='coldEmailChannelPaused' AND value='true'::jsonb FOR SHARE/);
    assert.match(admission,/if\(!paused\.rowCount \|\| health\.active_prospects!==0 \|\| Number\(health\.account_cap\)!==200 \|\| health\.sender_cap!==30\)\s+throw new SeedTestError\("STAFF_DIRECT_PAUSE_OR_CAP",409\)/);
    // One permanent reservation per mailbox: a second send is refused.
    assert.match(admission,/VALUES\(\$1,to_jsonb\(\$2::text\),now\(\)\) ON CONFLICT DO NOTHING RETURNING key`,\s+\["sfp_direct_staff_1226:"\+auth\.mailboxHash,occurrenceId\]\);\s+if\(!reserved\.rowCount \|\|[^;]*throw new SeedTestError\("STAFF_ALREADY_SENT_OR_WAIT",409\)/);
    assert.match(admission,/INSERT INTO sequence_enrollments\(sequence_id,status,current_step,next_action_at,metadata\)\s+SELECT \$1,'staff_once',0,NULL,\$2::jsonb WHERE NOT EXISTS \(SELECT 1 FROM contacts WHERE lower\(trim\(email\)\)=\$3\)\s+RETURNING id/);
    assert.doesNotMatch(source, /UPDATE\s+sequence_enrollments/i);
    const worker = read("server/services/sequence-worker.ts");
    const branch = worker.slice(worker.indexOf('if ("staffOnce" in opts)'), worker.indexOf("const { acquireJobLock", worker.indexOf('if ("staffOnce" in opts)')));
    assert.match(branch, /!permitsStaffEnrollment\(auth\.mailbox\)/);
    assert.match(branch, /e\.status='staff_once' AND e\.current_step=0 AND e\.next_action_at IS NULL\s+AND e\.contact_id IS NULL AND e\.deal_id IS NULL/);
    assert.match(branch, /s\.stepOrder===1 && s\.actionType==="email"/);
    assert.match(branch, /sequenceTransport\(true\)\(\{to:auth\.mailbox,[\s\S]*?seedTest:\s*capability\}\);\s+return delivery;\s+\} finally/);
    assert.match(branch, /next_action_at=NULL,[\s\S]*?status='staff_processing'[\s\S]*?"completed" : "staff_stopped"/);
    continue;
  }
  if (file === "server/services/canonical-recipient-preparation.ts" || file === "server/services/website-email-lane-store.ts") {
    // This writer has the separately asserted paused-only contract above.
    // It cannot authorize execution; central lifecycle decisions remain
    // mandatory on every active writer and on all release/unpause paths.
    continue;
  }
  assert.match(source, /cr06-promotional-lifecycle-decision/, `${file} does not import the central CR-06 decision`);
  assert.match(
    source,
    /decideCr06(?:SequenceLifecycle|PromotionalLifecycle)\s*\(/,
    `${file} does not invoke the central CR-06 lifecycle decision`,
  );
  assert.match(
    source,
    /classifyCr06SequencePurpose\s*\(|decideCr06SequenceLifecycle\s*\(/,
    `${file} does not classify persisted sequence purpose`,
  );
}

// Active release/unpause paths are separately inventoried because they do not
// insert a row but can make an existing enrollment executable again.
const releaseMutationInventory = [
  "server/routes/sdr.ts",
  "server/services/sequence-enrollment-recovery.ts",
];
for (const file of releaseMutationInventory) {
  const source = read(file);
  assert.match(source, /cr06-promotional-lifecycle-decision/);
  assert.match(source, /boundary:\s*"legacy_release"|decideCr06SequenceLifecycle\([^)]*,\s*"legacy_release"\)/);
}

console.log("CR-06 promotional lifecycle boundary inventory passed");
