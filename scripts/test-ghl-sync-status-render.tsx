// Run: npx tsx --tsconfig scripts/tsconfig.ghl-inbound-ui-test.json scripts/test-ghl-sync-status-render.tsx
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GhlSyncStatus, PROJECTION_LEVEL_LABELS, type ContactProjectionStatus } from "../client/src/pages/dashboard/contact-detail-tabs/GhlSyncStatus";

const base: ContactProjectionStatus = {
  present: true, receiptLevel: "provider_accepted_partial", state: "succeeded", exportDisposition: "current_intake", exportReason: null,
  desiredGeneration: 1, settledGeneration: 1, attemptCount: 0, deferralCount: 0, dispatchState: "none", lastDispatchAt: null,
  nextAttemptAt: null, lastErrorCode: null, terminalReason: null,
  componentReceipts: {
    contact_create: { ok: 1, failed: 0, ambiguous: 0 }, contact_update: { ok: 1, failed: 0, ambiguous: 0 },
    components: {
      identity: { state: "ok" }, tags: { state: "ok" },
      permissions: { state: "held", heldKeys: ["lb_can_email", "lb_can_sms"] }, profile_fields: { state: "held", heldKeys: ["lb_terminal_need"] },
    },
  } as any,
};
function render(projection: ContactProjectionStatus | null | undefined, outgoingControl?: any) {
  return renderToStaticMarkup(
    <GhlSyncStatus
      contact={{ id: 1, ghlContactId: "ghl-test-id" } as any}
      ghlSyncStatus={{ isSynced: true, isRecent: true, ghlContactId: "ghl-test-id", projection, outgoingControl }}
      resyncToGhlMutation={{ mutate: () => {}, isPending: false }}
    />,
  );
}
let checks = 0;
function check(name: string, test: () => void) { test(); checks++; console.log(`PASS ${name}`); }

check("Partial provider acceptance renders without crashing and shows held fields", () => {
  const html = render(base);
  assert.match(html, /Partly accepted by GHL/);
  assert.match(html, /not sent to GHL: lb_can_email, lb_can_sms/);
  assert.match(html, /We have not checked the saved copy in GHL/);
});
check("Every server receipt level has a label", () => {
  for (const level of ["recorded_locally", "waiting", "processing", "provider_accepted", "provider_accepted_partial", "held", "ambiguous", "failed", "not_applicable"]) {
    assert.ok((PROJECTION_LEVEL_LABELS as Record<string, unknown>)[level], level);
  }
});
check("Unrecognized level is shown as unrecognized, not healthy, and does not crash", () => {
  const html = render({ ...base, receiptLevel: "brand_new_level" as any });
  assert.match(html, /does not recognize the answer about GHL/);
  assert.doesNotMatch(html, /[Aa]ccepted by GHL/);
});
check("Page no longer claims outgoing writes are unavailable", () => {
  const html = render(base);
  assert.doesNotMatch(html, /incoming-only|Writes to GHL are unavailable/);
  // A resend was never available here, so the page offers no button for it.
  assert.doesNotMatch(html, /<button/);
});
check("Paused/released outgoing control says paused and never claims it runs automatically", () => {
  const html = render(base, { state: "paused", epoch: 16, ownerSelected: false });
  assert.match(html, /is paused, so nothing is being sent now/);
  assert.doesNotMatch(html, /runs automatically/);
});
check("Enabled/current outgoing control uses capability language", () => {
  const html = render(base, { state: "enabled", epoch: 17, ownerSelected: true });
  assert.match(html, /Sending contacts to GHL is on\. Changes go out when this contact&#x27;s turn comes/);
  assert.doesNotMatch(html, /is paused/);
});
check("Unknown/unavailable control makes no claim either way", () => {
  for (const c of [undefined, { state: "unknown" }]) {
    const html = render(base, c);
    assert.match(html, /We do not know whether contacts are being sent to GHL right now/);
    assert.doesNotMatch(html, /is paused|runs automatically|GHL is on/);
  }
});
check("Local link is labelled as locally recorded with native existence unverified", () => {
  const html = render(base, { state: "paused" });
  assert.match(html, /saved here, not checked in GHL/);
});
console.log(`${checks} checks passed`);
