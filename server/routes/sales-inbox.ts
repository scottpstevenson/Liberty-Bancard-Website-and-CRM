import type {SalesMailboxReadDeps} from '../services/sfp-sales-imap-reader';
import {nativeWorkFilters} from '@shared/native-mailbox-work';
import type { Express, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { rememberInboxSourceItem } from "../storage/inbox";
import { addEmailEngagement } from "../services/email-engagement";
import { evaluateContactability, evaluateSalesStaffReply } from "../services/contactability";
import { authorize } from "../services/outbound-pause-authority";
import { canExecute } from "../services/outbound-queue-coordinator";
import { getSendLogByKey, markSendFailed, markSendSent } from "../services/outbound-send-log";
import { salesConversation, listSalesInbox, readSalesInboxMessage, SalesInboxError } from "../services/sales-inbox-mailbox";
import { readSalesImapStatus, SALES_INBOX_MESSAGE_ID } from "../services/sfp-sales-imap-reader";
import { readSfpColdMailbox } from "../services/sender-policy";
import { releaseSenderCapacity, reserveSenderCapacity } from "../services/sfp-sender-capacity";
import { isSfpColdSmtpConfigured, sendSalesInboxEmail } from "../services/smtp-email";

const messageId = z.string().regex(SALES_INBOX_MESSAGE_ID);
const listQuery = z.object({
  ...nativeWorkFilters.shape,
  search: z.string().trim().max(160).regex(/^[^\r\n\0]*$/).default(""),
  // "mail" is every message except warm-up. "all" still means every message and must be asked for by name.
  category: z.enum(["inbox","mail","all","warmup","bounce","auto_reply","prospect","other"]).default("mail"),
  before: messageId.optional(),
  folder: z.enum(["inbox", "junk"]).default("inbox"),
}).strict();
const draft = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reply"),
    requestId: z.string().uuid(),
    body: z.string().trim().min(1).max(20_000),
  }).strict(),
  z.object({
    action: z.literal("forward"),
    requestId: z.string().uuid(),
    body: z.string().trim().max(20_000),
    to: z.string().trim().toLowerCase().email().max(254),
  }).strict(),
]);
const isEnabled = (value: unknown) => value === true || value === "true";
const isPaused = (value: unknown) => value != null && value !== false && value !== "false";
const internal = (email: string) => email.endsWith("@libertybancard.com");

function htmlText(body: string) {
  const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  return body.split(/(https:\/\/[^\s<>"']+)/g).map((part, index) => {
    if (index % 2 === 0) return escape(part).replace(/\r?\n/g, "<br>");
    const url = part.replace(/[).,;!?]+$/, "");
    return '<a href="' + escape(url) + '">' + escape(url) + "</a>" + escape(part.slice(url.length));
  }).join("");
}

function fail(res: Response, error: unknown, fallback: string) {
  if (error instanceof SalesInboxError) return res.status(error.status).json({ message: error.message, ...(error.code ? { code: error.code } : {}) });
  console.warn("[Sales inbox] Request unavailable", error instanceof Error ? error.name : "UnknownError");
  return res.status(503).json({ message: fallback });
}

