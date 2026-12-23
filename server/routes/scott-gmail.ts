import {readMailboxReaderStatus} from '../services/gmail-mailbox-reader';
import {nativeWorkFilters,matchesNativeWork} from '@shared/native-mailbox-work';
import {readNativeMessageWork} from '../services/communications/native-message-work';
import type { Express, Request, RequestHandler, Response } from "express";
import type { gmail_v1 } from "googleapis";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { contacts } from "@shared/schema";
import {
  GMAIL_MESSAGE_ID, SCOTT_GMAIL_ADDRESS, SCOTT_GMAIL_PATH, SCOTT_GMAIL_URL,
  type ScottGmailMessage, type ScottGmailPage, type ScottGmailSummary,
} from "@shared/scott-gmail";
import { db } from "../db";
import { authStorage, requireRole } from "../replit_integrations/auth";
import { evaluateGmailInboxReply } from "../services/contactability";
import { htmlToPlainText, isGmailReplyMessageId, parseMailbox } from "../services/gmail-mime";
import { getGmailReaderClient, sendGmailEmail } from "../services/gmail-oauth";
import { authorize } from "../services/outbound-pause-authority";
import { canExecute } from "../services/outbound-queue-coordinator";
import { getSendLogByKey, markSendFailed, markSendSent } from "../services/outbound-send-log";
import { storage } from "../storage";

const listQuery = z.object({
  ...nativeWorkFilters.shape,
  q: z.string().trim().max(500).default(""),
  page: z.string().min(1).max(512).optional(),
}).strict();
const replyInput = z.object({
  requestId: z.string().uuid(),
  body: z.string().trim().min(1).max(18_000),
}).strict();
const allowedId = z.string().regex(GMAIL_MESSAGE_ID);
const MAX_ENCODED_BODY = 320_000;
const header = (part: gmail_v1.Schema$MessagePart | null | undefined, name: string) =>
  part?.headers?.find(item => item.name?.toLowerCase() === name)?.value ?? "";
const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;

function summarize(message: gmail_v1.Schema$Message): ScottGmailSummary {
  const ms = Number(message.internalDate);
  const date = message.internalDate && Number.isFinite(ms) ? new Date(ms) : null;
  return {
    id: message.id!,
    from: header(message.payload, "from"),
    subject: header(message.payload, "subject"),
    receivedAt: date && Number.isFinite(date.valueOf()) ? date.toISOString() : null,
    unread: message.labelIds?.includes("UNREAD") ?? false,
    snippet: message.snippet ?? "",
  };
}

function replyEnvelope(message: gmail_v1.Schema$Message) {
  if (message.labelIds?.some(label => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(label))) return null;
  const from = parseMailbox(header(message.payload, "from"))?.address.toLowerCase();
  const to = parseMailbox(header(message.payload, "reply-to") || header(message.payload, "from"))?.address.toLowerCase();
  if (!from || !to || from === SCOTT_GMAIL_ADDRESS || to === SCOTT_GMAIL_ADDRESS) return null;
  return { from, to };
}

function canThread(message: gmail_v1.Schema$Message): boolean {
  return GMAIL_MESSAGE_ID.test(message.threadId ?? "") && isGmailReplyMessageId(header(message.payload, "message-id"));
}

function messageContent(message: gmail_v1.Schema$Message) {
  const text: string[] = [];
  const html: string[] = [];
  const attachments: string[] = [];
  let clipped = false;
  let remaining = MAX_ENCODED_BODY;
  const parts = message.payload ? [message.payload] : [];
  while (parts.length) {
    const part = parts.pop()!;
    if (part.filename || /^attachment\b/i.test(header(part, "content-disposition")) || part.mimeType === "message/rfc822") {
      if (attachments.length < 50) attachments.push(part.filename || "Attachment");
      continue;
    }
    if (part.parts?.length) {
      for (let i = part.parts.length - 1; i >= 0; i--) parts.push(part.parts[i]);
      continue;
    }
    const kind = part.mimeType === "text/plain" ? text : part.mimeType === "text/html" ? html : null;
    if (!kind) continue;
    const data = part.body?.data;
    if (!data) {
      if (part.body?.attachmentId) clipped = true;
      continue;
    }
    const size = Math.min(data.length, remaining);
    if (size < data.length) clipped = true;
    kind.push(Buffer.from(data.slice(0, size), "base64url").toString("utf8"));
    remaining -= size;
  }
  const body = text.join("\n\n").trim() || htmlToPlainText(html.join("\n"));
  return { body: body.slice(0, 120_000), clipped: clipped || body.length > 120_000, attachments };
}

