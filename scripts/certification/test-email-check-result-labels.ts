/**
 * The existing program's payment path, on a disposable database with a stubbed ZeroBounce:
 * exact labels are kept, unsafe kinds stay blocked, and a current catch-all answer is never bought twice.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "../certification-provider-deny";
await assertDisposableTestInfrastructure({ operation: "email check result labels" });
process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary({ fatal: true });
const { pool } = await import("../../server/db");
const { prepareCanonicalRecipient } = await import("../../server/services/canonical-recipient-preparation");
const { processValidationIntent, evaluateMarketingEmailEligibility } = await import("../../server/services/provider-readiness-control");
const { previewContactBusinessSystemLinks, applyContactBusinessSystemLink } = await import("../../server/services/contact-business-system-links");
const { labelZeroBounceResult } = await import("../../shared/email-check-labels");
const prefix = `labels_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const actor = { role: "admin" as const, actorId: `system:${prefix}`, email: null };

await pool.query(`INSERT INTO provider_controls (provider,capability,enabled,circuit_state,version) VALUES('zerobounce','email_validation',TRUE,'closed',1)
  ON CONFLICT (provider) DO UPDATE SET enabled=TRUE,circuit_state='closed'`);
// Made-up .test domains have no DNS; the free domain check is seeded so the paid step is what gets tested.
await pool.query(`INSERT INTO email_domain_checks(domain,status,mx_host_count,checked_at) VALUES('shop.test','ok',1,now())`);
const programId = randomUUID();
await pool.query(`INSERT INTO sfp_programs (id,name,county_fips,vertical_ids,taxonomy_version,is_active,created_by)
  VALUES($1,$2,ARRAY['12086'],ARRAY['Automotive'],2,TRUE,$3)`, [programId, prefix, actor.actorId]);
const sequenceId = Number((await pool.query(`INSERT INTO follow_up_sequences (name,status,trigger_type,trigger_config)
  VALUES($1,'paused','contact_created',$2::jsonb) RETURNING id`,
  [prefix, JSON.stringify({ canonicalProgramId: programId, canonicalVerticals: ["Automotive"] })])).rows[0].id);

async function recipient() {
  const label = randomUUID().replaceAll("-", ""), place = `${prefix}_${label}_place`;
  const business = (await pool.query(`INSERT INTO businesses (canonical_name,normalized_name,record_class,google_place_id,vertical,city,state,postal_code)
    VALUES($1,$2,'canonical',$3,'Automotive','Miami','FL','33130') RETURNING *`, [`${prefix} ${label}`, `${prefix}${label}`, place])).rows[0];
  await pool.query(`INSERT INTO canonical_source_links (business_id,source_system,source_type,stable_key) VALUES($1,'google_maps','place',$2)`, [business.id, place]);
  const contactId = Number((await pool.query(`INSERT INTO contacts (first_name,last_name,email,phone,company_name,record_class)
    VALUES('Made','Up',$1,'',$2,'production') RETURNING id`, [`${label.slice(0, 20)}@shop.test`, `${business.canonical_name} LLC`])).rows[0].id);
  await pool.query(`INSERT INTO contact_source_events (contact_id,event_key,source_category,source_type,source_external_id,actor_type,actor_id,metadata)
    VALUES($1,$2,'import','google_maps_outscraper',$2,'system',$3,$4::jsonb)`,
    [contactId, `${prefix}_${label}_event`, actor.actorId, JSON.stringify({ place_id: place })]);
  const candidate = (await previewContactBusinessSystemLinks({ afterContactId: contactId - 1, limit: 1 })).rows[0];
  assert.equal((await applyContactBusinessSystemLink({ contactId, businessId: Number(business.id), sourceLinkId: candidate.sourceLinkId!,
    sourceEntityId: candidate.sourceEntityId, snapshotHash: candidate.snapshotHash })).status, "applied");
  const prepare = () => prepareCanonicalRecipient({ contactId, sequenceId, programId, actor, source: prefix });
  assert.equal((await prepare()).preparationState, "pending_validation");
  const intentId = String((await pool.query(`SELECT id FROM validation_intents WHERE contact_id=$1`, [contactId])).rows[0].id);
  return { contactId, intentId, prepare };
}
let calls = 0;
const answer = (providerStatus: string, subStatus: string | null, status: string) => ({
  verifyEmail: async () => { calls++; return { status, subStatus, providerStatus, label: labelZeroBounceResult(providerStatus, subStatus), outcome: "completed" }; },
});
const stored = async (contactId: number) => (await pool.query(`SELECT r.label,r.provider_status,r.provider_sub_status FROM email_check_results r
  JOIN validation_intents i ON i.normalized_email_token_hash=r.email_token_hash WHERE i.contact_id=$1 ORDER BY r.checked_at DESC`, [contactId])).rows;
try {
  for (const [status, sub, label] of [["do_not_mail", "role_based", "shared_inbox"], ["spamtrap", null, "spam_trap"], ["do_not_mail", "disposable", "disposable"]] as const) {
    const r = await recipient();
    assert.equal(await processValidationIntent(r.intentId, answer(status, sub, "unsafe")), "completed");
    assert.deepEqual(await stored(r.contactId), [{ label, provider_status: status, provider_sub_status: sub }], `${label} is kept exactly`);
    const decision = await evaluateMarketingEmailEligibility(r.contactId);
    assert.deepEqual([decision.allowed, decision.reason], [false, "invalid"], `${label} stays blocked`);
  }
  const ok = await recipient();
  await processValidationIntent(ok.intentId, answer("valid", null, "valid"));
  assert.equal((await stored(ok.contactId))[0].label, "valid");
  assert.equal((await evaluateMarketingEmailEligibility(ok.contactId)).allowed, true, "a pass is still a pass");

  const c = await recipient(); calls = 0;
  assert.equal(await processValidationIntent(c.intentId, answer("catch-all", null, "unverified")), "completed", "a catch-all answer is final, not a retry");
  assert.equal((await stored(c.contactId))[0].label, "catch_all");
  await c.prepare(); // the ordinary worker prepares again and asks for a check again
  await pool.query(`UPDATE validation_intents SET next_attempt_at=NOW()-interval '1 minute' WHERE id=$1`, [c.intentId]);
  await processValidationIntent(c.intentId, answer("catch-all", null, "unverified"));
  assert.equal(calls, 1, "the same catch-all address is never bought twice while the answer is current");
  assert.equal((await pool.query(`SELECT terminal_code FROM validation_intents WHERE id=$1`, [c.intentId])).rows[0].terminal_code, "catch_all_result_reused");
  assert.equal((await evaluateMarketingEmailEligibility(c.contactId)).allowed, false, "catch-all stays blocked");

  const u = await recipient(); calls = 0;
  assert.equal(await processValidationIntent(u.intentId, answer("unknown", "timeout_exceeded", "unverified")), "deferred", "an unknown answer keeps the existing retry");
  assert.equal((await stored(u.contactId))[0].label, "unknown");

  const f = await recipient();
  await processValidationIntent(f.intentId, { verifyEmail: async () => ({ status: "unknown", reason: "http_5xx", outcome: "unavailable" }) });
  assert.deepEqual(await stored(f.contactId), [], "a failed call stores no result");
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("Email check results: labels kept, blocked kinds stay blocked, catch-all bought once");
} finally { await pool.end(); }
