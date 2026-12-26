/** Liberty approves a merchant before the processor sees the application, and a deal is "Proposal Sent" only after a real send. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
applyCertificationProviderDenyBoundary({ fatal: true });

const h = await stage3BHttpFixture(async (app) => {
  (await import("../server/routes/underwriting")).registerUnderwritingRoutes(app);
}, { authMail: { sendAuthEmail: async () => { throw Error("MAIL_DENIED"); }, isGhlConfigured: () => false, sendGhlEmail: async () => { throw Error("PROVIDER_DENIED"); } } }, { backgroundProfile: "off" });
const sql = async (q: string, p: unknown[] = []) => (await h.pool.query(q, p)).rows;
const deal = async (pipeline: string, stage: string, salesDealId: number | null = null) =>
  (await sql(`INSERT INTO deals(name,pipeline,stage,sales_deal_id,total_volume,record_class) VALUES('Approval test',$1,$2,$3,'50000','production') RETURNING id`, [pipeline, stage, salesDealId]))[0].id as number;
const stageOf = async (id: number) => (await sql(`SELECT stage FROM deals WHERE id=$1`, [id]))[0].stage;
const application = async (dealId: number, status = "under_review") =>
  (await sql(`INSERT INTO merchant_applications(deal_id,legal_business_name,status) VALUES($1,'Approval Test LLC',$2) RETURNING id`, [dealId, status]))[0].id as number;

try {
  const { statusesForFilter } = await import("../shared/merchant-application-status");
  assert.deepEqual(statusesForFilter("waiting"), ["submitted", "under_review"], "Underwriting lists every application that still needs a decision");

  const service = await import("../server/services/merchant-application-service");
  const { __test__: worker } = await import("../server/services/merchant-application-outbox-worker");
  const user = { id: null, firstName: "Fixture", lastName: "Reviewer" } as any;
  const update = (appId: number, body: unknown) => service.operatorUpdate({ appId, body, user });

  // A merchant is told why they were declined, so the reason is required.
  const declined = await application(await deal("onboarding", "Underwriting"));
  await assert.rejects(update(declined, { status: "declined" }), /Enter a reason for declining/);
  await assert.rejects(update(declined, { status: "declined", declineReason: "  " }), /Enter a reason for declining/);
  assert.equal((await sql(`SELECT status FROM merchant_applications WHERE id=$1`, [declined]))[0].status, "under_review");
  await update(declined, { status: "declined", declineReason: "Business could not be verified" });
  assert.equal((await sql(`SELECT status FROM merchant_applications WHERE id=$1`, [declined]))[0].status, "declined");

  // Approval moves the deal in its own pipeline, and never backwards.
  for (const [pipeline, from, to] of [["onboarding", "Underwriting Submitted", "Approved"], ["onboarding", "Application Submitted", "Approved"], ["onboarding", "Go-Live Scheduled", "Go-Live Scheduled"], ["sales", "Proposal Sent", "Closed Won"]] as const) {
    const id = await deal(pipeline, from), appId = await application(id);
    await update(appId, { status: "approved" });
    const row = (await sql(`UPDATE merchant_application_protected_outbox SET status='processing',locked_at=now(),attempts=attempts+1 WHERE application_id=$1 AND event_type='deal_stage' RETURNING id,application_id,event_type,payload,attempts`, [appId]))[0];
    await worker.processRow({ id: row.id, applicationId: row.application_id, eventType: row.event_type, payload: row.payload, attempts: row.attempts });
    assert.equal(await stageOf(id), to, `${pipeline} deal in ${from} after approval`);
  }

  // Liberty approved these details. A change to who the merchant is needs a new decision; a contact detail does not.
  const statusOf = async (id: number) => (await sql(`SELECT status, approved_at IS NOT NULL AS dated FROM merchant_applications WHERE id=$1`, [id]))[0];
  const boardedDeal = await deal("onboarding", "Approved"), [changed, boarded] = [await application(await deal("onboarding", "Approved")), await application(boardedDeal)];
  for (const id of [changed, boarded]) await update(id, { status: "approved" });
  await update(changed, { legalBusinessName: "Approval Test LLC", ownerEmail: "new@example.test" });
  assert.deepEqual(await statusOf(changed), { status: "approved", dated: true });
  await update(changed, { legalBusinessName: "Another Business LLC" });
  assert.deepEqual(await statusOf(changed), { status: "under_review", dated: false });
  await sql(`UPDATE deals SET boarding_status='approved' WHERE id=$1`, [boardedDeal]);
  await update(boarded, { ownerFirstName: "Corrected" });
  assert.equal((await statusOf(boarded)).status, "approved", "the processor has approved this one, so nothing is sent again");
  const moved = await application(await deal("onboarding", "Approved"));
  await update(moved, { status: "approved" });
  await sql(`UPDATE deals SET boarding_status='approved' WHERE id=(SELECT deal_id FROM merchant_applications WHERE id=$1)`, [moved]);
  await update(moved, { status: "approved", dealId: await deal("onboarding", "Approved"), legalBusinessName: "Moved Business LLC" });
  assert.deepEqual(await statusOf(moved), { status: "under_review", dated: false }, "another deal needs its own decision");
  await sql(`UPDATE deals SET boarding_status='submitted' WHERE id=$1`, [boardedDeal]);
  await update(boarded, { ownerFirstName: "Somebody" });
  assert.equal((await statusOf(boarded)).status, "under_review", "if the processor declines, it cannot be sent again without a new decision");

  // Only a real send marks a proposal sent. Later deals keep their stage.
  const { markProposalSent } = await import("../server/services/deal-stage-service");
  for (const [pipeline, from, to] of [["sales", "Statement Received", "Proposal Sent"], ["sales", "Review In Progress", "Proposal Sent"], ["sales", "Closed Won", "Closed Won"], ["onboarding", "Underwriting", "Underwriting"]] as const) {
    const id = await deal(pipeline, from);
    await markProposalSent(id, "fixture");
    assert.equal(await stageOf(id), to, `${pipeline} deal in ${from} after a proposal is sent`);
  }

  // Underwriting shows the statement check from the sale the onboarding deal came from.
  const sale = await deal("sales", "Closed Won"), onboarding = await deal("onboarding", "Underwriting", sale);
  await sql(`INSERT INTO underwriting_decisions(deal_id,decision,score,reasons) VALUES($1,'hold',55,ARRAY['HOLD: High volume'])`, [sale]);
  const url = (id: number) => `/api/underwriting/deals/${id}/statement-check`;
  const read = await h.request("manager", "GET", url(onboarding));
  assert.equal(read.status, 200);
  assert.deepEqual([read.body.check.decision, read.body.check.score, read.body.check.total_volume], ["hold", 55, "50000"]);
  assert.equal((await h.request("manager", "GET", url(await deal("onboarding", "Underwriting")))).body.check, null);
  assert.equal((await h.request("agent", "GET", url(onboarding))).status, 403, "statement checks stay with managers");
  console.log("PASS test-audit-merchant-approval");
} finally { await h.close(); }
