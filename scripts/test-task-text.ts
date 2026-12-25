/** Stored task descriptions are shown in plain words: no internal code, no raw address, no long count of minutes. */
import assert from "node:assert/strict";
import { plainTaskText, reasonInWords, requestTypeInWords, taskTextLinks } from "../shared/task-text";

const inbound = "Inbound equipment_inquiry request (reference 018C33AC); business type: Restaurant — Management assignment review: CONTACT_CLASS_REVIEW_REQUIRED";
assert.equal(plainTaskText(inbound),
  "Equipment inquiry from the website (reference 018C33AC); business type: Restaurant — Needs an owner: a manager needs to confirm the contact type");

const linked = "Review the request at https://crm.example.test/dashboard/lead-ops?tab=submissions&request=abcdef123456 and confirm the business name.";
assert.equal(plainTaskText(linked), "Review the request and confirm the business name.");
assert.deepEqual(taskTextLinks(linked), [{ href: "/dashboard/lead-ops?tab=submissions&request=abcdef123456", label: "Open request", internal: true }]);
assert.deepEqual(taskTextLinks("See https://www.example.test/menu."), [{ href: "https://www.example.test/menu", label: "Open example.test", internal: false }]);
assert.equal(plainTaskText("See https://www.example.test/menu."), "See example.test.");
assert.deepEqual(taskTextLinks("javascript:alert(1) data:text/html,x"), [], "only web addresses become links");

// The intake center stores its own page without a site name.
const intake = "/dashboard/intake?tab=applications&application=0b1c2d3e-0000-4000-8000-000000000001\nRecord reference: 0b1c2d3e-0000-4000-8000-000000000001";
assert.equal(plainTaskText(intake), null, "an address and a record number alone leave nothing to read; the link carries them");
assert.deepEqual(taskTextLinks(intake), [{ href: "/dashboard/intake?tab=applications&application=0b1c2d3e-0000-4000-8000-000000000001", label: "Open request", internal: true }]);
assert.equal(plainTaskText("Review it at /dashboard/intake?tab=forms&ref=018c33ac."), "Review it.");
assert.deepEqual(taskTextLinks("https://www.example.test/dashboard/intake"), [{ href: "/dashboard/intake", label: "Open request", internal: true }], "one address is one link");
for (const words of ["Card/dashboard/mobile demo", "Ask about /pricing"]) { assert.equal(plainTaskText(words), words); assert.deepEqual(taskTextLinks(words), []); }
assert.deepEqual(taskTextLinks("/dashboard/../../evil"), [{ href: "https://libertybancard.com/evil", label: "Open libertybancard.com", internal: false }], "a page address never leaves our own site");

assert.equal(plainTaskText("Ticket is late by 5000 minutes."), "Ticket is late by 3 days.");
assert.equal(plainTaskText("Wait 5 minutes, then call HVAC on 4 HIGH ST."), "Wait 5 minutes, then call HVAC on 4 HIGH ST.");
for (const empty of [null, undefined, "", "   "]) assert.equal(plainTaskText(empty), null);
assert.equal(plainTaskText("https://crm.example.test/dashboard/tasks"), null, "an address alone leaves nothing to read; the link carries it");

for (const code of ["CONTACT_CLASS_REVIEW_REQUIRED", "REVIEW_REQUIRED_NO_ASSIGNEE", "SOME_NEW_REASON"]) assert.doesNotMatch(reasonInWords(code), /[_A-Z]/);
for (const type of ["general_inquiry", "statement_upload", "brand_new_type"]) assert.match(requestTypeInWords(type), /^[A-Z][a-z -]+$/);
console.log("PASS task text: codes, request types, addresses and long durations read as plain words; stored text untouched");
