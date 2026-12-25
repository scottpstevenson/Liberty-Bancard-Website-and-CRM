/**
 * Phase 6 CRM-15 / CRM-16: email-lane readiness vocabulary and integration guidance.
 *
 * Source/fixture proof only (pure functions and source greps). It reads no live data and starts no lane.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import type { CatalogPackage, CatalogTruth, ReadinessFact } from "../shared/catalog-truth-contract";
import {
  LANE_KEYS, campaignLaneStates, campaignPackage, laneVerdict, packageScopeOf, sequenceLaneStates, sequencePackage, type CatalogRead,
} from "../client/src/lib/email-lane-states";
import { INTEGRATION_LANES } from "../client/src/components/dashboard/IntegrationLaneGuide";
import { GHL_OWNERSHIP_STATEMENT, GHL_SUPPORTED_HANDOFF_WORKFLOWS } from "../shared/ghl-ownership-guidance";
import { GHL_WORKFLOW_REGISTRY } from "../server/services/ghl-workflow-registry-data";

let checks = 0;
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const eq = <T>(actual: T, expected: T, message: string) => { assert.deepEqual(actual, expected, message); checks++; };
const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const fact = (state: ReadinessFact["state"], basis = `${state}: reading taken from the catalog authority`): ReadinessFact => ({ state, basis });
const pkg = (over: Partial<CatalogPackage["readiness"]> = {}): CatalogPackage => ({
  packageKey: "p1", vertical: "restaurants", packageVersionId: "v1", lifecycleState: "current", catalogClass: "current", classReason: "current",
  campaignId: 20, sequenceId: 10, pinsResolved: true,
  readiness: {
    configured: fact("yes"), selected: fact("yes"), contentVerified: fact("yes"), qualified: fact("yes"), paused: fact("no"),
    statusActive: fact("no", "sequence or campaign status is not active"), runtimeSelected: fact("yes"),
    operationalEvidence: fact("unavailable"), nativeEffectVerified: fact("unavailable"), ...over,
  },
});
const catalogOf = (packages: CatalogPackage[]): CatalogTruth => ({
  asOf: "2026-11-11T00:00:00.000Z", scope: "full_catalog_whole_population", available: true, unavailableReason: null, packages,
  campaigns: [
    { kind: "campaign", id: 20, name: "Current", catalogClass: "current", reason: "pinned by a current package", pinnedBy: [], retiredAt: null },
    { kind: "campaign", id: 21, name: "Old", catalogClass: "historical", reason: "pinned only by a retired package", pinnedBy: [], retiredAt: null },
    { kind: "campaign", id: 22, name: "Loose", catalogClass: "unresolved", reason: "no package pins this campaign", pinnedBy: [], retiredAt: null },
  ],
  sequences: [
    { kind: "sequence", id: 10, name: "Current", catalogClass: "current", reason: "pinned by a current package", pinnedBy: [], retiredAt: null },
    { kind: "sequence", id: 11, name: "Old", catalogClass: "historical", reason: "pinned only by a retired package", pinnedBy: [], retiredAt: null },
    { kind: "sequence", id: 12, name: "Loose", catalogClass: "unresolved", reason: "no package pins this sequence", pinnedBy: [], retiredAt: null },
  ],
  uninstalledPackageKeys: [], counts: null,
  cr06: { governedArtifacts: null, state: "unavailable", note: "" }, cro07: { productionConnected: false, note: "" },
  statusActiveSequences: { count: null, note: "" },
});
const ready = (c: CatalogTruth): CatalogRead => ({ status: "ready", catalog: c });
const byKey = (states: ReturnType<typeof sequenceLaneStates>) => Object.fromEntries(states.map(s => [s.key, s]));

const historicalVersion = { ...pkg(), packageVersionId: "old", lifecycleState: "superseded", catalogClass: "historical" as const };
const reusedAssets = catalogOf([historicalVersion, pkg()]);
eq(sequencePackage(reusedAssets, 10)?.packageVersionId, "v1", "current sequence pin wins over earlier historical versions");
eq(campaignPackage(reusedAssets, 20)?.packageVersionId, "v1", "current campaign pin wins over earlier historical versions");
const conflictingAssets = catalogOf([historicalVersion, pkg(), { ...pkg(), packageVersionId: "v2" }]);
eq(sequencePackage(conflictingAssets, 10), undefined, "conflicting current sequence pins never pick an arbitrary version");
eq(campaignPackage(conflictingAssets, 20), undefined, "conflicting current campaign pins never pick an arbitrary version");
eq(byKey(sequenceLaneStates({ sequence: { id: 10 }, catalog: ready(conflictingAssets), enrollments: [] })).eligibility.summary,
  "More than one current package uses it", "sequence conflict is visible without implying eligibility");
eq(byKey(campaignLaneStates({ campaign: { id: 20 }, catalog: ready(conflictingAssets) })).eligibility.summary,
  "More than one current package uses it", "campaign conflict is visible without implying eligibility");

// Eight separate states, always in the same order, each with its own basis.
const current = sequenceLaneStates({ sequence: { id: 10, status: "paused", totalSteps: 5 }, catalog: ready(catalogOf([pkg({ paused: fact("yes", "sequence status is paused") })])), enrollments: [{ status: "active" }, { status: "completed" }, { status: "completed" }] });
eq(current.map(s => s.key), [...LANE_KEYS], "a sequence row shows all eight states in order");
ok(current.every(s => s.basis.length > 20), "every state explains itself");
eq(byKey(current).history.summary, "1 active · 2 completed", "history is the enrollment count, not a readiness claim");
eq(byKey(current).history.tone, "neutral", "enrollment history never reads as ready");
eq(byKey(current).pause.tone, "blocked", "a paused package sequence is a blocking state");
eq(byKey(current).suppression.tone, "neutral", "suppression is a per-recipient fact, not a sequence flag");
ok(/per recipient|each recipient/.test(byKey(current).suppression.basis), "suppression basis names the per-recipient send gate");
eq(byKey(current).release.tone, "neutral", "release is its own state");
ok(byKey(current).release.href === "/dashboard/outbound-readiness", "release points at its owning screen");

// A configured, active, enrolled sequence is not send-ready: eligibility and worker selection decide separately.
const activeButUnselected = sequenceLaneStates({
  sequence: { id: 10, status: "active", totalSteps: 5 },
  catalog: ready(catalogOf([pkg({ selected: fact("no", "package key is not part of the current program plan"), runtimeSelected: fact("no", "the serving profile does not select the sequences queue") })])),
  enrollments: [{ status: "active" }],
});
eq(byKey(activeButUnselected).configuration.tone, "neutral", "configuration is status only, never ok");
eq(byKey(activeButUnselected).eligibility.tone, "blocked", "an unselected package is not eligible however active it is");
eq(byKey(activeButUnselected).worker.tone, "blocked", "a worker that does not select the queue blocks independently");
eq(laneVerdict(activeButUnselected).kind, "blocked", "the verdict names a blocker");
{ const first = activeButUnselected.find(s => s.tone === "blocked")!; eq(laneVerdict(activeButUnselected).text.toLowerCase(), `not sending: ${first.summary.toLowerCase()}.`, "the verdict names the first blocking state"); }

// No blocker still never says ready.
const clear = sequenceLaneStates({ sequence: { id: 10, status: "active", totalSteps: 5 }, catalog: ready(catalogOf([pkg({ statusActive: fact("yes") })])), enrollments: [] });
const clearVerdict = laneVerdict(clear);
ok(clearVerdict.kind !== "blocked", "no blocking state is read");
ok(!/\bready to send\b|\bsend-ready\b(?!:)/i.test(clearVerdict.text.replace("Not cleared for sending.", "")), "the verdict never claims ready");
ok(/not permission to send|Not cleared for sending/.test(clearVerdict.text), "the verdict restates the permission boundary");

// Unread facts are unknown, never yes or zero.
const unread = sequenceLaneStates({ sequence: { id: 10, status: "active", totalSteps: 5 }, catalog: { status: "unavailable", catalog: null }, enrollments: null });
eq(byKey(unread).content.tone, "unknown", "an unreadable catalog leaves content approval unknown");
eq(byKey(unread).eligibility.tone, "unknown", "an unreadable catalog leaves eligibility unknown, not 'other'");
eq(byKey(unread).history.tone, "unknown", "unreadable enrollments are unknown, not zero");
ok(!/\b0 active\b/.test(byKey(unread).history.summary), "no zero is substituted for an unread count");
eq(laneVerdict(unread).kind, "not_proven", "unread facts give a not-proven verdict");
eq(sequenceLaneStates({ sequence: { id: 10, status: "active", totalSteps: 5 }, catalog: { status: "denied", catalog: null }, enrollments: [] }).find(s => s.key === "eligibility")?.basis.includes("not readable for your role"), true, "a denied read says denied");

// Historical and unpackaged sequences are labelled, with their reason, and stay out of the current package view.
const histo = sequenceLaneStates({ sequence: { id: 11, status: "active", totalSteps: 3 }, catalog: ready(catalogOf([pkg()])), enrollments: [{ status: "active" }] });
eq(byKey(histo).eligibility.tone, "blocked", "a historical sequence is not current-eligible");
ok(byKey(histo).eligibility.technical?.includes("retired package"), "the catalog reason is kept for the technical details");
ok(/older package/.test(byKey(histo).eligibility.basis), "the row says in plain words that its package is no longer used");
eq(byKey(histo).history.summary, "1 active · 0 completed", "its enrollments remain visible as history");
eq(packageScopeOf(ready(catalogOf([pkg()])), "sequence", 10), "current", "current package grouping");
eq(packageScopeOf(ready(catalogOf([pkg()])), "sequence", 11), "historical", "historical grouping");
eq(packageScopeOf(ready(catalogOf([pkg()])), "sequence", 12), "other", "unpinned grouping");
eq(packageScopeOf({ status: "denied", catalog: null }, "sequence", 10), null, "no grouping is guessed when the catalog is unreadable");

// Campaigns use the same eight states; their history is the recorded send total.
const camp = campaignLaneStates({ campaign: { id: 20, status: "active", totalSteps: 4, totalSent: 12 }, catalog: ready(catalogOf([pkg()])) });
eq(camp.map(s => s.key), [...LANE_KEYS], "a campaign row shows the same eight states");
eq(byKey(camp).history.summary, "12 sent in total", "campaign history is recorded sends");
eq(byKey(campaignLaneStates({ campaign: { id: 21, status: "active", totalSteps: 4, totalSent: 0 }, catalog: ready(catalogOf([pkg()])) })).eligibility.tone, "blocked", "a historical campaign is not eligible");
eq(byKey(sequenceLaneStates({ sequence: { id: 10, status: "active", totalSteps: 0 }, catalog: ready(catalogOf([pkg()])), enrollments: [] })).configuration.tone, "blocked", "a sequence with no steps is blocked");

// Screens use the shared vocabulary and do not wake or create anything.
const sequencesSrc = read("client/src/pages/dashboard/Sequences.tsx");
ok(sequencesSrc.includes("sequenceLaneStates") && sequencesSrc.includes("select-package-filter"), "Sequences shows the lane states and a current-package view");
ok(sequencesSrc.includes("packageFilter") && sequencesSrc.includes('packageChoice ?? (packageCounts.current > 0 ? "current" : "all")'), "production package view defaults to current content whenever there is any, while retaining the All filter");
ok(sequencesSrc.includes('catalogRead.status === "ready" && packageFilter !== "all"'), "Unavailable catalog never hides records as though no current package exists");
ok(read("client/src/pages/dashboard/Campaigns.tsx").includes("campaignLaneStates"), "Campaigns shows the lane states");
const queueSrc = read("client/src/pages/dashboard/OutreachQueue.tsx");
ok(!queueSrc.includes("All caught up") && queueSrc.includes("text-queue-empty-scope"), "an empty legacy queue no longer reads as caught up");
ok(queueSrc.includes("link-queue-empty-sfp") && queueSrc.includes("link-queue-empty-readiness"), "the empty queue points at the SFP population and the release authority");
for (const file of ["client/src/lib/email-lane-states.ts", "client/src/components/crm/EmailLaneStates.tsx", "client/src/hooks/use-catalog-readiness.ts"]) {
  ok(!/apiRequest|method:\s*"(POST|PUT|PATCH|DELETE)"/.test(read(file)), `${file} only reads`);
}

// ── CRM-16 integration guidance ──────────────────────────────────────────────
const settings = read("client/src/pages/dashboard/SettingsIntegrations.tsx");
for (const banned of [
  "Instant Lead Confirmation", "Instant Confirmation", "enrolling leads immediately", "instant lead confirmation",
  "usually within a few hours", "personalized savings estimate", "Send Email (Step 1",
]) ok(!settings.includes(banned), `Settings Integrations no longer says "${banned}"`);
ok(settings.includes("Historical reference") && settings.includes("section-historical-workflow-reference"), "the retained workflow reference is marked historical");
ok(settings.includes("A GHL workflow ID saved on this page is a record of the workflow"), "a saved workflow ID is not authority to message");
ok(settings.includes("IntegrationLaneGuide"), "the lane guide is shown on the integration settings");
ok(!/emailBody|smsBody|emailSubject/.test(settings), "no customer-facing message copy is kept on the settings page");
eq(INTEGRATION_LANES.map(l => l.key), ["receipt", "internal", "website", "cold", "export", "booking", "native"], "the guide separates receipt, internal task, website follow-up, cold outreach, contact export, booking and native workflow installation");
ok(INTEGRATION_LANES.every(l => l.effect.length > 30 && l.control.length > 5), "each lane names its effect and its control");
ok(INTEGRATION_LANES.find(l => l.key === "native")!.effect.includes("never starts a message"), "native workflow installation never implies messaging");
{
  const reasons = await import("../client/src/lib/website-email-reasons");
  const website = INTEGRATION_LANES.find(l => l.key === "website")!;
  ok(website.effect.includes(reasons.PROGRAM_LABELS.requested_followup) && website.effect.includes(reasons.PROGRAM_LABELS.nurture),
    "the website lane row describes both programs, requested follow-up and nurture, with the canonical labels");
  eq([...reasons.WEBSITE_LANE_PROGRAMS].sort(), Object.keys(reasons.PROGRAM_LABELS).sort(), "the shared explanation covers every labelled program");
  ok(website.effect.includes(reasons.WEBSITE_PROGRAM_EXPLANATION), "the guide row uses the one shared explanation");
  ok(!/people who opted in on the website/.test(website.effect), "the row no longer implies the lane is for opted-in people only");
  ok(read("client/src/components/dashboard/WebsiteEmailLaneCard.tsx").includes("WEBSITE_PROGRAM_EXPLANATION"), "the lane card renders the same shared explanation");
}
ok(!/form confirmation,/.test(GHL_OWNERSHIP_STATEMENT.workflowIds), "form confirmation is not listed as a GHL handoff");
ok(GHL_OWNERSHIP_STATEMENT.workflowIds.includes("never authorizes a message by itself"), "the shared ownership statement says a saved ID never authorizes a message");

// R03: the integrations screen renders registry descriptions from /api/ghl/workflow-env-ids, so the guide's own
// claims are only true if the registry data agrees. These checks read the real registry, not source strings.
const WORKFLOW_CLAIMS_BANNED: ReadonlyArray<[RegExp, string]> = [
  [/\bCRITICAL\b/, "the word CRITICAL"],
  [/instant/i, "an instant-response claim"],
  [/immediate(ly)?\b/i, "an immediate-response claim"],
  [/without this/i, "a consequence claim for an empty slot"],
  [/no (immediate )?response/i, "a no-response claim"],
  [/schedules? (an? )?(AI|savings)/i, "automatic analysis"],
  [/sends? (an? )?(instant |welcome |confirmation |portal )/i, "a message-sending claim"],
  [/\be-?sign\b/i, "an e-sign claim"],
  [/triggers on every/i, "an every-submission trigger claim"],
];
ok(GHL_WORKFLOW_REGISTRY.length >= 30, "the real registry is loaded");
for (const w of GHL_WORKFLOW_REGISTRY) {
  const text = `${w.name}. ${w.description}`;
  for (const [pattern, label] of WORKFLOW_CLAIMS_BANNED) {
    // voice and voicemail slots describe a declared-path trigger and are checked for the claims that matter below
    ok(!pattern.test(text), `${w.id}: registry copy contains ${label}`);
  }
  ok(w.description.length > 20, `${w.id}: has a description`);
}
const byId = new Map(GHL_WORKFLOW_REGISTRY.map(w => [w.id, w] as const));
for (const w of GHL_WORKFLOW_REGISTRY) {
  if (w.category === "sdr_outbound" && w.triggerType === "sdr_outreach") {
    ok(w.description.startsWith("Reference only."), `${w.id}: cold-outreach slots are reference records`);
  }
}
for (const id of Object.keys(GHL_SUPPORTED_HANDOFF_WORKFLOWS)) {
  const w = byId.get(id);
  ok(w, `${id}: supported handoff exists in the registry`);
  if (id === "inbound_confirmation") continue;
  ok(/^Handoff slot\./.test(w!.description), `${id}: a supported handoff is described as a conditional handoff`);
  ok(/saved ID does not send anything by itself|approval, consent checks and the outbound pause still apply|Replit suppression applies/.test(w!.description),
    `${id}: a saved ID is not described as authority to send`);
}
for (const w of GHL_WORKFLOW_REGISTRY) {
  if (!(w.id in GHL_SUPPORTED_HANDOFF_WORKFLOWS) && w.category !== "sdr_outbound" && !["voicemail_drop", "merchant_approved"].includes(w.id)) {
    ok(w.description.startsWith("Reference only."), `${w.id}: a slot with no enrollment caller is a reference record`);
  }
}
const confirmation = byId.get("inbound_confirmation")!;
ok(/request receipt/.test(confirmation.description) && /not by a GHL workflow/.test(confirmation.description), "web-form confirmation is the local request receipt, not a GHL workflow");
ok(!/Instant/.test(confirmation.name), "the confirmation slot is not named an instant confirmation");
ok(/no analysis/.test(byId.get("statement_review")!.description), "statement upload does not claim to schedule automatic analysis");
ok(/no confirmation text/.test(byId.get("callback_request")!.description), "callback request does not claim to send a confirmation text");

// The same rows as the screen receives them: the real registry rows through the route's response projection.
const routeSource = read("server/routes/integrations.ts");
ok(/description: w\.description/.test(routeSource), "the registry routes pass the registry description through unchanged");
ok(/entry\.description/.test(settings), "the settings table renders the registry description (so registry copy is the page copy)");
for (const doc of ["docs/launch-env-checklist.md"]) {
  const text = read(doc);
  ok(!/sends confirmation SMS|schedules AI savings review|Sends welcome email \+ SMS/.test(text), `${doc}: no unconditional registry claims`);
}

console.log(`PHASE6_EMAIL_LANE_STATES_PASS (${checks} checks)`);
process.exit(0);
