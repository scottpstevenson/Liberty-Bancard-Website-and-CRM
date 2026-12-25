import { syntheticQaIdentitySql } from "@shared/synthetic-qa-identity";
import {nativeWorkFilters,matchesNativeWork,type NativeWorkFilters} from '@shared/native-mailbox-work';
import {readNativeMessageWork} from './communications/native-message-work';
import { mailboxReports } from "./mailforge-diagnostics";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { isWarmupSubject, salesKind, warmupUids } from "./sales-mail-kind";
import type { FetchMessageObject, ImapFlow, MessageStructureObject } from "imapflow";
import { z } from "zod";
import { htmlToPlainText } from "./gmail-mime";
import { imapMessageMetadata, rfcMessageIds } from "./sfp-imap-message";
import { createSalesImapClient, listSalesJunkPaths, SALES_INBOX_MESSAGE_ID, SALES_MESSAGE_HEADERS, salesImapConfig, salesInboxMessageId,type SalesMailboxReadDeps } from "./sfp-sales-imap-reader";
import { classifyMailboxMessage } from "./website-email-contracts";

type nativeWorkFiltersInput={filter:NativeWorkFilters;actorId:string};
const PAGE_SIZE = 30;
const MAX_BODY_BYTES = 512 * 1024;
const mailboxId = /^(\d{1,20}):([1-9]\d{0,9})$/;
const addressSchema = z.string().email().max(254);

export class SalesInboxError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function readMailbox<T>(folder: "inbox" | "junk", path: string | null,
  work: (client: ImapFlow, uidValidity: string, highWater: number, account: string, mailboxPath: string) => Promise<T>,deps:SalesMailboxReadDeps={config:salesImapConfig,client:createSalesImapClient}) {
  const config = deps.config();
  if (!config) throw new SalesInboxError(503, "The Sales mailbox is not connected.", "sales_mailbox_not_connected");
  const client = deps.client(config);
  const deadline = setTimeout(() => client.close(), 20_000);
  try {
    await client.connect();
    let mailboxPath = "INBOX";
    if (folder === "junk") {
      const paths = await listSalesJunkPaths(client);
      const selected = path ?? paths[0];
      if (!selected || !paths.includes(selected)) throw new SalesInboxError(404, "This Junk folder is unavailable.");
      mailboxPath = selected;
    }
    const lock = await client.getMailboxLock(mailboxPath, { readOnly: true });
    try {
      if (!client.mailbox || !client.mailbox.uidValidity || !client.mailbox.uidNext) {
        throw new SalesInboxError(503, "The Sales mailbox is temporarily unavailable.");
      }
      return await work(client, String(client.mailbox.uidValidity), client.mailbox.uidNext - 1, config.account, mailboxPath);
    } finally {
      lock.release();
    }
  } finally {
    clearTimeout(deadline);
    client.close();
  }
}

function splitMessageId(id: string) {
  if (!SALES_INBOX_MESSAGE_ID.test(id)) throw new SalesInboxError(400, "Invalid Sales message.");
  if (!id.startsWith("j:")) return { path: null, id };
  const [, encoded, validity, uid] = id.split(":");
  return { path: Buffer.from(encoded, "base64url").toString("utf8"), id: `${validity}:${uid}` };
}

export function parseSalesInboxId(id: string, uidValidity: string) {
  const match = mailboxId.exec(id);
  if (!match || Number(match[2]) > 0xffffffff) throw new SalesInboxError(400, "Invalid Sales message.");
  if (match[1] !== uidValidity) throw new SalesInboxError(409, "The Sales inbox changed. Refresh it and select the message again.");
  return Number(match[2]);
}

function mailboxMessage(message: FetchMessageObject, uidValidity: string, path: string, reports?: Awaited<ReturnType<typeof mailboxReports>>) {
  const envelope = message.envelope;
  const metadata = imapMessageMetadata(message.headers ?? Buffer.alloc(0), envelope?.subject);
  const classification = classifyMailboxMessage(metadata);
  const from = envelope?.from?.[0];
  const replyAddresses = envelope?.replyTo?.length ? envelope.replyTo : envelope?.from ?? [];
  const candidate = replyAddresses.length === 1 ? replyAddresses[0]?.address?.toLowerCase() : undefined;
  const headerIds = (value: string) => rfcMessageIds(value).filter(id => /^[\x21-\x7e]+$/.test(id));
  const [messageId] = headerIds(envelope?.messageId || metadata.messageId || "");
  const references = headerIds(metadata.references ?? "");
  const parents = headerIds(metadata.inReplyTo ?? "");
  const delivery = reports?.get(message.uid);
  const replyTo = !delivery && candidate && addressSchema.safeParse(candidate).success &&
    classification.kind !== "auto_reply" && classification.kind !== "bounce" && messageId ? candidate : null;
  return {
    id: salesInboxMessageId(path, uidValidity, message.uid),
    unread: !!message.flags && !message.flags.has("\\Seen"),
    from: from?.address ?? classification.fromAddress,
    fromName: from?.name ?? null,
    subject: envelope?.subject ?? metadata.subject ?? "",
    receivedAt: message.internalDate ? new Date(message.internalDate).toISOString() : null,
    delivery,
    kind: delivery ? (delivery.some(d=>d.state==="failed") ? "bounce" : "other") : classification.kind,
    replyTo,
    messageId,
    references: [...new Set([...references, ...parents])].slice(-32),
  };
}

