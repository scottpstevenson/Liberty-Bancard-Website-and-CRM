import assert from "node:assert/strict";
import { stage3BHttpFixture } from "../fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "../certification-provider-deny";

applyCertificationProviderDenyBoundary({ fatal: true });
const h = await stage3BHttpFixture(async app => {
  (await import("../../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
}, undefined, { backgroundProfile: "off" });

try {
  const owner = h.email("agent");
  const contact = (await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class)
    VALUES('Jules','Sample',$1,'+12025550128',$2,'production') RETURNING id`, [h.prefix + "-labels@example.test", owner])).rows[0];
  const deal = (await h.pool.query(`INSERT INTO deals(name,owner,stage,pipeline,record_class,contact_id)
    VALUES('Synthetic renewal',$1,'New Lead','sales','production',$2) RETURNING id`, [owner,contact.id])).rows[0];
  const task = (await h.pool.query(`INSERT INTO tasks(title,assigned_to,canonical_assignee,contact_id,deal_id,status,authority_state)
    VALUES('Check labels',$1,$1,$2,$3,'pending','open') RETURNING id`, [owner,contact.id,deal.id])).rows[0];
  async function labels(role: "agent" | "admin", suffix = "") {
    const response = await h.request(role,"GET","/api/tasks"+suffix);
    assert.equal(response.status,200);
    const row = response.body.find((item: {id:number}) => item.id === task.id);
    if (!row) return null;
    return [row.contactName,row.dealName];
  }
  const names = ["Jules Sample","Synthetic renewal"];
  assert.deepEqual(await labels("agent"),names);
  assert.deepEqual(await labels("agent","?dealId="+deal.id),names);
  await h.pool.query("UPDATE contacts SET assigned_to=$1 WHERE id=$2",[h.email("manager"),contact.id]);
  assert.equal(await labels("agent"),null,"Reassigned contact removes the task");
  await h.pool.query("UPDATE contacts SET assigned_to=$1 WHERE id=$2",[owner,contact.id]);
  assert.deepEqual(await labels("agent"),names);
  await h.pool.query("UPDATE deals SET owner=$1 WHERE id=$2",[h.email("manager"),deal.id]);
  assert.equal(await labels("agent"),null,"Reassigned deal removes the task");
  assert.deepEqual(await labels("admin"),names);
  assert.equal(h.externalCalls(),0);
  console.log("PASS Work labels reflect current contact and deal access independently");
} finally {
  await h.close();
}
