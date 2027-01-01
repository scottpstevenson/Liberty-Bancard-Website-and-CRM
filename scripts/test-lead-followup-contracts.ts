#!/usr/bin/env tsx
/** Lead follow-up: wording, clock and schedule rules. Pure: no database, queue, network or provider. */
import assert from "node:assert/strict";
import {
  LEAD_FOLLOWUP_DEFAULTS, LEAD_FOLLOWUP_STEPS, addStaffedMinutes, alertMessage, alertsDue, firstEmail, isStaffedTime, leadAnswers, leadInterest, nextStep,
  parseLeadFollowupSettings, safeBusinessName, safeFirstName, stepMessage, stopReason, textWindowOpen,
  LEAD_TIP_STEPS, leadFollowupInputSchema, tipsFit, type LeadFacts, type LeadMessageInput,
} from "../shared/lead-followup";
import { META_CHOICES, metaTextAnswer, metaTextCheckboxKey } from "../shared/meta-text-permission";

let checks = 0;
const ok = (v: unknown, m: string) => { assert.ok(v, m); checks++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.deepEqual(a, b, m); checks++; };
const at = (s: string) => new Date(s);
const S = { ...LEAD_FOLLOWUP_DEFAULTS, enabled: true, enabledAt: "2026-12-01T00:00:00Z" };

// ── Off unless switched on, and malformed settings never open it
eq(LEAD_FOLLOWUP_DEFAULTS.enabled, false, "off by default");
eq(LEAD_FOLLOWUP_DEFAULTS.textsEnabled, false, "texts are off by default");
eq(LEAD_FOLLOWUP_DEFAULTS.backupUserId, null, "no backup is invented");
eq(LEAD_FOLLOWUP_DEFAULTS.testOnly, false, "no test is running by default");
for (const bad of [undefined, null, "x", { enabled: "yes" }, { enabled: true }, { enabled: true, enabledAt: "never" }]) {
  eq(parseLeadFollowupSettings(bad).enabled, false, `unusable settings stay off: ${JSON.stringify(bad)}`);
}
eq(parseLeadFollowupSettings(JSON.stringify(S)).enabled, true, "a complete saved setting is read back");

// ── Staffed clock: weekdays 8:00-5:00 New York, across weekends and daylight saving
ok(isStaffedTime(at("2026-12-30T13:00:00Z"), S), "Wed 8:00 AM New York is staffed");
ok(!isStaffedTime(at("2026-12-30T12:59:00Z"), S), "Wed 7:59 AM is not");
ok(isStaffedTime(at("2026-12-30T21:59:00Z"), S), "Wed 4:59 PM is staffed");
ok(!isStaffedTime(at("2026-12-30T22:00:00Z"), S), "Wed 5:00 PM is not");
const half = { ...S, staffedEndHour: 17.5 };
ok(isStaffedTime(at("2026-12-30T22:29:00Z"), half) && !isStaffedTime(at("2026-12-30T22:30:00Z"), half), "a half-hour end time works");
ok(!isStaffedTime(at("2027-01-02T16:00:00Z"), S), "Saturday is not");
ok(!isStaffedTime(at("2026-12-25T16:00:00Z"), S), "Christmas is not");
ok(isStaffedTime(at("2026-07-01T12:00:00Z"), S), "8:00 AM in summer is an hour earlier in UTC");
eq(addStaffedMinutes(at("2026-12-30T15:00:00Z"), 15, S).toISOString(), "2026-12-30T15:15:00.000Z", "15 minutes inside the day");
eq(addStaffedMinutes(at("2026-12-30T21:50:00Z"), 15, S).toISOString(), "2026-12-31T13:05:00.000Z", "4:50 PM runs over to 8:05 AM next day");
eq(addStaffedMinutes(at("2027-01-08T23:00:00Z"), 15, S).toISOString(), "2027-01-11T13:15:00.000Z", "Friday evening waits for Monday 8:15 AM");
const { enabledAt: _since, tipsEnabledAt: _tipsSince, ...typed } = LEAD_FOLLOWUP_DEFAULTS;
ok(leadFollowupInputSchema.safeParse({ ...typed, staffedEndHour: 17.5 }).success, "5:30 PM can be saved");
ok(!leadFollowupInputSchema.safeParse({ ...typed, staffedEndHour: 17.25 }).success, "a quarter hour is refused");

