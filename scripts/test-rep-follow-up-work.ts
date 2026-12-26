/** A rep's follow-ups and tasks, proven through the real login, session, CSRF and object guards against PostgreSQL:
 *  a call's follow-up date becomes a task, every call counts as contact, the earliest follow-up shows first, adding a saved
 *  person again makes no work, reps read texts for their own contacts only, and My day lists only the rep's own tasks. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { businessInputToInstant } from "../shared/business-time";

const h = await stage3BHttpFixture(async app => {
  (await import("../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
  (await import("../server/routes/activity")).registerActivityRoutes(app);
  (await import("../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../server/routes/my-day")).registerMyDayRoutes(app);
  (await import("../server/routes/records-workspace")).registerRecordsWorkspaceRoutes(app);
  (await import("../server/routes/toolkit")).registerToolkitRoutes(app);
}, undefined, { backgroundProfile: "off" });
const one = async (query: string, values: unknown[] = []) => (await h.pool.query(query, values)).rows[0];
const count = async (query: string, values: unknown[] = []) => Number((await one(query, values)).n);
const failures: string[] = [];
const check = async (name: string, run: () => Promise<void>) => {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures.push(name); console.error(`FAIL ${name}\n     ${(error as Error).message.split("\n").slice(0, 6).join("\n     ")}`); }
};
const contact = async (owner: string | null, name: string, ghl: string | null = null) => Number((await one(`INSERT INTO contacts(first_name,last_name,assigned_to,email,phone,record_class,ghl_contact_id)
  VALUES($1,'Followup',$2,$3,'3055550199','production',$4) RETURNING id`, [name, owner, `${h.prefix}-${name.toLowerCase()}@fixture.test`, ghl])).id);
const deal = async (contactId: number, name: string, followUp: string | null, updated: string, stage = "New Lead") => Number((await one(`INSERT INTO deals(name,contact_id,owner,stage,pipeline,record_class,next_follow_up,updated_at)
  VALUES($1,$2,$3,$6,'sales','production',$4,$5) RETURNING id`, [name, contactId, h.email("agent"), followUp, updated, stage])).id);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

try {
  const agent = h.email("agent"), other = h.email("other");
  const { storage } = await import("../server/storage");
  await h.pool.query("INSERT INTO agents(user_id,first_name,last_name,email,status) VALUES($1,'Fixture','Rep',$2,'active')", [h.userId("agent"), agent]);
  const day = inDays(4);

  await check("the follow-up date on a logged call becomes one task for the contact's owner", async () => {
    const id = await contact(agent, "Called"), key = randomUUID();
    const body = { contactId: id, direction: "outbound", outcome: "Did Not Answer", summary: "Left a message", idempotencyKey: key, followUpOn: day };
    const saved = await h.request("agent", "POST", "/api/call-logs", body);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const tasks = (await h.pool.query(`SELECT id,title,COALESCE(canonical_assignee,assigned_to) AS owner,due_date AT TIME ZONE 'UTC' AS due,authority_state FROM tasks WHERE contact_id=$1`, [id])).rows;
    assert.equal(tasks.length, 1, "one task");
    assert.equal(tasks[0].owner, agent);
    assert.equal(tasks[0].authority_state, "open");
    assert.match(tasks[0].title, /^Follow up/);
    // The day the rep picked, in the business time zone, and still on time for that whole working day.
    assert.equal(new Date(tasks[0].due).toISOString(), businessInputToInstant(`${day}T17:00`)!.toISOString());
    assert.equal(saved.body.followUpTask?.id, tasks[0].id);
    const again = await h.request("agent", "POST", "/api/call-logs", body);
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.body.id, saved.body.id);
    assert.equal(await count("SELECT count(*) n FROM tasks WHERE contact_id=$1", [id]), 1, "a repeated save adds no second task");
    assert.equal(await count("SELECT count(*) n FROM call_logs WHERE contact_id=$1", [id]), 1);
    assert.equal(await count("SELECT contact_attempts n FROM contacts WHERE id=$1", [id]), 1);
    const detail = await h.request("agent", "GET", `/api/contacts/${id}/detail?section=overview`);
    assert.ok(detail.body.tasks.some((task: any) => task.id === tasks[0].id), "the contact page lists it");
  });

  await check("a call without a date makes no task, and a bad date or someone else's call saves nothing", async () => {
    const id = await contact(agent, "Plain");
    assert.equal((await h.request("agent", "POST", "/api/call-logs", { contactId: id, outcome: "No Show" })).status, 201);
    assert.equal(await count("SELECT count(*) n FROM tasks WHERE contact_id=$1", [id]), 0);
    for (const followUpOn of ["2026-02-31", "soon", 5]) assert.equal((await h.request("agent", "POST", "/api/call-logs", { contactId: id, outcome: "No Show", followUpOn })).status, 400, String(followUpOn));
    assert.equal(await count("SELECT count(*) n FROM call_logs WHERE contact_id=$1", [id]), 1);
    const key = randomUUID(), first = await h.request("agent", "POST", "/api/call-logs", { contactId: id, outcome: "No Show", idempotencyKey: key });
    assert.equal(first.status, 201);
    const foreign = await contact(other, "Foreign");
    const reused = await h.request("other", "POST", "/api/call-logs", { contactId: foreign, outcome: "No Show", idempotencyKey: key });
    assert.equal(reused.status, 409, "another person's call is never returned");
    assert.ok(!JSON.stringify(reused.body).includes("No Show"));
  });

  await check("the follow-up step gives its task the same owner and day", async () => {
    const id = await contact(agent, "Reviewed");
    const sent = await h.request("agent", "POST", "/api/call-follow-ups/send", { contactId: id, outcome: "Did Not Answer", nextFollowUpDate: day, sendEmail: false, sendSms: false });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const task = await one(`SELECT COALESCE(canonical_assignee,assigned_to) AS owner,due_date AT TIME ZONE 'UTC' AS due FROM tasks WHERE contact_id=$1`, [id]);
    assert.equal(task.owner, agent);
    assert.equal(new Date(task.due).toISOString(), businessInputToInstant(`${day}T17:00`)!.toISOString());
    assert.ok((await one("SELECT last_contacted_at FROM contacts WHERE id=$1", [id])).last_contacted_at);
  });

  await check("every logged call updates the last contact date", async () => {
    const id = await contact(agent, "Reached");
    for (const attempts of [1, 2]) {
      assert.equal((await h.request("agent", "POST", "/api/call-logs", { contactId: id, outcome: "Did Not Answer" })).status, 201);
      const row = await one("SELECT last_contacted_at,last_contact_channel,contact_attempts FROM contacts WHERE id=$1", [id]);
      assert.ok(row.last_contacted_at, "last contact date");
      assert.equal(row.last_contact_channel, "call");
      assert.equal(row.contact_attempts, attempts);
    }
    const drafted = await contact(agent, "Drafted");
    assert.equal((await h.request("agent", "POST", "/api/call-logs", { contactId: drafted, outcome: "SMS Draft" })).status, 201);
    assert.equal((await one("SELECT last_contacted_at FROM contacts WHERE id=$1", [drafted])).last_contacted_at, null, "a text that was only drafted is not contact");
  });

  await check("the earliest follow-up of several deals shows first everywhere", async () => {
    const id = await contact(agent, "Twodeals");
    const late = `${inDays(3)}T15:00:00Z`, overdue = `${inDays(-2)}T15:00:00Z`;
    const early = await deal(id, "Older deal", overdue, "2026-01-01T00:00:00Z");
    const recent = await deal(id, "Newer deal", late, "2026-06-01T00:00:00Z");
    await deal(id, "Finished deal", `${inDays(-9)}T15:00:00Z`, "2026-07-01T00:00:00Z", "Closed Lost");
    const facts = (await h.request("agent", "GET", `/api/contacts/${id}/detail?section=overview`)).body.headerDealFacts;
    assert.equal(facts.nextFollowUp, new Date(overdue).toISOString());
    assert.deepEqual(facts.followUps?.map((item: any) => [item.dealId, item.name, item.at]), [[early, "Older deal", new Date(overdue).toISOString()], [recent, "Newer deal", new Date(late).toISOString()]]);
    assert.equal(facts.activeDeal.id, recent, "the header still names the most recently changed deal");
    const { readContactNextSteps } = await import("../server/services/contact-next-step");
    const step = (await readContactNextSteps({ id: h.userId("agent"), role: "agent", email: agent } as any, [id])).get(id)!;
    assert.deepEqual([step.dealId, step.followUpAt], [early, new Date(overdue).toISOString()]);
    const { contactReadPredicate } = await import("../server/services/revenue-read-authority");
    const listed = async (nextStep: string) => {
      const values: unknown[] = [], where = contactReadPredicate({ id: h.userId("agent"), role: "agent", email: agent } as any, { limit: 100, offset: 0, nextStep } as any, values, "c");
      return (await h.pool.query(`SELECT c.id FROM contacts c WHERE ${where}`, values)).rows.some(row => row.id === id);
    };
    assert.equal(await listed("overdue"), true, "the Overdue filter finds the contact");
    assert.equal(await listed("week"), false);
  });

  await check("adding a saved person again makes no request, task or owner change", async () => {
    const person = { firstName: "Morgan", lastName: "Repeat", email: `${h.prefix}-repeat@example.test`, phone: "+12025550136", companyName: "Repeat Co" };
    const add = (key: string, role = "agent") => h.request(role, "POST", "/api/contacts", person, true, { "Idempotency-Key": key });
    const first = await add(randomUUID());
    assert.ok([201, 202].includes(first.status), JSON.stringify(first.body));
    const id = first.body.id;
    const works = () => count("SELECT count(*) n FROM tasks WHERE contact_id=$1", [id]);
    const task = await one("SELECT id,title,description FROM tasks WHERE contact_id=$1", [id]);
    assert.equal((await h.request("agent", "GET", `/api/records/tasks/${task.id}/relationships`)).body.source, "human", "the task is not shown as a website request");
    assert.equal(await works(), 1);
    assert.doesNotMatch(`${task.title} ${task.description}`, /inbound/i, "a person staff added is not an inbound request");
    for (const role of ["agent", "admin"]) {
      const key = randomUUID(), again = await add(key, role);
      assert.equal(again.status, 200, JSON.stringify(again.body));
      assert.equal(again.body.id, id);
      assert.equal(again.body._intakeOutcome, "matched_existing");
      assert.equal(await works(), 1, "no extra task");
      const request = await one("SELECT lifecycle_state,terminal_reason FROM inbound_requests WHERE id=$1", [again.body._handoff.requestId]);
      assert.deepEqual(request, { lifecycle_state: "completed", terminal_reason: "MATCHED_EXISTING_CONTACT" });
      assert.equal(await count("SELECT count(*) n FROM inbound_request_effects WHERE request_id=$1 AND state<>'suppressed'", [again.body._handoff.requestId]), 0);
      const replay = await add(key, role);
      assert.equal(replay.body.id, id);
      assert.equal(replay.body._intakeOutcome, "matched_existing", "a retry still says the person was already saved");
      assert.equal(await works(), 1, "a retry adds none either");
      // The first try stopped after the match was saved and before the request closed.
      await h.pool.query("UPDATE inbound_requests SET contact_id=NULL,lifecycle_state='claimed',terminal_reason=NULL WHERE id=$1", [again.body._handoff.requestId]);
      const resumed = await add(key, role);
      assert.equal(resumed.body._intakeOutcome, "matched_existing", JSON.stringify(resumed.body));
      assert.equal(await works(), 1, "an interrupted try adds none when it is finished");
    }
  });

  await check("reps read earlier texts for their own contacts only", async () => {
    const tag = randomUUID().replaceAll("-", "");
    await contact(agent, "Texted", `own${tag}`); await contact(other, "Texting", `their${tag}`); await contact(null, "Unowned", `none${tag}`);
    process.env.GHL_API_KEY = "fixture-unused"; process.env.GHL_LOCATION_ID = "fixture";
    delete process.env.GHL_PRIVATE_INTEGRATION_TOKEN;
    const inner = globalThis.fetch, asked: string[] = [];
    globalThis.fetch = (async (input: any, init: any) => {
      const url = String(input);
      if (!url.startsWith("https://services.leadconnectorhq.com/")) return inner(input, init);
      const path = url.slice("https://services.leadconnectorhq.com".length); asked.push(path);
      const id = path.match(/^\/conversations\/([^/?]+)/)?.[1];
      return new Response(JSON.stringify(path.includes("/messages") ? { messages: [{ id: "m1", body: `text in ${id}` }] } : { contactId: `${id}${tag}` }), { status: 200 });
    }) as typeof fetch;
    try {
      const read = (role: string, id: string) => h.request(role, "GET", `/api/sms-inbox/thread/${id}`);
      const own = await read("agent", "own");
      assert.equal(own.status, 200, JSON.stringify(own.body));
      assert.equal(own.body.messages[0].body, "text in own");
      asked.length = 0;
      for (const id of ["their", "none", "stranger"]) assert.equal((await read("agent", id)).status, 404, id);
      assert.ok(!asked.some(path => path.includes("/messages")), "no messages are fetched for someone else's contact");
      asked.length = 0;
      assert.equal((await read("agent", "x%2F..%2F..%2Fcontacts%2Fown")).status, 404);
      assert.deepEqual(asked, [], "a crafted conversation id never reaches the provider");
      assert.equal((await read("manager", "their")).status, 200);
      for (const role of ["merchant", "partner", "affiliate"]) assert.equal((await read(role, "own")).status, 403, role);
      assert.equal((await h.request("agent", "GET", "/api/sms-inbox/threads")).status, 403, "the full text list stays with managers");
      assert.equal((await h.request("agent", "POST", "/api/sms-inbox/reply", { conversationId: "own", message: "Hi" })).status, 403);
    } finally { globalThis.fetch = inner; delete process.env.GHL_API_KEY; delete process.env.GHL_LOCATION_ID; }
  });

  await check("My day and the Work badge count only the rep's own tasks", async () => {
    const id = await contact(agent, "Shared"), past = new Date(Date.now() - 86_400_000);
    const before = (await h.request("agent", "GET", "/api/tasks/overdue-count")).body.count;
    const add = async (title: string, assignedTo: string | null) => (await storage.createAuthorityTask({ title, contactId: id, assignedTo, dueDate: past, status: "pending", priority: "normal" } as any, { producer: "human", commandKey: randomUUID() })).id;
    const mine = await add("Mine", ` ${agent.toUpperCase()} `), colleague = await add("Colleague", other), nobody = await add("Nobody", null);
    const day = (await h.request("agent", "GET", "/api/my-day")).body;
    const ids = day.tasksToday.map((task: any) => task.id);
    assert.deepEqual([mine, colleague, nobody].map(task => ids.includes(task)), [true, false, false]);
    assert.equal(day.taskQueue.total, ids.length);
    assert.equal(day.taskQueue.othersTotal, 2, "the rest are counted for the separate link");
    assert.equal((await h.request("agent", "GET", "/api/tasks/overdue-count")).body.count, before + 1);
    assert.ok((await h.request("manager", "GET", "/api/tasks/overdue-count")).body.count >= 3, "managers still see the whole team");
    assert.ok((await h.request("agent", "GET", "/api/tasks")).body.some((task: any) => task.id === colleague), "the full task list still shows them");
  });
  assert.equal(h.externalCalls(), 0, "no provider was called");
  assert.deepEqual(failures, []);
  console.log("PASS rep follow-up work");
} finally { await h.close(); }
