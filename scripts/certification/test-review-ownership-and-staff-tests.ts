/**
 * Application review ownership and staff-test separation certification (disposable PostgreSQL; no provider, no send).
 *
 * Staff-only fixtures: every record here uses the reserved ".invalid" domain; the only real mailbox is the Liberty staff
 * owner, which is a user row used as the review owner and is never written to or messaged.
 *
 *  - open, unowned application reviews and their review tasks are assigned to the staff owner with a business-time deadline;
 *  - an application that already has an owner, and a decided (declined) application, are never changed;
 *  - the repair is repeatable (second run changes nothing) and a dry run writes nothing;
 *  - a labelled staff-test application keeps its history and tasks but leaves production lists, counts and task reads,
 *    and stays reachable through the tests view;
 *  - new applications get the fallback owner at intake and labelled ones are marked immediately;
 *  - a refused repeat application leaves the original untouched and tells staff once, with no email address in the notice.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";

await assertDisposableTestInfrastructure({ operation: "Review ownership and staff test certification" });
applyCertificationProviderDenyBoundary({ fatal: true });

const { pool, db } = await import("../../server/db");
const { storage } = await import("../../server/storage");
const { and, inArray } = await import("drizzle-orm");
const { tasks } = await import("../../shared/schema");
const auth = await import("../../server/services/inbound-request-authority");
const applications = await import("../../server/services/partner-application");
const review = await import("../../server/services/partner-application-review");
const intake = await import("../../server/services/partner-application-intake");
const policy = await import("../../server/services/inbound-review-policy");
const ownership = await import("../../server/services/review-ownership");
const staffTests = await import("../../server/services/staff-test-records");
const readAuthority = await import("../../server/services/task-read-authority");
const { PARTNER_APPLICATION_CONSENT } = await import("../../shared/partner-application");

let checks = 0;
const check = (v: unknown, message: string) => { assert(v, message); checks++; console.log(`✓ [ROS-${String(checks).padStart(2, "0")}] ${message}`); };
const id = randomUUID().slice(0, 8);
let phoneSeq = Number.parseInt(id, 16) % 9000;
const nextPhone = () => `+1555${String(1000 + (phoneSeq++ % 9000)).padStart(7, "0")}`.slice(0, 12);
const rows = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;
const SCOTT = "scott@libertybancard.com";

await pool.query(`DELETE FROM system_settings WHERE key=$1`, [policy.INBOUND_REVIEW_POLICY_KEY]);
const scottId = (await rows(`INSERT INTO users(id,email,role) VALUES($1,$2,'admin') ON CONFLICT (email) DO UPDATE SET role='admin', account_state='active' RETURNING id`, [randomUUID(), SCOTT]))[0].id as string;
const otherEmail = `ros-other-${id}@fixture.invalid`;
await pool.query(`INSERT INTO users(id,email,role) VALUES($1,$2,'manager')`, [randomUUID(), otherEmail]);
const actor = scottId;

const claim = async (label: string) => {
  const c = await auth.claimInboundRequest({ idempotencyKey: randomUUID(), sourceCategory: "website_form", sourceType: "partner_application", callerScope: "public:cert", actorType: "public", payload: { label } });
  assert.equal(c.outcome, "claimed");
  return (c as any).request as { id: string };
};
const input = (email: string, company: string) => ({
  path: "referral", fullName: "Ros Fixture", email, phone: nextPhone(), company, profession: "cpa",
  referralNetwork: "Small business clients", contactPreference: "email", consentVersion: PARTNER_APPLICATION_CONSENT.version,
  marketingOptIn: false, sourcePage: "/partners/referrals", attribution: {},
}) as any;
const makeApp = async (label: string, company: string) => {
  const email = `ros-${label}-${id}@fixture.invalid`;
  const req = await claim(label);
  const created = await applications.createPartnerApplication(input(email, company), { inboundRequestId: req.id }) as any;
  assert.equal(created.kind, "created");
  return { email, reqId: req.id, appId: created.application.id as string, partner: created.partner };
};
/** A review task as it existed before the owner rules: no assignee, no deadline (the case being repaired). */
const legacyTask = async (appId: string, reqId: string, assignedTo?: string) => {
  const task = await storage.createAuthorityTask({
    title: "Review agent / partner application", description: `Record reference: ${appId}`, assignedTo, status: "pending", priority: "normal",
    source: "intake_center", automationKey: `intake:applications:${appId}`,
  }, { producer: "intake_center", commandKey: `intake:applications:${appId}:task`, issueKey: `intake:applications:${appId}`, context: { kind: "applications", sourceId: appId, requestId: reqId } });
  await pool.query(`INSERT INTO intake_operations(source_kind,source_id,task_id,request_id) VALUES('applications',$1,$2,$3::uuid) ON CONFLICT (source_kind,source_id) DO UPDATE SET task_id=EXCLUDED.task_id`, [appId, task.id, reqId]);
  return task.id as number;
};
const reqRow = async (reqId: string) => (await rows(`SELECT assigned_to, assignment_status, sla_due_at FROM inbound_requests WHERE id=$1`, [reqId]))[0];
const taskRow = async (taskId: number) => (await rows(`SELECT assigned_to, due_date AT TIME ZONE 'UTC' AS due_date, source, authority_state FROM tasks WHERE id=$1`, [taskId]))[0];

// ── Fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────────
const real1 = await makeApp("real1", `Ros Real Co ${id}`);
const real2 = await makeApp("real2", `Ros Owned Co ${id}`);
const qa = await makeApp("qa", `LIBERTY INTERNAL QA — DO NOT APPROVE ${id}`);
const declined = await makeApp("declined", `Ros Declined Co ${id}`);
await pool.query(`UPDATE partner_applications SET review_status='declined', decided_by=$2, decided_at=now() WHERE id=$1`, [declined.appId, scottId]);
const t1 = await legacyTask(real1.appId, real1.reqId);
const t2 = await legacyTask(real2.appId, real2.reqId, otherEmail); // another person's task, no deadline yet
const tq = await legacyTask(qa.appId, qa.reqId);
const td = await legacyTask(declined.appId, declined.reqId);
await pool.query(`UPDATE inbound_requests SET assigned_to=$2, assignment_status='assigned' WHERE id=$1`, [real2.reqId, otherEmail]);
check((await reqRow(real1.reqId)).assigned_to === null && (await taskRow(t1)).assigned_to === null && (await taskRow(t1)).due_date === null, "Fixture: an open application review and its task start with no owner and no deadline");

// ── Owner repair ────────────────────────────────────────────────────────────────────────────────────────────────────
const dry = await ownership.repairApplicationReviewOwnership(actor, { dryRun: true });
check(dry.dryRun && dry.requestsStamped >= 2 && dry.skippedHasOwner >= 1, "A dry run reports what would change (unowned open applications) and what is skipped (already owned)");
check((await reqRow(real1.reqId)).assigned_to === null && (await taskRow(t1)).assigned_to === null, "A dry run writes nothing");

const run1 = await ownership.repairApplicationReviewOwnership(actor);
const r1 = await reqRow(real1.reqId);
check(r1.assigned_to === SCOTT && r1.assignment_status === "assigned" && r1.sla_due_at !== null, "The open application's request is assigned to the staff owner with a deadline");
const dueExpected = policy.reviewBusinessDayDeadline(new Date((await rows(`SELECT source_received_at FROM inbound_requests WHERE id=$1`, [real1.reqId]))[0].source_received_at), 2).getTime();
check(Math.abs(new Date(r1.sla_due_at).getTime() - dueExpected) < 1000, "The deadline is two business days from the application's own receipt time");
const tr1 = await taskRow(t1);
check(tr1.assigned_to === SCOTT && tr1.due_date !== null && tr1.source === "intake_center", "The review task is assigned to the staff owner with a deadline and keeps its source");
check(run1.requestsStamped >= 2 && run1.tasksAssigned >= 2, "The run reports the requests and tasks it changed");

