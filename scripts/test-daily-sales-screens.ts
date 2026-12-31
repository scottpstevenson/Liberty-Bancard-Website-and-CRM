/** The plain rules behind the daily sales screens: tabs, times, search, the inbox, one task form, sequences and the email editor. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

process.env.DATABASE_URL ??= "postgresql://ci-static:ci-static@127.0.0.1:1/ci_static?connect_timeout=1";
const dom = new JSDOM("<html><body></body></html>");
Object.assign(globalThis, { document: dom.window.document, window: dom.window });
const { CALL_RESULTS, SPOKE_RESULTS, callOutcomeLabel, classifyCallOutcome } = await import("../shared/call-outcomes");
const { pauseNote } = await import("../shared/contact-reach");
const { followUpAt, moveLaterLabel } = await import("../shared/follow-up-at");
const { eventTimeText } = await import("../client/src/lib/event-time");
const { contactTabs, contactTabsFor, everyViewHasATab } = await import("../client/src/lib/contact-tabs");
const { closeSpellings } = await import("../server/services/search-match");
const { oneLinePerPerson } = await import("../client/src/lib/mail-format");
const { actionForTitle } = await import("../server/services/home-queue");
const { hasTags, isSimpleMessage, linkTarget, messageHtml, paragraphsFromText, SEQUENCE_FIELDS, TEMPLATE_FIELDS } = await import("../client/src/lib/message-html");
const { matchesSequence, pageOf, sequenceState, sequenceSummary } = await import("../client/src/lib/sequence-list");
const read = (path: string) => readFileSync(path, "utf8");

// Calls: one list, and what reports count
assert.deepEqual(CALL_RESULTS.map((item) => classifyCallOutcome(item.value)), ["no_answer", "voicemail", "human_conversation", "other", "other", "other"]);
assert.ok(SPOKE_RESULTS.every((item) => classifyCallOutcome(item.value) === "human_conversation"), "every kind of conversation counts as one");
assert.equal(callOutcomeLabel("Connected - Needs Proposal"), "We spoke, wants quote");
assert.equal(callOutcomeLabel("Voicemail"), "Left a voicemail", "an older result still reads as words");

// Times: business days, never the reader's clock
const friday = new Date("2026-12-26T02:30:00Z"), tuesday = new Date("2026-12-22T15:00:00Z");
assert.deepEqual([followUpAt(1, friday), moveLaterLabel(friday)], ["2026-12-28T09:00", "Move to Monday"]);
assert.deepEqual([followUpAt(1, tuesday), moveLaterLabel(tuesday)], ["2026-12-23T09:00", "Move to tomorrow"]);
assert.deepEqual(["2026-12-22T13:18:00Z", "2026-12-22T03:00:00Z", "2026-12-18T20:07:00Z", "2026-12-03T20:00:00Z", "2024-12-03T20:00:00Z"].map((at) => eventTimeText(at, tuesday).replace(/\u202f/g, " ")),
  ["today 8:18 AM", "yesterday 10:00 PM", "Fri 3:07 PM", "Dec 3", "Dec 3, 2024"]);

// The pause note says "You can still call" only when that is true
const phone = "+18135550101";
assert.equal(pauseNote({ phone }), "Texts and emails are paused. You can still call.");
assert.equal(pauseNote({ phone, unsubscribeStatus: "unsubscribed" }), "Texts and emails are paused. You can still call.", "a refusal of email does not stop a call");
assert.equal(pauseNote({ phone: null }), "Texts and emails are paused.", "nobody can call without a number");
assert.equal(pauseNote({ phone, doNotContact: true }), null);
assert.equal(pauseNote({ phone, optOutStatus: "opted_out" }), null, "someone who refused everything is not offered a call");

// Contact page: seven tabs, five on a phone, and no old link without a tab
assert.ok(everyViewHasATab);
assert.deepEqual(contactTabs(false).map((tab) => tab.label), ["Summary", "Communications", "Activity", "Deals", "Files", "Support", "Details"]);
assert.equal(contactTabs(true).length, 5);
assert.deepEqual(new Set(contactTabs(true).flatMap((tab) => tab.views)), new Set(contactTabs(false).flatMap((tab) => tab.views)), "a phone keeps every section");
assert.deepEqual(contactTabsFor(false, ["overview", "tickets"]).map((tab) => tab.key), ["summary", "support"], "a tab with nothing this account may see is left out");

// Search: one mistake in a name, and nothing else
const close = (typed: string, name: string) => { const patterns = closeSpellings(typed); return !!patterns && patterns.every((pattern) => new RegExp(pattern.replace(/\\m/g, "\\b").replace(/\\M/g, "\\b")).test(name.toLowerCase())); };
assert.ok(close("Fernadez", "Sofia Fernandez") && close("Sofai", "Sofia Fernandez"), "a missing or swapped letter still finds the person");
assert.ok(!close("Fernadez", "Marcus Bell"), "a different name is not a close spelling");
for (const typed of ["813", "ab", "a@b.co", "(813) 555-0101", ""]) assert.equal(closeSpellings(typed), null, `${typed} is not a misspelled name`);

// Inbox: one line for each person, unread while any message is
const mail = (id: string, person: string | null, unread = false) => ({ id, person, unread, sender: "", subject: "", preview: "", at: null });
assert.deepEqual(oneLinePerPerson([mail("3", "a"), mail("2", "b"), mail("1", "a", true), mail("0", null), mail("x", null)]).map((row) => [row.id, row.ids, row.unread]),
  [["3", ["3", "1"], true], ["2", ["2"], false], ["0", ["0"], false], ["x", ["x"], false]]);
assert.deepEqual(oneLinePerPerson([mail("3", "a"), mail("1", "a", true)])[0].earlier.map((row) => [row.id, row.unread]), [["1", true]], "the line keeps the earlier messages, so each can be opened");

// Home: what the main button does
assert.deepEqual(["Email the quote", "Send statement request", "Call Sofia", "Emailed list check", "Follow up"].map(actionForTitle), ["email", "email", "call", "call", "call"]);

// Email editor: what is saved is only the allowed text, and a designed email is never flattened
const box = (html: string) => { const node = document.createElement("div"); node.innerHTML = html; return messageHtml(node as any); };
assert.equal(box('<p>Hi <span data-field="firstName">First name</span>, a &lt; b &amp; c</p><p><b>Bold</b> <i>it</i></p>'), "<p>Hi {{firstName}}, a &lt; b &amp; c</p><p><strong>Bold</strong> <em>it</em></p>");
assert.equal(box("loose<div>second</div><ul><li>One</li></ul>"), "<p>loose</p><p>second</p><ul><li>One</li></ul>");
assert.equal(box('<p><a href="javascript:alert(1)" onclick="x()">bad</a><script>alert(1)</script><img src=x onerror=alert(1)></p>').replace("alert(1)", ""), "<p>bad</p>", "a script, an image and an unsafe link never survive");
assert.equal(box("<p><br></p>"), "", "an empty box saves nothing");
for (const saved of ["<p>Hi {{firstName}},</p><ul><li><strong>Fees</strong></li></ul>", '<p><a href="{{calendarLink}}">Pick a time</a><br>Thanks</p>', "<p>2 &lt; 3 &amp; 4</p>",
  '<p><a href="https://a.test/?x=1&amp;y=2">Page</a> <a href="tel:+18135550000">Call us</a></p>']) {
  assert.ok(isSimpleMessage(saved)); assert.equal(box(saved), saved, "a saved message comes back exactly as it was");
}
for (const designed of ['<table><tr><td>x</td></tr></table>', '<p style="color:red">x</p>', "<!-- note --><p>x</p>", '<a href="x" class="button">x</a>', "<style>p{}</style>", "<p>x</p", "<h2>Title</h2>",
  '<p><a href="sms:+18135550000">text us</a></p>', '<p><a href="[GOOGLE_REVIEW_LINK]">Review us</a></p>', '<p><a href="/pricing">Prices</a></p>']) assert.ok(!isSimpleMessage(designed), `${designed} opens as HTML`);
assert.ok(!hasTags("a < b") && hasTags("<p>x</p>"));
assert.equal(paragraphsFromText("Hi\nthere\n\nA < B"), "<p>Hi<br>there</p><p>A &lt; B</p>");
assert.deepEqual(["libertybancard.com/x", "sam@example.test", "{{calendarLink}}", "https://a.test", "javascript:alert(1)", "two words", "data:text/html,x"].map(linkTarget),
  ["https://libertybancard.com/x", "mailto:sam@example.test", "{{calendarLink}}", "https://a.test", null, null, null]);
const sender = read("server/services/sequence-step-interpolation.ts"), templates = read("server/services/message-token-registry.ts");
for (const field of SEQUENCE_FIELDS) assert.ok(new RegExp(`\\b${field.token}\\b`).test(sender), `a sequence can fill in ${field.label}`);
for (const field of TEMPLATE_FIELDS) assert.ok(new RegExp(`\\b${field.token}\\b`).test(templates), `a template can fill in ${field.label}`);

// Sequence list
const row = { name: "Restaurant welcome", description: "New places", status: "paused", totalSteps: 5, stepKinds: ["call", "email", "call_reminder"] };
assert.equal(sequenceSummary(row), "Email and calls, 5 steps");
assert.equal(sequenceSummary({ name: "x", totalSteps: 1, stepKinds: ["task", "sms", "email"] }), "Email, text and tasks, 1 step");
assert.equal(sequenceSummary({ name: "x", totalSteps: 0 }), "No steps yet");
assert.deepEqual([sequenceState(row), sequenceState({ ...row, totalSteps: 0 }), sequenceState(row, "missing"), sequenceState({ ...row, status: "draft", totalSteps: 0 }), sequenceState({ ...row, status: "active" }), sequenceState({ ...row, retiredAt: "2026-01-01" }, "missing")].map((state) => [state.label, state.tone, !!state.reason]),
  [["Paused", "quiet", false], ["Needs a fix", "fix", true], ["Needs a fix", "fix", true], ["Draft", "quiet", false], ["Active", "on", false], ["Retired", "quiet", false]]);
assert.ok(matchesSequence(row, "welcome REST") && matchesSequence(row, "places") && !matchesSequence(row, "salon"));
const many = Array.from({ length: 61 }, (_, index) => index);
assert.deepEqual([pageOf(many, 1), pageOf(many, 3), pageOf(many, 9), pageOf([], 2)].map(({ page, pages, rows, from, to }) => [page, pages, rows.length, from, to]), [[1, 3, 25, 1, 25], [3, 3, 11, 51, 61], [3, 3, 11, 51, 61], [1, 1, 0, 0, 0]]);
assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(read("client/src/components/crm/MessageEditor.tsx")), "the editor never writes saved HTML into the page");

console.log("PASS daily sales screens: calls, times, tabs, search, inbox, email editor and sequence list");
process.exit(0);
