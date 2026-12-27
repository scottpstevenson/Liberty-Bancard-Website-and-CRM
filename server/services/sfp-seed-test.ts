/**
 * Seed-test rendering (read-only) and the operator seed send. Shows exactly what each current launch package would put in a recipient's inbox
 * (subject and body from the same renderer the sequence worker uses) for a clearly fictional recipient.
 *
 * Nothing here writes, sends, reserves capacity or touches a contact. A real send of a seed message is a separate,
 * operator-approved step because the transport's commercial boundary refuses marketing sends to anything but a
 * production recipient with a current business link.
 */
import { comparisons, comparisonCopy, openComparison, admitComparison } from "./sfp-comparison";
import { pool } from "../db";
import { randomUUID } from "node:crypto";
import {directMessage,mailboxReport} from "./sfp-direct";
import {staffWindow} from "./sfp-staff-window";
import {claimSfpSlot} from "./sfp-delivery";
import { withSfpFirstEmailLinks, SFP_FIRST_EMAIL_CTA_REVISION, sfpLaunchRenderContext, renderSfpLaunchSubject, renderSfpLaunchBodyHtml } from "./sfp-launch-render";
import {
  SEED_AUTHORIZATION_KEY, SEED_MAX_AUTHORIZATION_HOURS, SEED_MAX_MESSAGES, seedReceiptKey, normalizeSeedMailbox, hashSeedMailbox,
  readSeedAuthorization, seedAuthorizationProblem, sha256, seedMessageHash, type SeedAuthorization, type SeedReceipt,
} from "./sfp-seed-authority";

export const SEED_PREVIEW_RECIPIENT = {
  firstName: "Seed", lastName: "Preview", companyName: "Seed Preview Business (fictional, not a prospect)",
  email: "seed-preview@invalid.example",
} as const;

export interface SeedRenderedStep {
  stepOrder: number; subject: string; html: string; unresolvedPlaceholders: string[];
}
export interface SeedRenderedPackage {
  packageKey: string; vertical: string; sequenceId: number; contentHash: string; steps: SeedRenderedStep[];
}
export interface SeedRenderPreview {
  recipient: typeof SEED_PREVIEW_RECIPIENT; fromAddress: string; replyTo: string;
  packages: SeedRenderedPackage[]; notes: string[];
}

const PLACEHOLDER = /\{\{[^}]*\}\}|\[\[[^\]]*\]\]|%[A-Za-z_]+%/g;

export async function previewSeedRendering(): Promise<SeedRenderPreview> {
  const ctx = sfpLaunchRenderContext(SEED_PREVIEW_RECIPIENT);
  const pkgs = await pool.query(
    `SELECT package_key, vertical, sequence_id, content_hash FROM sfp_campaign_package_versions
      WHERE lifecycle_state='current' ORDER BY package_key`);
  const packages: SeedRenderedPackage[] = [];
  for (const p of pkgs.rows) {
    const steps = await pool.query(
      `SELECT step_order, subject, body FROM sequence_steps WHERE sequence_id=$1 AND action_type='email' ORDER BY step_order`,
      [p.sequence_id]);
    packages.push({
      packageKey: p.package_key, vertical: p.vertical, sequenceId: Number(p.sequence_id), contentHash: p.content_hash,
      steps: steps.rows.map(s => {
        const subject = renderSfpLaunchSubject(s.subject, ctx);
        const html = renderSfpLaunchBodyHtml(withSfpFirstEmailLinks(s.body, Number(s.step_order), SFP_FIRST_EMAIL_CTA_REVISION), ctx);
        const left = [...new Set([...(subject.match(PLACEHOLDER) ?? []), ...(html.match(PLACEHOLDER) ?? [])])];
        return { stepOrder: Number(s.step_order), subject, html, unresolvedPlaceholders: left };
      }),
    });
  }
  return {
    recipient: SEED_PREVIEW_RECIPIENT, fromAddress: ctx.agentEmail, replyTo: ctx.agentEmail, packages,
    notes: [
      "Rendered with the same renderer the sequence worker uses, for a fictional recipient. Nothing was sent or written.",
      "The compliance footer and the recipient-specific unsubscribe link are added by the transport at send time and are not shown here.",
    ],
  };
}