export function listSalesInbox(search: string, before?: string, folder: "inbox" | "junk" = "inbox", category = "mail",work:nativeWorkFiltersInput = {filter:nativeWorkFilters.parse({}),actorId:''},deps?:SalesMailboxReadDeps) {
  const cursor = before ? splitMessageId(before) : null;
  if (cursor && Boolean(cursor.path) !== (folder === "junk")) throw new SalesInboxError(400, "Invalid Sales mailbox cursor.");
  return readMailbox(folder, cursor?.path ?? null, async (client, validity, highWater, account, path) => {
    const last = cursor ? Math.min(parseSalesInboxId(cursor.id, validity) - 1, highWater) : highWater;
    if (!last) return { account, items: [], nextPage: null };
    const found = await client.search({
      uid: `1:${last}`,
      ...(search ? { or: [{ from: search }, { subject: search }] } : {}),
    }, { uid: true });
    if (!Array.isArray(found)) throw new SalesInboxError(503, "The Sales inbox could not be searched.");
    const uids = found.filter(uid => uid <= last).sort((a, b) => b - a);
    const items = [];
    // Classify before pagination. Bound the work for sparse filters, returning a continuation even on empty scans.
    for (let offset = 0; offset < Math.min(uids.length, 300); offset += 60) {
      const page = uids.slice(offset, offset + 60);
      const warm = await warmupUids(client, page);
      const messages = await client.fetchAll(page, {
        uid: true, envelope: true, headers: SALES_MESSAGE_HEADERS, internalDate: true, flags: true, bodyStructure:true,
      }, { uid: true });
      const reports = await mailboxReports(client, messages);
      const ids = page.map(uid => salesInboxMessageId(path, validity, uid));
      const matched = await prospectIds(ids);
      const contexts=await readNativeMessageWork('sales',account,ids);
      for (const message of messages.sort((a,b)=>b.uid-a.uid)) {
        const { messageId, references, ...row } = mailboxMessage(message, validity, path, reports);
        const kind = row.delivery ? row.kind : salesKind(row.kind, warm.has(message.uid) || isWarmupSubject(row.subject), matched.has(row.id));
        if (category === "mail" ? kind === "warmup" : category !== "all" && category !== kind && !(category === "inbox" && (kind === "prospect" || kind === "other"))) continue;
        const item={...row,kind,context:contexts.get(row.id)??null};
        if(!matchesNativeWork(item,work.filter,work.actorId))continue;
        items.push(item);
        if (items.length === PAGE_SIZE) return {account, items, nextPage: message.uid === uids.at(-1) ? null : row.id};
      }
    }
    return { account, items, nextPage: uids.length > 300 ? salesInboxMessageId(path, validity, uids[299]) : null };
  },deps);
}

function bodyParts(root?: MessageStructureObject): MessageStructureObject[] {
  if (!root || root.disposition === "attachment" || root.type.startsWith("message/")) return [];
  return root.childNodes?.length ? root.childNodes.flatMap(bodyParts) : [root];
}

export function readSalesInboxMessage(id: string, forSend = false) {
  const selected = splitMessageId(id);
  return readMailbox(selected.path ? "junk" : "inbox", selected.path, async (client, validity, _highWater, account, path) => {
    const uid = parseSalesInboxId(selected.id, validity);
    const message = await client.fetchOne(uid, {
      uid: true, envelope: true, headers: SALES_MESSAGE_HEADERS, internalDate: true, bodyStructure: true,
    }, { uid: true });
    if (!message || message.uid !== uid) throw new SalesInboxError(404, "This message is no longer in the Sales inbox.");
    const row = mailboxMessage(message, validity, path, await mailboxReports(client, [message]));
    const warm = forSend ? new Set<number>() : await warmupUids(client, [uid]);
    return { ...row, kind: row.delivery ? row.kind : salesKind(row.kind, warm.has(uid) || isWarmupSubject(row.subject), !forSend && (await prospectIds([row.id])).has(row.id)), account, ...await readText(client, message, forSend ? 48 * 1024 : MAX_BODY_BYTES) };
  });
}

async function readText(client: ImapFlow, message: FetchMessageObject, maxBytes = MAX_BODY_BYTES) {
    const uid = message.uid;
    const parts = bodyParts(message.bodyStructure);
    const part = parts.find(item => item.type === "text/plain") ?? parts.find(item => item.type === "text/html");
    let body = "";
    let clipped = false;
    if (part) {
      const download = await client.download(uid, part.part ?? "1", { uid: true, maxBytes });
      if (download.content) {
        const buffers: Buffer[] = [];
        for await (const chunk of download.content) buffers.push(Buffer.from(chunk));
        const buffer = Buffer.concat(buffers);
        clipped = buffer.length >= maxBytes;
        body = part.type === "text/html" ? htmlToPlainText(buffer.toString("utf8")) : buffer.toString("utf8");
      }
    }
    return {body, clipped};
}

