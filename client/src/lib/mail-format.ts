import { BUSINESS_TIMEZONE, businessDayKey, formatBusinessDateTime } from "@shared/business-time";
/** How a message list and a message header name people, dates and previews. Display only: these strings are never sent back. */

const OWN_DOMAIN = "libertybancard.com";
const AUTOMATED = /^(accounts?|support|no-?reply|do-?not-?reply|notifications?|alerts?|mailer-daemon|postmaster)$/i;
const isAddress = (value: string) => /^[^\s@<>"]+@[^\s@<>"]+$/.test(value);
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export interface MailSender { name: string; address: string | null; initials: string; automated: boolean }

function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

/** `"Jo Lee" <jo@shop.example>` reads "Jo Lee". An address with no name reads as the part before the @, and as "Liberty support" for our own. */
export function mailSender(raw: string | null | undefined, savedName?: string | null): MailSender {
  const text = (raw ?? "").trim();
  const angled = /^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/s.exec(text);
  const address = (angled?.[2] ?? (isAddress(text) ? text : "")).toLowerCase() || null;
  const written = (savedName?.trim() || (angled ? angled[1] : address ? "" : text)).replace(/^["'\s]+|["'\s]+$/g, "").replace(/\\(["\\])/g, "$1");
  const at = address?.lastIndexOf("@") ?? -1, local = address ? address.slice(0, at) : "", domain = address ? address.slice(at + 1) : "";
  const own = domain === OWN_DOMAIN || domain.endsWith("." + OWN_DOMAIN);
  const named = written && !isAddress(written) ? written : "";
  const report = /^(mailer-daemon|postmaster)$/i.test(local);
  const name = named || (report ? "Mail delivery" : own ? AUTOMATED.test(local) ? /^no-?reply|^do-?not/i.test(local) ? "Liberty Bancard" : `Liberty ${local.toLowerCase()}` : capital(local.split(/[._+-]/)[0]) : local) || "Unknown sender";
  // Our own system mail and delivery reports repeat. Marketing and people never count as automated here.
  return { name, address, initials: initialsOf(name), automated: AUTOMATED.test(local) && (own || report) };
}

const zoned = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, ...options });
/** Today "10:55 AM"; the last six days "Tue"; this year "Mar 3"; older "Mar 3, 2025". */
export function mailTime(value: string | null | undefined, now: Date = new Date()): string {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  if (businessDayKey(date) === businessDayKey(now)) return zoned({ hour: "numeric", minute: "2-digit" }).format(date);
  const age = now.getTime() - date.getTime();
  if (age > 0 && age < 6 * 86_400_000) return zoned({ weekday: "short" }).format(date);
  const sameYear = zoned({ year: "numeric" }).format(date) === zoned({ year: "numeric" }).format(now);
  return zoned({ month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}
export const mailTimeFull = (value: string | null | undefined) => value ? formatBusinessDateTime(value) : "Time not recorded";

const LABELS = "Company|Business|Name|Contact|Email|Phone|Website|Message|Reference|Source|Page|Received|Submitted|Open [A-Za-z ]+|View [A-Za-z ]+|Review [A-Za-z ]+";
const literal = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** Gmail sends previews with punctuation written as HTML codes (`&#39;`). One pass, and the result is only ever shown as text. */
export const plainPreview = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, decimal, hex, name) => {
  if (name) return ENTITIES[name.toLowerCase()];
  const code = parseInt(decimal ?? hex, decimal ? 10 : 16);
  return code >= 32 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : all;
});
/** The part of a preview the subject has not already said. A website form alert leads with who sent it. */
export function mailPreview(subject: string, body: string | null | undefined, automated = false): string {
  let text = plainPreview(body ?? "").replace(/\s+/g, " ").trim();
  const field = (label: string) => new RegExp(`(?:^|\\s)${label}:\\s*(.+?)(?=\\s+(?:${LABELS}):|$)`).exec(text)?.[1]?.trim();
  if (/website (submission|form)/i.test(subject)) {
    const who = [field("Company") ?? field("Business"), field("Name"), field("Email")].filter((value): value is string => !!value && !/^[a-z]+(_[a-z]+)+$/.test(value));
    if (who.length) return Array.from(new Set(who)).join(", ");
  }
  const lead = subject.replace(/^((re|fwd?):\s*)+/i, "").replace(/^liberty bancard:\s*/i, "").trim();
  // A person's first words are kept even when they repeat the subject.
  if (automated) for (const start of ["Liberty Bancard", lead, "Received for review."]) {
    if (start) text = text.replace(new RegExp(`^${literal(start)}[\\s.:|-]*`, "i"), "");
  }
  return text.replace(/https?:\/\/\S+/g, "link").trim();
}
/** Our own alerts begin with the company name, which the sender column already says. */
export const mailSubject = (subject: string | null | undefined) => (subject ?? "").replace(/^liberty bancard:\s*/i, "").trim() || "(No subject)";

