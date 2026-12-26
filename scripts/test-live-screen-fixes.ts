/**
 * The Directory, task page, email, contact page and Trash read in plain words, tell the owner what to do next, and never
 * ask for a reason to delete something that can be restored. Pure functions and source checks; no database or provider.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainTaskText, taskTextLinks } from "../shared/task-text";
import { taskNextStep } from "../shared/task-next-step";
import { contactReach, reachReasons } from "../shared/contact-reach";
import { consentState } from "../client/src/lib/contact-header-presentation";
import { NO_REASON, writtenReason } from "../shared/trash-note";
import { directoryHref, directoryMatch, directoryName, directoryReasons, directoryStatus, type DirectoryRow } from "../client/src/lib/directory-words";
import { messageParts } from "../client/src/lib/message-text";
import { calendarDay, ownershipEventLabel, ownershipEventTypes, todayForInput } from "../client/src/lib/ownership-events";
import { companyChangeLabel } from "../client/src/lib/company-changes";

let checks = 0;
const eq = (a: unknown, b: unknown, message: string) => { assert.deepEqual(a, b, message); checks++; };
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const read = (file: string) => readFileSync(file, "utf8");
const CODE = /[a-z]_[a-z]|[A-Z]{3,}_/;

// Directory
const row: DirectoryRow = { kind: "contact", source_id: 12, label: "fixture@example.test", score: 60, decision: "review", reason: "reviewable", person: "Fixture Person",
  company: null, title: "Owner", company_id: null, suggested_id: 4, business_name: "Fixture Cafe", primary_contact: null, representative_id: 12, shared_email_group: null,
  record_class: "production", leadership: true, name_match: true, domain_match: false };
eq(directoryName(row), "Fixture Person", "a person is listed by name");
eq(directoryName({ ...row, person: null, label: " " }), "Unnamed record", "a blank row still has a name to click");
eq(directoryStatus(row), { label: "Ready to review", tone: "good" }, "a status is a plain phrase");
eq(directoryStatus({ reason: "something_new" }).label, "Needs a look", "a status added later never shows its code");
eq(directoryMatch(row), "Could be Fixture Cafe", "a possible business is named");
eq(directoryReasons(row), "Leadership title, name in email", "the score is explained in words");
eq([directoryHref(row), directoryHref({ kind: "business", source_id: 4 })], ["/dashboard/contacts/12", "/dashboard/lead-ops/business/4"], "each row opens its own record");
const directory = read("client/src/components/crm/Directory.tsx");
ok(!/>\s*Source\s*</.test(directory), "the Directory has no Source column");

// Task text
const stored = "Inbound equipment_inquiry request (reference ABCD1234). Management assignment review: UNASSIGNED_POLICY_MISSING. Open https://libertybancard.com/dashboard/intake?tab=forms&ref=ABCD1234";
const shown = plainTaskText(stored)!;
ok(!CODE.test(shown) && !shown.includes("http"), "a task never shows a stored code or a raw address");
eq(taskTextLinks(stored).map((link) => [link.label, link.internal]), [["Open request", true]], "the address becomes one named link");

// The next step is one sentence, from recorded facts only
const evidence = (sourceType: string, file: unknown = null) => ({ taskId: 1, state: "linked", request: { sourceType }, file, reason: null }) as never;
const step = (extra: object) => taskNextStep({ status: "pending", evidence: evidence("callback_form"), phone: "+13055550100", email: null, ...extra });
eq(step({}), "Call them back.", "a callback says to call");
ok(/no phone number or email/.test(step({ phone: null })!), "nobody is told to call without a number");
const stopped = contactReach({ doNotContact: true });
ok(/marked do not contact/.test(step({ reach: stopped })!), "a do-not-contact request stops the instruction");
ok(/marked do not contact/.test(step({ reach: stopped, evidence: null })!), "the stop shows even when the request behind the task cannot be read");
eq(step({ email: "a@example.test", evidence: evidence("general_inquiry"), reach: contactReach({ unsubscribeStatus: "unsubscribed" }) }), "Call them to answer their question and find out what they need.", "an unsubscribed person may be called but is never emailed");
ok(/no way left to reach them/.test(step({ phone: null, email: "a@example.test", reach: contactReach({ bounceStatus: "hard" }) })!), "a dead address is not offered as the way to reach them");

const contactRoutes = read("server/routes/contacts.ts");
for (const route of ["suppression-status", "delivery-log"]) ok(/authorizeContactAccess\(req, res, contactId\)/.test(contactRoutes.slice(contactRoutes.indexOf(`app.get("/api/contacts/:id/${route}"`)).slice(0, 420)), `${route} is read only by someone who may open the contact`);

// One rule for call, email and text stops
eq(reachReasons(contactReach({})), [], "nothing recorded is not a stop");
eq(contactReach({ unsubscribeStatus: "unsubscribed" }).call, null, "an email unsubscribe does not stop a call");
for (const facts of [{ optedOutEmail: true }, { optOutStatus: "opted_out" }, { complaintStatus: "reported" }, { emailStatus: "Opted_Out" }]) ok(contactReach(facts).email?.refused, `${JSON.stringify(facts)} is a refusal of email`);
ok(contactReach({ smsConsentStatus: "opted_out" }).text?.refused && contactReach({ smsStatus: "opted_out" }).text?.refused, "a texted STOP is a refusal of texts");
ok(contactReach({ optOutStatus: "opted_out" }).call && !contactReach({ optOutStatus: "opted_out", optOutChannel: "email" }).call, "a general opt-out covers calls; one for email alone does not");
eq(consentState({ consentEmail: true, unsubscribeStatus: "unsubscribed" }, "email").state, "denied", "an unsubscribe wins over an older recorded yes");
eq(step({ evidence: null }), null, "nothing recorded means no invented instruction");
ok(/ask for the statement again/.test(step({ evidence: evidence("statement_upload") })!), "a missing statement says to ask for it");
eq(step({ status: "completed" }), "This task is done. Add a follow-up if there is more to do.", "a finished task says so");

// Email text
const long = `https://links.example.test/${"a".repeat(300)}`;
const parts = messageParts(`Company: general_inquiry\nSee ${long}.`);
ok(parts.some((part) => part.kind === "link" && part.text === "links.example.test" && part.href === long), "a long tracking address shows only its real site");
ok(parts.every((part) => part.text.length < 60), "no part of the address spills across the page");
ok(parts[0].text.startsWith("Request: General inquiry"), "an old alert never shows a form code as a company");
eq(messageParts("javascript:alert(1)").map((part) => part.kind), ["text"], "only web addresses become links");

// Contact page: header and Business card read the same link
const contact = read("client/src/pages/dashboard/ContactDetail.tsx");
const overview = read("client/src/pages/dashboard/contact-detail-tabs/OverviewTab.tsx");
ok(contact.includes('data-testid="contact-business-link"') && contact.includes("relationshipLabel"), "the header says when a business name is not linked");
ok(contact.includes("openCompanyDialog(businessView.enteredName"), "an unlinked business can be linked in one step");
ok(overview.indexOf("<NextSteps ") > 0 && overview.indexOf("<NextSteps ") < overview.indexOf("{latest}</div>"), "next steps come first on a contact");

// A follow-up lands in the owner's list, at a sensible time
const { followUpAt } = await import("../client/src/pages/dashboard/contact-detail-tabs/NextStepsWidget");
const friday = new Date("2026-12-26T02:30:00Z"); // Friday evening in the business zone, already Saturday in UTC
eq([followUpAt(1, friday), followUpAt(3, friday), followUpAt(7, friday)], ["2026-12-28T09:00", "2026-12-28T09:00", "2027-01-01T09:00"], "quick dates use the business day and skip weekends");
const scheduler = read("client/src/pages/dashboard/contact-detail-tabs/NextStepsWidget.tsx");
ok(scheduler.includes("assignedTo: owner.trim()") && contact.includes("taskDraft.assignedTo === null ? contact?.assignedTo : null,fields=>"), "a follow-up and a new task both go to the contact's owner");

// Company page: a sale has a calendar day, a refusal stops the buttons, and nothing the server refuses is offered
eq([calendarDay("2026-03-02T00:00:00.000Z"), calendarDay("2026-07-01"), calendarDay(new Date("2026-01-01T00:00:00Z")), calendarDay(null), calendarDay("soon")], ["Mar 2, 2026", "Jul 1, 2026", "Jan 1, 2026", "Not recorded", "Not recorded"], "an ownership date is the day that was entered, never the day before");
eq(todayForInput(new Date("2026-12-25T02:00:00Z")), "2026-12-24", "the date field starts on the business day, not tomorrow");
const ownership = read("client/src/components/crm/OwnershipHistory.tsx"), companyPage = read("client/src/pages/dashboard/CompanyDetail.tsx"), companyOverview = read("client/src/components/crm/CompanyOverview.tsx");
ok(!/formatBusinessDate/.test(ownership) && ownership.includes("calendarDay(event.eventDate)"), "ownership dates only use the calendar-day reader");
const accepted = /eventType: z\.enum\(\[([^\]]+)\]\)/.exec(read("server/routes/conversation-ai-config.ts"))![1].match(/[a-z_]+/g)!;
eq(Object.keys(ownershipEventTypes).sort(), [...accepted].sort(), "every ownership choice is one the server accepts");
ok(!CODE.test(ownershipEventLabel("something_new")) && !CODE.test(companyChangeLabel("company_something_new")), "a type added later never shows its code");
ok(companyPage.indexOf("<WhoToContact") > 0 && companyPage.indexOf("<WhoToContact") < companyPage.indexOf("<CompanyWorkPanels") && companyPage.indexOf("<CompanyWorkPanels") < companyPage.indexOf("Company details"), "who to contact and the work come before the details");
ok(!/(tel|mailto):/.test(companyPage) && /reach\.call \?[^\n]*\n\s*: <Button asChild[^\n]*tel:/.test(companyOverview) && /reach\.email \?[^\n]*\n\s*: <Button asChild[^\n]*mailto:/.test(companyOverview), "a call or email link shows only when nothing stops it");
const companyFacts = read("server/services/company-authority.ts").match(/const \[stops\][\s\S]+?:\[\];/)![0];
for (const field of ["doNotContact", "dncReason", "optOutStatus", "optOutChannel", "optedOutEmail", "unsubscribeStatus", "emailStatus", "complaintStatus", "bounceStatus", "smsStatus", "smsConsentStatus", "suppressionReason"]) ok(companyFacts.includes(`${field}:contacts.${field}`), `the company page is told about ${field}`);
ok(companyFacts.includes('revenuePredicateSql(actor,"contact",{recordClass:"production"})'), "only a contact this account may open is described");

// An opt-out says how it got on the record: a link, a list and a clean-up are not the same as a person saying no
const { optOutSource } = await import("../shared/contact-reach");
eq([optOutSource("campaign_unsubscribe"), optOutSource("csv_import"), optOutSource("campaign_complaint"), optOutSource("inbox_stop_or_angry"), optOutSource("quality_signal_remediation"), optOutSource(null), optOutSource("something_new")],
  ["The unsubscribe link in one of our emails was opened", "From an imported list", "They reported an email as spam", "A team member marked it from a message they sent", "Set by a data clean-up", "Where this came from was not recorded", "Where this came from is not clear"], "every opt-out names its source, and an unknown one is not guessed");
eq(optOutSource("campaign_unsubscribe", "confirmed_on_page"), "They chose to unsubscribe from one of our emails", "a confirmed opt-out is told apart from a link that was only opened");
ok(overview.includes("optOutSource(entry.source, entry.method)"), "the contact page shows the source and date of an opt-out");

// Lists: a number or address is a link only through the two components that read the person's refusals
const reachLinks = read("client/src/components/crm/ReachLinks.tsx");
ok(/contactReach\(person\)\.call;[\s\S]*stop \? <span[\s\S]*: <a href=\{`tel:/.test(reachLinks) && /contactReach\(person\)\.email;[\s\S]*stop \? <span[\s\S]*: <a href=\{`mailto:/.test(reachLinks), "a refused channel is plain text in every list");
for (const file of ["Contacts", "Leads", "CompanyDirectory", "Prospects", "OutreachQueue"]) ok(!/(tel|mailto):/.test(read(`client/src/pages/dashboard/${file}.tsx`)), `${file} builds no call or email link of its own`);
ok(/'doNotContact',contacts\.do_not_contact,'optOutStatus',contacts\.opt_out_status,'optOutChannel',contacts\.opt_out_channel/.test(read("server/services/company-authority.ts")), "the companies list knows whether the main contact refused calls");
eq(overview.split('invalidateQueries({ queryKey: ["/api/contacts", contact.id] })').length - 1, 2, "marking someone do not contact refreshes the record its call and email links read");
const health = read("client/src/pages/dashboard/contact-detail-tabs/CommunicationHealthTab.tsx");
ok(health.indexOf("Do not call, email or text them.") < health.indexOf("Manual review"), "a refusal comes before any advice on how to reach someone");

for (const [file, needs] of [["mobile/MobileContactDetail", 3], ["mobile/MobilePipeline", 2]] as const) {
  const links = read(`client/src/pages/${file}.tsx`).match(/href=\{[^}]*(?:tel|sms|mailto):/g) ?? [];
  ok(links.length === needs && links.every(link => /\.(call|text|email)\.blocked \? undefined/.test(link)), `${file}: every call, text and email button checks the person's refusals first`);
}
const home = read("client/src/components/dashboard/WhatToDoNext.tsx");
ok(/reach\.call \? "refused" : "call"/.test(home) && /main === "refused"[^}]*return <Button[^\n]*disabled/.test(home) && /if \(main === "call"[^\n]*\n[^\n]*tel:/.test(home) && home.match(/tel:/g)!.length === 1, "Home replaces the call button with the reason when a person refused calls");
ok(/!contactReach\(contact\)\.call && \([\s\S]*tel:[\s\S]*!contactReach\(contact\)\.text && \([\s\S]*sms:/.test(read("client/src/pages/mobile/MobileContacts.tsx")), "the phone list drops the button a person refused");

// Delete a contact or a deal: everyday words, and only the links that exist
const recovery = read("client/src/components/crm/RecoveryActions.tsx");
ok(!/frozen|eligible ·|purge|cascade|local change|in Liberty|enrollments;|impact preview/i.test(recovery.slice(recovery.indexOf("const noun="))), "the delete and restore dialog has no internal words");

// Delete without a typed reason
eq([writtenReason(NO_REASON), writtenReason("  "), writtenReason("Delete selected tasks to local Trash"), writtenReason(" Duplicate ")], [null, null, null, "Duplicate"], "a reason shows only when somebody wrote one");
ok(NO_REASON.length >= 10, "the saved note satisfies the stored length rule");
for (const file of ["WorkTrashPanel", "RecordChangeActions", "MasterTrashPanel", "DraftTrashPanel"]) {
  const source = read(`client/src/components/crm/${file}.tsx`);
  ok(!/<Textarea|<textarea|trash-reason|retention-reason/.test(source), `${file} asks for no typed reason`);
}

console.log(`live screen fixes: ${checks} checks passed`);