// ── Text hours use the recipient's own clock; an unknown one must be safe coast to coast
ok(textWindowOpen(at("2026-12-30T14:30:00Z"), "America/New_York"), "9:30 AM in New York");
ok(!textWindowOpen(at("2026-12-30T14:30:00Z"), "America/Los_Angeles"), "6:30 AM in Los Angeles is refused");
ok(!textWindowOpen(at("2026-12-30T14:30:00Z"), null), "unknown zone waits until the West Coast is open");
ok(textWindowOpen(at("2026-12-30T18:00:00Z"), null), "unknown zone: 1 PM New York / 10 AM Los Angeles");
ok(textWindowOpen(at("2026-12-30T22:29:00Z"), "America/New_York"), "5:29 PM in New York");
ok(!textWindowOpen(at("2026-12-31T01:00:00Z"), null), "unknown zone: 8 PM New York is refused");
ok(!textWindowOpen(at("2026-12-27T18:00:00Z"), "America/New_York"), "no texts on Sunday");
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
for (const meta of [true, false]) for (const wants of ["costs", "equipment", null] as const) for (const takesPayments of ["in person", "in person and online", null] as const)
  for (const monthlyVolume of ["$100,000 or more", null]) for (const provider of ["Square", null]) for (const notTakingCards of [true, false]) for (const sourceType of ["estimate_form", "general_inquiry"]) {
    const i = input({ sourceType, answers: { meta, wants, takesPayments, monthlyVolume, provider, notTakingCards } });
    const mail = firstEmail(i), label = JSON.stringify(i.answers); all.push([label, `${mail.subject}\n${mail.body}`]);
    for (const step of LEAD_FOLLOWUP_STEPS) for (const channel of step.channels) {
      const m = stepMessage(step.key, channel, i); all.push([`${label}/${step.key}`, `${m.subject ?? ""}\n${m.body}`]);
      if (channel === "sms") ok(m.body.length <= 306 && /^[\x20-\x7e]*$/.test(m.body), `${label} ${step.key} text length and characters`);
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

// ── Form answers are used, never asked for again
const metaRefs = (o: { family?: string; pays?: string; wants?: string; volume?: string | null } = {}) => ({ schema: "wc-inquiry-v1", mode: "general_inquiry",
  attribution: { landingPage: "meta:instant-form/100001" },
  note: [`Meta Instant Form • ${o.family ?? "PROCESSING"}`, "Business: Retail store", `Payments: ${o.pays ?? "In person"}`, `Request: ${o.wants ?? "Compare my costs"}`,
    ...(o.volume === null ? [] : [`Monthly card volume: ${o.volume ?? "$25,000 to under $50,000"}`]), "Meta lead 200001 / form 100001"].join("\n") });
const metaLead = (o: Parameters<typeof metaRefs>[0] = {}) => input({ intent: "processing", answers: leadAnswers({}, metaRefs(o)) });
eq(leadAnswers({}, metaRefs()), { meta: true, wants: "costs", takesPayments: "in person", monthlyVolume: "$25,000 to $50,000", notTakingCards: false, provider: null }, "Meta answers are read");
const quote = firstEmail(metaLead());
eq(quote.subject, "Your card processing quote", "a Meta quote request gets the quote email");
ok(quote.body.includes("our form on Facebook or Instagram") && quote.body.includes("You mentioned that you take payments in person and process $25,000 to $50,000 a month in card sales."), "it repeats what they told us");
ok(!/how do you take payments/i.test(quote.body), "it does not ask what they already answered");
eq(leadInterest(metaLead({ wants: "Choose a terminal or POS" })), "equipment", "a Meta terminal request is about equipment");
eq(leadInterest(metaLead({ family: "FREE_TERMINAL" })), "equipment", "the terminal form is about equipment");
eq(leadInterest(metaLead({ volume: "I’m not taking cards yet" })), "not_taking_cards", "not taking cards yet gets its own email");
ok(!/current fees|statement/i.test(firstEmail(metaLead({ volume: "I’m not taking cards yet" })).body), "nobody without cards is asked for fees or a statement");
ok(!/statement|terminal/i.test(stepMessage("day3", "email", metaLead({ volume: "I’m not taking cards yet" })).body), "nor in the follow-ups");
ok(!/in person or online/.test(stepMessage("day6", "sms", metaLead()).body), "the day 6 text does not ask again");
// The live forms' own payment answers, read Dec 30, 2026.
for (const [pays, out] of [["In person", "in person"], ["Online or by invoice", "online"], ["Both in person and online", "in person and online"], ["I’m getting started", null]] as const) {
  eq(leadAnswers({}, metaRefs({ pays })).takesPayments, out, `live payment answer: ${pays}`);
}
const starting = metaRefs({ pays: "I’m getting started", volume: "I’m not sure" });
eq(leadAnswers({}, starting).notTakingCards, true, "getting started means not taking cards yet");
ok(!/take payments today|using now/.test(firstEmail(input({ intent: "processing", answers: leadAnswers({}, starting) })).body), "someone just starting is not asked what they use today");
ok(!/using now/.test(firstEmail(input({ intent: "equipment", answers: leadAnswers({}, metaRefs({ pays: "I’m getting started", volume: "I’m not sure", wants: "Choose a terminal or POS" })) })).body), "nor when they asked for a terminal");
eq(leadAnswers({}, metaRefs({ pays: "Something else entirely" })).takesPayments, null, "an answer we do not recognize is not repeated");
eq(leadAnswers({}, { ...metaRefs(), attribution: { landingPage: "/contact" } }).meta, false, "a website note cannot pose as a Meta lead");
for (const [raw, out] of [["25000", "about $25,000"], ["$15k-$50k", "$15k to $50k"], ["Under $5k", "under $5k"], ["$150k+", "$150k or more"], ["150k-plus", "$150k or more"], ["under-5k", "under $5k"],
  ["$10,001 - $25,000", "$10,001 to $25,000"], ["lots", null], ["$5", null], ["visit evil.com", null]] as const) {
  eq(leadAnswers({ statedMonthlyVolume: raw }, null).monthlyVolume, out, `volume wording: ${raw}`);
}
eq(leadAnswers({ volumeBand: "25000_99999" }, null).monthlyVolume, "$25,000 to $99,999", "website volume choice is read");
eq(leadAnswers({ volumeBand: "not_processing_yet" }, null).notTakingCards, true, "website: not processing yet");
eq(leadAnswers({ currentProvider: "square" }, null).provider, "Square", "provider is tidied");
for (const p of ["Other", "None", "Not sure", "visit evil.com"]) eq(leadAnswers({ currentProvider: p }, null).provider, null, `provider left out: ${p}`);
ok(/use Square now/.test(firstEmail(input({ sourceType: "estimate_form", answers: leadAnswers({ currentProvider: "square" }, null) })).body), "website answers are used too");

// ── What stops the series
const facts = (over: Partial<LeadFacts> = {}): LeadFacts => ({
  receivedAt: at("2026-12-07T15:00:00Z"), firstEmailAccepted: true, replied: false, booked: false, applied: false, newerRequest: false,
  staffReplied: false, stoppedByStaff: false, dealMovedOn: false, blocked: false, otherLaneActive: false, canText: false, canEmail: true, canTip: false,
  replyCheckReady: true, done: {}, lastTouchAt: at("2026-12-07T15:01:00Z"), touchesLast7Days: 0, ...over });
eq(stopReason(facts()), null, "nothing stops a quiet lead");
for (const key of ["replied", "booked", "applied", "newerRequest", "staffReplied", "stoppedByStaff", "dealMovedOn", "blocked", "otherLaneActive"] as const) {
  ok(stopReason(facts({ [key]: true })), `${key} stops the series`);
  eq(nextStep(facts({ [key]: true }), at("2026-12-10T16:00:00Z"), S, "America/New_York").kind, "stop", `${key}: nothing is due`);
}

// ── Schedule, simulated minute by minute for the whole series
function run(over: Partial<LeadFacts>, settings = { ...S, textsEnabled: true }, tz: string | null = "America/New_York", days = 25) {
  const f = facts({ ...over, done: {} }); const sent: Array<{ key: string; channel: string; at: Date }> = []; const skipped: string[] = [];
  for (let t = f.receivedAt.getTime(); t < f.receivedAt.getTime() + days * 864e5; t += 5 * 60_000) {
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

// ── Education emails after the two weeks
eq(LEAD_FOLLOWUP_DEFAULTS.tipsEnabled, false, "tips are off by default");
eq(LEAD_TIP_STEPS.map((x) => x.day), [17, 19, 22, 25, 29, 33, 38, 44, 51, 59], "ten tips, day 17 to day 59");
const T = { ...S, textsEnabled: true, tipsEnabled: true, tipsEnabledAt: "2026-12-01T00:00:00Z" };
eq(parseLeadFollowupSettings({ ...S, tipsEnabled: true }).tipsEnabled, false, "tips with no start time are off");
eq(parseLeadFollowupSettings(JSON.stringify(T)).tipsEnabled, true, "saved tips are read back");
eq(parseLeadFollowupSettings(JSON.stringify(Object.fromEntries(Object.entries(S).filter(([k]) => !k.startsWith("tips"))))).enabled, true, "settings saved before tips existed stay on");
const tipKeys = LEAD_TIP_STEPS.map((x) => `${x.key}:email`);
const long = (over: Partial<LeadFacts>, s = T) => run(over, s, "America/New_York", 75);
const tips = long({ canTip: true, canText: true });
eq(tips.line, [...both.line, ...tipKeys], "all ten follow the series");
for (const received of ["2026-12-07T15:00:00Z", "2026-12-11T23:30:00Z", "2026-12-19T03:00:00Z", "2027-01-02T12:00:00Z"]) {
  const s = long({ canTip: true, canText: true, receivedAt: at(received) }).sent;
  eq(s.length, 16, `nothing is dropped over weekends and holidays (${received})`);
  s.forEach((x, i) => {
    ok(isStaffedTime(x.at, S), `${x.key} goes out in working hours`);
    if (i) ok(x.at.getTime() - s[i - 1].at.getTime() >= 20 * 36e5, `${x.key} is not the same day as the one before`);
    ok(s.filter((o) => o.key !== "text1" && o.at <= x.at && x.at.getTime() - o.at.getTime() < 7 * 864e5).length <= 3, "never more than 3 in 7 days with tips");
  });
}
eq(long({ canTip: false, canText: true }).line, both.line, "someone never told about tips gets none");
eq(long({ canTip: true, canText: true }, { ...T, tipsEnabled: false }).line, both.line, "switched off: none");
eq(long({ canTip: true, canText: true }, { ...T, tipsEnabledAt: "2026-12-22T15:00:00Z" }).line, both.line, "nobody already past the last follow-up when tips are switched on");
const coreDone = Object.fromEntries(LEAD_FOLLOWUP_STEPS.map((x) => [x.key, true]));
for (const key of ["replied", "booked", "applied", "newerRequest", "staffReplied", "stoppedByStaff", "dealMovedOn", "blocked", "otherLaneActive"] as const) {
  eq(nextStep(facts({ canTip: true, done: coreDone, [key]: true }), at("2026-12-28T16:00:00Z"), T, null).kind, "stop", `${key}: no tips either`);
}
eq(nextStep(facts({ canTip: true, done: coreDone }), at("2026-12-28T16:00:00Z"), T, null).kind, "send", "otherwise the first tip is due");
const goodbye = stepMessage("day14", "email", input({ tipsFollow: true }));
ok(!/won't keep following up/.test(goodbye.body) && /tips/.test(goodbye.body) && /unsubscribe/.test(goodbye.body), "nobody is told we will stop when tips come next");
ok(/won't keep following up/.test(stepMessage("day14", "email", input()).body), "everyone else still gets the goodbye");
for (const x of LEAD_TIP_STEPS) {
  const m = stepMessage(x.key, "email", input());
  ok(m.subject && !/[{}<>]|undefined/.test(m.subject + m.body) && m.body.startsWith("Hi ") && m.body.endsWith("Liberty Bancard"), `${x.key} is complete`);
}
ok(stepMessage("tip1", "email", input({ businessName: null })).body.includes("what your business is actually paying"), "a missing business name still reads well");
eq([tipsFit(input()), tipsFit(metaLead({ volume: "I’m not taking cards yet" })), tipsFit(input({ sourceType: "general_inquiry", intent: "new_business" }))], [true, false, false], "tips about current fees skip people who take no cards");

// ── People alerts: 15 staffed minutes, then the backup
const need = at("2026-12-30T15:00:00Z");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:01:00Z"), settings: S }), ["owner"], "owner is told right away");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:14:59Z"), settings: S }), ["owner"], "backup is not told early");
eq(alertsDue({ needAt: need, answered: false, now: at("2026-12-30T15:15:00Z"), settings: S }), ["owner", "backup"], "backup is told at 15 minutes");
eq(alertsDue({ needAt: need, answered: true, now: at("2026-12-30T16:00:00Z"), settings: S }), [], "an answered lead alerts nobody");
eq(alertsDue({ needAt: at("2027-01-09T16:00:00Z"), answered: false, now: at("2027-01-10T16:00:00Z"), settings: S }), ["owner"], "weekend time does not count");
eq(alertsDue({ needAt: at("2026-11-01T16:00:00Z"), answered: false, now: need, settings: S }), [], "nothing from before it was switched on");
const alert = { kind: "reply" as const, name: "Maria", businessName: null, minutes: 15, link: "x" };
ok(alertMessage({ ...alert, to: "owner", hasBackup: false }).body.includes("you'll get one reminder"), "with no backup, the owner is told a reminder follows");
ok(alertMessage({ ...alert, to: "owner", hasBackup: true }).body.includes("the backup person is told"), "with a backup, the owner is told that");

// ── The "text me" checkbox on a Facebook or Instagram form: only a plain tick by this person on our exact form
const box = { key: "text_me", text: META_CHOICES.texts, is_required: false, is_checked_by_default: false };
const adsBox = { ...box, key: "share", text: META_CHOICES.ads };
const metaForm = (patch: object = {}, notice: object = {}, b: object = {}) => ({ id: "100001", page_id: "7", status: "ACTIVE",
  legal_content: { custom_disclaimer: { title: META_CHOICES.title, body: { text: META_CHOICES.body }, checkboxes: [{ ...box, ...b }, adsBox], ...notice } }, ...patch });
eq(metaTextCheckboxKey(metaForm(), "100001", "7"), "text_me", "our exact checkbox is recognized");
for (const bad of [null, {}, metaForm({ id: "2" }), metaForm({ page_id: "8" }), metaForm({ status: "ARCHIVED" }), metaForm({ legal_content: undefined }), metaForm({}, { title: "Other" }),
  metaForm({}, { body: { text: "Other" } }), metaForm({}, { checkboxes: [] }), metaForm({}, { checkboxes: [box, box] }), metaForm({}, { checkboxes: [box] }), metaForm({}, { checkboxes: [box, adsBox, adsBox] }), metaForm({}, {}, { key: "share" }), metaForm({}, {}, { is_required: true }),
  metaForm({}, {}, { is_checked_by_default: true }), metaForm({}, {}, { text: "I agree" }), metaForm({}, {}, { key: "" })]) {
  eq(metaTextCheckboxKey(bad, "100001", "7"), null, `not our checkbox: ${JSON.stringify(bad)?.slice(0, 80)}`);
}
const got = at("2026-12-30T15:00:05Z"), want = { leadId: "200001", formId: "100001", key: "text_me", phone: "(305) 555-0177", received: got };
const reply = (is_checked: unknown, patch: object = {}) => ({ id: "200001", form_id: "100001", created_time: "2026-12-30T15:00:00+0000", custom_disclaimer_responses: [{ checkbox_key: "text_me", is_checked }],
  field_data: [{ name: "phone_number", values: ["+13055550177"] }], ...patch });
for (const v of ["1", true]) eq(metaTextAnswer(reply(v), want), { answer: "yes", at: at("2026-12-30T15:00:00Z") }, `ticked: ${v}`);
for (const v of ["", false]) eq((metaTextAnswer(reply(v), want) as { answer: string }).answer, "no", `not ticked: ${JSON.stringify(v)}`);
for (const bad of [null, reply("true"), reply(1), reply(null), reply("1", { id: "9" }), reply("1", { form_id: "9" }), reply("1", { custom_disclaimer_responses: [] }), reply("1", { custom_disclaimer_responses: undefined }),
  reply("1", { custom_disclaimer_responses: [{ checkbox_key: "other", is_checked: "1" }] }), reply("1", { field_data: [{ name: "phone_number", values: ["+13055550178"] }] }), reply("1", { field_data: [] }),
  reply("1", { created_time: "2026-12-28T15:00:00+0000" }), reply("1", { created_time: "x" })]) {
  eq(metaTextAnswer(bad, want), "unclear", `never a yes: ${JSON.stringify(bad)?.slice(0, 90)}`);
}
console.log(`${checks} lead follow-up checks passed`);
