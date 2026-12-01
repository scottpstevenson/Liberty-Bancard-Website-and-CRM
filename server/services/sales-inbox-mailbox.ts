import type { FetchMessageObject, ImapFlow, MessageStructureObject } from "imapflow";
import { z } from "zod";
import { htmlToPlainText } from "./gmail-mime";
import { imapMessageMetadata, rfcMessageIds } from "./sfp-imap-message";
import { createSalesImapClient, listSalesJunkPaths, SALES_INBOX_MESSAGE_ID, SALES_MESSAGE_HEADERS, salesImapConfig, salesInboxMessageId } from "./sfp-sales-imap-reader";
import { classifyMailboxMessage } from "./website-email-contracts";

const PAGE_SIZE = 30;
const MAX_BODY_BYTES = 48 * 1024;
const mailboxId = /^(\d{1,20}):([1-9]\d{0,9})$/;
const addressSchema = z.string().email().max(254);

export class SalesInboxError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function readMailbox<T>(folder: "inbox" | "junk", path: string | null,
  work: (client: ImapFlow, uidValidity: string, highWater: number, account: string, mailboxPath: string) => Promise<T>) {
  const config = salesImapConfig();
  if (!config) throw new SalesInboxError(503, "The Sales mailbox is not connected.");
  const client = createSalesImapClient(config);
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

function mailboxMessage(message: FetchMessageObject, uidValidity: string, path: string) {
  const envelope = message.envelope;
  const metadata = imapMessageMetadata(message.headers ?? Buffer.alloc(0), envelope?.subject);
  const classification = classifyMailboxMessage(metadata);
  const from = envelope?.from?.[0];
  const replyAddresses = envelope?.replyTo?.length ? envelope.replyTo : envelope?.from ?? [];
  const candidate = replyAddresses.length === 1 ? replyAddresses[0]?.address?.toLowerCase() : undefined;
  const headerIds = (value: string) => rfcMessageIds(value).filter(id => /^[\x21-\x7e]+$/.test(id));
  const [messageId] = headerIds(envelope?.messageId || metadata.messageId || "");
  const references = headerIds(metadata.references ?? "");
  const isReply = references.length > 0 || rfcMessageIds(metadata.inReplyTo ?? "").length > 0;
  const replyTo = candidate && addressSchema.safeParse(candidate).success &&
    classification.kind !== "auto_reply" && classification.kind !== "bounce" && messageId ? candidate : null;
  return {
    id: salesInboxMessageId(path, uidValidity, message.uid),
    unread: !!message.flags && !message.flags.has("\\Seen"),
    from: from?.address ?? classification.fromAddress,
    fromName: from?.name ?? null,
    subject: envelope?.subject ?? metadata.subject ?? "",
    receivedAt: message.internalDate ? new Date(message.internalDate).toISOString() : null,
    kind: classification.kind === "other" && isReply ? "reply" : classification.kind,
    replyTo,
    messageId,
    references,
  };
}

export function listSalesInbox(search: string, before?: string, folder: "inbox" | "junk" = "inbox") {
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
    const uids = found.filter(uid => uid <= last).sort((a, b) => b - a).slice(0, PAGE_SIZE + 1);
    const page = uids.slice(0, PAGE_SIZE);
    const messages = page.length ? await client.fetchAll(page, {
      uid: true, envelope: true, headers: SALES_MESSAGE_HEADERS, internalDate: true, flags: true,
    }, { uid: true }) : [];
    const items = messages.sort((a, b) => b.uid - a.uid).map(message => {
      const { messageId: _messageId, references: _references, ...row } = mailboxMessage(message, validity, path);
      return row;
    });
    return { account, items, nextPage: uids.length > PAGE_SIZE ? salesInboxMessageId(path, validity, page.at(-1)!) : null };
  });
}

function bodyParts(root?: MessageStructureObject): MessageStructureObject[] {
  if (!root || root.disposition === "attachment" || root.type.startsWith("message/")) return [];
  return root.childNodes?.length ? root.childNodes.flatMap(bodyParts) : [root];
}

export function readSalesInboxMessage(id: string) {
  const selected = splitMessageId(id);
  return readMailbox(selected.path ? "junk" : "inbox", selected.path, async (client, validity, _highWater, account, path) => {
    const uid = parseSalesInboxId(selected.id, validity);
    const message = await client.fetchOne(uid, {
      uid: true, envelope: true, headers: SALES_MESSAGE_HEADERS, internalDate: true, bodyStructure: true,
    }, { uid: true });
    if (!message || message.uid !== uid) throw new SalesInboxError(404, "This message is no longer in the Sales inbox.");
    const parts = bodyParts(message.bodyStructure);
    const part = parts.find(item => item.type === "text/plain") ?? parts.find(item => item.type === "text/html");
    let body = "";
    let clipped = false;
    if (part) {
      const download = await client.download(uid, part.part ?? "1", { uid: true, maxBytes: MAX_BODY_BYTES });
      if (download.content) {
        const buffers: Buffer[] = [];
        for await (const chunk of download.content) buffers.push(Buffer.from(chunk));
        const buffer = Buffer.concat(buffers);
        clipped = buffer.length >= MAX_BODY_BYTES;
        body = part.type === "text/html" ? htmlToPlainText(buffer.toString("utf8")) : buffer.toString("utf8");
      }
    }
    return { ...mailboxMessage(message, validity, path), account, body, clipped };
  });
}
