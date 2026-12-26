/**
 * Staff-test records. A submission that carries an explicit staff-test label (see shared/staff-test-label.ts) is a test:
 * its review history and work items stay readable, but production application lists and follow-up queues leave it out.
 * Nothing is deleted, reclassified or sent from here. Contact record classes belong to the governed classification
 * workflow and are never changed by this module.
 */
import { pool } from "../db";
import { COMPANY_MAILBOX_DOMAIN, isStaffTestSubmission, STAFF_MAILBOX_TEST_PATTERN, STAFF_TEST_LABEL_PATTERN, STAFF_TEST_TASK_SOURCE } from "@shared/staff-test-label";
import { auditChange } from "./audit-change";
import { commandWorkItems, WorkCommandError } from "./work-item-command";

export type StaffTestKind = "forms" | "merchants" | "applications" | "introductions" | "referrals" | "merchant_referrals" | "contacts";

export async function recordStaffTest(kind: StaffTestKind, id: string, reason: string, markedBy: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    `INSERT INTO staff_test_records(source_kind, source_id, reason, marked_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [kind, id, reason.slice(0, 200), markedBy.slice(0, 120)]);
  return (rowCount ?? 0) > 0;
}

/** Marks the source as a staff test when its own text or mailbox carries an explicit test label. Never throws into intake. */
export async function markIfStaffTest(kind: StaffTestKind, id: string, input: { texts?: ReadonlyArray<string | null | undefined> }, markedBy = "system"): Promise<boolean> {
  try {
    if (!isStaffTestSubmission(input)) return false;
    await recordStaffTest(kind, id, "explicit_staff_test_label", markedBy);
    return true;
  } catch { return false; }
}

export async function isStaffTestRecord(kind: StaffTestKind, id: string): Promise<boolean> {
  const { rows } = await pool.query(`SELECT 1 FROM staff_test_records WHERE source_kind=$1 AND source_id=$2`, [kind, id]);
  return rows.length > 0;
}

/**
 * Staff test submissions the owner identified by reference rather than by label text (a real calendar booking made by staff
 * to test the booking flow carries no label). Each entry is an inbound request id; it is marked only when that request exists
 * here, so other databases and a missing row are never an error. Never add a customer's request to this list.
 */
export const OWNER_IDENTIFIED_STAFF_TEST_FORMS: ReadonlyArray<{ requestId: string; note: string }> = [
  { requestId: "7ddc4486-bfe3-4e3c-9bae-2ab896a55a01", note: "owner_identified_staff_booking_test" },
];

export interface StaffTestReconcileResult {
  dryRun: boolean;
  applicationsMarked: number; merchantsMarked: number; formsMarked: number; contactsMarked: number;
  tasksHidden: number; tasksSkipped: number; tasksExamined: number;
  hiddenTaskIds: number[];
}

const LABEL = STAFF_TEST_LABEL_PATTERN;
const TASK_LIMIT = 500;

/**
 * Guarded, repeatable repair for records that were created before labelling existed. Marks labelled partner and merchant
 * applications, then moves their open/closed work items (and labelled sales-form follow-ups) out of production queues by
 * tagging the task source. State, owner and due date are untouched, so history stays complete and reachable in the test view.
 */
export async function reconcileStaffTestRecords(actor: string, opts: { dryRun?: boolean } = {}): Promise<StaffTestReconcileResult> {
  const dryRun = opts.dryRun === true;
  const out: StaffTestReconcileResult = { dryRun, applicationsMarked: 0, merchantsMarked: 0, formsMarked: 0, contactsMarked: 0, tasksHidden: 0, tasksSkipped: 0, tasksExamined: 0, hiddenTaskIds: [] };

  const apps = await pool.query<{ id: string }>(`
    SELECT a.id::text FROM partner_applications a JOIN partners p ON p.id=a.partner_id
    WHERE NOT EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='applications' AND m.source_id=a.id::text)
      AND concat_ws(' ', p.company_name, p.contact_name, a.answers::text) ~* '${LABEL}'`);
  const merchants = await pool.query<{ id: string }>(`
    SELECT a.id::text FROM merchant_applications a
    WHERE NOT EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='merchants' AND m.source_id=a.id::text)
      AND concat_ws(' ', a.legal_business_name, a.owner_first_name, a.owner_last_name) ~* '${LABEL}'`);
  const ownerForms = await pool.query<{ id: string }>(`
    SELECT r.id::text AS id FROM inbound_requests r
    WHERE r.id = ANY($1::uuid[])
      AND NOT EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='forms' AND m.source_id=r.id::text)`,
    [OWNER_IDENTIFIED_STAFF_TEST_FORMS.map((f) => f.requestId)]);
  // Staff trying the website forms rarely type the label. Both facts are needed: the form came from the company's own
  // mailbox, and its names use test wording. A merchant that staff enter with their own email stays a lead.
  const mailboxForms = await pool.query<{ id: string }>(`
    SELECT r.id::text AS id FROM inbound_requests r LEFT JOIN contacts c ON c.id = r.contact_id
    WHERE r.source_category='website_form'
      AND lower(split_part(coalesce(nullif(r.submitted_email,''), c.email, ''), '@', 2)) = $1
      AND concat_ws(' ', r.attribution_refs->>'businessName', r.attribution_refs->>'submittedName', c.first_name, c.last_name, c.company_name) ~* '${STAFF_MAILBOX_TEST_PATTERN}'
      AND NOT EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='forms' AND m.source_id=r.id::text)`,
    [COMPANY_MAILBOX_DOMAIN]);
  const markedForms = [...OWNER_IDENTIFIED_STAFF_TEST_FORMS.map((f) => f.requestId), ...mailboxForms.rows.map((r) => r.id)];
  // A staff member's own contact created by a marked staff test (a booking made to test the flow). Only a company-mailbox
  // contact is ever marked, so a customer who is linked to a request is never swept in. The contact keeps its record class.
  const staffContacts = await pool.query<{ id: string }>(`
    SELECT DISTINCT c.id::text AS id FROM inbound_requests r JOIN contacts c ON c.id = r.contact_id
    WHERE (r.id = ANY($1::uuid[])
        OR EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='forms' AND m.source_id=r.id::text))
      AND lower(split_part(c.email, '@', 2)) = $2
      AND NOT EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='contacts' AND m.source_id=c.id::text)`,
    [markedForms, COMPANY_MAILBOX_DOMAIN]);
  out.applicationsMarked = apps.rows.length;
  out.merchantsMarked = merchants.rows.length;
  out.formsMarked = ownerForms.rows.length + mailboxForms.rows.length;
  out.contactsMarked = staffContacts.rows.length;
  if (!dryRun) {
    for (const r of apps.rows) await recordStaffTest("applications", r.id, "explicit_staff_test_label", actor);
    for (const r of merchants.rows) await recordStaffTest("merchants", r.id, "explicit_staff_test_label", actor);
    for (const r of ownerForms.rows) {
      await recordStaffTest("forms", r.id, OWNER_IDENTIFIED_STAFF_TEST_FORMS.find((f) => f.requestId === r.id)?.note ?? "owner_identified_staff_test", actor);
    }
    for (const r of mailboxForms.rows) await recordStaffTest("forms", r.id, "company_mailbox_test_wording", actor);
    for (const r of staffContacts.rows) await recordStaffTest("contacts", r.id, "company_mailbox_contact_of_staff_test", actor);
  }

  // Work items: labelled text, or linked (through the intake ledger or the inbound request link) to a marked source.
  // In a dry run the not-yet-written markers are included explicitly so the preview matches the real run.
  const pendingApps = apps.rows.map((r) => r.id);
  const pendingMerchants = merchants.rows.map((r) => r.id);
  const pendingForms = [...ownerForms.rows, ...mailboxForms.rows].map((r) => r.id);
  const { rows: tasks } = await pool.query<{ id: number; authority_fence: number }>(`
    SELECT t.id, t.authority_fence FROM tasks t
    WHERE t.deleted_at IS NULL AND COALESCE(t.source,'') <> $1 AND t.producer IN ('intake_center','inbound_request')
      AND ( concat_ws(' ', t.title, CASE WHEN t.producer='inbound_request' THEN t.description END) ~* '${LABEL}'
        OR EXISTS (SELECT 1 FROM intake_operations o WHERE o.task_id=t.id AND (
              EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind=o.source_kind AND m.source_id=o.source_id)
              OR (o.source_kind='applications' AND o.source_id = ANY($2::text[]))
              OR (o.source_kind='merchants' AND o.source_id = ANY($3::text[]))
              OR (o.source_kind='forms' AND o.source_id = ANY($4::text[]))))
        OR EXISTS (SELECT 1 FROM inbound_request_work_links w WHERE w.task_id=t.id AND (w.request_id::text = ANY($4::text[])
              OR EXISTS (SELECT 1 FROM staff_test_records m WHERE m.source_kind='forms' AND m.source_id=w.request_id::text))))
    ORDER BY t.id LIMIT ${TASK_LIMIT}`, [STAFF_TEST_TASK_SOURCE, pendingApps, pendingMerchants, pendingForms]);
  out.tasksExamined = tasks.length;
  for (const task of tasks) {
    if (dryRun) { out.tasksHidden++; out.hiddenTaskIds.push(task.id); continue; }
    try {
      const result = await commandWorkItems({
        kind: "task", items: [{ id: task.id, expectedFence: task.authority_fence }],
        commandId: `staff-test-hide:${task.id}:${task.authority_fence}`, producer: "staff_test_reconcile",
        recordClass: "all", updates: { source: STAFF_TEST_TASK_SOURCE },
      });
      if (result.changed > 0) { out.tasksHidden++; out.hiddenTaskIds.push(task.id); }
    } catch (err) {
      if (err instanceof WorkCommandError) { out.tasksSkipped++; continue; }
      throw err;
    }
  }
  if (!dryRun) {
    await auditChange({ actorType: "user", userId: actor, action: "staff_test_records_reconciled", entityType: "system", details: { applicationsMarked: out.applicationsMarked, merchantsMarked: out.merchantsMarked, formsMarked: out.formsMarked, contactsMarked: out.contactsMarked, tasksHidden: out.tasksHidden, tasksSkipped: out.tasksSkipped } });
  }
  return out;
}

const CONVERGE_INTERVAL_MS = 30 * 60_000;
let lastConvergeAt = 0;
/**
 * Repeatable convergence run from the recovery heartbeat so labelled tests that predate the markers (or are marked by
 * reference above) leave production queues without a manual step. Bounded per pass, idempotent, never deletes or sends,
 * and never throws into the heartbeat.
 */
export async function tickStaffTestConvergence(): Promise<StaffTestReconcileResult | { skipped: true } | { error: string }> {
  if (Date.now() - lastConvergeAt < CONVERGE_INTERVAL_MS) return { skipped: true };
  lastConvergeAt = Date.now();
  try { return await reconcileStaffTestRecords("system"); }
  catch (err) { return { error: err instanceof Error ? err.name : "NonError" }; }
}
