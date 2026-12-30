#!/usr/bin/env tsx
/** Lead follow-up: wording, clock and schedule rules. Pure: no database, queue, network or provider. */
import assert from "node:assert/strict";
import {
  LEAD_FOLLOWUP_DEFAULTS, LEAD_FOLLOWUP_STEPS, addStaffedMinutes, alertsDue, firstEmail, isStaffedTime, leadInterest, nextStep,
  parseLeadFollowupSettings, safeBusinessName, safeFirstName, stepMessage, stopReason, textWindowOpen,
  type LeadFacts, type LeadMessageInput,
} from "../shared/lead-followup";

let checks = 0;
const ok = (v: unknown, m: string) => { assert.ok(v, m); checks++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); checks++; };
const at = (s: string) => new Date(s);
const S = { ...LEAD_FOLLOWUP_DEFAULTS, enabled: true, enabledAt: "2026-12-01T00:00:00Z" };

// ── Off unless switched on, and malformed settings never open it
eq(LEAD_FOLLOWUP_DEFAULTS.enabled, false, "off by default");
eq(LEAD_FOLLOWUP_DEFAULTS.textsEnabled, false, "texts are off by default");
eq(LEAD_FOLLOWUP_DEFAULTS.backupUserId, null, "no backup is invented");
for (const bad of [undefined, null, "x", { enabled: "yes" }, { enabled: true }, { enabled: true, enabledAt: "never" }]) {
  eq(parseLeadFollowupSettings(bad).enabled, false, `unusable settings stay off: ${JSON.stringify(bad)}`);
}
eq(parseLeadFollowupSettings(JSON.stringify(S)).enabled, true, "a complete saved setting is read back");

// ── Staffed clock: weekdays 9-5 New York, across weekends and daylight saving
ok(isStaffedTime(at("2026-12-30T14:00:00Z"), S), "Wed 9:00 AM New York is staffed");
ok(!isStaffedTime(at("2026-12-30T13:59:00Z"), S), "Wed 8:59 AM is not");
ok(!isStaffedTime(at("2026-12-30T22:00:00Z"), S), "Wed 5:00 PM is not");
ok(!isStaffedTime(at("2027-01-02T16:00:00Z"), S), "Saturday is not");
ok(!isStaffedTime(at("2026-12-25T16:00:00Z"), S), "Christmas is not");
ok(isStaffedTime(at("2026-07-01T13:00:00Z"), S), "9:00 AM in summer is an hour earlier in UTC");
eq(addStaffedMinutes(at("2026-12-30T15:00:00Z"), 15, S).toISOString(), "2026-12-30T15:15:00.000Z", "15 minutes inside the day");
eq(addStaffedMinutes(at("2026-12-30T21:50:00Z"), 15, S).toISOString(), "2026-12-31T14:05:00.000Z", "4:50 PM runs over to 9:05 AM next day");
eq(addStaffedMinutes(at("2027-01-08T23:00:00Z"), 15, S).toISOString(), "2027-01-11T14:15:00.000Z", "Friday evening waits for Monday 9:15 AM");

// ── Text hours use the recipient's own clock; an unknown one must be safe coast to coast
ok(textWindowOpen(at("2026-12-30T14:30:00Z"), "America/New_York"), "9:30 AM in New York");
ok(!textWindowOpen(at("2026-12-30T14:30:00Z"), "America/Los_Angeles"), "6:30 AM in Los Angeles is refused");
ok(!textWindowOpen(at("2026-12-30T14:30:00Z"), null), "unknown zone waits until the West Coast is open");
ok(textWindowOpen(at("2026-12-30T18:00:00Z"), null), "unknown zone: 1 PM New York / 10 AM Los Angeles");
ok(!textWindowOpen(at("2026-12-30T22:30:00Z"), null), "unknown zone: after 5 PM New York is refused");
ok(!textWindowOpen(at("2026-12-30T18:00:00Z"), "Not/AZone"), "an unreadable zone never opens the window");

// ── Names typed by strangers cannot turn our email into someone else's message
eq(safeFirstName("maria"), "Maria", "lower case name is tidied");
eq(safeFirstName("Mary Ann Lopez"), "Mary", "first word only");
eq(safeFirstName("O'Neil"), "O'Neil", "apostrophe kept");
eq(safeFirstName("José"), "José", "accents kept");
for (const bad of ["", "  ", null, "http://x.co", "win$1000", "a".repeat(40), "test123", "Unknown", "N/A"]) eq(safeFirstName(bad), null, `unusable first name: ${bad}`);
eq(safeBusinessName("Rosa's Kitchen & Bar"), "Rosa's Kitchen & Bar", "business name kept");
eq(safeBusinessName("7-Eleven #204"), "7-Eleven #204", "short numbers kept");
for (const bad of ["visit evil.com now", "call 305 555 0100", "a@b.co", "https://x", "x\nBcc: y", "Free <b>", "N/A", "none", "y".repeat(61)]) eq(safeBusinessName(bad), null, `unusable business: ${bad}`);