// ── Operator seed send ───────────────────────────────────────────────────────
// A seed send is a real message from the real cold sender to ONE mailbox the operator explicitly authorized. It goes
// through the same renderer and the same SMTP service (so the transport adds the same footer and unsubscribe headers),
// and the global outbound pause authority still applies. The optional worker uses one unscheduled staff-only enrollment. No contact, promotional intent, release, send-log
// row or capacity count is created.

export class SeedTestError extends Error {
  constructor(public code: string, public status = 409, message?: string) { super(message ?? code); this.name = "SeedTestError"; }
}

const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The global pause is NOT lifted by a seed. This reports the ordinary decision (what every other sender sees) next to
 * whether the narrow seed lease can be granted from the current pause state.
 */
async function seedPauseView() {
  const { authorize, describeSeedLeaseEligibility } = await import("./outbound-pause-authority");
  const ordinary = await authorize({}).catch(() => null);
  const lease = await describeSeedLeaseEligibility();
  return {
    allowed: Boolean(ordinary?.allowed), reasonCode: ordinary?.reasonCode ?? "unavailable",
    seedLease: { eligible: lease.eligible, reasonCode: lease.reasonCode },
  };
}

export async function readSeedStatus() {
  const auth = await readSeedAuthorization();
  const pause = await seedPauseView();
  const receipts = (await pool.query(
    `SELECT key, value FROM system_settings WHERE key LIKE 'sfp_seed_test_receipt:%' ORDER BY updated_at DESC LIMIT 20`)).rows
    .map(r => ({ idempotencyKey: String(r.key).slice("sfp_seed_test_receipt:".length), ...(r.value as SeedReceipt) }));
  return {
    authorization: auth, blockedBecause: seedAuthorizationProblem(auth),
    report: await mailboxReport(pool,"sales@meetlibertybancard.com"),
    outboundPause: pause,
    mailforgeRoute: (await import("./smtp-email")).verifiedMailforgeRoute(),
    deliveryRedirectActive: Boolean(process.env.EMAIL_OVERRIDE_TO?.trim()),
    receipts,
  };
}

