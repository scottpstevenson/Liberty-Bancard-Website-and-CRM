/** The daily screens as a rep, compiled: Done and Later on Home really save, nobody is told to call a person who refused calls, every message in the Inbox can be opened, and a meeting can be recorded. */
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { privateStage3Browser } from "./fixtures/private-stage3-browser";

const h = await stage3BHttpFixture(async (app) => {
  for (const [file, register] of [
    ["contacts", "registerContactsRoutes"], ["crm-operations", "registerCrmOperationsRoutes"], ["activity", "registerActivityRoutes"],
    ["tickets-tasks", "registerTicketsTasksRoutes"], ["notifications", "registerNotificationsRoutes"], ["deals", "registerDealsRoutes"],
    ["my-day", "registerMyDayRoutes"], ["toolkit", "registerToolkitRoutes"], ["inbox", "registerInboxRoutes"], ["nba", "registerNbaRoutes"],
  ]) (await import(`../server/routes/${file}.ts`))[register](app);
  app.use("/api", (_req, res) => res.status(501).json({ message: "Unregistered isolated service" }));
  const { static: serveStatic } = await import("express");
  app.use(serveStatic("dist/public"));
  app.use((_req, res) => res.sendFile("index.html", { root: `${process.cwd()}/dist/public` }));
});
const shots = await mkdtemp(join(tmpdir(), "home-screen-"));
let b: Awaited<ReturnType<typeof privateStage3Browser>> | undefined;
const until = async (check: () => Promise<unknown>, what: string) => {
  for (let n = 0; n < 240; n++) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error(`Not reached: ${what}\n${(await b!.text()).slice(0, 1500)}`);
};
const id = (testId: string) => `[data-testid="${testId}"]`;
const text = (testId: string) => b!.evaluate(`document.querySelector('${id(testId)}')?.innerText ?? null`) as Promise<string | null>;
const insert = async (table: string, row: Record<string, unknown>) => (await h.pool.query(
  `INSERT INTO ${table}(${Object.keys(row).join(",")}) VALUES(${Object.keys(row).map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`, Object.values(row))).rows[0].id as number;
const rep = h.email("agent"), hours = (count: number) => new Date(Date.now() + count * 3_600_000);
const contact = (firstName: string, changes: Record<string, unknown> = {}) => insert("contacts", {
  first_name: firstName, last_name: "Sample", email: `${h.prefix}-${firstName.toLowerCase()}@example.test`, phone: "+18135550101", assigned_to: rep, record_class: "production", ...changes });
const task = (contactId: number, title: string, due: Date) => insert("tasks", {
  title, contact_id: contactId, due_date: due, assigned_to: rep, canonical_assignee: rep, status: "pending", authority_state: "open" });