// ── Every request type has its own first email, and none claims more than the person did
const input = (over: Partial<LeadMessageInput> = {}): LeadMessageInput => ({
  sourceType: "general_inquiry", intent: null, firstName: "Maria", businessName: "Rosa's Kitchen", statementReceived: false, senderFirstName: "Scott", ...over });
const types = ["estimate_form", "get_started_form", "callback_form", "free_analysis", "statement_upload", "integration_request", "equipment_inquiry", "general_inquiry", "partner_form", "partner_portal", "something_new"];
const all: Array<[string, string]> = [];
for (const sourceType of types) for (const intent of [null, "processing", "equipment", "new_business"]) {
  for (const person of [{}, { firstName: null, businessName: null }]) {
    const i = input({ sourceType, intent, ...person, statementReceived: sourceType === "statement_upload" });
    const mail = firstEmail(i); all.push([`${sourceType}/${intent}/email1`, `${mail.subject}\n${mail.body}`]);
    for (const step of LEAD_FOLLOWUP_STEPS) for (const channel of step.channels) {
      const m = stepMessage(step.key, channel, i);
      all.push([`${sourceType}/${intent}/${step.key}/${channel}`, `${m.subject ?? ""}\n${m.body}`]);
      if (channel === "sms") {
        ok(m.body.includes("Liberty Bancard") && m.body.endsWith("Reply STOP to opt out."), `${step.key} text names us and says how to stop`);
        ok(m.body.length <= 306, `${step.key} text fits two segments (${m.body.length})`);
        ok(/^[\x20-\x7e]*$/.test(m.body.replace(/José/g, "")), `${step.key} text uses plain characters`);
      } else ok(!!m.subject && !/STOP/.test(m.body), `${step.key} email has a subject and no text footer`);
    }
  }
}
for (const [label, text] of all) {
  ok(!/\{\{|undefined|null|\[object| {2}|\.\.(?!\.)/.test(text), `${label}: no leftovers in wording`);
  ok(!/guarantee|lowest|approved|save \d|\d+%|within \d+ (minutes|hours)|free of charge/i.test(text), `${label}: no promise`);
  ok(!/attach|email (me|us) (your|the) (statement|document)|bank (letter|details)/i.test(text), `${label}: never asks for documents by reply`);
}
ok(/it came through fine/i.test(firstEmail(input({ sourceType: "statement_upload", statementReceived: true })).body), "statement email says we have it");
ok(!/statement/i.test(firstEmail(input({ sourceType: "estimate_form" })).body), "an estimate never implies a statement was sent");
ok(!/upload/i.test(stepMessage("day3", "email", input({ sourceType: "statement_upload", statementReceived: true })).body), "a person who sent a statement is not asked again");
ok(/libertybancard\.com\/upload-statement/.test(stepMessage("day3", "email", input()).body), "others get the secure upload link");
eq(leadInterest(input({ sourceType: "general_inquiry", intent: "equipment" })), "equipment", "stated interest decides the wording");
ok(firstEmail(input({ firstName: null })).body.startsWith("Hi there,"), "missing name falls back");

// ── What stops the series
const facts = (over: Partial<LeadFacts> = {}): LeadFacts => ({
  receivedAt: at("2026-12-07T15:00:00Z"), firstEmailAccepted: true, replied: false, booked: false, applied: false, newerRequest: false,
  staffReplied: false, stoppedByStaff: false, dealMovedOn: false, blocked: false, otherLaneActive: false, canText: false, canEmail: true,
  replyCheckReady: true, done: {}, lastTouchAt: at("2026-12-07T15:01:00Z"), touchesLast7Days: 0, ...over });
eq(stopReason(facts()), null, "nothing stops a quiet lead");
for (const key of ["replied", "booked", "applied", "newerRequest", "staffReplied", "stoppedByStaff", "dealMovedOn", "blocked", "otherLaneActive"] as const) {
  ok(stopReason(facts({ [key]: true })), `${key} stops the series`);
  eq(nextStep(facts({ [key]: true }), at("2026-12-10T16:00:00Z"), S, "America/New_York").kind, "stop", `${key}: nothing is due`);
}

// ── Schedule, simulated minute by minute for the whole series
function run(over: Partial<LeadFacts>, settings = { ...S, textsEnabled: true }, tz: string | null = "America/New_York") {
  const f = facts({ ...over, done: {} }); const sent: Array<{ key: string; channel: string; at: Date }> = []; const skipped: string[] = [];
  for (let t = f.receivedAt.getTime(); t < f.receivedAt.getTime() + 25 * 864e5; t += 5 * 60_000) {
    const now = new Date(t);
    f.touchesLast7Days = sent.filter(s => s.key !== "text1" && t - s.at.getTime() < 7 * 864e5).length;
    const n = nextStep(f, now, settings, tz);
    if (n.kind === "send") { sent.push({ key: n.step, channel: n.channel, at: now }); f.done[n.step] = true; f.lastTouchAt = now; }
    if (n.kind === "skip") { skipped.push(n.step); f.done[n.step] = true; }
  }
  return { sent, skipped, line: sent.map(s => `${s.key}:${s.channel}`) };
}
const both = run({ canText: true });
eq(both.line, ["text1:sms", "day1:sms", "day3:email", "day6:sms", "day10:email", "day14:email"], "consented lead: full series");
ok(both.sent[0].at.getTime() - at("2026-12-07T15:00:00Z").getTime() <= 5 * 60_000, "first text goes right away inside text hours");
const mailOnly = run({ canText: false });
eq(mailOnly.line, ["day1:email", "day3:email", "day10:email", "day14:email"], "no text permission: email only");
eq(mailOnly.skipped, ["text1", "day6"], "text-only steps are skipped, not converted");
eq(run({ canText: true }, S).line, mailOnly.line, "texts switched off: email only even with permission");
eq(run({ canText: true, canEmail: false }).line, ["text1:sms", "day1:sms", "day6:sms"], "no usable email: texts only");
for (const r of [both, mailOnly, run({ canText: true, receivedAt: at("2026-12-11T23:30:00Z") }), run({ canText: true, receivedAt: at("2026-12-19T03:00:00Z") }, undefined, null)]) {
  r.sent.forEach((s, i) => {
    ok(isStaffedTime(s.at, S), `${s.key} is sent on a working day in hours (${s.at.toISOString()})`);
    if (i) ok(s.at.getTime() - r.sent[i - 1].at.getTime() >= 20 * 36e5, `${s.key} is not the same day as the one before`);
    const week = r.sent.filter(o => o.key !== "text1" && o.at <= s.at && s.at.getTime() - o.at.getTime() < 7 * 864e5).length;
    ok(week <= 3, "never more than 3 in 7 days");
  });
}
eq(nextStep(facts({ firstEmailAccepted: false, done: { text1: true } }), at("2026-12-10T16:00:00Z"), S, null).kind, "wait", "no follow-up before the first email went out");
eq(nextStep(facts({ replyCheckReady: false, done: { text1: true } }), at("2026-12-08T16:00:00Z"), S, null).kind, "wait", "no follow-up while replies cannot be seen");
eq(nextStep(facts({ touchesLast7Days: 3, done: { text1: true } }), at("2026-12-08T16:00:00Z"), S, null).kind, "wait", "waits for the weekly limit");
eq(nextStep(facts({ done: { text1: true } }), at("2026-12-30T16:00:00Z"), S, null).kind, "skip", "a step that is days late is dropped, not sent in a burst");
eq(nextStep(facts({ receivedAt: at("2026-11-30T15:00:00Z") }), at("2026-12-02T16:00:00Z"), S, null).kind, "stop", "leads from before it was switched on are left alone");

// ── People alerts: 15 staffed minutes, then the backup
const need = at("2026-12-30T15:00:00Z");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:01:00Z"), settings: S }), ["owner"], "owner is told right away");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:14:59Z"), settings: S }), ["owner"], "backup is not told early");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:15:00Z"), settings: S }), ["owner", "backup"], "backup is told at 15 minutes");
eq(alertsDue({ needAt: need, answered: true, now: at("2026-12-30T16:00:00Z"), settings: S }), [], "an answered lead alerts nobody");
eq(alertsDue({ needAt: at("2027-01-09T16:00:00Z"), answered: false, now: at("2027-01-10T16:00:00Z"), settings: S }), ["owner"], "weekend time does not count");
eq(alertsDue({ needAt: at("2026-11-01T16:00:00Z"), answered: false, now: need, settings: S }), [], "nothing from before it was switched on");
console.log(`${checks} lead follow-up checks passed`);
