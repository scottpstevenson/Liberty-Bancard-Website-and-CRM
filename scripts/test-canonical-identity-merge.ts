#!/usr/bin/env npx tsx
/**
 * BT-07 deterministic integration suite.
 *
 * This is deliberately not a source scan. It uses the shared disposable
 * infrastructure guard before importing application DB modules, then exercises
 * the operation lifecycle against the migrated PostgreSQL schema. CI supplies
 * TEST_DATABASE_URL/DATABASE_URL for a disposable database.
 */
import crypto from "crypto";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";

if (process.env.GHL_TRANSPORT_FAILFAST !== "true") {
  throw new Error("GHL_TRANSPORT_FAILFAST=true is required for canonical identity merge tests");
}

let passed = 0;
function assert(condition: unknown, label: string) {
  if (!condition) throw new Error(`FAIL: ${label}`);
  passed++;
  console.log(`  ✓ ${label}`);
}

async function main() {
  await assertDisposableTestInfrastructure({ operation: "canonical-identity-merge" });
  const [{ db }, { contacts, deals }, { eq, sql }, identity, merge] = await Promise.all([
    import("../server/db"),
    import("../shared/schema"),
    import("drizzle-orm"),
    import("../server/services/contact-identity"),
    import("../server/services/contact-merge"),
  ]);

  const sfpLinkEvidenceDisposition = merge.CONTACT_MERGE_MANIFEST.find(
    (entry: any) => entry.key === "contact_business_sfp_link_evidence",
  );
  const recipientCommitmentDisposition = merge.CONTACT_MERGE_MANIFEST.find(
    (entry: any) => entry.key === "sfp_recipient_address_commitments",
  );
  const zeroBounceAttemptDisposition = merge.CONTACT_MERGE_MANIFEST.find(
    (entry: any) => entry.key === "zerobounce_attempts",
  );
  const adsAttributionDisposition = merge.CONTACT_MERGE_MANIFEST.find(
    (entry) => entry.key === "ads_attribution_snapshots",
  );
  assert(
    adsAttributionDisposition?.table === "ads_attribution_snapshots" &&
      adsAttributionDisposition.column === "contact_id" &&
      adsAttributionDisposition.rowIdColumn === "request_id" &&
      adsAttributionDisposition.disposition === "immutable_retain",
    "Ad consent stays bound to the original request and contact",
  );
  assert(
    sfpLinkEvidenceDisposition?.table === "contact_business_sfp_link_evidence" &&
      sfpLinkEvidenceDisposition.column === "contact_id" &&
      sfpLinkEvidenceDisposition.disposition === "manual_block" &&
      recipientCommitmentDisposition?.table === "sfp_recipient_address_commitments" &&
      recipientCommitmentDisposition.column === "contact_id" &&
      recipientCommitmentDisposition.disposition === "manual_block" &&
      zeroBounceAttemptDisposition?.table === "zerobounce_attempts" &&
      zeroBounceAttemptDisposition.column === "contact_id" &&
      zeroBounceAttemptDisposition.disposition === "manual_block" &&
      zeroBounceAttemptDisposition.lockMode === "share_row_exclusive",
    "SFP evidence, recipient commitments, and immutable ZeroBounce attempts are explicit merge blocks",
  );

  const fixtureIds: number[] = [];
  const operationIds: string[] = [];
  const zeroBounceCampaignIds: string[] = [];
  let transferDealId: number | null = null;
  const nonce = crypto.randomUUID().slice(0, 8);
  const makeContact = async (label: string, email: string, extra: Record<string, unknown> = {}) => {
    const [contact] = await db.insert(contacts).values({
      firstName: "BT07", lastName: label, email, phone: "3055550199",
      status: "New", ...extra,
    } as any).returning();
    fixtureIds.push(contact.id);
    await identity.recordContactIdentityObservations(db as any, contact, "storage_create", `bt07:${nonce}`);
    return contact;
  };

  try {
    const survivor = await makeContact("survivor", `bt07-${nonce}@example.test`);
    const deprecated = await makeContact("deprecated", `BT07-${nonce}@example.test`);
    const third = await makeContact("graph", `Bt07-${nonce}@example.test`);
    const candidateIds = (await merge.findIdentityCandidates(survivor.id)).map((row: any) => row.id);
    assert(candidateIds.includes(deprecated.id) && candidateIds.includes(third.id), "eligible evidence forms a connected candidate component");

    // Immutable Phase 7 evidence describes the original identity, even after
    // operational relationships move to a survivor.
    await db.execute(sql`INSERT INTO conversion_journey_evidence
      (source_type,source_id,source_version,stage,contact_id,occurred_at,dimensions,record_class)
      VALUES ('merge_fixture',${`journey:${nonce}`},1,'lead',${deprecated.id},now(),'{}','test')`);
    await db.execute(sql`INSERT INTO cro07_provider_receipts
      (source,provider_event_id,account_hash,contact_id,event_type,occurred_at,payload_hash,reason)
      VALUES ('sendgrid',${`merge:${nonce}`},${'a'.repeat(64)},${deprecated.id},'open',now(),${'b'.repeat(64)},'merge_fixture')`);
    await db.execute(sql`INSERT INTO contact_lead_scoring_jobs(contact_id,status) VALUES(${deprecated.id},'completed')`);
    await db.execute(sql`INSERT INTO voice_call_events
      (provider,provider_message_id,call_key,called_number,call_state,occurred_at,contact_id)
      VALUES ('ghl',${`merge-call:${nonce}`},${`merge-call:${nonce}`},'+13055550199','answered',now(),${deprecated.id})`);
    const historicalEvidence = async () => (await db.execute(sql`
      SELECT 'journey' kind,id::text,contact_id,md5(row_to_json(t)::text) hash
      FROM conversion_journey_evidence t WHERE contact_id=${deprecated.id}
      UNION ALL SELECT 'provider',id::text,contact_id,md5(row_to_json(t)::text)
      FROM cro07_provider_receipts t WHERE contact_id=${deprecated.id}
      UNION ALL SELECT 'scoring',id::text,contact_id,md5(row_to_json(t)::text)
      FROM contact_lead_scoring_jobs t WHERE contact_id=${deprecated.id}
      UNION ALL SELECT 'voice',id::text,contact_id,md5(row_to_json(t)::text)
      FROM voice_call_events t WHERE contact_id=${deprecated.id}
      ORDER BY kind,id`) as any).rows;
    const evidenceBefore = await historicalEvidence();
    // Both contacts already have a next step and the same cached summary. Each may exist only once per contact.
    for (const id of [survivor.id, deprecated.id]) {
      await db.execute(sql`INSERT INTO contact_nba(contact_id,action_type,reason_code,status) VALUES(${id},'CALL_NOW','merge_fixture','OPEN')`);
      await db.execute(sql`INSERT INTO contact_ai_cache(contact_id,cache_key,output,generated_at) VALUES(${id},'merge_fixture','{}'::jsonb,now())`);
    }
    await db.execute(sql`INSERT INTO contact_ai_cache(contact_id,cache_key,output,generated_at) VALUES(${deprecated.id},'merge_fixture_only','{}'::jsonb,now())`);
    const onePerContact = async (id: number) => (await db.execute(sql`
      SELECT (SELECT string_agg(status, ',') FROM contact_nba WHERE contact_id=${id}) AS nba,
        (SELECT count(*)::int FROM contact_ai_cache WHERE contact_id=${id}) AS cached`) as any).rows[0];
    assert(["journey", "provider", "voice"].every(kind => evidenceBefore.some((row: any) => row.kind === kind)),
      "Real journey, provider and call evidence exists before preview");

    const preview = await merge.previewContactMerge({
      survivorContactId: survivor.id, deprecatedContactId: deprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(preview.operationId);
    assert(preview.conflicts.length === 0, "same-class eligible pair produces a read-only conflict-free preview");
    assert(preview.relationshipCounts.voice_call_events === 1, "Preview accounts for the original call receipt");
    assert(
      preview.relationshipCounts.contact_business_sfp_link_evidence === 0 &&
        preview.relationshipCounts.sfp_recipient_address_commitments === 0,
      "preview accounts for both SFP contact-linked authority relationships",
    );
    const [previewOp] = (await db.execute(sql`SELECT status FROM contact_merge_operations WHERE id = ${preview.operationId}`) as any).rows;
    assert(previewOp.status === "previewed", "read-only preview persists as previewed");

    const [transferDeal] = await db.insert(deals).values({
      name: `BT07 ${nonce}`, pipeline: "sales", stage: "New Lead", contactId: deprecated.id,
    }).returning({ id: deals.id });
    transferDealId = transferDeal.id;
    await merge.approveContactMerge(preview.operationId, "bt07-admin");
    let staleRejected = false;
    try { await merge.executeContactMerge(preview.operationId, "bt07-admin"); } catch (error: any) {
      staleRejected = error?.code === "STALE_PREVIEW";
    }
    assert(staleRejected, "a relationship added after preview blocks execution rather than transferring unseen work");
    const [staleOperation] = (await db.execute(sql`SELECT status, conflict_reason FROM contact_merge_operations WHERE id = ${preview.operationId}`) as any).rows;
    assert(staleOperation.status === "blocked" && staleOperation.conflict_reason === "STALE_PREVIEW", "relationship-state drift is durably blocked");

    const freshPreview = await merge.previewContactMerge({
      survivorContactId: survivor.id, deprecatedContactId: deprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(freshPreview.operationId);
    await merge.approveContactMerge(freshPreview.operationId, "bt07-admin");
    const completed = await merge.executeContactMerge(freshPreview.operationId, "bt07-admin");
    assert(["completed", "reconciliation_pending"].includes(completed.status), "approved operation commits once without a provider call");
    const [redirect] = (await db.execute(sql`SELECT survivor_contact_id FROM contact_merge_redirects WHERE operation_id = ${freshPreview.operationId} AND active`) as any).rows;
    assert(Number(redirect.survivor_contact_id) === survivor.id, "local commit creates one active redirect");
    const resolved = await identity.resolveLiveContactRedirect(deprecated.id);
    assert(resolved.effectiveContactId === survivor.id, "live redirect resolver returns survivor without changing generic reads");
    const [movedDeal] = (await db.execute(sql`SELECT contact_id FROM deals WHERE id = ${transferDealId}`) as any).rows;
    assert(Number(movedDeal.contact_id) === survivor.id, "reversible relationship transfer updates the survivor");

    const [keptOwn, stayed] = [await onePerContact(survivor.id), await onePerContact(deprecated.id)];
    assert(keptOwn.nba === "OPEN" && keptOwn.cached === 2, "the kept contact keeps its own next step and gains only what it lacked");
    assert(stayed.nba === "SUPERSEDED" && stayed.cached === 1, "the archived contact's own next step stays with it and stops asking for work");

    const replay = await merge.executeContactMerge(freshPreview.operationId, "bt07-admin");
    assert(replay.id === completed.id, "replay returns the existing durable operation");
    assert(JSON.stringify(await historicalEvidence())===JSON.stringify(evidenceBefore),
      "preview, execution and replay retain original Phase 7 subjects and complete evidence bytes");

    const caseSurvivor = await makeContact("case-survivor", `bt07-case-${nonce}@example.test`);
    const caseDeprecated = await makeContact("case-deprecated", `BT07-case-${nonce}@example.test`);
    for (const id of [caseSurvivor.id, caseDeprecated.id]) await db.execute(sql`INSERT INTO save_cases(contact_id,status,risk_tier) VALUES(${id},'open','high')`);
    const casePreview = await merge.previewContactMerge({ survivorContactId: caseSurvivor.id, deprecatedContactId: caseDeprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin", fieldDecisions: { email: "survivor", phone: "survivor" } });
    operationIds.push(casePreview.operationId);
    assert(casePreview.conflicts.includes("OPEN_SAVE_CASE_CONFLICT"), "two open save cases are named in the review instead of failing the merge");

    const scoringSurvivor=await makeContact("scoring-survivor",`bt07-score-${nonce}@example.test`);
    const scoringDeprecated=await makeContact("scoring-deprecated",`BT07-score-${nonce}@example.test`);
    await db.execute(sql`INSERT INTO contact_lead_scoring_jobs(contact_id,status) VALUES(${scoringDeprecated.id},'deferred_queue_unavailable')`);
    const scoringPreview=await merge.previewContactMerge({survivorContactId:scoringSurvivor.id,deprecatedContactId:scoringDeprecated.id,
      idempotencyKey:crypto.randomUUID(),actorId:"bt07-admin",actorRole:"admin",fieldDecisions:{email:"survivor",phone:"survivor"}});
    operationIds.push(scoringPreview.operationId);
    assert(scoringPreview.conflicts.includes("ACTIVE_SCORING_REQUIRES_REVIEW"),"active per-contact scoring blocks merge before work can move or collide");
    let scoringApprovalRejected=false;
    try{await merge.approveContactMerge(scoringPreview.operationId,"bt07-admin");}catch{scoringApprovalRejected=true;}
    assert(scoringApprovalRejected,"active scoring merge hold cannot be approved away");

    // Different classes must be terminally blocked during preview, and a blocked
    // operation cannot be promoted by the approval transition.
    const classA = await makeContact("class-a", `bt07-class-a-${nonce}@example.test`, { recordClass: "production" });
    const classB = await makeContact("class-b", `BT07-class-a-${nonce}@example.test`, { recordClass: "test" });
    const blocked = await merge.previewContactMerge({
      survivorContactId: classA.id, deprecatedContactId: classB.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(blocked.operationId);
    assert(blocked.conflicts.includes("RECORD_CLASS_MISMATCH"), "class mismatch is exposed before execution");
    const [blockedOp] = (await db.execute(sql`SELECT status, conflict_reason FROM contact_merge_operations WHERE id = ${blocked.operationId}`) as any).rows;
    assert(blockedOp.status === "blocked" && blockedOp.conflict_reason === "RECORD_CLASS_MISMATCH", "known preview conflict is durably terminal");
    let approvalRejected = false;
    try { await merge.approveContactMerge(blocked.operationId, "bt07-admin"); } catch { approvalRejected = true; }
    assert(approvalRejected, "blocked preview cannot be approved");

    // Undo restores only reversible local ownership. It never removes redirect
    // evidence, consent subjects, or outbound history; it retires the redirect.
    const undone = await merge.undoContactMerge(freshPreview.operationId, "bt07-admin");
    assert(undone.status === "undone", "admin undo restores reversible local operation state");
    const [survivorBack, deprecatedBack] = [await onePerContact(survivor.id), await onePerContact(deprecated.id)];
    assert(survivorBack.nba === "OPEN" && survivorBack.cached === 1 && deprecatedBack.nba === "OPEN" && deprecatedBack.cached === 2,
      "undo gives each contact its own next step and summaries back");
    const [restoredDeal] = (await db.execute(sql`SELECT contact_id FROM deals WHERE id = ${transferDealId}`) as any).rows;
    assert(Number(restoredDeal.contact_id) === deprecated.id, "undo restores transferred relationship ownership");

    // Active provider work belongs to the deprecated identity and must never
    // run after a merge. It is terminalized atomically, and undo fails closed
    // because recreating claimed external work would be unsafe.
    const queueSurvivor = await makeContact("queue-survivor", `bt07-queue-${nonce}@example.test`);
    const queueDeprecated = await makeContact("queue-deprecated", `BT07-queue-${nonce}@example.test`);
    await db.execute(sql`
      INSERT INTO contact_provider_projections (contact_id, provider, projection_key, state)
      VALUES (${queueDeprecated.id}, 'ghl', ${`bt07:${nonce}`}, 'pending')
    `);
    await db.execute(sql`
      INSERT INTO validation_intents (
        contact_id, normalized_email_token_hash, subject_generation, purpose, state
      ) VALUES (${queueDeprecated.id}, ${`bt07-token-${nonce}`}, 1, 'marketing_outreach', 'pending')
    `);
    const queuePreview = await merge.previewContactMerge({
      survivorContactId: queueSurvivor.id, deprecatedContactId: queueDeprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(queuePreview.operationId);
    await merge.approveContactMerge(queuePreview.operationId, "bt07-admin");
    await merge.executeContactMerge(queuePreview.operationId, "bt07-admin");
    const [terminalized] = (await db.execute(sql`
      SELECT
        (SELECT state FROM contact_provider_projections WHERE contact_id = ${queueDeprecated.id}) AS projection_state,
        (SELECT state FROM validation_intents WHERE contact_id = ${queueDeprecated.id}) AS validation_state
    `) as any).rows;
    assert(
      terminalized.projection_state === "terminal" && terminalized.validation_state === "superseded",
      "merge terminalizes active provider projection and validation work",
    );
    let unsafeUndoRejected = false;
    try { await merge.undoContactMerge(queuePreview.operationId, "bt07-admin"); } catch (error: any) {
      unsafeUndoRejected = error?.code === "UNDO_BLOCKED";
    }
    assert(unsafeUndoRejected, "undo fails closed after provider work is terminalized");

    // ZeroBounce attempt rows have a contact_id but no contacts FK. Insert only
    // a local pending claim (no provider status/receipt), after a clean preview,
    // to verify execution rescans and durably blocks before creating a redirect.
    const zbSurvivor = await makeContact("zb-survivor", `bt07-zb-${nonce}@example.test`);
    const zbDeprecated = await makeContact("zb-deprecated", `BT07-zb-${nonce}@example.test`);
    const zbInitialPreview = await merge.previewContactMerge({
      survivorContactId: zbSurvivor.id, deprecatedContactId: zbDeprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(zbInitialPreview.operationId);
    assert(
      zbInitialPreview.relationshipCounts.zerobounce_attempts === 0 && zbInitialPreview.conflicts.length === 0,
      "clean preview records the exact non-FK ZeroBounce attempt count",
    );

    const [zbCampaign] = (await db.execute(sql`
      INSERT INTO zerobounce_campaigns (status, created_by)
      VALUES ('active', 'bt07-test')
      RETURNING id
    `) as any).rows;
    zeroBounceCampaignIds.push(zbCampaign.id);
    const [zbRun] = (await db.execute(sql`
      INSERT INTO zerobounce_runs (campaign_id, state, contact_limit)
      VALUES (${zbCampaign.id}, 'running', 1)
      RETURNING id
    `) as any).rows;
    const [zbAttempt] = (await db.execute(sql`
      INSERT INTO zerobounce_attempts (campaign_id, run_id, contact_id, outcome, credit_state)
      VALUES (${zbCampaign.id}, ${zbRun.id}, ${zbDeprecated.id}, 'pending', 'none')
      RETURNING id, contact_id, outcome, provider_status, credit_state
    `) as any).rows;
    assert(
      Number(zbAttempt.contact_id) === zbDeprecated.id &&
        zbAttempt.outcome === "pending" &&
        zbAttempt.provider_status === null &&
        zbAttempt.credit_state === "none",
      "fixture contains only an immutable local ZeroBounce attempt claim, not a fabricated provider receipt",
    );

    await merge.approveContactMerge(zbInitialPreview.operationId, "bt07-admin");
    let zeroBounceBlockCode: string | null = null;
    try {
      await merge.executeContactMerge(zbInitialPreview.operationId, "bt07-admin");
    } catch (error: any) {
      zeroBounceBlockCode = error?.code ?? null;
    }
    const [zbBlockedOperation] = (await db.execute(sql`
      SELECT status, conflict_reason FROM contact_merge_operations WHERE id = ${zbInitialPreview.operationId}
    `) as any).rows;
    const [zbRedirect] = (await db.execute(sql`
      SELECT id FROM contact_merge_redirects
      WHERE deprecated_contact_id = ${zbDeprecated.id} AND active
    `) as any).rows;
    const [zbAttemptAfterBlock] = (await db.execute(sql`
      SELECT contact_id, outcome, provider_status, credit_state
      FROM zerobounce_attempts WHERE id = ${zbAttempt.id}
    `) as any).rows;
    assert(
      zeroBounceBlockCode === "MANUAL_BLOCK_ZEROBOUNCE_ATTEMPTS" &&
        zbBlockedOperation.status === "blocked" &&
        zbBlockedOperation.conflict_reason === "MANUAL_BLOCK_ZEROBOUNCE_ATTEMPTS" &&
        !zbRedirect &&
        Number(zbAttemptAfterBlock.contact_id) === zbDeprecated.id &&
        zbAttemptAfterBlock.outcome === "pending" &&
        zbAttemptAfterBlock.provider_status === null,
      "new non-FK validation attempt durably blocks execution before any contact reparent or redirect",
    );

    const zbHeldPreview = await merge.previewContactMerge({
      survivorContactId: zbSurvivor.id, deprecatedContactId: zbDeprecated.id,
      idempotencyKey: crypto.randomUUID(), actorId: "bt07-admin", actorRole: "admin",
      fieldDecisions: { email: "survivor", phone: "survivor" },
    });
    operationIds.push(zbHeldPreview.operationId);
    assert(
      zbHeldPreview.relationshipCounts.zerobounce_attempts === 1 &&
        zbHeldPreview.conflicts.includes("MANUAL_BLOCK_ZEROBOUNCE_ATTEMPTS"),
      "subsequent preview counts the immutable attempt and remains manually held",
    );
  } finally {
    // Delete dependents first; immutable authority/history evidence is left
    // attached in disposable CI DB and is removed with the fixture contacts.
    for (const operationId of operationIds) {
      await db.execute(sql`DELETE FROM contact_merge_undo_records WHERE operation_id = ${operationId}`).catch(() => undefined);
      await db.execute(sql`DELETE FROM contact_merge_relationship_actions WHERE operation_id = ${operationId}`).catch(() => undefined);
      await db.execute(sql`DELETE FROM contact_merge_redirects WHERE operation_id = ${operationId}`).catch(() => undefined);
      await db.execute(sql`DELETE FROM contact_merge_reconciliations WHERE operation_id = ${operationId}`).catch(() => undefined);
      await db.execute(sql`DELETE FROM contact_merge_operations WHERE id = ${operationId}`).catch(() => undefined);
    }
    for (const campaignId of zeroBounceCampaignIds) {
      await db.execute(sql`DELETE FROM zerobounce_campaigns WHERE id = ${campaignId}`).catch(() => undefined);
    }
    if (fixtureIds.length) {
      if (transferDealId) await db.delete(deals).where(eq(deals.id, transferDealId)).catch(() => undefined);
      await db.execute(sql`DELETE FROM voice_call_events WHERE provider_message_id = ${`merge-call:${nonce}`}`);
      await db.execute(sql`DELETE FROM contact_identity_observations WHERE contact_id = ANY(${fixtureIds})`).catch(() => undefined);
      await db.delete(contacts).where(sql`${contacts.id} = ANY(${fixtureIds})`).catch(() => undefined);
    }
  }
  console.log(`✓ Canonical identity merge integration passed (${passed} assertions)`);
}

main().catch((error) => { console.error(error); process.exit(1); });