// A subject or shared address alone never joins messages. Read only the selected mailbox.
export async function salesConversation(id: string) {
  const selected = splitMessageId(id);
  return readMailbox(selected.path ? "junk" : "inbox", selected.path, async (client, validity, _, account, path) => {
    const uid = parseSalesInboxId(selected.id, validity);
    const fields = {uid:true, envelope:true, headers:SALES_MESSAGE_HEADERS, internalDate:true, bodyStructure:true};
    const current = await client.fetchOne(uid, fields, {uid:true});
    if (!current || current.uid !== uid) throw new SalesInboxError(404, "Message unavailable");
    const root = mailboxMessage(current, validity, path);
    const keys = new Set([...root.references, ...(root.messageId ? [root.messageId] : [])]);
    const from = root.from?.toLowerCase();
    const candidates = from && addressSchema.safeParse(from).success && keys.size
      ? await client.search({from}, {uid:true}) : [];
    if (!Array.isArray(candidates)) throw new SalesInboxError(503, "Conversation unavailable");
    const others = candidates.filter(n=>n!==uid).sort((a,b)=>b-a);
    const pool = others.length ? await client.fetchAll(others.slice(0,100), fields, {uid:true}) : [];
    const related = [current];
    const pending = pool.filter(m=>m.uid!==uid).map(m=>({m,row:mailboxMessage(m,validity,path)}));
    let changed = true;
    while (changed && related.length < 16) {
      changed = false;
      for (const {m,row} of pending) {
        if (related.includes(m) || row.from?.toLowerCase()!==from) continue;
        const refs = [...row.references,...(row.messageId ? [row.messageId] : [])];
        if (!refs.some(k=>keys.has(k))) continue;
        refs.forEach(k=>keys.add(k));
        related.push(m);
        changed = true;
        if (related.length >= 16) break;
      }
    }
    const messages = [];
    for (const m of related) {
      const row = mailboxMessage(m,validity,path);
      messages.push({id:row.id, from:row.from, subject:row.subject, receivedAt:row.receivedAt, ...await readText(client,m)});
    }
    const sourceIds = messages.map(m=>sql`${m.id}`);
    const refs = [...keys].map(k=>sql`${k}`);
    const sent = await db.execute<{id:number;subject:string;receivedAt:string;body:string|null;html:string|null}>(sql`
      SELECT l.id, l.subject, l.sent_at AS "receivedAt", l.sent_content->>'text' AS body, l.sent_content->>'html' AS html
      FROM outbound_send_log l WHERE l.sent_at IS NOT NULL AND l.channel='email_smtp'
      AND lower(l.from_address)=lower(${account}) AND lower(l.to_address)=${from ?? ""}
      AND (${refs.length ? sql`l.provider_message_id IN (${sql.join(refs,sql`,`)})` : sql`false`}
        OR EXISTS (SELECT 1 FROM audit_logs a WHERE a.action='sales_inbox_reply_sent'
        AND a.entity_type='outbound_send' AND a.entity_id=l.id AND a.details->>'sourceMessage' IN (${sql.join(sourceIds,sql`,`)})))
      ORDER BY l.sent_at DESC LIMIT 17`);
    for (const row of sent.rows.slice(0,16)) {
      const text = row.body || (row.html ? htmlToPlainText(row.html) : "");
      messages.push({id:"sent-"+row.id,from:account,subject:row.subject,receivedAt:row.receivedAt,
        body:text.slice(0,MAX_BODY_BYTES),clipped:text.length>MAX_BODY_BYTES});
    }
    messages.sort((a,b)=>Date.parse(a.receivedAt || "")-Date.parse(b.receivedAt || ""));
    return {messages,limited:others.length>100 || related.length>=16 || sent.rows.length>16};
  });
}

// Keep staff receipts searchable in Other mail without changing delivery or stop-on-reply history.
async function prospectIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const { rows } = await db.execute<{ id: string }>(sql`
    SELECT e.metadata->'sfp'->>'salesMessageId' AS id FROM communication_events e
    JOIN outbound_send_log l ON l.id::text=e.metadata->'sfp'->>'sendId' AND l.contact_id=e.contact_id
    JOIN contacts c ON c.id=l.contact_id
    LEFT JOIN users staff ON lower(trim(staff.email))=lower(trim(l.to_address))
      AND staff.role IN ('admin','manager','sales_rep','staff')
    WHERE e.automation_stop_reason='sfp_sales_reply'
    AND e.metadata->'sfp'->>'salesMessageId' IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})
    GROUP BY 1 HAVING count(*)=1 AND bool_and(
      staff.id IS NULL AND lower(trim(l.to_address)) !~ '@(meetlibertybancard|libertybancard)[.]com$'
      AND l.record_class_at_event NOT IN ('test','demo','synthetic')
      AND coalesce(c.record_class,'unknown') NOT IN ('test','demo','synthetic')
      AND NOT ${sql.raw(syntheticQaIdentitySql("c"))}
    )`);
  return new Set(rows.map(row=>row.id));
}
