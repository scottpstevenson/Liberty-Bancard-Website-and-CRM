/** What the Inbox list, an opened message and a sortable list heading show. Pure functions and server-rendered components only. */
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
(globalThis as any).React = React;
const { groupMail, groupPreview, mailPreview, mailSender, mailSubject, mailTime, splitQuoted } = await import("../client/src/lib/mail-format");
const { MailList, MessageHeading } = await import("../client/src/components/communications/MailParts");
const { MessageText } = await import("../client/src/pages/dashboard/ScottGmail");
const { RecordTable } = await import("../client/src/components/crm/RecordTable");
const { FilterButton, FilterChips } = await import("../client/src/components/crm/ListControls");
const { readColumnSort, contactSortFields } = await import("../shared/crm-list-filters");
const html = (type: any, props: object, ...children: unknown[]) => renderToStaticMarkup(createElement(type, props, ...(children as any[])));

assert.deepEqual([mailSender('"Jo Lee" <JO@shop.example>').name, mailSender('"Jo Lee" <JO@shop.example>').address], ["Jo Lee", "jo@shop.example"]);
assert.equal(mailSender("support@libertybancard.com").name, "Liberty support"); assert.equal(mailSender("support@libertybancard.com").automated, true);
assert.equal(mailSender("support@shop.example").automated, false, "Another company's mail is never folded away"); assert.equal(mailSender("").name, "Unknown sender");
assert.equal(mailSubject("Liberty Bancard: New lead"), "New lead"); assert.equal(mailSubject(null), "(No subject)");
assert.equal(mailPreview("Re: Terminals", "Terminals are down since noon", false), "Terminals are down since noon", "A person's first words stay");
assert.equal(mailPreview("Hello", "See https://shop.example/a/very/long/path today"), "See link today");
assert.equal(mailPreview("Hello", "We&#39;re open &amp; Tom said &quot;hi&quot;&nbsp;&#x2014; Jo"), `We're open & Tom said "hi" — Jo`, "Gmail's punctuation codes read as punctuation");
assert.equal(mailPreview("Hello", "Type &amp;#39; or R&D &unknown; &#0; &#xD800;"), "Type &#39; or R&D &unknown; &#0; &#xD800;", "Decoded once, and anything else is left as written");
const now = new Date("2026-12-24T18:00:00Z");
assert.equal(mailTime("2026-12-24T15:55:00Z", now), "10:55 AM"); assert.equal(mailTime("2025-03-03T18:00:00Z", now), "Mar 3, 2025"); assert.equal(mailTime("not a date", now), "");
const reply = splitQuoted("Yes please.\n\nOn Tue, Dec 1, 2026, Sam wrote:\n> Shall we?"); assert.equal(reply.text, "Yes please."); assert.match(reply.quoted, /Shall we/);
assert.equal(splitQuoted("On its own line").quoted, "");
console.log("PASS senders, subjects, previews and times read the way a person would say them, and no reply text is dropped");

const row = (id: string, over: object = {}) => ({ id, sender: "Liberty support", subject: "Website submission", preview: `Shop ${id}, Person`, at: "2026-12-24T15:00:00Z", unread: false, automated: true, ...over });
const rows = [row("1", { unread: true }), row("p", { sender: "Jo Lee", subject: "Lunch", preview: "Noon?", automated: false }), row("2"), row("3", { at: "2026-12-22T15:00:00Z" }), row("4", { subject: "Task due" })];
const entries = groupMail(rows as any);
assert.deepEqual(entries.flatMap(entry => entry.kind === "group" ? entry.rows.map(item => item.id) : [entry.row.id]).sort(), ["1", "2", "3", "4", "p"], "Every message is still in the list");
assert.deepEqual(entries.map(entry => entry.kind === "group" ? `group of ${entry.rows.length}, ${entry.unread} new` : entry.row.id), ["group of 2, 1 new", "p", "3", "4"]);
assert.equal(groupMail([row("a", { automated: false }), row("b", { automated: false })] as any).length, 2, "Mail from people is never folded");
assert.equal(groupPreview(rows as any, 2), "Shop 1, Noon? and 3 more");
const list = html(MailList, { rows, label: "Messages", onOpen() {} });
assert.match(list, /data-testid="mail-group"/); assert.match(list, /aria-expanded="false"/); assert.match(list, /Unread, /); assert.match(list, /1 unread/);
assert.match(html(MailList, { rows, label: "Messages", selected: "2", onOpen() {} }), /aria-current="true"/, "A folded message that is open shows its place in the list");
console.log("PASS repeated alerts fold into one row that names its count and unread mail, and nothing is hidden");

const attack = `<img src=x onerror=alert(1)><script>alert(2)</script>`;
for (const out of [html(MailList, { rows: [row("x", { sender: attack, subject: attack, preview: attack })], label: "Messages" }), html(MailList, { rows: [row("y", { preview: mailPreview("x", "&lt;img src=x onerror=alert(1)&gt;") })], label: "Messages" }), html(MessageHeading, { subject: attack, sender: mailSender(attack), at: null }), html(MessageText, { body: attack })]) {
  assert.doesNotMatch(out, /<img|<script/i); assert.match(out, /&lt;img/);
}
console.log("PASS markup inside a message, subject or sender name is shown as text");

const columns = [{ key: "name", sortKey: "name", label: "Name", name: "Name", width: "50%", cell: (item: any) => item.name }, { key: "tags", label: "Tags", name: "Tags", width: "50%", cell: () => "" }];
const table = { caption: "Contacts", columns, rows: [{ id: 1, name: "Jo" }], rowTestId: (item: any) => `row-${item.id}`, testId: "table" };
const sorted = html(RecordTable, { ...table, sort: { field: "name", direction: "desc" }, onSort() {} });
assert.match(sorted, /<th[^>]*aria-sort="descending"/); assert.match(sorted, /<button[^>]*data-testid="sort-name"/); assert.doesNotMatch(sorted, /sort-tags/, "A column that cannot sort is not a button");
assert.match(html(RecordTable, { ...table, sort: null, onSort() {} }), /aria-sort="none"/);
assert.doesNotMatch(html(RecordTable, table), /aria-sort|sort-name/, "The Directory's table is unchanged");
const chips = html(FilterChips, { items: [["status", "Status: New"], ["owner", "No owner"]], onRemove() {}, onClear() {}, clearTestId: "clear" });
assert.match(chips, /aria-label="Remove filter Status: New"/); assert.match(chips, /selected-filter-owner/); assert.match(chips, /Clear all/); assert.equal(html(FilterChips, { items: [], onRemove() {}, onClear() {} }), "");
assert.match(html(FilterButton, { count: 2, open: false, onClick() {}, testId: "f" }), /\(2\)/);
console.log("PASS headings say how they are sorted, and each active filter has its own remove button and a count");

assert.deepEqual(readColumnSort("name.desc", contactSortFields), { field: "name", direction: "desc" });
for (const bad of ["name", "name.down", "password.asc", "name.asc;drop", ""]) assert.equal(readColumnSort(bad, contactSortFields), null, bad);
console.log("PASS only known columns and directions are accepted from the address");