const r2 = await reqRow(real2.reqId);
const tr2 = await taskRow(t2);
check(r2.assigned_to === otherEmail && tr2.assigned_to === otherEmail, "Another person's assignment is preserved on the request and the task");
check(tr2.due_date !== null, "A task that already has an owner only gains its missing deadline");
const rd = await reqRow(declined.reqId);
const trd = await taskRow(td);
check(rd.assigned_to === null && rd.sla_due_at === null && trd.assigned_to === null && trd.due_date === null, "A decided (declined) application and its task are not touched");
check((await rows(`SELECT review_status FROM partner_applications WHERE id=$1`, [declined.appId]))[0].review_status === "declined", "The completed review keeps its decision");

const run2 = await ownership.repairApplicationReviewOwnership(actor);
check(run2.requestsStamped === 0 && run2.tasksAssigned === 0 && run2.tasksDueDateSet === 0, "A second run changes nothing");
check((await rows(`SELECT count(*)::int n FROM audit_logs WHERE action='inbound_review_owner_stamped'`))[0].n >= 2, "Each stamped request is audited");

// ── Staff-test separation ───────────────────────────────────────────────────────────────────────────────────────────
const asOf = new Date();
const visibleTaskIds = async () => (await db.select({ id: tasks.id }).from(tasks)
  .where(and(readAuthority.taskReadPredicate({ asOf, timezone: "America/New_York", recordClass: "production" }), inArray(tasks.id, [t1, t2, tq, td])))).map((r) => r.id);
check((await visibleTaskIds()).includes(tq), "Fixture: before reconcile the labelled test task is visible in production reads");
const dryT = await staffTests.reconcileStaffTestRecords(actor, { dryRun: true });
check(dryT.dryRun && dryT.applicationsMarked === 1 && dryT.hiddenTaskIds.includes(tq) && !dryT.hiddenTaskIds.includes(t1), "A dry run identifies only the labelled application and its task");
check((await rows(`SELECT 1 FROM staff_test_records`)).length === 0 && (await taskRow(tq)).source === "intake_center", "The dry run writes nothing");

const realT = await staffTests.reconcileStaffTestRecords(actor);
check(realT.applicationsMarked === 1 && realT.tasksHidden >= 1, "The reconcile marks the labelled application and hides its task");
check((await staffTests.isStaffTestRecord("applications", qa.appId)) && !(await staffTests.isStaffTestRecord("applications", real1.appId)), "Only the labelled application is a staff test record; real applications are not");
const tqRow = await taskRow(tq);
check(tqRow.source === "staff_test" && tqRow.authority_state === "open" && tqRow.assigned_to === SCOTT, "The test task keeps its state, owner and history; only its source changes");
const visible = await visibleTaskIds();
check(!visible.includes(tq) && visible.includes(t1) && visible.includes(t2), "Production task reads leave out the test task and keep real review tasks");

const prodList = await review.listPartnerApplications({} as any);
const prodIds = prodList.rows.map((r) => r.id);
check(!prodIds.includes(qa.appId) && prodIds.includes(real1.appId) && prodIds.includes(real2.appId) && prodIds.includes(declined.appId), "The production application list hides the test and keeps real and declined applications");
const onlyTests = await review.listPartnerApplications({ tests: "only" } as any);
check(onlyTests.rows.length === 1 && onlyTests.rows[0].id === qa.appId, "The tests view lists exactly the staff test application");
const everything = await review.listPartnerApplications({ tests: "include" } as any);
check(everything.rows.some((r) => r.id === qa.appId) && everything.total === prodList.total + 1, "Including tests shows the whole history");
check((await review.getPartnerApplicationDetail(qa.appId)) !== null, "The test application's detail stays readable");

const realT2 = await staffTests.reconcileStaffTestRecords(actor);
check(realT2.applicationsMarked === 0 && realT2.tasksHidden === 0, "A repeat reconcile changes nothing");
check((await rows(`SELECT count(*)::int n FROM contacts WHERE record_class <> 'production'`))[0].n === 0, "Contact record classes are not changed by the reconcile");

