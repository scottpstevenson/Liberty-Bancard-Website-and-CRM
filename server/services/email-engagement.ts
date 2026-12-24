import { createHmac, timingSafeEqual } from "node:crypto";
import { parseFragment, serialize } from "parse5";
import { sql } from "drizzle-orm";
import { db } from "../db";

export type EngagementReceipt = { source: "sequence" | "campaign"; id: number };
type TrackingReceipt = EngagementReceipt | { source: "seed"; id: string };
const seedPattern = /^seed\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const origin = "https://libertybancard.com";
const endpoint = `${origin}/api/email-engagement`;
const publicLinks = new Set([
  "/", "/book", "/about-contact", "/upload-statement", "/get-started", "/payment-processing",
  "/free-smart-terminal", "/free-analysis", "/pricing-and-programs", "/savings-calculator",
]);
const receiptPattern = /^(sequence|campaign)\.([1-9]\d{0,9})\.([A-Za-z0-9_-]{43})$/;

function secret() {
  const value = process.env.EMAIL_ENGAGEMENT_TRACKING_SECRET?.trim();
  return value && value.length >= 32 ? value : null;
}

function digest(key: string, fields: string) {
  return createHmac("sha256", key).update("liberty-email-engagement:v1\0").update(fields).digest();
}

function token(key: string, receipt: TrackingReceipt, signal: "open" | "click", target = "") {
  const identity = `${receipt.source}.${receipt.id}`;
  return `${identity}.${digest(key, `${identity}:${signal}:${target}`).toString("base64url")}`;
}

function publicTarget(raw: string) {
  try {
    const url = new URL(raw);
    if (url.origin !== origin && url.origin !== "https://www.libertybancard.com") return null;
    if (url.username || url.password || !publicLinks.has(url.pathname)) return null;
    if (url.hash && !/^#[a-z0-9_-]{1,80}$/i.test(url.hash)) return null;
    if (url.search.length > 350 || [...url.searchParams].some(([key, value]) =>
      !/^utm_(source|medium|campaign|content|term|id)$/.test(key) || !/^[a-z0-9 ._~-]{1,100}$/i.test(value))) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function decodeEngagementDestination(encoded: string) {
  if (!/^[A-Za-z0-9_-]{1,650}$/.test(encoded)) return null;
  const target = Buffer.from(encoded, "base64url").toString("utf8");
  if (!target.startsWith("/") || publicTarget(origin + target) !== target) return null;
  return origin + target;
}

export function addEmailEngagement(
  parts: { html: string; text?: string },
  receipt: TrackingReceipt,
  options: { trackOpens?: boolean } = {},
): { html: string; text?: string } {
  const key = secret();
  if (process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED !== "true" || !key ||
      process.env.EMAIL_OVERRIDE_TO?.trim() || (receipt.source === "seed" ? !/^[A-Za-z0-9_-]{22}$/.test(receipt.id) : !Number.isSafeInteger(receipt.id) || receipt.id < 1)) return parts;
  const trackedLink = (raw: string) => {
    const target = publicTarget(raw);
    if (!target) return raw;
    const encoded = Buffer.from(target).toString("base64url");
    return `${endpoint}/click/${token(key, receipt, "click", encoded)}/${encoded}`;
  };
  const fragment = parseFragment(parts.html);
  const pending = [...fragment.childNodes];
  while (pending.length) {
    const node = pending.pop()!;
    if (!("tagName" in node)) continue;
    if (node.tagName === "a") {
      const href = node.attrs.find(attr => attr.name === "href" && !attr.namespace);
      if (href?.value) href.value = trackedLink(href.value);
    }
    for (const child of node.childNodes) pending.push(child);
  }
  const html = serialize(fragment);
  if (options.trackOpens === false) return { ...parts, html };
  const pixel = `<img src="${endpoint}/open/${token(key, receipt, "open")}.gif" width="1" height="1" alt="" style="width:1px;height:1px;border:0" />`;
  return {
    html: /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, closing => pixel + closing) : html + pixel,
    text: parts.text?.replace(/https:\/\/[^\s<>"']+/g, match => {
      const url = match.replace(/[).,;!?]+$/, "");
      return trackedLink(url) + match.slice(url.length);
    }),
  };
}

export async function recordEmailEngagement(value: string, signal: "open" | "click", target = "") {
  const key = secret();
  const seed = seedPattern.exec(value);
  if (seed && key && process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED === "true") {
    const [, id, signature] = seed;
    const expected = token(key, { source: "seed", id }, signal, target).split(".")[2];
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return;
    const occurrence = Buffer.from(id, "base64url").toString("hex");
    const field = signal === "open" ? "openedAt" : "clickedAt";
    // Only accepted staff receipts may record signals. Keep prospect metrics untouched.
    await db.execute(sql`
      UPDATE system_settings r SET value = r.value || jsonb_build_object(${field}::text, now())
      FROM sfp_seed_sent_emails e
      WHERE e.occurrence_id = ${occurrence}::uuid AND e.sent_at >= now() - interval '90 days'
        AND starts_with(r.key,'sfp_seed_test_receipt:') AND r.value->>'occurrenceId'=e.occurrence_id::text
        AND r.value->>'state'='sent' AND NOT (r.value ? ${field}::text)
    `);
    return;
  }
  const match = receiptPattern.exec(value);
  if (process.env.EMAIL_ENGAGEMENT_TRACKING_ENABLED !== "true" || !key || !match) return;
  const [, source, id, signature] = match;
  const actual = Buffer.from(signature, "base64url");
  const expected = digest(key, `${source}.${id}:${signal}:${target}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected) || Number(id) > 2147483647) return;
  const receipt = source === "sequence"
    ? sql`SELECT id FROM outbound_send_log WHERE id=${Number(id)}
        AND channel IN ('email_gmail', 'email_ghl', 'email_smtp') AND sent_at >= now() - interval '90 days'`
    : sql`SELECT id FROM outbound_messages WHERE id=${Number(id)} AND channel='email'
        AND sent_at AT TIME ZONE 'UTC' >= now() - interval '90 days'`;
  await db.execute(sql`
    INSERT INTO email_engagement_signals (source, message_id, signal)
    SELECT ${source}, id, ${signal} FROM (${receipt}) sent
    ON CONFLICT (source, message_id, signal) DO NOTHING
  `);
}