export async function authorizeSeedMailbox(input: { mailbox: unknown; expiresInHours?: unknown; maxMessages?: unknown; actorId: string }): Promise<SeedAuthorization> {
  const mailbox = normalizeSeedMailbox(input.mailbox);
  if (!mailbox) throw new SeedTestError("SEED_MAILBOX_INVALID", 400);
  const hours = input.expiresInHours === undefined ? 4 : Number(input.expiresInHours);
  const maxMessages = input.maxMessages === undefined ? 1 : Number(input.maxMessages);
  if (!Number.isInteger(hours) || hours < 1 || hours > SEED_MAX_AUTHORIZATION_HOURS) throw new SeedTestError("SEED_EXPIRY_OUT_OF_RANGE", 400);
  if (!Number.isInteger(maxMessages) || maxMessages < 1 || maxMessages > SEED_MAX_MESSAGES) throw new SeedTestError("SEED_MESSAGE_LIMIT_OUT_OF_RANGE", 400);
  // A seed mailbox must never be a prospect: its unsubscribe and receipts are kept apart from real contacts.
  const prospect = (await pool.query("SELECT 1 FROM contacts WHERE lower(trim(email))=$1 LIMIT 1", [mailbox])).rows[0];
  if (prospect) throw new SeedTestError("SEED_MAILBOX_IS_A_CONTACT", 409);
  const now = new Date();
  const authorization: SeedAuthorization = {
    mailbox, mailboxHash: hashSeedMailbox(mailbox), nonce: randomUUID(), authorizedBy: input.actorId,
    authorizedAt: now.toISOString(), expiresAt: new Date(now.getTime() + hours * 3_600_000).toISOString(),
    maxMessages, sentCount: 0, unsubscribedAt: null, revokedAt: null,
  };
  await pool.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW())
    ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`, [SEED_AUTHORIZATION_KEY, JSON.stringify(authorization)]);
  return authorization;
}

export async function revokeSeedMailbox(): Promise<{ revoked: boolean }> {
  const result = await pool.query(
    `UPDATE system_settings SET value=jsonb_set(value,'{revokedAt}',to_jsonb($2::text)), updated_at=NOW()
      WHERE key=$1 AND value->>'revokedAt' IS NULL`, [SEED_AUTHORIZATION_KEY, new Date().toISOString()]);
  return { revoked: (result.rowCount ?? 0) > 0 };
}

// Only these completed December 17 occurrences are eligible for one fresh staff run.
// Each pair belongs to one allowlisted mailbox. A third row consumes this release check.
const releaseChecks = new Map([
  ["952c51e1-1575-4fee-9dde-fbb09915b262", "6f52e76e-37f6-4b65-98f5-4652d5c6169d"],
  ["1d43882b-0f85-43e0-8bb7-6f8f3e52c516", "12fb75c1-b4f3-42e2-bce4-cb017601ad2a"],
  ["a28287b2-98b6-4623-a5f2-4a5c5ca5e487", "88849a50-0c2e-47fc-8af8-0d46d9700d5c"],
  ["d3e2621f-2271-4719-8e57-47f4dbfb5fdd", "495b6f22-86bf-483a-8690-32139b92e437"],
]);
// Retain the December 22 history when checking eligibility for a fresh direct send.
const startTlsChecks = new Map([
  ["6f52e76e-37f6-4b65-98f5-4652d5c6169d","0dd54a5e-f707-4b69-95d6-362aa86147a0"],
  ["12fb75c1-b4f3-42e2-bce4-cb017601ad2a","cfb6ca5a-9835-45bc-8d1b-99656e647db6"],
  ["88849a50-0c2e-47fc-8af8-0d46d9700d5c","a4aaceb9-e251-4aae-8dd0-d309ab27d6d9"],
  ["495b6f22-86bf-483a-8690-32139b92e437","cd43e180-a93e-437a-967a-205ff7c59ee8"],
]);
const corporateHash="6996ac60eb3c27c896256ded8d8591ff9b846e37e9af6da048993635304fe606";
const onceHashes = new Set([
  corporateHash,
  "02ffed9df08826e480a22245630f915e66a68db0a47dc378f17de7516ae4e0fc",
  "627b3bacc831e27e0a30ce7a2ced34a9e80ed52499fb614a5cbdf7789fcfbf97",
  "bf32c352d15783d7a5120ded3a2f49e96a2041d26fc3ba75c3c8f81ce38c0fe3",
  "e228f86d5a7ca77e84e9eeeeae95b69759130807a4138093aafc8731bdc82ac2",
]);
export const oncePackage = "sfp.construction_trades_home_services.v2";
export function permitsStaffEnrollment(mailbox: string) {
  return onceHashes.has(hashSeedMailbox(mailbox));
}

const pairedKeys = new Set(["staff.mailforge.direct23", "staff.mailforge.short23"]);
const diagnosticKeys = new Set([...comparisons, ...pairedKeys, "staff.mailforge.neutral", "staff.mailforge.direct", "staff.sendgrid.neutral"]);
async function diagnosticGuard(auth: SeedAuthorization, comparison:boolean) {
  if ((!comparison && auth.mailboxHash === corporateHash) || !permitsStaffEnrollment(auth.mailbox) || auth.mailboxHash !== hashSeedMailbox(auth.mailbox))
    throw new SeedTestError("STAFF_DIAGNOSTIC_MAILBOX_DENIED", 403);
  const result = await pool.query(`SELECT 1 FROM system_settings WHERE key='coldEmailChannelPaused'
    AND value='true'::jsonb AND NOT EXISTS (SELECT 1 FROM contacts WHERE lower(trim(email))=$1)`, [auth.mailbox]);
  if (!result.rowCount) throw new SeedTestError("STAFF_DIAGNOSTIC_REQUIRES_PAUSE_AND_NONCONTACT");
}

async function buildSeedMessage(packageKey: string, stepOrder: number, auth: SeedAuthorization, legacyDiagnostic=false): Promise<{
  sequenceId: number; workerEligible: boolean; packageKey: string; contentHash: string; stepOrder: number;
  subject: string; html: string; fromAddress: string; unresolvedPlaceholders: string[]; previewHash: string;
}> {
  if (typeof packageKey !== "string" || !Number.isInteger(stepOrder) || stepOrder < 1) throw new SeedTestError("SEED_MESSAGE_SELECTION_INVALID", 400);
  if (diagnosticKeys.has(packageKey)) {
    const comparison = comparisons.includes(packageKey);
    await diagnosticGuard(auth, comparison);
    if (stepOrder !== 1) throw new SeedTestError("STAFF_DIAGNOSTIC_STEP");
    const original = await buildSeedMessage(oncePackage, 1, auth, true);
    if (original.fromAddress.toLowerCase() !== "sales@meetlibertybancard.com")
      throw new SeedTestError("STAFF_DIAGNOSTIC_IDENTITY");
    if (comparison) {
      if (!openComparison() || (await import("./smtp-email")).verifiedMailforgeRoute()?.port !== 587 ||
          process.env.EMAIL_OVERRIDE_TO?.trim()) throw new SeedTestError("COMPARISON_UNAVAILABLE",409);
      const copy = comparisonCopy(packageKey,original,auth.nonce,SEED_PREVIEW_RECIPIENT,oncePackage);
      return {...original,...copy,workerEligible:false,packageKey,
        previewHash:sha256(JSON.stringify([original.previewHash,packageKey,copy]))};
    }
    const paired = pairedKeys.has(packageKey);
    if (paired && !(await import("./smtp-email")).verifiedMailforgeRoute())
      throw new SeedTestError("STAFF_ROUTE_UNAVAILABLE");
    const short = packageKey === "staff.mailforge.short23";
    const direct = paired || packageKey === "staff.mailforge.direct";
    const fromAddress = packageKey === "staff.sendgrid.neutral" ? "support@libertybancard.com" : original.fromAddress;
    const subject = short ? "A quick statement review for your business" : direct ? original.subject : "Liberty staff mailbox check";
    const html = short ? renderSfpLaunchBodyHtml(withSfpFirstEmailLinks(
      "Hi Seed,\n\nWhen you take a deposit or collect the final payment, how much goes to processing fees? Liberty Bancard can break down one statement for free and show you where you could save.",
      1, SFP_FIRST_EMAIL_CTA_REVISION), sfpLaunchRenderContext(SEED_PREVIEW_RECIPIENT)) : direct ? original.html : "<p>Hi Matt,</p><p>This is a Liberty Bancard staff email to check delivery. No action is needed.</p>";
    if (paired) {
      const links = Array.from(html.matchAll(/href\s*=\s*["']([^"']+)["']/gi), m => m[1]);
      const site = "https://libertybancard.com";
      const required = [site + "/book", site + "/upload-statement"];
      if (!required.every(url => links.includes(url)) || links.some(url => ![site, site + "/", ...required].includes(url)))
        throw new SeedTestError("STAFF_DIRECT_LINKS_REQUIRED");
    }
    if (/email-engagement\//i.test(html)) throw new SeedTestError("STAFF_DIAGNOSTIC_TRACKING");
    const previewHash = sha256(JSON.stringify([original.previewHash, packageKey, fromAddress, subject, html]));
    return { ...original, workerEligible: false, packageKey, subject, html, fromAddress, previewHash };
  }
  const pkg = (await pool.query(
    `SELECT package_key, sequence_id, content_hash FROM sfp_campaign_package_versions WHERE lifecycle_state='current' AND package_key=$1`,
    [packageKey])).rows[0];
  if (!pkg) throw new SeedTestError("SEED_PACKAGE_NOT_CURRENT", 404);
  const step = (await pool.query(
    `SELECT step_order, subject, body FROM sequence_steps WHERE sequence_id=$1 AND step_order=$2 AND action_type='email'`,
    [pkg.sequence_id, stepOrder])).rows[0];
  if (!step) throw new SeedTestError("SEED_STEP_NOT_FOUND", 404);
  const ctx = sfpLaunchRenderContext(SEED_PREVIEW_RECIPIENT);
  const subject = renderSfpLaunchSubject(step.subject, ctx);
  const originalHtml = renderSfpLaunchBodyHtml(withSfpFirstEmailLinks(step.body, stepOrder, SFP_FIRST_EMAIL_CTA_REVISION), ctx);
  const html = legacyDiagnostic ? originalHtml : directMessage(originalHtml, packageKey, auth.nonce, true).html;
  const unresolved = [...new Set([...(subject.match(PLACEHOLDER) ?? []), ...(html.match(PLACEHOLDER) ?? [])])];
  const previewHash = sha256(JSON.stringify({ m: auth.mailboxHash, n: auth.nonce, p: pkg.package_key, c: pkg.content_hash,
    s: Number(step.step_order), subject, html, from: ctx.agentEmail }));
  return { sequenceId: Number(pkg.sequence_id),
    workerEligible: permitsStaffEnrollment(auth.mailbox) && packageKey === oncePackage && stepOrder === 1
      && ctx.agentEmail.toLowerCase() === "sales@meetlibertybancard.com",
    packageKey: String(pkg.package_key), contentHash: String(pkg.content_hash), stepOrder: Number(step.step_order),
    subject, html, fromAddress: ctx.agentEmail, unresolvedPlaceholders: unresolved, previewHash };
}

/** What would be sent, to whom, and whether the pause currently allows it. Sends and writes nothing. */
export async function previewSeedSend(input: { packageKey: string; stepOrder: number }) {
  const auth = await readSeedAuthorization();
  const problem = seedAuthorizationProblem(auth);
  if (!auth) throw new SeedTestError("SEED_NOT_AUTHORIZED", 409);
  const message = await buildSeedMessage(input.packageKey, input.stepOrder, auth);
  const pause = await seedPauseView();
  return {
    mailbox: auth.mailbox, authorizationExpiresAt: auth.expiresAt, remainingMessages: Math.max(0, auth.maxMessages - auth.sentCount),
    blockedBecause: problem, outboundPause: pause,
    ...message,
    notes: diagnosticKeys.has(message.packageKey) ? ["Staff only. No engagement tracking or follow-ups."] : ["The transport adds the compliance footer and a seed-only unsubscribe link and headers at send time.",
      "Nothing is sent by this preview."],
  };
}

export async function executeSeedSend(input: { workerOnce?: boolean; packageKey: string; stepOrder: number; previewHash: string; idempotencyKey: string; actorId: string }) {
  if (!IDEMPOTENCY_KEY.test(input.idempotencyKey)) throw new SeedTestError("SEED_IDEMPOTENCY_KEY_REQUIRED", 400);
  const auth = await readSeedAuthorization();
  if (!auth) throw new SeedTestError("SEED_NOT_AUTHORIZED", 409);
  const key = seedReceiptKey(input.idempotencyKey);
  const requestFingerprint = sha256(`${input.workerOnce ? "worker|" : ""}${input.packageKey}|${input.stepOrder}|${input.previewHash}`);
  const existing = (await pool.query("SELECT value FROM system_settings WHERE key=$1", [key])).rows[0]?.value as SeedReceipt | undefined;
  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) throw new SeedTestError("SEED_IDEMPOTENCY_KEY_REUSED", 409);
    return { replayed: true, mailbox: auth.mailbox, receipt: existing };
  }
  const authProblem = seedAuthorizationProblem(auth);
  if (authProblem) throw new SeedTestError(authProblem, 409);
  const message = await buildSeedMessage(input.packageKey, input.stepOrder, auth);
  if (input.workerOnce && !message.workerEligible) throw new SeedTestError("STAFF_WORKER_NOT_ALLOWED", 403);
  if (message.previewHash !== input.previewHash) throw new SeedTestError("SEED_PREVIEW_CHANGED", 409);
  if (message.unresolvedPlaceholders.length) throw new SeedTestError("SEED_UNRESOLVED_PLACEHOLDERS", 409);
  // Cheap, receipt-free refusal when the pause state cannot back a seed lease (unreadable or mid-activation). The global
  // pause itself stays on; the pause authority grants the per-message lease and re-checks everything at send time.
  const { describeSeedLeaseEligibility } = await import("./outbound-pause-authority");
  const lease = await describeSeedLeaseEligibility();
  if (!lease.eligible) throw new SeedTestError("SEED_PAUSE_STATE_UNAVAILABLE", 409, `Seed lease unavailable: ${lease.reasonCode}`);

  const occurrenceId = randomUUID();
  const diagnostic = diagnosticKeys.has(message.packageKey);
  const html=message.html;
  if (!diagnostic && permitsStaffEnrollment(auth.mailbox) && (!input.workerOnce || !message.workerEligible ||
      !["book","upload-statement"].every(path=>html.includes("https://libertybancard.com/"+path+"?utm_source=sfp"))))
    throw new SeedTestError("STAFF_DIRECT_WORKER_REQUIRED",409);
  const receipt: SeedReceipt = {
    state: "claimed", mailboxHash: auth.mailboxHash, occurrenceId, requestFingerprint, packageKey: message.packageKey,
    stepOrder: message.stepOrder, subjectHash: sha256(message.subject), bodyHash: sha256(html),
    messageHash: seedMessageHash(message.subject, html), previewHash: message.previewHash,
    claimedAt: new Date().toISOString(), finishedAt: null, messageId: null, error: null, actorId: input.actorId,
    fromAddress: message.fromAddress.toLowerCase(),
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query("SELECT value FROM system_settings WHERE key=$1 FOR UPDATE", [SEED_AUTHORIZATION_KEY]);
    const live = locked.rows[0]?.value as SeedAuthorization | undefined;
    const problem = seedAuthorizationProblem(live ?? null);
    if (!live || live.nonce !== auth.nonce || problem) {
      await client.query("ROLLBACK");
      throw new SeedTestError(problem ?? "SEED_AUTHORIZATION_CHANGED", 409);
    }
    if (input.workerOnce) {
      // Authorization row is locked across the duplicate check and insertion.
      const prior = await client.query(`SELECT metadata->>'occurrenceId' AS occurrence,
          (status='completed' AND current_step=1 AND next_action_at IS NULL AND completed_at < $2::timestamptz
           AND contact_id IS NULL AND deal_id IS NULL AND sequence_id=$3) AS eligible
        FROM sequence_enrollments WHERE metadata->>'staffOnceHash'=$1 ORDER BY completed_at, id LIMIT 5`,
        [auth.mailboxHash, live.authorizedAt, message.sequenceId]);
      const previous = prior.rows[0];
      const expected = auth.mailboxHash===corporateHash ? prior.rows.length===0 :
        prior.rows.length===4 && releaseChecks.get(previous.occurrence)===prior.rows[1].occurrence
        && startTlsChecks.get(prior.rows[1].occurrence)===prior.rows[2].occurrence;
      if(!expected || !prior.rows.every(r=>r.eligible) || live.maxMessages!==1 || live.sentCount!==0 ||
        (await import("./smtp-email")).verifiedMailforgeRoute()?.port!==587)
        throw new SeedTestError("STAFF_DIRECT_HISTORY_OR_ROUTE",409);
      const paused=await client.query(`SELECT 1 FROM system_settings WHERE key='coldEmailChannelPaused' AND value='true'::jsonb FOR SHARE`);
      const health=await mailboxReport(client,"sales@meetlibertybancard.com");
      if(!paused.rowCount || health.active_prospects!==0 || Number(health.account_cap)!==200 || health.sender_cap!==30)
        throw new SeedTestError("STAFF_DIRECT_PAUSE_OR_CAP",409);
      const reserved=await client.query(`INSERT INTO system_settings(key,value,updated_at)
        VALUES($1,to_jsonb($2::text),now()) ON CONFLICT DO NOTHING RETURNING key`,
        ["sfp_direct_staff_1226:"+auth.mailboxHash,occurrenceId]);
      if(!reserved.rowCount || (!await claimSfpSlot(client,"sales@meetlibertybancard.com") && !await staffWindow(client,auth.mailboxHash)))
        throw new SeedTestError("STAFF_ALREADY_SENT_OR_WAIT",409);
      const row = await client.query(`INSERT INTO sequence_enrollments(sequence_id,status,current_step,next_action_at,metadata)
        SELECT $1,'staff_once',0,NULL,$2::jsonb WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE lower(trim(email))=$3)
        RETURNING id`, [message.sequenceId, JSON.stringify({staffOnceHash: auth.mailboxHash, occurrenceId}), auth.mailbox]);
      if (!row.rowCount) throw new SeedTestError("SEED_MAILBOX_IS_A_CONTACT",409);
      receipt.workerEnrollmentId = row.rows[0].id;
    }
    if (diagnostic) {
      if (comparisons.includes(message.packageKey)) {
        const health=await mailboxReport(client,message.fromAddress);
        if (live.maxMessages!==1 || live.sentCount!==0 || String(health.paused)!=="true" ||
            health.active_prospects!==0 || Number(health.account_cap)!==200 || health.sender_cap!==30 ||
            health.grade==="hold" || !(await admitComparison(client,message.fromAddress)))
          throw new SeedTestError("COMPARISON_PAUSE_CAP_OR_CLOCK",409);
      }
      // Durable per-variant reservation survives reauthorization, timeouts and process restarts.
      const slot = await client.query(`INSERT INTO system_settings(key,value,updated_at)
        VALUES($1,jsonb_build_object('occurrenceId',$2::text),now()) ON CONFLICT(key) DO NOTHING RETURNING id`,
        ["staff_placement_v1:" + auth.mailboxHash + ":" + message.packageKey, occurrenceId]);
      if (!slot.rowCount) throw new SeedTestError("STAFF_DIAGNOSTIC_ALREADY_ATTEMPTED");
    }
    const inserted = await client.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2::jsonb,NOW())
      ON CONFLICT(key) DO NOTHING RETURNING id`, [key, JSON.stringify(receipt)]);
    if (!inserted.rowCount) { await client.query("ROLLBACK"); throw new SeedTestError("SEED_CONCURRENT_REQUEST", 409); }
    await client.query(`UPDATE system_settings SET value=jsonb_set(value,'{sentCount}',to_jsonb(($2::int)), true), updated_at=NOW() WHERE key=$1`,
      [SEED_AUTHORIZATION_KEY, live.sentCount + 1]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }

  const { sendSmtpEmail } = await import("./smtp-email");
  const result = input.workerOnce
    ? await (await import("./sequence-worker")).processSequenceEnrollments({
        staffOnce: { enrollmentId: receipt.workerEnrollmentId!, capability: { receiptKey: key, occurrenceId } }
      })
    : await sendSmtpEmail({
    to: auth.mailbox, subject: message.subject, html, category: "cold_outreach",
    unsubscribeMailto: message.fromAddress, seedTest: { receiptKey: key, occurrenceId },
  });
  const state = result.success ? "sent" : result.outcome === "unsent" ? "unsent" : "uncertain";
  const finished: SeedReceipt = { ...receipt, state, finishedAt: new Date().toISOString(),
    messageId: result.messageId ?? null, error: result.success ? null : (result.error ?? "SEND_FAILED") };
  await pool.query(`
    WITH recorded AS (
      UPDATE system_settings SET value=$2::jsonb, updated_at=NOW() WHERE key=$1 RETURNING id
    )
    INSERT INTO sfp_seed_sent_emails (occurrence_id, recipient, sender, subject, step, sent_at, content, smtp_receipt)
    SELECT $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb FROM recorded
    WHERE $9::jsonb IS NOT NULL
    ON CONFLICT (occurrence_id) DO NOTHING
  `, [key, JSON.stringify(finished), occurrenceId, auth.mailbox, result.fromAddress ?? message.fromAddress,
    message.subject, message.stepOrder, finished.finishedAt, result.sentContent ?? null, result.smtpReceipt ?? null]);
  // Proven unsent: give the message back. Uncertain stays counted and is never retried automatically.
  if (state === "unsent") {
    await pool.query(`UPDATE system_settings SET value=jsonb_set(value,'{sentCount}',to_jsonb(GREATEST(0,(value->>'sentCount')::int-1))), updated_at=NOW()
      WHERE key=$1 AND value->>'nonce'=$2`, [SEED_AUTHORIZATION_KEY, auth.nonce]);
  }
  return { replayed: false, mailbox: auth.mailbox, receipt: finished };
}