const saved = async (taskId: number) => (await h.pool.query("SELECT authority_state, due_date FROM tasks WHERE id=$1", [taskId])).rows[0];
const phone = (on: boolean) => b!.call("Emulation.setDeviceMetricsOverride", on
  ? { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } : { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

try {
  const refused = await contact("Dan", { do_not_contact: true }), optedOut = await contact("Olga", { opt_out_status: "opted_out" });
  const noPhone = await contact("Nora", { phone: "" }), open = await contact("Rosa"), last = await contact("Luis");
  const written = await contact("Mia", { email: null });
  const first = await task(refused, "Call back", hours(-96)), rowDone = await task(open, "Call about the quote", hours(-72));
  const rowLater = await task(last, "Call about the terminal", hours(-48)), cannotEmail = await task(written, "Email the forms", hours(-24));

  await h.pool.query("UPDATE users SET tour_completed_at=NOW() WHERE id=$1", [h.userId("agent")]);
  b = await privateStage3Browser(h.base, "", h.originalFetch, shots, { realInput: true });
  await b.navigate("/login"); await b.waitFor(/Sign In/);
  await b.set(id("input-email"), rep); await b.set(id("input-password"), h.password);
  await b.evaluate("localStorage.setItem('liberty_setup_notice_hidden','true');localStorage.setItem('libertycrm_tour_completed','true');localStorage.setItem('prefer_desktop','true')");
  await b.click(id("button-login"));
  await until(async () => /Dan Sample/.test((await text("queue-next")) ?? ""), "the most urgent line comes first");

  const heading = () => b!.evaluate(`document.querySelector('${id("queue-next")} h2').innerText`);
  assert.equal(await heading(), "Dan Sample", "the heading does not say to call someone who refused calls");
  assert.match((await text("queue-next"))!, /Do not call/);

  // A line further down
  await b.click(`[data-testid^="queue-done-"][aria-label*="Rosa Sample"]`);
  await until(async () => (await saved(rowDone)).authority_state === "completed", "Done on a line finishes its task");
  await until(async () => !/Rosa Sample/.test((await text("what-to-do-next")) ?? ""), "a finished line leaves the list");
  await b.click(`[data-testid^="queue-later-"][aria-label*="Luis Sample"]`);
  await until(async () => (await saved(rowLater)).due_date > new Date(), "Later on a line moves its task to a coming day");
  assert.equal((await saved(rowLater)).authority_state, "open");

  // The top card
  await b.click(`${id("queue-next")} [data-testid^="queue-done-"]`);
  await until(async () => (await saved(first)).authority_state === "completed", "Done on the top card finishes its task");
  await until(async () => /Mia Sample/.test((await text("queue-next")) ?? ""), "the next person moves up");
  assert.equal(await heading(), "Mia Sample", "nor does it say to email someone without an address");
  await b.click(`${id("queue-next")} [data-testid^="queue-later-"]`);
  await until(async () => (await saved(cannotEmail)).due_date > new Date(), "Later on the top card moves its task");
  assert.doesNotMatch(await b.text(), /Not saved/);

  // Inbox: one row for a person, and each of their messages can still be opened
  for (const [n, body] of ["Newest words", "Middle words", "Oldest words"].entries()) await h.pool.query(
    "INSERT INTO audit_logs(action,entity_type,entity_id,details,created_at) VALUES('inbound_email_received','contact',$1,$2::jsonb,NOW()-($3||' hours')::interval)", [open, JSON.stringify({ body, channel: "email" }), String(n + 1)]);
  await b.navigate("/dashboard/comms-hub?channel=email");
  const rows = () => b!.evaluate(`document.querySelectorAll('[data-testid^="inbox-item-"]').length`);
  await until(async () => await rows() === 1, "three messages from one person are one row");
  await b.click('[data-testid^="mail-earlier-"]');
  await until(async () => await rows() === 3, "the earlier messages are listed");
  for (const [place, words] of [[1, "Middle words"], [2, "Oldest words"], [0, "Newest words"]] as const) {
    const item = await b.evaluate(`document.querySelectorAll('[data-testid^="inbox-item-"]')[${place}].dataset.testid`);
    await b.click(id(item));
    await until(async () => ((await text("selected-source-message")) ?? "").includes(words), `${words} opens`);
  }

  // A meeting, email or text can be recorded from the contact, once each
  await insert("agents", { user_id: h.userId("agent"), first_name: "Riley", last_name: "Rep", email: rep });
  await b.navigate(`/dashboard/contacts/${open}`);
  await until(() => b!.evaluate(`!!document.querySelector('${id("contact-more-actions")}')`), "contact page");
  await b.click(id("contact-more-actions"));
  await until(() => b!.evaluate(`!!document.querySelector('${id("menu-log-contact")}')`), "the menu offers it");
  await b.click(id("menu-log-contact"));
  await until(() => b!.evaluate(`(()=>{const e=document.querySelector('${id("contact-log-meeting")}');return !!e&&getComputedStyle(e).pointerEvents!=='none'&&!e.closest('[role=dialog]').getAnimations().some(a=>a.playState==='running')})()`), "the form opens and can be used");
  await b.click(id("contact-log-meeting"));
  await b.set(id("textarea-contact-log-notes"), "Met at the shop");
  await b.click(id("button-save-contact-log"));
  await until(async () => /You met them/.test((await text("contact-latest")) ?? "") && /Met at the shop/.test((await text("contact-latest")) ?? ""), "the meeting shows in the history as a meeting");
  assert.deepEqual((await h.pool.query("SELECT outcome, summary FROM call_logs WHERE contact_id=$1", [open])).rows, [{ outcome: "meeting", summary: "Met at the shop" }]);
  assert.equal((await h.pool.query("SELECT last_contact_channel FROM contacts WHERE id=$1", [open])).rows[0].last_contact_channel, "meeting");

  // The pause note never offers a call that is not allowed or not possible
  const notes: [number, string | null][] = [
    [open, "Texts and emails are paused. You can still call."], [noPhone, "Texts and emails are paused."], [optedOut, null], [refused, null]];
  for (const [base, note] of [["/dashboard/contacts", "outbound-pause-status"], ["/mobile/contacts", "contact-pause-reason"]] as const) {
    await phone(base.startsWith("/mobile"));
    for (const [contactId, expected] of notes) {
      await b.navigate(`${base}/${contactId}`);
      if (expected) await until(async () => (await text(note)) === expected, `${base}/${contactId}: ${expected}`);
      else {
        await until(async () => /do not contact|opted out/i.test(await b!.text()), "the refusal is shown");
        assert.equal(await text(note), null, `${base}: no pause note for someone who refused everything`);
        assert.doesNotMatch(await b.text(), /You can still call/);
      }
    }
  }
  assert.equal(b.exceptions.length, 0, JSON.stringify(b.exceptions));
  console.log("PASS daily screens: Done and Later save, no refused calls, every message opens, a meeting is recorded");
} finally { await b?.close(); await h.close(); }
process.exit(0);