/** CRM Inbox only. Keep this display label out of saved subjects and reply drafts. */
export function inboxSubject(subject: string | null | undefined) {
  const value = subject?.trim();
  return !value || /^\(?no subject\)?$/i.test(value) ? "Email · Subject unavailable" : value;
}

export interface MailRowData { id: string; sender: string; subject: string; preview: string; at: string | null; unread: boolean; automated?: boolean;
  /** Whose conversation this message belongs to. Messages without one stay on their own line. */ person?: string | null; /** Every message this line stands for, newest first. */ ids?: string[] }
export type MailEntry<T extends MailRowData> = { kind: "one"; row: T } | { kind: "group"; id: string; rows: T[]; unread: number };
/** One line for each person, at their newest message. It is unread while any of their messages is, and it keeps the others so each can be opened too. */
export function oneLinePerPerson<T extends MailRowData>(rows: T[]): Array<T & { earlier: T[] }> {
  type Line = T & { earlier: T[] };
  const people = new Map<string, Line>(), lines: Line[] = [];
  for (const row of rows) {
    const first = row.person ? people.get(row.person) : undefined;
    if (first) { first.ids!.push(row.id); first.earlier.push(row); first.unread ||= row.unread; continue; }
    const line: Line = { ...row, ids: [row.id], earlier: [] };
    if (row.person) people.set(row.person, line);
    lines.push(line);
  }
  return lines;
}
/** Folds the same automated alert, from the same sender on the same day, into one row at its newest position. Every message stays in the group. */
export function groupMail<T extends MailRowData>(rows: T[]): MailEntry<T>[] {
  const keyOf = (row: T) => row.automated && row.at ? JSON.stringify([row.sender, row.subject, businessDayKey(new Date(row.at))]) : null;
  const sets = new Map<string, T[]>();
  for (const row of rows) { const key = keyOf(row); if (key) sets.set(key, [...(sets.get(key) ?? []), row]); }
  const placed = new Set<string>(), entries: MailEntry<T>[] = [];
  for (const row of rows) {
    const key = keyOf(row), set = key ? sets.get(key)! : [];
    if (!key || set.length < 2) entries.push({ kind: "one", row });
    else if (!placed.has(key)) { placed.add(key); entries.push({ kind: "group", id: key, rows: set, unread: set.filter(item => item.unread).length }); }
  }
  return entries;
}
/** One line for a folded row: the first few previews, then how many more. */
export function groupPreview(rows: MailRowData[], show = 3): string {
  const names = Array.from(new Set(rows.map(row => row.preview.split(", ")[0]).filter(Boolean)));
  return names.slice(0, show).join(", ") + (names.length > show ? ` and ${names.length - show} more` : "");
}
/** Separates new text from the earlier message a reply carries below it. Nothing is dropped: both parts are returned. */
export function splitQuoted(body: string): { text: string; quoted: string } {
  const at = body.search(/^(?:On .{4,200}wrote:|-{2,}\s*Original Message\s*-{2,}|>.*(?:\n>.*)+)\s*$/im);
  if (at <= 0 || !body.slice(0, at).trim()) return { text: body, quoted: "" };
  return { text: body.slice(0, at).trimEnd(), quoted: body.slice(at).trim() };
}