// ── Owner-identified staff test (a booking made by staff carries no label text) ─────────────────────────────────────
const ownerFormId = staffTests.OWNER_IDENTIFIED_STAFF_TEST_FORMS[0].requestId;
const plainFormId = randomUUID();
for (const formId of [ownerFormId, plainFormId]) {
  await pool.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash)
    VALUES($1::uuid,$2,$3,$4,'ghl_webhook','appointment_booked','lifecycle_event','fixture','system','fixture',$5)`, [formId, `idem-${formId}`, `occ-${formId}`, "a".repeat(64), "b".repeat(64)]);
}
const formTask = async (formId: string) => {
  const task = await storage.createAuthorityTask({
    title: "Review sales meeting booking", description: `Record reference: ${formId}`, assignedTo: SCOTT, status: "pending", priority: "normal",
    source: "intake_center", automationKey: `intake:forms:${formId}`,
  }, { producer: "intake_center", commandKey: `intake:forms:${formId}:task`, issueKey: `intake:forms:${formId}`, context: { kind: "forms", sourceId: formId, requestId: formId } });
  await pool.query(`INSERT INTO intake_operations(source_kind,source_id,task_id,request_id) VALUES('forms',$1,$2,$3::uuid) ON CONFLICT (source_kind,source_id) DO UPDATE SET task_id=EXCLUDED.task_id`, [formId, task.id, formId]);
  return task.id as number;
};
// A staff contact (company mailbox) behind the staff booking, and a customer behind an ordinary booking. Both are production class.
const staffContactId = (await rows(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,consent_tier) VALUES('Liberty','Staff',$1,$2,'production','cold_no_consent') RETURNING id`, [`ros-staff-${id}@libertybancard.com`, nextPhone()]))[0].id as number;
const customerContactId = (await rows(`INSERT INTO contacts(first_name,last_name,email,phone,record_class,consent_tier) VALUES('Ros','Customer',$1,$2,'production','cold_no_consent') RETURNING id`, [`ros-customer-${id}@fixture.invalid`, nextPhone()]))[0].id as number;
await pool.query(`UPDATE inbound_requests SET contact_id=$2 WHERE id=$1::uuid`, [ownerFormId, staffContactId]);
await pool.query(`UPDATE inbound_requests SET contact_id=$2 WHERE id=$1::uuid`, [plainFormId, customerContactId]);
const dealIds = (await rows(`INSERT INTO deals(name,stage,pipeline,record_class,contact_id) VALUES('Ros staff deal ${id}','New Lead','sales','production',$1),('Ros customer deal ${id}','New Lead','sales','production',$2) RETURNING id, contact_id`, [staffContactId, customerContactId]));
const ownerFormTask = await formTask(ownerFormId);
const plainFormTask = await formTask(plainFormId);
const dryF = await staffTests.reconcileStaffTestRecords(actor, { dryRun: true });
check(dryF.formsMarked === 1 && dryF.hiddenTaskIds.includes(ownerFormTask) && !dryF.hiddenTaskIds.includes(plainFormTask), "A dry run identifies only the owner-identified booking request and its task");
check(!(await staffTests.isStaffTestRecord("forms", ownerFormId)), "The dry run marks nothing");
const realF = await staffTests.reconcileStaffTestRecords(actor);
check(realF.formsMarked === 1 && (await staffTests.isStaffTestRecord("forms", ownerFormId)) && !(await staffTests.isStaffTestRecord("forms", plainFormId)), "The owner-identified booking request is marked a staff test and an ordinary form request is not");
const ownerRow = await taskRow(ownerFormTask), plainRow = await taskRow(plainFormTask);
check(ownerRow.source === "staff_test" && ownerRow.assigned_to === SCOTT && ownerRow.authority_state === "open" && plainRow.source === "intake_center", "Its task leaves production queues with state and owner intact, while the ordinary form's task is untouched");
const visibleForms = (await db.select({ id: tasks.id }).from(tasks)
  .where(and(readAuthority.taskReadPredicate({ asOf, timezone: "America/New_York", recordClass: "production" }), inArray(tasks.id, [ownerFormTask, plainFormTask])))).map((r) => r.id);
