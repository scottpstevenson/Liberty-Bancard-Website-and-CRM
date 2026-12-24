/**
 * The smaller contact sections (linked records, locations, sales prep, call help, information requests, onboarding, survey answers,
 * risk of leaving, LinkedIn and GHL) read in plain words, never turn a failed or hidden read into "none", and never show a guess
 * as a fact. Pure functions and source checks; no database or provider.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MERCHANT_ONBOARDING_STAGE_KEYS, MERCHANT_ONBOARDING_STAGE_STATUSES } from "../shared/schema";
import {
  dayIsPast, emailStopWords, LEAVING_REASONS, leavingAdvice, leavingRisk, leavingWeight, linkedHref, linkedName, linkNote, linkReason, mayBeChance,
  ONBOARDING_STATUS, ONBOARDING_STEP, OWN_SCORE_REASONS, riskWords, seriesRefusal, seriesStatus, storedDay, surveyAnswer, surveyName,
} from "../client/src/lib/contact-section-words";

let checks = 0;
const eq = (a: unknown, b: unknown, message: string) => { assert.deepEqual(a, b, message); checks++; };
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const read = (file: string) => readFileSync(file, "utf8");
const CODE = /[a-z]_[a-z]|[A-Z]{3,}_|#\d/;

// Linked people and companies
const target = (targetEntityType: string, targetName: string, targetUrl: string | null = null) => ({ targetEntityType, targetEntityId: 12, targetName, targetUrl });
for (const type of ["mid", "iso_partner", "partner", "contact", "company", "something_new"]) ok(!CODE.test(linkedName(target(type, `${type} #12`))), `${type} never shows a raw code or ID`);
eq(linkedName(target("mid", "mid #12"), "MID: ****4321"), "Merchant account ****4321", "a merchant account shows the masked number the server gives");
eq(linkedName(target("deal", "Deal #12 — Proposal Sent")), "Deal, Proposal Sent", "a deal without a name shows its stage, not its number");
eq(linkedName(target("contact", "Fixture Person — Fixture Cafe")), "Fixture Person, Fixture Cafe", "a person is listed with their company");
eq(linkedHref(target("company", "Fixture Cafe")), "/dashboard/companies/12", "a linked company opens");
eq(linkedHref(target("mid", "mid #12")), "/dashboard/pipeline?id=12", "a merchant account opens the deal that carries it");
eq(linkedHref(target("iso_partner", "iso_partner #12")), null, "a record with no page is not a dead link");
for (const type of ["same_ein", "same_bank", "same_phone", "same_owner", "same_address", "iso_agent", "company_member", "manual"]) ok(!CODE.test(linkReason({ relationshipType: type, targetEntityType: "contact" })), `${type} is explained in words`);
eq([mayBeChance({ source: "scan", confidence: 0.7 }), mayBeChance({ source: "scan", confidence: 1 }), mayBeChance({ source: "manual", confidence: 0.5 }), mayBeChance({ source: "scan", confidence: null })], [true, false, false, false], "only a weak automatic match is called uncertain");
ok(/direct link to Fixture Cafe/.test(riskWords("(1st degree) Shares same phone with terminated/flagged merchant: Fixture Cafe")), "a direct risk names the business");
const onward = riskWords("(2nd degree) Connected via contact #44 to terminated/flagged merchant: Fixture Cafe");
ok(/also linked to Fixture Cafe/.test(onward) && !CODE.test(onward), "a risk one step away names the business and no ID");
ok(!CODE.test(riskWords("shares_ein #9")), "an unknown risk note never shows a code");
eq([linkNote("MID: 5551234567890"), linkNote(" "), linkNote("Same family")], [null, null, "Same family"], "a full merchant account number in a note is not shown");

// Email permission
for (const reason of ["Contact is marked Do Not Contact", "Canonical email permission has been opted out or withdrawn", "Contact has unsubscribed from email", "Email channel blocked — email status: bounced", "Marketing email validation blocked — stale", "COMMERCIAL_CLASS_UNKNOWN", "Lifecycle stage is do_not_contact", "SOME_NEW_CODE", null])
  ok(!CODE.test(emailStopWords(reason)) && emailStopWords(reason).endsWith("."), `${reason} is a plain sentence`);
ok(/stop emailing/.test(emailStopWords("Contact has unsubscribed from email")), "an unsubscribe is called what it is");
ok(/permission/.test(seriesRefusal('Contact consent tier "warm" is not in the sequence\'s eligible tiers [hot].')!), "a permission refusal is explained");
ok(/turned off for everyone/.test(seriesRefusal("CR06_PROMOTIONAL_EXECUTION_DISABLED")!), "a switched-off marketing series does not tell the person to choose another one");
eq(seriesRefusal("something else"), null, "an unknown refusal falls back to the shared error words");
eq([seriesStatus("active").label, seriesStatus("paused").label, seriesStatus("some_state").label.includes("_")], ["Sending", "Paused", false], "a series status is a plain word");

// Risk of leaving uses the same limits as the server
const server = read("server/services/churn-score.ts");
ok(/score > 85\) return "Critical"[\s\S]*score > 70\) return "High"[\s\S]*score >= 40\) return "Medium"/.test(server), "the server's limits have not moved");
eq([86, 85, 71, 70, 40, 39].map(score => leavingRisk(score).label), ["Very likely to leave", "Likely to leave", "Likely to leave", "Could leave", "Could leave", "Unlikely to leave"], "the words follow those limits");
ok(LEAVING_REASONS.every(reason => server.includes(`${reason.most} * w_`)), "each reason is measured against the server's own maximum");
eq([leavingWeight(30, 30), leavingWeight(12, 20), leavingWeight(5, 25)], ["Big reason", "Medium reason", "Small reason"], "a reason has a size, not a decimal");
ok(/Call them/.test(leavingAdvice(90)), "a high score says what to do");
ok(OWN_SCORE_REASONS.length > 2, "a reason can be picked instead of typed");

// Surveys and onboarding
eq([surveyName(1), surveyName(30), surveyAnswer(9).tone, surveyAnswer(7).tone, surveyAnswer(6).tone], ["Survey after going live", "Survey after 30 days", "good", "warn", "bad"], "surveys read as people talk about them");
ok(MERCHANT_ONBOARDING_STAGE_KEYS.every(key => ONBOARDING_STEP[key] && !CODE.test(ONBOARDING_STEP[key])), "every onboarding step has a name");
ok(MERCHANT_ONBOARDING_STAGE_STATUSES.every(status => ONBOARDING_STATUS[status]), "every onboarding status has a name");
eq(storedDay("2026-03-10T00:00:00.000Z"), "2026-03-10", "a due day keeps its calendar day");
const evening = new Date("2026-03-11T01:00:00Z"); // still March 10 in the office
eq([dayIsPast("2026-03-10T00:00:00.000Z", evening), dayIsPast("2026-03-09T00:00:00.000Z", evening), dayIsPast(null, evening)], [false, true, false], "a step due today is not late");

// Screens
const tabs = "client/src/pages/dashboard/contact-detail-tabs/", detail = read("client/src/pages/dashboard/ContactDetail.tsx");
const panels = detail.slice(detail.indexOf("function NpsHistoryPanel"), detail.indexOf("// ── Next Best Action Card"));
const screens: Record<string, string> = {
  relationships: read(`${tabs}RelationshipsTab.tsx`), locations: read(`${tabs}LocationsTab.tsx`), salesPrep: read(`${tabs}SalesPrepTab.tsx`), linkedin: read(`${tabs}LinkedinEnrichmentSection.tsx`), ghl: read(`${tabs}GhlSyncStatus.tsx`),
  callHelp: read("client/src/components/CallAssistPanel.tsx"), requests: read("client/src/components/RfiTab.tsx"), onboarding: read("client/src/components/OnboardingStagesChecklist.tsx"), panels,
};
for (const [name, source] of Object.entries(screens)) {
  ok(!/<Table\b|text-\[1\dpx\]|\bh-7\b|toLocaleDateString\(\)/.test(source), `${name} has no wide table, tiny control or locale-less date`);
  ok(!/>[^<{]*\b(SDR|CTA|MID|entity|enrollment|projection|receipt|dismiss|scope)\b[^<{]*</i.test(source.replace(/=>/g, "")), `${name} shows no jargon`);
}
for (const name of ["relationships", "locations", "salesPrep", "requests", "onboarding", "panels"]) ok(screens[name].includes("LoadProblem"), `${name} says when it did not load`);
ok(/if \(!canManage\) return[\s\S]{0,200}managers-only/.test(screens.relationships) && /enabled: !!contactId && canManage/.test(screens.relationships), "a rep is told to ask a manager instead of seeing an empty list");
ok(/saved\?\.dismissedAt\) return/.test(screens.relationships), "adding back a removed link is not reported as added");
ok(!/dismissReason|input-dismiss-note|overrideNote is required/.test(screens.relationships + panels), "removing something never needs a typed reason");
ok(/totalVolume > 0 \? formatMoney/.test(screens.locations), "a volume nobody recorded is not shown as $0");
ok(screens.locations.includes("ConfirmDialog") && screens.salesPrep.includes("ConfirmDialog"), "removing a location or stopping emails asks first");
ok(!/resume/i.test(screens.salesPrep), "no button offers to restart a paused series, which the server refuses");
ok(/enrollments-managers-only/.test(screens.salesPrep), "a rep is told who can see follow-up emails");
ok(/error\.status === 404 && error\.code === "Not found"/.test(screens.callHelp), "call help that is turned off is not called a failure");
ok(/status === "complete"\) \{ setSurveyAsk\(true\); return; \}/.test(screens.onboarding), "the step that emails the merchant asks first");
ok(!/\?\? 0,|\?\? 1\.0/.test(panels), "a missing score or weight is not filled in");
ok(!/<Button[\s\S]{0,200}retired/.test(screens.linkedin) && !screens.ghl.includes("button-resync-ghl"), "buttons that never work are gone");

console.log(`Contact sections PASS: ${checks} checks.`);