function escapedReply(body: string) {
  return "<div>" + body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>") + "</div>";
}

const enabled = (value: unknown) => value === true || value === "true";
const channelPaused = (value: unknown) => value != null && value !== false && value !== "false";

type Dependencies = { getReader: typeof getGmailReaderClient; send: typeof sendGmailEmail };

export function registerScottGmailRoutes(app: Express, dependencies: Dependencies = { getReader: getGmailReaderClient, send: sendGmailEmail }) {
  const admin = requireRole("admin");
  type MailHandler = (req: Request, res: Response, gmail: gmail_v1.Gmail) => Promise<unknown>;

  function ownerOnly(handler: MailHandler): RequestHandler {
    return async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      try {
        const actorId = (req.user as { id?: string } | undefined)?.id;
        const actor = actorId ? await authStorage.getUser(actorId) : null;
        if (actor?.accountState !== "active" || actor.role !== "admin" || actor.email?.toLowerCase() !== SCOTT_GMAIL_ADDRESS) {
          return res.status(403).json({ message: "Only the owner of this Gmail mailbox can access it." });
        }
        const reader = await dependencies.getReader();
        if (!reader.ok || reader.account !== SCOTT_GMAIL_ADDRESS) {
          return res.status(503).json({ message: "Scott’s Gmail needs to be connected in Outbound Readiness." });
        }
        const profile = await reader.gmail.users.getProfile({ userId: "me" });
        if (profile.data.emailAddress?.toLowerCase() !== SCOTT_GMAIL_ADDRESS) {
          return res.status(503).json({ message: "The connected Google account is different from Scott’s Gmail." });
        }
        return await handler(req, res, reader.gmail);
      } catch (error) {
        const status = statusOf(error);
        if (status === 404) return res.status(404).json({ message: "Gmail could not find this message." });
        if (status === 401 || status === 403 || status === 400 && (error as { message?: string }).message?.includes("invalid_grant")) {
          return res.status(503).json({ message: "Google could not authorize access. Check Scott’s Gmail connection in Outbound Readiness." });
        }
        console.warn("[Scott Gmail] Mailbox request failed", error instanceof Error ? error.name : "UnknownError", status);
        return res.status(503).json({ message: "Gmail is temporarily unavailable. Try again." });
      }
    };
  }

  app.get(SCOTT_GMAIL_PATH, admin, ownerOnly(async (req, res, gmail) => {
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ message: "Check the Gmail search or reload the list." });
    const { q, page } = parsed.data;
    const result = await gmail.users.messages.list({
      userId: "me",
      maxResults: 20,
      ...(q ? { q, includeSpamTrash: /(?:^|[\s{(])in:(?:anywhere|spam|trash)\b/i.test(q) } : { labelIds: ["INBOX"] }),
      pageToken: page,
    });
    const ids = (result.data.messages ?? []).flatMap(item => item.id && GMAIL_MESSAGE_ID.test(item.id) ? [item.id] : []);
    const items: ScottGmailSummary[] = [];
    for (let start = 0; start < ids.length; start += 5) {
      const batch = await Promise.all(ids.slice(start, start + 5).map(async id => {
        try {
          const result = await gmail.users.messages.get({ userId: "me", id, format: "metadata", metadataHeaders: ["From", "Subject"] });
          return summarize({ ...result.data, id });
        } catch (error) {
          if (statusOf(error) === 404) return null;
          throw error;
        }
      }));
      items.push(...batch.filter(item => item !== null));
    }
    const contexts=await readNativeMessageWork('gmail',SCOTT_GMAIL_ADDRESS,items.map(item=>item.id));
    const scoped=items.map(item=>({...item,context:contexts.get(item.id)??null})).filter(item=>matchesNativeWork(item,parsed.data,(req.user as any).id));
    const checkpoint=await readMailboxReaderStatus();
    return res.json({ items:scoped, nextPage: result.data.nextPageToken ?? null,lastSyncAt:checkpoint.account===SCOTT_GMAIL_ADDRESS?checkpoint.lastSuccessAt:null } satisfies ScottGmailPage);
  }));

  app.get(SCOTT_GMAIL_PATH + "/:id", admin, ownerOnly(async (req, res, gmail) => {
    const id = allowedId.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: "Invalid Gmail message." });
    const { data: message } = await gmail.users.messages.get({ userId: "me", id: id.data, format: "full" });
    const threadId = GMAIL_MESSAGE_ID.test(message.threadId ?? "") ? message.threadId : id.data;
    return res.json({
      context:(await readNativeMessageWork('gmail',SCOTT_GMAIL_ADDRESS,[id.data])).get(id.data)??null,
      ...summarize({ ...message, id: id.data }),
      ...messageContent(message),
      replyTo: canThread(message) ? replyEnvelope(message)?.to ?? null : null,
      gmailUrl: SCOTT_GMAIL_URL + "#all/" + threadId,
    } satisfies ScottGmailMessage);
  }));

  app.post(SCOTT_GMAIL_PATH + "/:id/reply", admin, ownerOnly(async (req, res, gmail) => {
    const id = allowedId.safeParse(req.params.id);
    const input = replyInput.safeParse(req.body);
    if (!id.success || !input.success) return res.status(400).json({ message: "Check the message and reply text." });
    const key = "scott-gmail:" + id.data + ":" + input.data.requestId;
    const uncertain = () => res.status(409).json({
      code: "gmail_reply_uncertain", message: "Gmail may have accepted this reply. Check the Gmail thread before sending again.",
    });
    const rejected = () => res.status(409).json({
      code: "gmail_reply_rejected", message: "Gmail did not accept this reply. Check the mailbox connection and try again.",
    });
    const previous = await getSendLogByKey(key);
    if (previous?.sentAt) return res.json({ ok: true });
    if (previous?.status === "failed") return rejected();
    if (previous) return uncertain();

    const [globalPause, emailPause, guard, allowlist, pause, coordinatorAllowed] = await Promise.all([
      storage.getSystemSetting("outboundGlobalPaused"), storage.getSystemSetting("emailChannelPaused"),
      storage.getSystemSetting("deliveryNoProspectSendEmail"), storage.getSystemSetting("deliveryTestEmailAllowlist"),
      authorize({}), canExecute("inbox-reply"),
    ]);
    if (enabled(globalPause) || channelPaused(emailPause) || !pause.allowed || !coordinatorAllowed) {
      return res.status(409).json({ message: "CRM email sending is paused." });
    }
    if (process.env.EMAIL_OVERRIDE_TO?.trim()) {
      return res.status(503).json({ message: "Gmail replies are unavailable while the email recipient override is active." });
    }

    const { data: message } = await gmail.users.messages.get({ userId: "me", id: id.data, format: "metadata", metadataHeaders: ["From", "Reply-To", "Subject", "Message-ID", "References"] });
    const envelope = replyEnvelope(message);
    if (!envelope || !canThread(message)) return res.status(409).json({ message: "Open this message in Gmail to reply." });
    const { from, to } = envelope;
    const allowedTest = typeof allowlist === "string" && allowlist.split(",").some(email => email.trim().toLowerCase() === to);
    if (enabled(guard) && !to.endsWith("@libertybancard.com") && !allowedTest) {
      return res.status(409).json({ message: "The current sending settings only allow staff and test recipients." });
    }
    const matchingContacts = await db.select({ id: contacts.id }).from(contacts)
      .where(and(eq(contacts.email, to), isNull(contacts.archivedAt)));
    for (const contact of matchingContacts) {
      const decision = await evaluateGmailInboxReply({ contactId: contact.id, recipient: to, originalSender: from });
      if (!decision.allowed) return res.status(409).json({ message: "The current contact permissions block email to this recipient." });
    }

    const inReplyTo = header(message.payload, "message-id");
    const references = (header(message.payload, "references").match(/<[^<>]+>/g) ?? []).filter(isGmailReplyMessageId);
    const originalSubject = header(message.payload, "subject").replace(/[\r\n\0]+/g, " ").trim();
    const subject = /^re:/i.test(originalSubject) ? originalSubject : ("Re: " + originalSubject).trim();
    const created = await db.execute(sql`
      INSERT INTO outbound_send_log (idempotency_key, channel, to_address, status)
      VALUES (${key}, 'email_gmail', '', 'dispatching')
      ON CONFLICT (idempotency_key) DO NOTHING RETURNING id
    `);
    if (!created.rows.length) return uncertain();
    try {
      const sent = await dependencies.send({
        from: SCOTT_GMAIL_ADDRESS,
        to, subject,
        html: escapedReply(input.data.body),
        text: input.data.body,
        commercialPurpose: "transactional_response",
        requireAcceptedAlias: true,
        inboxReply: { account: SCOTT_GMAIL_ADDRESS, threadId: message.threadId!, inReplyTo, references },
      });
      if (sent.outcome === "unsent") {
        await markSendFailed({ idempotencyKey: key, failureReason: "Gmail did not accept the reply." });
        return rejected();
      }
      if (!sent.success) return uncertain();
      await markSendSent({ idempotencyKey: key });
      return res.json({ ok: true });
    } catch {
      return uncertain();
    }
  }));
}