check(!visibleForms.includes(ownerFormTask) && visibleForms.includes(plainFormTask), "Production task reads leave out the staff booking test and keep the ordinary form task");
check(realF.contactsMarked === 1 && dryF.contactsMarked === 1 && (await staffTests.isStaffTestRecord("contacts", String(staffContactId))) && !(await staffTests.isStaffTestRecord("contacts", String(customerContactId))), "The staff member's own company-mailbox contact is marked, and the customer linked to an ordinary request is not");
check((await rows(`SELECT record_class FROM contacts WHERE id=$1`, [staffContactId]))[0].record_class === "production", "The marked contact keeps its record class (classification stays with the governed workflow)");
const { syntheticQaIdentitySql } = await import("../../shared/synthetic-qa-identity");
const eligible = await rows(`SELECT c.id FROM contacts c WHERE c.id = ANY($1::int[]) AND c.record_class='production' AND NOT ${syntheticQaIdentitySql("c")}`, [[staffContactId, customerContactId]]);
check(eligible.length === 1 && eligible[0].id === customerContactId, "Production-eligibility reads (cold-outreach, revenue and pipeline) leave out the staff contact and keep the customer");
// The real cold-outreach recommendation predicate: both contacts are old, sourced, undealt and not suppressed.
await pool.query(`UPDATE contacts SET lead_source='fixture', created_at=now() - interval '90 days' WHERE id = ANY($1::int[])`, [[staffContactId, customerContactId]]);
await pool.query(`UPDATE deals SET stage='Closed Lost' WHERE contact_id = ANY($1::int[])`, [[staffContactId, customerContactId]]);
const coldValues: unknown[] = [];
const coldWhere = (await import("../../server/services/cold-lead-authority")).coldLeadPredicate({ role: "admin" }, coldValues, new Date());
const coldRows = await rows(`SELECT c.id FROM contacts c WHERE c.id = ANY($${coldValues.length + 1}::int[]) AND ${coldWhere}`, [...coldValues, [staffContactId, customerContactId]]);
check(coldRows.length === 1 && coldRows[0].id === customerContactId, "The real cold-outreach recommendation read offers the customer and never the staff contact");
const taskOnContact = await storage.createAuthorityTask({ title: `Ros follow up ${id}`, assignedTo: SCOTT, status: "pending", priority: "normal", contactId: staffContactId, source: "manual" }  as any, { producer: "manual", commandKey: `ros-staff-contact-task:${id}`, issueKey: `ros-staff-contact-task:${id}`, context: {} } as any);
{
  const vis = (await db.select({ id: tasks.id }).from(tasks).where(and(readAuthority.taskReadPredicate({ asOf, timezone: "America/New_York", recordClass: "production" }), inArray(tasks.id, [taskOnContact.id])))).map((r) => r.id);
  check(vis.length === 0, "A task attached to the staff contact does not appear in production task reads");
}
// ── A form staff sent from the company mailbox with test wording is a staff test; one they sent for a merchant is a lead ──
const makeForm = async (submittedEmail: string, businessName: string, contactEmail: string) => {
  const formId = randomUUID();
  const contactId = (await rows(`INSERT INTO contacts(first_name,last_name,company_name,email,phone,record_class,consent_tier) VALUES('Pat','Person',$1,$2,$3,'production','cold_no_consent') RETURNING id`, [businessName, contactEmail, nextPhone()]))[0].id as number;
  await pool.query(`INSERT INTO inbound_requests(id,idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,manifest_version,manifest_hash,submitted_email,contact_id,attribution_refs)
    VALUES($1::uuid,$2,$3,$4,'website_form','get_started_form','sales_request','fixture','public','fixture',$5,$6,$7,$8::jsonb)`, [formId, `idem-${formId}`, `occ-${formId}`, "a".repeat(64), "b".repeat(64), submittedEmail, contactId,
    JSON.stringify({ businessName, submittedName: "Pat Person", phone: "3055550188", topic: "Lower fees", statedMonthlyVolume: "45000", attribution: { utmSource: "google" } })]);
  return { formId, contactId, taskId: await formTask(formId) };
};
const staffForm = await makeForm(`ros-mailbox-${id}@libertybancard.com`, `Website Test ${id}`, `ros-mailbox-${id}@libertybancard.com`);
const merchantByStaff = await makeForm(`ros-rep-${id}@libertybancard.com`, `Harbor Bakery ${id}`, `ros-rep-${id}@libertybancard.com`);
const outsideTest = await makeForm(`ros-lab-${id}@fixture.invalid`, `Coastal Test Kitchen ${id}`, `ros-lab-${id}@fixture.invalid`);
const mailboxDry = await staffTests.reconcileStaffTestRecords(actor, { dryRun: true });
check(mailboxDry.formsMarked === 1 && mailboxDry.contactsMarked === 1 && mailboxDry.hiddenTaskIds.includes(staffForm.taskId), "A dry run names only the form staff sent as a test, with its contact and task");
await staffTests.reconcileStaffTestRecords(actor);
check((await staffTests.isStaffTestRecord("forms", staffForm.formId)) && (await staffTests.isStaffTestRecord("contacts", String(staffForm.contactId))) && (await taskRow(staffForm.taskId)).source === "staff_test", "A company-mailbox form with test wording, its contact and its task leave production in one pass");
check(!(await staffTests.isStaffTestRecord("forms", merchantByStaff.formId)) && !(await staffTests.isStaffTestRecord("forms", outsideTest.formId)), "A merchant entered from a staff mailbox and an outside business with 'Test' in its name both stay leads");