export function registerSalesInboxRoutes(app: Express, readDependencies?:SalesMailboxReadDeps) {
  const admin = requireRole("admin");

  app.get("/api/inbox/sales/status", admin, async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(await readSalesImapStatus());
    } catch (error) {
      return fail(res, error, "Reply tracking status is unavailable.");
    }
  });

  app.get("/api/inbox/sales", admin, async (req, res) => {
    const query = listQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ message: "Invalid Sales inbox filters." });
    try {
      const page = await listSalesInbox(query.data.search, query.data.before, query.data.folder, query.data.category,{filter:query.data,actorId:(req.user as any).id},readDependencies);
      res.setHeader("Cache-Control", "private, no-store");
      const checkpoint=await readSalesImapStatus();
      return res.json({...page,lastSyncAt:checkpoint.lastSuccessAt});
    } catch (error) {
      return fail(res, error, "The Sales inbox could not be loaded. Try again.");
    }
  });

  app.get("/api/inbox/sales/:id/conversation", admin, async (req,res) => {
    const parsed = messageId.safeParse(req.params.id);
    if (!parsed.success) return res.status(400).json({message:"Invalid Sales message."});
    res.setHeader("Cache-Control","private, no-store");
    try { return res.json(await salesConversation(parsed.data)); }
    catch (error) { return fail(res,error,"Conversation unavailable."); }
  });

  app.get("/api/inbox/sales/:id", admin, async (req, res) => {
    const parsed = messageId.safeParse(req.params.id);
    if (!parsed.success) return res.status(400).json({ message: "Invalid Sales message." });
    try {
      const { messageId: _messageId, references: _references, ...message } = await readSalesInboxMessage(parsed.data);
      const { rows: matches } = await db.execute<{
        receiptId: number; contactId: number; sourceAuditId: number | null; snippet: string | null; receivedAtMs: number | null;
      }>(sql`
        SELECT l.id AS "receiptId", e.contact_id AS "contactId", a.id AS "sourceAuditId",
          a.details->>'snippet' AS snippet, (extract(epoch FROM a.created_at) * 1000)::float8 AS "receivedAtMs"
        FROM communication_events e JOIN outbound_send_log l
          ON l.id::text=e.metadata->'sfp'->>'sendId' AND l.contact_id=e.contact_id
        LEFT JOIN LATERAL (
          SELECT id, details, created_at FROM audit_logs
          WHERE action='email_inbound' AND entity_type='contact' AND entity_id=e.contact_id
            AND details->>'communicationEventId'=e.id::text ORDER BY id LIMIT 1
        ) a ON true
        WHERE e.automation_stop_reason='sfp_sales_reply' AND e.metadata->'sfp'->>'salesMessageId'=${message.id}
        ORDER BY e.id DESC LIMIT 2
      `);
      const reply = !message.delivery && message.kind === "prospect" && matches.length === 1 ? matches[0] : null;
      let workSourceKey: string | null = null;
      if (reply?.sourceAuditId && reply.snippet && reply.receivedAtMs != null) {
        const key = `audit:local::email:${reply.sourceAuditId}`;
        const item = await rememberInboxSourceItem({
          sourceItemId: key, sourceItemType: "email", sourceBody: reply.snippet,
          sourceReceivedAt: new Date(reply.receivedAtMs), contactId: reply.contactId,
        });
        if (item.contactId === reply.contactId) workSourceKey = key;
      }
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({ ...message, kind: reply ? "prospect" : message.kind, receiptId: reply?.receiptId ?? null, contactId: reply?.contactId ?? null, workSourceKey });
    } catch (error) {
      return fail(res, error, "The message could not be loaded. Try again.");
    }
  });

  app.post("/api/inbox/sales/:id/send", admin, async (req, res) => {
    const parsed = messageId.safeParse(req.params.id);
    const composed = draft.safeParse(req.body);
    if (!parsed.success || !composed.success) return res.status(400).json({ message: "Check the message and recipient." });
    const input = composed.data;
    const key = `sales-inbox:${input.requestId}`;
    const awaitingConfirmation = () => res.status(409).json({
      message: "This send may already have reached Mailforge. Check Sent Emails before sending again.",
      uncertain: true,
    });

    try {
      const existing = await getSendLogByKey(key);
      if (existing?.sentAt) return res.json({ ok: true, receiptId: existing.id });
      if (existing?.status === "failed") return res.status(409).json({
        message: "The previous attempt was refused. You can try sending again.", code: "sales_send_not_accepted",
      });
      if (existing) return awaitingConfirmation();

      const [globalPause, emailPause, coldPause, guard, allowlist, pause] = await Promise.all([
        storage.getSystemSetting("outboundGlobalPaused"), storage.getSystemSetting("emailChannelPaused"),
        storage.getSystemSetting("coldEmailChannelPaused"), storage.getSystemSetting("deliveryNoProspectSendEmail"),
        storage.getSystemSetting("deliveryTestEmailAllowlist"), authorize({}),
      ]);
      if (isEnabled(globalPause) || isPaused(emailPause) || isPaused(coldPause) || !pause.allowed ||
          !await canExecute("inbox-reply")) {
        return res.status(409).json({ message: "Outbound email is paused." });
      }
      if (process.env.EMAIL_OVERRIDE_TO?.trim() || !isSfpColdSmtpConfigured()) {
        return res.status(503).json({ message: "Sales sending is unavailable with the current delivery settings." });
      }
      const message = await readSalesInboxMessage(parsed.data, true);
      if (message.account !== readSfpColdMailbox()) {
        return res.status(503).json({ message: "The Sales inbox and sending mailbox do not match." });
      }
      const to = input.action === "reply" ? message.replyTo : input.to;
      if (!to || to === message.account) return res.status(409).json({ message: "This message has no eligible reply address." });
      const allowedTest = typeof allowlist === "string" && allowlist.split(",").some(email => email.trim().toLowerCase() === to);
      if (isEnabled(guard) && !internal(to) && !allowedTest) {
        return res.status(409).json({ message: "The current sending settings only allow staff and test recipients." });
      }
      const contact = await storage.getContactByEmail(to);
      if (!contact && !internal(to)) {
        return res.status(409).json({ message: "This recipient needs a unique active CRM contact before you can send from Sales." });
      }
      const actor = req.user as { id?: string };
      if (contact) {
        const contactability = input.action === "reply"
          ? await evaluateSalesStaffReply({ contactId: contact.id, actorId: actor.id, recipient: to, originalSender: message.from })
          : await evaluateContactability({ contactId: contact.id, channel: "email", campaignType: "manual_reply", mode: "enforcement" });
        if (!contactability.allowed) return res.status(409).json({ message: "The current contact permissions block email to this recipient." });
      }
      if (input.action === "forward" && (!message.body || message.clipped)) {
        return res.status(409).json({ message: "Open this message in Mailforge to forward the original." });
      }

      const originalSubject = message.subject.replace(/[\r\n\0]+/g, " ").trim().slice(0, 260) || "(No subject)";
      const subject = input.action === "reply"
        ? /^re:/i.test(originalSubject) ? originalSubject : `Re: ${originalSubject}`
        : /^(fw|fwd):/i.test(originalSubject) ? originalSubject : `Fwd: ${originalSubject}`;
      const body = input.action === "reply" ? input.body
        : `${input.body}\n\n---------- Forwarded message ----------\nFrom: ${message.from ?? "Unknown sender"}\nSubject: ${originalSubject}\n\n${message.body}`.trim();
      const domain = message.account.split("@")[1];
      const wireId = `<${input.requestId}@${domain}>`;
      const created = await db.execute<{ id: number }>(sql`
        INSERT INTO outbound_send_log
          (idempotency_key, contact_id, channel, from_address, to_address, subject, provider_message_id, status)
        VALUES (${key}, ${contact?.id ?? null}, 'email_smtp', ${message.account}, ${to}, ${subject}, ${wireId}, 'dispatching')
        ON CONFLICT (idempotency_key) DO NOTHING RETURNING id
      `);
      if (!created.rows.length) return awaitingConfirmation();
      const receiptId = created.rows[0].id;
      const reserved = await reserveSenderCapacity();
      if (!reserved.ok) {
        await markSendFailed({ idempotencyKey: key, failureReason: reserved.reason });
        return res.status(409).json({ message: "Sales has no sending capacity available.", code: "sales_send_not_accepted" });
      }

      const tracked = addEmailEngagement({ text: body, html: htmlText(body) }, { source: "sequence", id: receiptId });
      const result = await sendSalesInboxEmail({
        to, subject, html: tracked.html, text: tracked.text ?? body,
        contactId: contact?.id,
        envelope: {
          messageId: wireId,
          ...(input.action === "reply" && message.messageId ? {
            inReplyTo: message.messageId, references: [...new Set([...message.references, message.messageId])].slice(-25),
          } : {}),
        },
      });
      if (!result.success) {
        if (result.outcome !== "unsent") return awaitingConfirmation();
        await releaseSenderCapacity(reserved.reservation);
        await markSendFailed({ idempotencyKey: key, failureReason: "Mailforge did not accept the message." });
        return res.status(409).json({ message: "The message was not sent. Check the delivery settings and try again.", code: "sales_send_not_accepted" });
      }
      try {
        await markSendSent({
          idempotencyKey: key,
          providerMessageId: result.messageId,
          fromAddress: result.fromAddress,
          sentContent: result.sentContent,
          smtpReceipt: result.smtpReceipt,
        });
      } catch {
        return awaitingConfirmation();
      }
      if (contact) {
        const { recordOutboundSend } = await import("../services/communication-events");
        await recordOutboundSend({
          contactId: contact.id, channel: "email", provider: "smtp", subject, body: input.body, actorUserId: actor.id,
          externalMessageId: result.messageId ?? wireId,
          metadata: { source: "sales_inbox", providerAccountId: message.account, nativeMessageId: wireId },
        }).catch(() => {});
      }
      await storage.createAuditLog({
        action: input.action === "reply" ? "sales_inbox_reply_sent" : "sales_inbox_forward_sent",
        entityType: "outbound_send", entityId: receiptId, actorType: "user", actorId: actor.id,
        details: { sourceMessage: message.id, receiptId },
      }).catch(() => {});
      return res.json({ ok: true, receiptId });
    } catch (error) {
      return fail(res, error, "Sales could not complete this request. Check Sent Emails before trying again.");
    }
  });
}
