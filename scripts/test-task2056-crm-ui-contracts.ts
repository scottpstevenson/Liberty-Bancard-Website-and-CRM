#!/usr/bin/env tsx
/**
 * Task #2056 CRM UI source-contract regression checks.
 *
 * These assertions cover the parts of the CRM contract that were previously
 * implicit in component markup: NBA field casing/null handling, explicit
 * blocked/error states, proposed-vs-verified contact language, and masked
 * candidate evidence with unavailable-state messaging.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const contact = readFileSync("client/src/pages/dashboard/ContactDetail.tsx", "utf8");
const business = readFileSync("client/src/pages/dashboard/LeadOps/BusinessDetailPage.tsx", "utf8");
const prospecting = readFileSync("client/src/components/lead-ops/SouthFloridaProspectingPanel.tsx", "utf8");
const leadOps = readFileSync("client/src/pages/dashboard/LeadOpsCenter.tsx", "utf8");
const nbaRoute = readFileSync("server/routes/nba.ts", "utf8");

assert.match(nbaRoute, /actionType:\s*nba\.actionType/);
assert.match(nbaRoute, /reasonCode:\s*nba\.reasonCode/);
assert.match(contact, /actionType:\s*string\s*\|\s*null/);
assert.match(contact, /reasonCode:\s*string\s*\|\s*null/);
assert.match(contact, /nba\.actionType\s*\?\?\s*"Recommended action"/);
assert.match(contact, /nba\.reasonCode\s*\?\?\s*"Reason not provided"/);
assert.match(contact, /nba\.dueAt/);
assert.doesNotMatch(contact, /nba\.(?:action_type|reason_code|due_at|owner_role)/);
assert.match(contact, /data-testid="nba-load-error"/);
assert.match(contact, /if \(nba\.status !== "OPEN"\) return null;/, "a blocked recommendation offers no action, so it is not shown");
assert.match(contact, /never sends outreach/);

assert.match(business, /A contact may already exist for this business\./);
assert.match(business, /Nobody has confirmed that they are the same\./);
assert.match(business, /No matching contact and no open problems were found\./);
assert.match(business, /data\.contactMatchAvailable !== true \? <Warning[^\n]*We could not check for a matching contact\./, "an unknown match never reads as no match");
assert.match(business, /data\.conflictEvidenceAvailable === false \? <Warning[^\n]*We could not check for open problems\./, "an unknown conflict count never reads as none");
assert.doesNotMatch(business, /"\d+ · /, "no numbered cards");
assert.equal(business.match(/main_email/g)?.length, 2, "main_email is only typed and tested for presence");
assert.match(business, /onFile = !!business\.main_email/, "the full address is never put on screen");

assert.match(prospecting, /Candidate evidence \(masked\)/);
assert.match(prospecting, /bestCandidateMasked/);
assert.match(prospecting, /per-candidate source, observation time, or validation receipt details/);
assert.match(prospecting, /label="Candidate preview"/);
assert.match(prospecting, /Progress counters are unavailable; they are not zero/);

assert.match(leadOps, /user\?\.role === "admin" && <ContactBusinessReconciliationPanel \/>/);
assert.match(leadOps, /CONTACT_RECONCILIATION_PATH = "\/api\/admin\/contact-business-reconciliation"/);
assert.match(leadOps, /CONTACT_SUGGESTIONS_PATH = "\/api\/admin\/contact-business-suggestions"/);
assert.match(leadOps, /CONTACT_RECONCILIATION_PATH}\//);
assert.match(leadOps, /CONTACT_SUGGESTIONS_PATH}\/review-batch/);
assert.match(leadOps, /apiRequest\("POST"/);
assert.match(leadOps, /Resume next bounded batch/);
assert.match(leadOps, /Pause/);
assert.match(leadOps, /currentRevision/);
assert.match(leadOps, /evidenceSourceEventId: evidenceId/);
assert.match(leadOps, /maskContactEmail/);
assert.match(leadOps, /Suggestion only · not verified/);
assert.match(leadOps, /Ambiguous — do not verify/);
assert.match(leadOps, /No suggestions on this page/);

console.log("Task #2056 CRM UI contracts: all assertions passed.");