// ── Home shows what a review task is about: the business, the person, the form and where it came from ─────────────────
const { readTaskSubmissions } = await import("../../server/services/intake-center");
const about = await readTaskSubmissions([outsideTest.taskId, t1, taskOnContact.id], true);
const form = about.get(outsideTest.taskId);
check(form?.business === `Coastal Test Kitchen ${id}` && form.person === "Pat Person" && form.phone === "3055550188", "A review task with no linked contact names the business and person from its form");
check(form?.source === "Get started form · Google" && form.detail === "Lower fees · $45,000 a month", "It says which form, which campaign and what was asked");
check(form?.href === `/dashboard/intake?tab=forms&ref=${outsideTest.formId.replaceAll("-", "").slice(0, 8)}`, "It opens that exact submission");
check(about.get(t1)?.person === "Ros Fixture" && about.get(t1)?.source === "Agent / partner application" && !about.has(taskOnContact.id), "An application names its applicant, and a task that came from no submission has none");
await pool.query(`UPDATE inbound_requests SET source_class='privacy_request' WHERE id=$1::uuid`, [outsideTest.formId]);
check(!(await readTaskSubmissions([outsideTest.taskId], false)).has(outsideTest.taskId) && (await readTaskSubmissions([outsideTest.taskId], true)).has(outsideTest.taskId), "A privacy request's details are given to an admin only");
await pool.query(`UPDATE inbound_requests SET source_class='sales_request' WHERE id=$1::uuid`, [outsideTest.formId]);

const repeatF = await staffTests.reconcileStaffTestRecords(actor);
check(repeatF.formsMarked === 0 && repeatF.contactsMarked === 0 && repeatF.tasksHidden === 0, "A repeat run changes nothing");

// ── Operator list evidence (owner and receipt badges must reflect recorded facts) ──────────────────────────────────
const evidenceSvc = await import("../../server/services/inbound-row-evidence");
await pool.query(`INSERT INTO team_intake_alerts(event_key,event_kind,source_kind,source_id,payload,state) VALUES ($1,'sales_agent_application','application',$2,'{}'::jsonb,'sent'),($3,'ghl_appointment_booked','ghl_booking',$4,'{}'::jsonb,'sent') ON CONFLICT (event_key) DO UPDATE SET state='sent'`,
  [`application:${real1.appId}`, real1.appId, `ghl_booking:${ownerFormId}`, ownerFormId]);
const ev = await evidenceSvc.readInboundRowEvidence([real1.reqId, declined.reqId, ownerFormId, plainFormId]);
check(ev.work.get(real1.reqId)?.assignedTo === SCOTT && ev.work.get(real1.reqId)?.taskId === t1, "A request whose review task is owned reports that task and owner, even without a work link");
check(ev.application.get(real1.reqId)?.reviewStatus === "pending_review" && ev.application.get(declined.reqId)?.reviewStatus === "declined", "The canonical application status is reported for open and decided reviews");
check(ev.teamAlert.get(real1.reqId)?.state === "sent" && ev.teamAlert.get(ownerFormId)?.state === "sent" && !ev.teamAlert.has(plainFormId), "A sent staff alert is reported for the application and booking keys, and not for a request without one");
check((await evidenceSvc.readInboundRowEvidence([])).work.size === 0, "An empty page reads nothing");

// ── Forward flow: intake gives new applications the fallback owner ──────────────────────────────────────────────────
const fresh = await makeApp("fresh", `Ros Fresh Co ${id}`);
const freshReq = (await auth.getInboundRequestById(fresh.reqId))!;
await intake.completePartnerApplicationLocal(freshReq, fresh.partner, "partner");
const fr = await reqRow(fresh.reqId);
check(fr.assigned_to === SCOTT && fr.sla_due_at !== null, "A new application is assigned to the fallback owner with a deadline at intake");
const note = (await rows(`SELECT metadata FROM notifications WHERE inbound_request_id=$1 AND metadata->>'eventType'='partner_application_received'`, [fresh.reqId]))[0];
check(note && note.metadata.reviewOwnerUserId === scottId && typeof note.metadata.reviewDueAt === "string", "Its review notification carries the same owner and deadline");

const freshQa = await makeApp("freshqa", `Liberty Staff QA — DO NOT BOARD ${id}`);
await intake.completePartnerApplicationLocal((await auth.getInboundRequestById(freshQa.reqId))!, freshQa.partner, "partner");
check(await staffTests.isStaffTestRecord("applications", freshQa.appId), "A newly submitted application with an explicit staff-test label is marked as a test at intake");
check(!(await review.listPartnerApplications({} as any)).rows.some((r) => r.id === freshQa.appId), "…and never appears in the production list");

// ── Duplicate refusal ───────────────────────────────────────────────────────────────────────────────────────────────
const dupReq = await claim("dup");
const dup = await applications.createPartnerApplication(input(real1.email, `Ros Real Co ${id}`), { inboundRequestId: dupReq.id }) as any;
check(dup.kind === "refused" && ["PARTNER_EXISTS", "OPEN_APPLICATION"].includes(dup.reason), "A repeat application for a mailbox with an open application is refused");
check((await rows(`SELECT count(*)::int n FROM partner_applications WHERE partner_id=$1`, [real1.partner.id]))[0].n === 1 && (await rows(`SELECT review_status FROM partner_applications WHERE id=$1`, [real1.appId]))[0].review_status === "pending_review", "The original application is still there, unchanged and pending");
await intake.notifyStaffOfRefusedApplication(dupReq.id, dup.reason);
await intake.notifyStaffOfRefusedApplication(dupReq.id, dup.reason);
const refusals = await rows(`SELECT message, metadata FROM notifications WHERE inbound_request_id=$1`, [dupReq.id]);
check(refusals.length === 1 && refusals[0].metadata.eventType === "partner_application_refused" && refusals[0].metadata.reason === dup.reason, "Staff get exactly one refusal notice with the reason, even if notified twice");
check(!JSON.stringify(refusals).includes(real1.email) && !JSON.stringify(refusals).includes("@"), "The notice carries no email address");

// ── Automatic convergence: nobody calls a repair route ─────────────────────────────────────────────────────────────
// An application that arrived while no owner could be resolved (the staff-test application whose row read "Waiting for
// owner / No deadline") must reach the same owner, deadline and review task as its canonical application on its own.
const stale = await makeApp("stale", `Ros Stale Co ${id}`);
const tStale = await legacyTask(stale.appId, stale.reqId);
const declinedBefore = await reqRow(declined.reqId);
const sBefore = await reqRow(stale.reqId);
const evBefore = await evidenceSvc.readInboundRowEvidence([stale.reqId]);
check(sBefore.assigned_to === null && sBefore.sla_due_at === null && sBefore.assignment_status === "pending" && evBefore.work.get(stale.reqId)?.dueAt === null, "Fixture: a pending application's request has no owner or deadline");
const notificationsBefore = (await rows(`SELECT count(*)::int n FROM notifications`))[0].n as number;
const tick1 = await ownership.tickReviewOwnershipConvergence();
check("requestsStamped" in tick1 && tick1.requestsStamped === 1 && tick1.tasksAssigned === 1 && tick1.tasksDueDateSet === 1 && tick1.notificationReconcile === null, "The automatic pass assigns that request and its review task, and does not run the notification reconcile");
const sAfter = await reqRow(stale.reqId);
const stAfter = await taskRow(tStale);
check(sAfter.assigned_to === SCOTT && sAfter.assignment_status === "assigned" && stAfter.assigned_to === SCOTT, "The request and the review task have the same owner");
check(sAfter.sla_due_at !== null && stAfter.due_date !== null && Math.abs(new Date(sAfter.sla_due_at).getTime() - new Date(stAfter.due_date).getTime()) < 1000, "The request and the review task have the same deadline");
const evAfter = await evidenceSvc.readInboundRowEvidence([stale.reqId]);
check(evAfter.work.get(stale.reqId)?.taskId === tStale && new Date(evAfter.work.get(stale.reqId)!.dueAt!).getTime() === new Date(stAfter.due_date).getTime(), "The operator list evidence reports that review task and its due date");
check(JSON.stringify(await ownership.tickReviewOwnershipConvergence()) === JSON.stringify({ skipped: true }), "A second pass inside the interval is skipped");
const again = await ownership.repairApplicationReviewOwnership(null, { skipNotificationReconcile: true });
check(again.requestsStamped === 0 && again.tasksAssigned === 0 && again.tasksDueDateSet === 0, "Running the pass again changes nothing");
const dAfter = await reqRow(declined.reqId);
check(dAfter.assigned_to === declinedBefore.assigned_to && dAfter.sla_due_at === declinedBefore.sla_due_at && (await taskRow(td)).assigned_to === null, "A decided application and its task are still untouched");
check((await rows(`SELECT count(*)::int n FROM notifications`))[0].n === notificationsBefore, "The automatic pass sends and creates no notification");
const sysAudit = await rows(`SELECT actor_type, user_id FROM audit_logs WHERE action='application_review_ownership_repaired' AND details->>'automatic'='true'`);
check(sysAudit.length === 1 && sysAudit[0].actor_type === "system" && sysAudit[0].user_id === null, "The automatic change is audited once, as a system action, and an unchanged pass writes no audit row");

// ── An existing review-task deadline (even one a person chose) is the deadline of record for the request too ───────
// (the open production application whose task was dated by hand while its request still read "No deadline").
const dated = await makeApp("dated", `Ros Dated Co ${id}`);
const tDated = await legacyTask(dated.appId, dated.reqId, SCOTT);
const chosenDue = new Date(Date.now() + 9 * 24 * 3_600_000 + 17 * 60_000); // not a policy deadline
await pool.query(`UPDATE tasks SET due_date=$2::timestamp WHERE id=$1`, [tDated, chosenDue.toISOString().replace("Z", "")]);
const datedDry = await ownership.repairApplicationReviewOwnership(null, { dryRun: true, skipNotificationReconcile: true });
check(datedDry.stampedRequestIds.includes(dated.reqId) && (await reqRow(dated.reqId)).sla_due_at === null, "Fixture: the hand-dated review has a task deadline but its request still has none (a dry run writes nothing)");
await ownership.repairApplicationReviewOwnership(null, { skipNotificationReconcile: true });
const datedReq = await reqRow(dated.reqId), datedTask = await taskRow(tDated);
check(datedReq.assigned_to === SCOTT && Math.abs(new Date(datedReq.sla_due_at).getTime() - chosenDue.getTime()) < 1000, "The request takes the task's existing deadline instead of a different policy deadline");
check(Math.abs(new Date(datedTask.due_date).getTime() - chosenDue.getTime()) < 1000 && datedTask.assigned_to === SCOTT, "The task's own deadline is not replaced");
const datedEv = await evidenceSvc.readInboundRowEvidence([dated.reqId]);
check(new Date(datedEv.work.get(dated.reqId)!.dueAt!).getTime() === new Date(datedReq.sla_due_at).getTime(), "The operator list reports the same deadline as the task");

console.log(`REVIEW_OWNERSHIP_AND_STAFF_TESTS_PASS (${checks} checks)`);
await pool.end();
process.exit(0);
