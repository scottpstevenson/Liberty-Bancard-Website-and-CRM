import {assertInboxVisibility,communicationVisibility} from '../services/communications/message-visibility';
import {readStoredInbox,readAuditSubjects} from '../services/communications/stored-inbox';
import {readInboxRecord} from '../services/communications/inbox-record';
import {linkUnknownSender,readInboxProjection,unlinkedDetailAccess} from '../services/communications/unknown-sender';
import {bindWorkActor,WorkCommandError} from '../services/work-item-command';
import {z} from 'zod';
/**
 * AI Inbox Routes — /api/inbox/*
 *
 * Unified inbound message feed with AI classification, reply drafting,
 * and gated action dispatch.
 */
import crypto from "crypto";
import type { Express } from "express";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { db } from "../db";
import { auditLogs, contacts, ghlActivityLog } from "@shared/schema";
import { desc, eq, and, gte, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { classifyIntent, mapIntentToAction } from "../services/sdr/reply-intelligence";
import { resolvePolicy } from "../services/sender-policy";
import { serverError, safeMessage } from "../utils/server-error";
import { authorizeContactAccess, authorizeInboxItemAccess, authorizeLiveChatAccess, canAccessOwner, denyCrmObject } from "../services/crm-object-access";
import { getInboxItem, getInboxAccessMetadata, rememberInboxSourceItem } from "../storage/inbox";
import { applyConsentCommand } from "../services/consent-authority";
import { storedInboxHeaders } from "../services/ghl-message-normalization";
import { getPauseState } from "../services/outbound-pause-authority";
import { FIRST_PARTY_BOOK_URL, resolveSalesBooking } from "../services/message-cta-contract";

const GHL_API_BASE = "https://services.leadconnectorhq.com";

function getGhlConfig() {
  const apiKey = process.env.GHL_PRIVATE_INTEGRATION_TOKEN || process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;
  if (!apiKey || !locationId) return null;
  return { apiKey, locationId, calendarId: process.env.GHL_CALENDAR_ID };
}

async function ghlFetch(path: string, options: RequestInit = {}): Promise<any> {
  const config = getGhlConfig();
  if (!config) throw new Error("GHL not configured");
  const url = `${GHL_API_BASE}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        Version: "2021-07-28",
        ...(options.headers as Record<string, string> || {}),
      },
    });
    clearTimeout(timer);
    if (!response.ok) {
      // Never copy provider bodies into exceptions: callers log stable codes.
      throw new Error(`GHL_HTTP_${response.status}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export interface InboxItem {
  id: string;
  contactId: number | null;
  contactName: string;
  companyName: string;
  channel: "email" | "sms" | "ghl_chat" | "voicemail" | "site";
  direction: "inbound";
  body: string;
  subject?: string;
  preview?: string;
  receivedAt: string;
  intentLabel: string | null;
  confidence: number | null;
  isRead: boolean;
  assignedTo?: string | null;
  work?:{ownerId:string|null;department:string|null};
  aiIntent?: string | null;
  phone?: string;
  ghlConversationId?: string;
  providerMessageId?: string;
  // voicemail-specific
  voicemailDuration?: number | null;
  voicemailUrl?: string | null;
  transcript?: string | null;
  // site/live-chat-specific
  liveChatSessionId?: string | null;
  liveChatStatus?: string | null;
  pageUrl?: string | null;
  detailAccess?: "authorized_read" | "unlinked_email_read" | "unlinked_chat_read" | "unlinked_message_read" | "unmapped_contact";
}

function unlinkedInboxAccess(sourceId: string, channel: string | null, locationId?: string) {
  const access = unlinkedDetailAccess(sourceId, channel, locationId);
  return access === "unmapped_contact" ? undefined : access;
}

/** Stable, gap-free merge. Provider continuations may advance through the
 * fetched batches because every non-emitted winner is carried in remainder. */
export function mergeInboxPage(
  remainder: InboxItem[],
  fetched: InboxItem[],
  limit: number,
): { page: InboxItem[]; remainder: InboxItem[] } {
  const byId = new Map<string, InboxItem>();
  for (const item of [...remainder, ...fetched]) if (!byId.has(item.id)) byId.set(item.id, item);
  const ordered = [...byId.values()].sort((a, b) =>
    new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
    || a.id.split("::")[0].localeCompare(b.id.split("::")[0])
    || a.id.localeCompare(b.id));
  return { page: ordered.slice(0, limit), remainder: ordered.slice(limit) };
}
// ─── Helpers ───────────────────────────────────────────────────────────────────

function intentToDepartment(intent: string): string {
  switch (intent) {
    case "meeting_intent":
    case "interested":
    case "call_me":
    case "booked":
      return "sales";
    case "send_info":
    case "pricing_question":
    case "already_have_provider":
    case "wrong_person":
    case "sent_statement":
      return "accounts";
    case "stop":
    case "angry":
      return "support";
    case "unclear":
    case "later":
    case "not_interested":
    default:
      return "sales";
  }
}

function intentToMessageCategory(intent: string) {
  const dept = intentToDepartment(intent);
  if (dept === "support") return "support" as const;
  if (dept === "accounts") return "accounts" as const;
  return "cold_outreach" as const;
}

/** First-party booking link when the validated sales calendar resolves; null otherwise (never a hardcoded calendar). */
function salesBookingUrl(): string | null {
  return resolveSalesBooking(process.env).available ? FIRST_PARTY_BOOK_URL : null;
}

function buildDraftReply(intent: string, contactName: string, bookingUrl: string | null): string {
  // `lead` is the sentence that introduces the link; without a configured calendar the reply asks for a time instead.
  const book = (lead: string) => (bookingUrl ? `${lead}${bookingUrl}` : "Reply with a time that works for you and we will confirm it.");
  const firstName = contactName.split(" ")[0] || "there";

  switch (intent) {
    case "meeting_intent":
    case "call_me":
      return `Hi ${firstName},\n\nThank you for reaching out! I'd love to connect. ${book("You can book a time directly here: ")}\n\nLooking forward to speaking with you!\n\nBest,\nLiberty Bancard`;
    case "interested":
      return `Hi ${firstName},\n\nThat's great to hear! I'd love to show you how we can help with your payment processing.\n\n${book("You can book a quick savings analysis here: ")}\n\nBest,\nLiberty Bancard`;
    case "send_info":
    case "pricing_question":
      return `Hi ${firstName},\n\nThank you for your interest! I'd be happy to share more details. The best way for us to give you accurate numbers is through a free statement review — we'll do a side-by-side comparison with your current rates.\n\nYou can upload your most recent processing statement here: https://libertybancard.com/upload-statement\n\n${book("Or book a quick call to go over everything: ")}\n\nBest,\nLiberty Bancard`;
    case "sent_statement":
      return `Hi ${firstName},\n\nThank you for sending your statement! Our team will review it and put together a personalized savings analysis within 24–48 hours.\n\n${book("If you'd like to discuss sooner, you can book a call here: ")}\n\nBest,\nLiberty Bancard`;
    case "already_have_provider":
      return `Hi ${firstName},\n\nI completely understand — it's always smart to evaluate your options before making any changes.\n\nWould you be open to a no-obligation side-by-side comparison? Most merchants we review are surprised to find they're paying 20–40% more than they need to. There's no commitment.\n\n${book("Book a quick call here: ")}\n\nBest,\nLiberty Bancard`;
    case "wrong_person":
      return `Hi ${firstName},\n\nApologies for the mix-up! Could you point me to the right person who handles payment processing decisions at your company? We'll follow up with them directly.\n\nThank you,\nLiberty Bancard`;
    case "booked":
      return `Hi ${firstName},\n\nWonderful — looking forward to our meeting! Here's what to expect:\n\n• We'll review your current processing statement\n• Identify specific savings opportunities\n• Answer any questions you have\n\n${book("If you need to reschedule: ")}\n\nSee you soon!\nLiberty Bancard`;
    case "later":
      return `Hi ${firstName},\n\nPerfectly understood — no rush at all! I'll check back in a few weeks. If anything changes before then, ${book("feel free to book a time here: ")}\n\nBest,\nLiberty Bancard`;
    case "not_interested":
      return `Hi ${firstName},\n\nNo problem at all — I appreciate you letting me know. If your situation changes in the future, we're always here to help.\n\nBest,\nLiberty Bancard`;
    case "stop":
    case "angry":
      return ""; // No draft — contact must be suppressed
    case "unclear":
      return `Hi ${firstName},\n\nThank you for reaching out! Could you tell me a little more about what you're looking for? I want to make sure I get you the right information.\n\nBest,\nLiberty Bancard`;
    default:
      return `Hi ${firstName},\n\nThank you for your message! A member of our team will follow up with you shortly.\n\nBest,\nLiberty Bancard`;
  }
}

function buildNextActionRecommendation(intent: string): string {
  switch (intent) {
    case "meeting_intent":
    case "call_me":
    case "interested":
      return "book_appointment";
    case "send_info":
    case "pricing_question":
      return "send_upload_instructions";
    case "sent_statement":
      return "send_upload_instructions";
    case "already_have_provider":
      return "send_reply";
    case "wrong_person":
      return "assign_to_sales";
    case "booked":
      return "assign_to_support";
    case "stop":
    case "angry":
      return "mark_unsubscribed";
    case "unclear":
    case "later":
      return "create_task";
    default:
      return "escalate_to_scott";
  }
}

export function registerInboxRoutes(app: Express, readerDependencies?: {
  config:()=>ReturnType<typeof getGhlConfig>; read:(path:string)=>Promise<any>;
}) {
  // Test seam changes readers only; every effect retains the real guarded
  // dispatcher and cannot use a supplied fake provider transport.
  const readProvider=readerDependencies?.read ?? ghlFetch;
  const providerConfig=readerDependencies?.config ?? getGhlConfig;
  // Read the existing pause authority; this observation never grants delivery,
  // changes controls, initializes workers, or calls a provider.
  app.get("/api/inbox/send-state", isDashboardUser, async (_req,res)=>{
    const pause=await getPauseState();
    const reason=pause.source==="safe_default"
      ? "Outreach is paused until an administrator confirms the sending settings."
      : pause.state==="paused" ? !pause.reason||/fail-closed/i.test(pause.reason) ? "Outreach is paused." : pause.reason
      : pause.state==="activating" ? pause.reason || "Outreach is being turned on and is not available yet."
      : "Sending is off until delivery is confirmed for this channel.";
    res.setHeader("Cache-Control","no-store");
    res.json({state:pause.state,reason,source:pause.source,epoch:pause.epoch.toString(),
      availability:pause.source==="database"?"available":"unavailable",canSend:false,
      capability:"pause_observation_only",asOf:new Date().toISOString()});
  });
  // ─── GET /api/inbox/items — unified inbound feed ───────────────────────────
  const storedRead=(countOnly=false)=>async(req:any,res:any)=>{
    res.setHeader('Cache-Control','private, no-store');
    try{
      const {pool}=await import('../db');
      const result=await readStoredInbox(pool,bindWorkActor(req.user),req.query,countOnly);
      if("items" in result && result.items && (req.user.role==="admin"||req.user.role==="manager")){
        const location=providerConfig()?.locationId;
        for(const row of result.items)if(row.contactId===null){
          row.detailAccess=unlinkedInboxAccess(row.id,row.channel,location)??row.detailAccess;
        }
      }
      res.json(result);
    }
    catch(error){if(error instanceof z.ZodError)return res.status(400).json({code:'INVALID_INBOX_QUERY',message:'Check the selected Inbox filters.'});if(error instanceof WorkCommandError)return res.status(error.status).json({message:error.message});return res.status(503).json({message:'Stored Inbox messages could not be read. Retry to check for messages.'});}
  };
  app.get('/api/inbox/items',isDashboardUser,storedRead());
  app.get('/api/inbox/count',isDashboardUser,storedRead(true));

  // Apply to detail and every item action before any body/provider access.
  app.use('/api/inbox/items/:id',isDashboardUser,async(req,res,next)=>{
    try{
      const id=String(req.params.id);
      // Native session summaries may predate any stored message. The GET handler
      // still enforces live-chat ownership. All stored messages and actions need the visibility fence.
      const summary=req.method==="GET" && req.path==="/" && /^live_chat:local::session:[1-9]\d*$/.test(id);
      if(!summary || await getInboxAccessMetadata(id))await assertInboxVisibility(db,id,(req.user as any).id);
      next();
    }
    catch(error){if(error instanceof WorkCommandError)return void res.status(error.status).json({message:'Message unavailable'});next(error);}
  });

  app.get('/api/inbox/items/:id/reply-identity',isDashboardUser,async(req,res)=>{
    try{
      const resolved=await authorizeInboxItemAccess(req,res,String(req.params.id));if(!resolved)return;
      const email=resolved.channel==='email'||resolved.channel==='ghl_chat',policy=resolvePolicy('support');
      res.set('Cache-Control','private, no-store');
      return res.json({channel:email?'email':resolved.channel,from:email?policy.from:null,
        displayName:email?policy.displayName:resolved.channel==='site'?'You, in website chat':'Sending number not confirmed',
        state:email?'Delivery from this address is not confirmed yet':resolved.channel==='site'?'Chat replies are not turned on':'The sender is not confirmed yet',canSend:false});
    }catch(error){serverError(res,error);}
  });

  // A thread read uses the same immutable source/object authority as classify;
  // it never accepts caller-supplied content or fetches a provider.
  app.get("/api/inbox/items/:id", isDashboardUser, async (req, res) => {
    try {
      const sourceId = String(req.params.id);
      if (sourceId.startsWith("live_chat:local::")) {
        const sessionKey = sourceId.match(/^live_chat:local::session:([1-9]\d*)$/);
        const sessionId = sessionKey ? Number(sessionKey[1]) : NaN;
        if (!Number.isSafeInteger(sessionId)) return void denyCrmObject(res);
        const chat = await storage.getLiveChat(sessionId);
        const authorized = await authorizeLiveChatAccess(req, res, chat);
        if (!authorized) return;
        const contact = authorized.contactId ? await storage.getContact(authorized.contactId) : undefined;
        // A contact may be archived or reassigned after the initial session authorization.
        if (authorized.contactId != null && (!contact || contact.archivedAt ||
            !canAccessOwner(req.user as {role?:string;email?:string},contact.assignedTo,true))) {
          return void denyCrmObject(res);
        }
        const contactName = contact
          ? [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim()
            || contact.companyName || contact.email || contact.phone || "Unidentified contact"
          : authorized.visitorName || authorized.visitorEmail || "Unmapped site visitor";
        res.setHeader("Cache-Control", "no-store");
        return res.json({
          id: sourceId, contactId: authorized.contactId, contactName,
          companyName: contact?.companyName ?? null, channel: "site",
          sourceScope: "local_session_projection",
          body: null, subject: null,
          preview: `${authorized.status} site chat`,
          receivedAt: authorized.lastMessageAt, createdAt: authorized.createdAt,
          updatedAt: authorized.lastMessageAt, isRead: null,
          liveChatSessionId: authorized.sessionId, liveChatStatus: authorized.status,
          pageUrl: authorized.pageUrl,
        });
      }
      const role = (req.user as any)?.role;
      if (role === "admin" || role === "manager") {
        const observed = await getInboxItem(sourceId);
        const access = observed?.contactId === null
          ? unlinkedInboxAccess(sourceId, observed.sourceItemType, providerConfig()?.locationId) : undefined;
        if (observed && access) {
          const extra = await readInboxProjection(sourceId);
          const headers = storedInboxHeaders(extra?.projection);
          res.setHeader("Cache-Control", "no-store");
          return res.json({
            id: sourceId, contactId: null, contactName: headers.senderName ?? (sourceId.startsWith("ghl:") && observed.sourceItemType === "email" ? "HighLevel sender unavailable" : "Sender unavailable"), companyName: null,
            ...headers, version: extra?.version ?? null,
            channel: observed.sourceItemType, detailAccess: access, body: observed.sourceBody,
            preview: null, isRead: null, receivedAt: observed.sourceReceivedAt,
            createdAt: observed.createdAt, updatedAt: observed.updatedAt,
          });
        }
      }
      const resolved = await authorizeInboxItemAccess(req, res, sourceId);
      if (!resolved) return;
      if (!["email", "sms", "ghl_chat", "voicemail", "site"].includes(resolved.channel ?? "")) {
        return res.status(422).json({ message: "Stored message channel is unavailable; no reply channel is inferred." });
      }
      const contact = resolved.contact;
      const extra = await readInboxProjection(sourceId);
      const headers = storedInboxHeaders(extra?.projection);
      if (!headers.subject && resolved.item.sourceNamespace === "audit:local" && resolved.channel === "email") {
        const {pool} = await import("../db");
        const subjects = await readAuditSubjects(pool, (req.user as any).id, [resolved.item.id]);
        headers.subject = subjects.get(resolved.item.id) ?? null;
      }
      const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim()
        || contact.companyName || contact.email || contact.phone || "Unidentified contact";
      res.setHeader("Cache-Control", "no-store");
      res.json({
        id: String(req.params.id), contactId: contact.id,
        contactName: name, companyName: contact.companyName ?? null,
        channel: resolved.channel, body: resolved.body ?? null,
        ghlConversationId: resolved.providerConversationId ?? undefined,
        ...headers, version: extra?.version ?? null, preview: null,
        // The durable observation does not establish a current unread count.
        isRead: null, receivedAt: resolved.item.sourceReceivedAt,
        createdAt: resolved.item.createdAt, updatedAt: resolved.item.updatedAt,
      });
    } catch (error) { serverError(res, error); }
  });

  // Contact, company, deal, owner and next step beside an open message. Read only.
  app.get("/api/inbox/contacts/:id/record", isDashboardUser, async (req, res) => {
    try {
      const contactId = Number(req.params.id);
      if (!Number.isSafeInteger(contactId) || contactId <= 0) return res.status(400).json({ message: "Invalid contact ID" });
      if (!await authorizeContactAccess(req, res, contactId)) return;
      const actor = req.user as { role: string; email: string }, { pool } = await import("../db");
      const record = await readInboxRecord(pool, contactId, { role: actor.role, email: actor.email });
      res.setHeader("Cache-Control", "private, no-store");
      return record ? res.json(record) : res.status(404).json({ message: "Contact unavailable" });
    } catch (error) { serverError(res, error); }
  });

  // Link an unknown sender to one contact. Local only: no reply, no contact creation and no provider call.
  app.post("/api/inbox/items/:id/link-contact", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const body = z.object({ contactId: z.number().int().positive().max(2147483647), expectedVersion: z.number().int().positive() }).strict().parse(req.body);
      if (!await authorizeContactAccess(req, res, body.contactId)) return;
      res.json(await linkUnknownSender({ actor: bindWorkActor(req.user), sourceKey: String(req.params.id), ...body }));
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ message: "Choose a contact, then link again." });
      if (error instanceof WorkCommandError) return res.status(error.status).json({ message: error.message });
      serverError(res, error);
    }
  });

  // ─── POST /api/inbox/items/:id/classify ───────────────────────────────────
  app.post("/api/inbox/items/:id/classify", isDashboardUser, async (req, res) => {
    try {
      const resolved = await authorizeInboxItemAccess(req, res, String(req.params.id));
      if (!resolved) return;
      if (!resolved.body) return res.status(409).json({ message: "Inbox item has no immutable server-observed content" });

      // Build context
      let merchantName: string | undefined;
      let merchantVertical: string | undefined;
      if (resolved.contact) {
        try {
          const contact = resolved.contact;
          if (contact) {
            merchantName = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.companyName || undefined;
            merchantVertical = contact.vertical || undefined;
          }
        } catch { /* ignore */ }
      }

      const classification = await classifyIntent(resolved.body, {
        merchantName,
        merchantVertical,
      });

      const action = mapIntentToAction(classification.intent);
      const bookingUrl = salesBookingUrl();
      const contactName = merchantName || "there";
      const suggestedReply = buildDraftReply(classification.intent, contactName, bookingUrl);
      const nextAction = buildNextActionRecommendation(classification.intent);

      // Resolve sender policy
      const msgCategory = intentToMessageCategory(classification.intent);
      const policy = resolvePolicy(msgCategory);

      // Check pause state
      const globalPausedRaw = await storage.getSystemSetting("outboundGlobalPaused");
      const globalPaused = globalPausedRaw === true || globalPausedRaw === "true";

      const channelStr = resolved.channel || "email";
      let channelPaused = false;
      if (channelStr === "email") {
        const emailPausedRaw = await storage.getSystemSetting("emailChannelPaused");
        channelPaused = emailPausedRaw !== "false" && emailPausedRaw !== false && emailPausedRaw != null;
      } else if (channelStr === "sms") {
        const smsPausedRaw = await storage.getSystemSetting("smsChannelPaused");
        channelPaused = smsPausedRaw !== "false" && smsPausedRaw !== false && smsPausedRaw != null;
      }

      const sendBlocked = globalPaused || channelPaused;
      const sendBlockReason = globalPaused
        ? "Outbound paused — review only"
        : channelPaused
        ? `${channelStr.toUpperCase()} channel paused — review only`
        : null;

      // Appointment booking: if no calendar, create task flag
      const hasCalendar = !!bookingUrl;

      res.json({
        itemId: req.params.id,
        classification,
        suggestedReply,
        nextAction,
        senderIdentity: {
          from: policy.from,
          replyTo: policy.replyTo,
          displayName: policy.displayName,
          signatureType: policy.signatureType,
          department: policy.category,
        },
        channel: channelStr,
        sendBlocked,
        sendBlockReason,
        hasCalendar,
        bookingUrl,
      });
    } catch (err: any) {
      console.error("[Inbox] classify error:", err.message);
      serverError(res, err);
    }
  });

  // ─── POST /api/inbox/items/:id/action ─────────────────────────────────────
  // Mutation endpoint — requires dashboard role (admin/manager/agent).
  // Partner, affiliate, and other authenticated-but-non-CRM roles are excluded.
  app.post("/api/inbox/items/:id/action", requireRole("admin", "manager", "agent"), async (req, res) => {
    try {
      let {
        action,
        contactId,
        channel,
        intent,
        confidence,
        replyText,
        senderIdentity,
      } = req.body as {
        action: string;
        contactId?: number;
        channel?: string;
        intent?: string;
        confidence?: number;
        replyText?: string;
        senderIdentity?: { from?: string; displayName?: string };
      };

      const ALLOWED_ACTIONS = [
        "send_reply",
        "book_appointment",
        "send_upload_instructions",
        "create_task",
        "assign_to_sales",
        "assign_to_support",
        "mark_unsubscribed",
        "escalate_to_scott",
      ];
      if (!ALLOWED_ACTIONS.includes(action)) {
        return res.status(400).json({ message: `Unknown action: ${action}` });
      }
      const resolved = await authorizeInboxItemAccess(req, res, String(req.params.id), { exactAssignment: true });
      if (!resolved) return;
      // Client body identifiers are presentation data, never authorization input.
      contactId = resolved.contact.id;
      channel = resolved.channel || channel;

      const userId = (req.user as any)?.id?.toString() ?? null;
      const channelRaw = channel || "email";
      // Normalize effective transport channel: ghl_chat sends via GHL Email API,
      // so treat it identically to "email" for all pause and policy checks.
      const effectiveChannel = channelRaw === "sms" ? "sms" : "email";
      const channelStr = effectiveChannel;

      // ── Gate: send_reply must check pause state ───────────────────────────
      if (action === "send_reply") {
        const globalPausedRaw = await storage.getSystemSetting("outboundGlobalPaused");
        const globalPaused = globalPausedRaw === true || globalPausedRaw === "true";

        if (globalPaused) {
          await storage.createAuditLog({
            action: "inbox_send_blocked_global_pause",
            entityType: "contact",
            entityId: contactId || 0,
            actorType: "user",
            actorId: userId,
            details: { inboxItemId: req.params.id, channel: channelStr, rawChannel: channelRaw, intent, reason: "outboundGlobalPaused" },
          });
          return res.status(409).json({ message: "Outbound paused — send blocked. Review mode only." });
        }

        if (channelStr === "email") {
          // Covers both "email" and "ghl_chat" (normalized above)
          const emailPausedRaw = await storage.getSystemSetting("emailChannelPaused");
          const emailPaused = emailPausedRaw !== "false" && emailPausedRaw !== false && emailPausedRaw != null;
          if (emailPaused) {
            return res.status(409).json({ message: "Email channel paused — send blocked." });
          }
        } else if (channelStr === "sms") {
          const smsPausedRaw = await storage.getSystemSetting("smsChannelPaused");
          const smsPaused = smsPausedRaw !== "false" && smsPausedRaw !== false && smsPausedRaw != null;
          if (smsPaused) {
            return res.status(409).json({ message: "SMS channel paused — send blocked." });
          }
          // Check A2P registration
          const a2pId = process.env.A2P_REGISTRATION_ID;
          const phoneNumberId = process.env.GHL_PHONE_NUMBER_ID;
          if (!a2pId || !phoneNumberId) {
            return res.status(409).json({
              message: "SMS unavailable — A2P registration not complete. Use email channel.",
            });
          }
        }

        // ── No-prospect-send guard ────────────────────────────────────────
        // If the guard is active, block any send where the recipient email
        // is not on the allowlist. Fail-closed: missing identity = blocked.
        {
          const guardKey = channelStr === "sms" ? "deliveryNoProspectSendSms" : "deliveryNoProspectSendEmail";
          const guardRaw = await storage.getSystemSetting(guardKey);
          const guardActive = guardRaw === true || guardRaw === "true";
          if (guardActive) {
            const allowlistRaw = await storage.getSystemSetting("deliveryTestEmailAllowlist");
            const allowlist: string[] = typeof allowlistRaw === "string"
              ? allowlistRaw.split(",").map((e: string) => e.trim().toLowerCase()).filter(Boolean)
              : [];
            // Resolve recipient identity from contact record (fail-closed when absent)
            let recipientEmail: string | null = null;
            if (contactId) {
              const guardContact = await storage.getContact(contactId);
              recipientEmail = guardContact?.email?.trim().toLowerCase() ?? null;
            }
            // Internal domain (@libertybancard.com) is always allowed — matches
            // the same exception used in sequence-worker no-prospect guards.
            const isInternalDomain = recipientEmail !== null && recipientEmail.endsWith("@libertybancard.com");
            const allowed = isInternalDomain || (recipientEmail !== null && allowlist.includes(recipientEmail));
            if (!allowed) {
              await storage.createAuditLog({
                action: "inbox_send_blocked_no_prospect_guard",
                entityType: "contact",
                entityId: contactId || 0,
                actorType: "user",
                actorId: userId,
                details: {
                  inboxItemId: req.params.id,
                  channel: channelStr,
                  recipientEmail,
                  allowlistSize: allowlist.length,
                  reason: recipientEmail
                    ? "recipient not on test allowlist"
                    : "contact has no email — cannot verify identity (fail-closed)",
                  guardKey,
                  timestamp: new Date().toISOString(),
                },
              });
              return res.status(409).json({
                message: `No-prospect-send guard active — ${recipientEmail ? `${recipientEmail} is not on the test allowlist` : "contact has no verified email identity"}. Disable the guard in Deliverability Settings or add this address to the allowlist.`,
                blocked: true,
                guardKey,
              });
            }
          }
        }

        // ── Fail-fast GHL send ────────────────────────────────────────────
        if (!replyText?.trim()) {
          return res.status(400).json({ message: "replyText is required for send_reply" });
        }

        const sendConfig = getGhlConfig();
        if (!sendConfig) {
          // GHL not configured — record as draft-only, no error
          await storage.createAuditLog({
            action: "inbox_send_reply_draft_only",
            entityType: "contact",
            entityId: contactId || 0,
            actorType: "user",
            actorId: userId,
            details: {
              inboxItemId: req.params.id,
              channel: channelStr,
              intent,
              deliveryOutcome: "ghl_not_configured",
              timestamp: new Date().toISOString(),
            },
          });
          return res.json({ ok: true, delivered: false, deliveryNote: "GHL not configured — message not sent." });
        }

        // Build GHL message payload
        const msgType = channelStr === "sms" ? "SMS" : "Email";
        const ghlPayload: any = { type: msgType, message: replyText };
        if (resolved.providerConversationId) ghlPayload.conversationId = resolved.providerConversationId;
        if (channelStr === "email" && contactId) {
          const contact = await storage.getContact(contactId);
          if (contact?.email) {
            ghlPayload.to = [contact.email];
            ghlPayload.from = senderIdentity?.from || "accounts@libertybancard.com";
          }
        }

        // ── Dual outbound gate (transport boundary) ───────────────────────────
        // Required ordering (prevents pause-activation race):
        //   1. authorize()         — check current state
        //   2. registerInflight()  — hold the token so the activation barrier
        //                            counts us; drain waits for us before pausing
        //   3. recheckEpoch()      — verify epoch unchanged after we hold the token
        //   4. coordinator.canExecute() — check logical holds (fail closed)
        //   5. ghlFetch()          — network I/O (the actual send)
        //   6. deregisterInflight() — release in finally
        //
        // Placing recheckEpoch() AFTER registerInflight() closes the race window
        // where a pause could commit between check and hold with no token visible.
        let ghlMessageId: string | null = null;
        try {
          const { authorize, recheckEpoch } = await import("../services/outbound-pause-authority");
          const { registerInflight, deregisterInflight } = await import("../services/outbound-control-service");
          const { canExecute } = await import("../services/outbound-queue-coordinator");

          // Step 1: authorize
          const pauseDecision = await authorize({});
          if (!pauseDecision.allowed) {
            return res.status(503).json({ message: `Outbound paused: ${pauseDecision.reasonCode}` });
          }

          // Step 2: register in-flight BEFORE epoch recheck
          const inflightToken = crypto.randomUUID();
          await registerInflight(inflightToken, pauseDecision.epoch);
          let sendResult: any;
          try {
            // Step 3: epoch recheck after registration (drain sees our token now)
            const epochOk = await recheckEpoch(pauseDecision.epoch);
            if (!epochOk) {
              return res.status(503).json({ message: "Outbound paused: epoch changed before send" });
            }

            // Step 4: canonical logical-hold check immediately before the effect.
            // canExecute fails closed on coordinator/DB errors.
            const coordinatorAllowed = await canExecute("inbox-reply");
            if (!coordinatorAllowed) {
              return res.status(503).json({ message: "Outbound paused: coordinator hold active for inbox-reply" });
            }

            // Step 5: network I/O
            sendResult = await ghlFetch("/conversations/messages", {
              method: "POST",
              body: JSON.stringify(ghlPayload),
            });
          } finally {
            // Step 6: always deregister, even on error or early return
            deregisterInflight(inflightToken);
          }
          ghlMessageId = sendResult?.messageId || sendResult?.id || null;
        } catch (sendErr: any) {
          // Delivery failed — write failure audit and return error (fail-fast)
          console.error("[Inbox] GHL send failed:", sendErr.message);
          await storage.createAuditLog({
            action: "inbox_send_reply_failed",
            entityType: "contact",
            entityId: contactId || 0,
            actorType: "user",
            actorId: userId,
            details: {
              inboxItemId: req.params.id,
              channel: channelStr,
              intent,
              deliveryOutcome: "failed",
              error: sendErr.message,
              timestamp: new Date().toISOString(),
            },
          });
          return res.status(502).json({
            ok: false,
            message: safeMessage(sendErr.message, "Reply delivery failed"),
            deliveryOutcome: "failed",
          });
        }

        // Delivery succeeded — write success audit and fall through to common audit below
        await storage.createAuditLog({
          action: "inbox_send_reply_sent",
          entityType: "contact",
          entityId: contactId || 0,
          actorType: "user",
          actorId: userId,
          details: {
            inboxItemId: req.params.id,
            channel: channelStr,
            intent,
            confidence,
            deliveryOutcome: "sent",
            ghlMessageId,
            senderIdentity: senderIdentity?.from || null,
            timestamp: new Date().toISOString(),
          },
        });
        return res.json({ ok: true, delivered: true, ghlMessageId, action: "send_reply" });
      }

      // ── book_appointment ──────────────────────────────────────────────────
      if (action === "book_appointment") {
        if (!salesBookingUrl() && contactId) {
          // Create a manual task
          await storage.createAuthorityTask({
            title: `Book appointment manually`,
            description: `AI Inbox: book_appointment action — intent: ${intent || "meeting_intent"}. Contact ID: ${contactId}. No GHL calendar configured.`,
            contactId,
            status: "pending",
            priority: "high",
            source: "ai_inbox",
            automationKey: `ai_inbox_book_${req.params.id}`,
          });
        }
        // If calendar is configured, the booking URL is returned in classify — no server action needed
      }

      // ── send_upload_instructions ──────────────────────────────────────────
      if (action === "send_upload_instructions") {
        // This action is informational — inserts upload copy into reply draft on the frontend
        // Server-side we log it; actual send goes through send_reply
      }

      // ── create_task ───────────────────────────────────────────────────────
      if (action === "create_task" && contactId) {
        await storage.createAuthorityTask({
          title: `Follow up with contact — ${intent || "unclear"} intent`,
          description: `AI Inbox classified inbound message as "${intent}" (confidence: ${confidence ? Math.round(confidence * 100) : "?"}%). Manual follow-up required.`,
          contactId,
          status: "pending",
          priority: "normal",
          source: "ai_inbox",
          automationKey: `ai_inbox_task_${req.params.id}`,
        });
      }

      // ── assign_to_sales ───────────────────────────────────────────────────
      if (action === "assign_to_sales" && contactId) {
        await storage.createAuthorityTask({
          title: "Route to Sales — AI Inbox",
          description: `Inbound message classified as "${intent}" — route to sales team. Review original message in inbox.`,
          contactId,
          status: "pending",
          priority: "normal",
          source: "ai_inbox",
          automationKey: `ai_inbox_sales_${req.params.id}`,
        });
      }

      // ── assign_to_support ─────────────────────────────────────────────────
      if (action === "assign_to_support" && contactId) {
        await storage.createAuthorityTask({
          title: "Route to Support — AI Inbox",
          description: `Inbound message classified as "${intent}" — route to support/onboarding team.`,
          contactId,
          status: "pending",
          priority: "normal",
          source: "ai_inbox",
          automationKey: `ai_inbox_support_${req.params.id}`,
        });
      }

      // ── mark_unsubscribed ─────────────────────────────────────────────────
      if (action === "mark_unsubscribed" && contactId) {
        // Fail-fast: if suppression write fails, surface the error — don't claim success
        let suppressionOutcome: "suppressed" | "failed" = "suppressed";
        let suppressionError: string | null = null;
        try {
          const withdrawalChannel = channelStr === "sms" || channelStr === "email"
            ? channelStr
            : null;
          await applyConsentCommand({
            subject: { type: "contact", id: contactId },
            kind: withdrawalChannel ? "opt_out" : "global_dnc",
            ...(withdrawalChannel ? { channel: withdrawalChannel } : {}),
            purpose: "outreach",
            eventNamespace: "inbox_action",
            eventKey: `${req.params.id}:mark_unsubscribed:${withdrawalChannel ?? "global"}`,
            source: "inbox_stop_or_angry",
            actorId: userId,
            evidence: { inboxItemId: req.params.id, intent, inboundChannel: channelStr },
            details: { inboxItemId: req.params.id, intent, channel: channelStr },
          });
        } catch (suppErr: any) {
          suppressionOutcome = "failed";
          suppressionError = suppErr.message;
          await storage.createAuditLog({
            action: "contact_unsubscribed_inbox_failed",
            entityType: "contact",
            entityId: contactId,
            actorType: "user",
            actorId: userId,
            details: { inboxItemId: req.params.id, intent, channel: channelStr, error: suppErr.message },
          });
          return res.status(500).json({
            ok: false,
            message: safeMessage(suppErr.message, "Failed to suppress contact"),
            deliveryOutcome: "failed",
          });
        }
        await storage.createAuditLog({
          action: "contact_unsubscribed_inbox",
          entityType: "contact",
          entityId: contactId,
          actorType: "user",
          actorId: userId,
          details: {
            inboxItemId: req.params.id,
            intent,
            channel: channelStr,
            reason: "stop_or_angry_intent",
            suppressionOutcome,
          },
        });
      }

      // ── escalate_to_scott ─────────────────────────────────────────────────
      if (action === "escalate_to_scott" && contactId) {
        await storage.createAuthorityTask({
          title: "Escalate to Scott — AI Inbox",
          description: `AI Inbox: message classified as "${intent}" and flagged for Scott's review. High priority.`,
          contactId,
          status: "pending",
          priority: "high",
          source: "ai_inbox",
          automationKey: `ai_inbox_escalate_${req.params.id}`,
        });
        storage.createNotification({
          channel: "internal",
          title: "Inbox Escalation — Review Required",
          message: `Contact #${contactId} requires Scott's attention. Intent: ${intent || "unknown"}.`,
          type: "alert",
          metadata: { contactId, intent, inboxItemId: req.params.id },
        } as any).catch(() => {});
      }

      // ── Audit log for every action ────────────────────────────────────────
      await storage.createAuditLog({
        action: `inbox_action_${action}`,
        entityType: "contact",
        entityId: contactId || 0,
        actorType: "user",
        actorId: userId,
        details: {
          inboxItemId: req.params.id,
          action,
          channel: channelStr,
          intent: intent || null,
          confidence: confidence || null,
          senderIdentity: senderIdentity?.from || null,
          timestamp: new Date().toISOString(),
        },
      });

      res.json({ ok: true, action, message: `Action "${action}" executed successfully.` });
    } catch (err: any) {
      console.error("[Inbox] action error:", err.message);
      serverError(res, err);
    }
  });

  // ─── GET /api/inbox/contacts/:contactId/thread — cross-channel timeline ───
  app.get("/api/inbox/contacts/:contactId/thread", isDashboardUser, async (req, res) => {
    try {
      const contactId = Number(req.params.contactId);
      if (!contactId || isNaN(contactId)) {
        return res.status(400).json({ message: "Invalid contactId" });
      }
      if (!await authorizeContactAccess(req, res, contactId)) return;

      const { getContactCommunicationEvents } = await import("../services/communication-events");
      const events = await getContactCommunicationEvents(contactId, 100, (req.user as any).id);

      // Also pull live-chat messages if any sessions are linked to this contact
      const chatRows = await db.execute(sql`
        SELECT lc.id, lc.session_id, lc.status, lc.created_at, lc.last_message_at,
               lcm.id AS msg_id, lcm.sender_type, lcm.sender_name, lcm.content, lcm.created_at AS msg_at
        FROM live_chats lc
        LEFT JOIN live_chat_messages lcm ON lcm.chat_id = lc.id
        WHERE lc.contact_id = ${contactId}
        ORDER BY lcm.created_at DESC
        LIMIT 50
      `);

      const chatEvents = (chatRows.rows as any[])
        .filter(r => r.msg_id)
        .map(r => ({
          id: `chat-msg-${r.msg_id}`,
          direction: r.sender_type === "agent" ? "outbound" : "inbound",
          channel: "chat",
          provider: "internal",
          body: r.content,
          subject: null,
          status: "received",
          createdAt: r.msg_at,
          visibility: "Team",
          metadata: { sessionId: r.session_id, chatStatus: r.status, senderName: r.sender_name },
        }));

      // Normalize comm events
      const normalized = events.map(e => ({
        id: `comm-${e.id}`,
        visibility: communicationVisibility(e),
        direction: e.direction,
        channel: e.channel,
        provider: e.provider,
        body: e.body,
        subject: e.subject,
        status: e.status,
        intent: e.intentClassification,
        confidence: e.intentConfidence ? parseFloat(String(e.intentConfidence)) : null,
        createdAt: e.createdAt,
        metadata: e.metadata,
      }));

      // Merge and sort by time
      const timeline = [...normalized, ...chatEvents]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 100);

      res.json({ contactId, timeline, total: timeline.length });
    } catch (err: any) {
      console.error("[Inbox] thread error:", err.message);
      serverError(res, err);
    }
  });

  // ─── POST /api/inbox/reply — email reply via SMTP ─────────────────────────
  app.post("/api/inbox/reply", requireRole("admin", "manager", "agent"), async (req, res) => {
    try {
      const { sourceItemId, subject, body: replyBody } = req.body as {
        sourceItemId?: string;
        subject?: string;
        body?: string;
      };

      if (!replyBody?.trim()) {
        return res.status(400).json({ message: "body is required" });
      }
      if (!sourceItemId || typeof sourceItemId !== "string") {
        return res.status(400).json({ message: "sourceItemId is required" });
      }
      try{await assertInboxVisibility(db,sourceItemId,(req.user as any).id);}catch(error){if(error instanceof WorkCommandError)return res.status(error.status).json({message:'Message unavailable'});throw error;}
      const resolved = await authorizeInboxItemAccess(req, res, sourceItemId, { exactAssignment: true });
      if (!resolved) return;
      if (resolved.channel !== "email" && resolved.channel !== "ghl_chat") {
        return res.status(409).json({ message: "Inbox item is not an email reply target" });
      }
      const contactId = resolved.contact.id;
      const contact = resolved.contact;
      if (!contact.email) {
        return res.status(400).json({ message: "Contact has no email address" });
      }

      const user = req.user as any;
      const userId = String(user?.id || "");

      // ── Gate: global pause ────────────────────────────────────────────────
      const globalPausedRaw = await storage.getSystemSetting("outboundGlobalPaused");
      const globalPaused = globalPausedRaw === true || globalPausedRaw === "true";
      if (globalPaused) {
        await storage.createAuditLog({
          action: "inbox_reply_blocked_global_pause",
          entityType: "contact", entityId: contactId, actorType: "user", actorId: userId,
          details: { contactId, to: contact.email, timestamp: new Date().toISOString() },
        });
        return res.status(409).json({ message: "Outbound paused — send blocked." });
      }

      // ── Gate: email channel pause ─────────────────────────────────────────
      const emailPausedRaw = await storage.getSystemSetting("emailChannelPaused");
      const emailPaused = emailPausedRaw !== "false" && emailPausedRaw !== false && emailPausedRaw != null;
      if (emailPaused) {
        return res.status(409).json({ message: "Email channel paused — send blocked." });
      }

      // ── Gate: no-prospect-send guard ──────────────────────────────────────
      const guardRaw = await storage.getSystemSetting("deliveryNoProspectSendEmail");
      const guardActive = guardRaw === true || guardRaw === "true";
      if (guardActive) {
        const allowlistRaw = await storage.getSystemSetting("deliveryTestEmailAllowlist");
        const allowlist: string[] = typeof allowlistRaw === "string"
          ? allowlistRaw.split(",").map((e: string) => e.trim().toLowerCase()).filter(Boolean)
          : [];
        const recipientEmail = contact.email.trim().toLowerCase();
        const isInternal = recipientEmail.endsWith("@libertybancard.com");
        if (!isInternal && !allowlist.includes(recipientEmail)) {
          await storage.createAuditLog({
            action: "inbox_reply_blocked_no_prospect_guard",
            entityType: "contact", entityId: contactId, actorType: "user", actorId: userId,
            details: { contactId, to: contact.email, allowlistSize: allowlist.length, timestamp: new Date().toISOString() },
          });
          return res.status(409).json({
            message: `No-prospect-send guard active — ${recipientEmail} is not on the test allowlist.`,
            blocked: true,
          });
        }
      }

      // ── C-12 (#1626): canonical contactability gate before dispatch ────────
      const { evaluateContactability } = await import("../services/contactability");
      const contactability = await evaluateContactability({
        contactId,
        channel: "email",
        campaignType: "manual_reply",
        mode: "enforcement",
      });
      if (!contactability.allowed) {
        console.warn(`[Inbox] reply denied by contactability: ${contactability.reason} (contactId=${contactId})`);
        return res.status(409).json({
          message: "Send blocked by contactability policy",
          reason: contactability.reason,
        });
      }

      let deliveryOutcome: "sent" | "blocked" | "failed" | "not_configured" = "sent";
      let deliveryError: string | null = null;

      // C-11 (#1626): capture the SMTP result — sendSmtpEmail returns
      // { success: false } (does not throw) when pause-blocked or unconfigured.
      let smtpResult: { success: boolean; error?: string };
      try {
        // Route-level dual gate immediately before dispatch. sendSmtpEmail also
        // retains its transport-boundary authority/epoch gate; this coordinator
        // check adds the independent logical-hold boundary without owning a queue.
        const { authorize } = await import("../services/outbound-pause-authority");
        const { canExecute } = await import("../services/outbound-queue-coordinator");
        const pauseDecision = await authorize({});
        const coordinatorAllowed = pauseDecision.allowed
          ? await canExecute("inbox-reply")
          : false;
        if (!pauseDecision.allowed || !coordinatorAllowed) {
          smtpResult = {
            success: false,
            error: !pauseDecision.allowed
              ? `Outbound paused: ${pauseDecision.reasonCode}`
              : "Outbound paused: coordinator hold active for inbox-reply",
          };
        } else {
          const { sendSmtpEmail } = await import("../services/smtp-email");
          smtpResult = await sendSmtpEmail({
            to: contact.email,
            subject: subject || `Re: Your inquiry`,
            html: replyBody.replace(/\n/g, "<br>"),
            category: "support",
            contactId,
          });
        }
      } catch (smtpErr: any) {
        smtpResult = { success: false, error: smtpErr.message || "SMTP delivery failed" };
      }

      if (!smtpResult.success) {
        deliveryError = smtpResult.error || "SMTP delivery failed";
        const lowered = deliveryError.toLowerCase();
        if (lowered.includes("paused") || lowered.includes("blocked")) {
          deliveryOutcome = "blocked";
        } else if (lowered.includes("not configured") || lowered.includes("not_configured") || lowered.includes("missing smtp")) {
          deliveryOutcome = "not_configured";
        } else {
          deliveryOutcome = "failed";
        }
        console.error(`[Inbox] SMTP reply not sent (outcome=${deliveryOutcome}, contactId=${contactId})`);

        // Truthful state: record the real outcome, never "sent"
        const { recordOutboundSend } = await import("../services/communication-events");
        await recordOutboundSend({
          contactId,
          channel: "email",
          provider: "smtp",
          subject: subject || null,
          body: replyBody,
          // recordOutboundSend status enum has no "not_configured" — map to "skipped"
          status: deliveryOutcome === "blocked" ? "blocked" : deliveryOutcome === "not_configured" ? "skipped" : "failed",
          actorUserId: userId,
        metadata: { repliedBy: userId, deliveryOutcome, error: deliveryError },
        }).catch(() => {});
        await storage.createAuditLog({
          action: "inbox_email_reply_failed",
          entityType: "contact", entityId: contactId, actorType: "user", actorId: userId,
          details: { contactId, deliveryOutcome, error: deliveryError, timestamp: new Date().toISOString() },
        });
        const statusCode = deliveryOutcome === "blocked" ? 409 : deliveryOutcome === "not_configured" ? 503 : 502;
        return res.status(statusCode).json({ ok: false, message: safeMessage(deliveryError, "Email delivery failed"), deliveryOutcome });
      }

      // Record as outbound communication event
      const { recordOutboundSend } = await import("../services/communication-events");
      await recordOutboundSend({
        contactId,
        channel: "email",
        provider: "smtp",
        subject: subject || null,
        body: replyBody,
        status: "sent",
        actorUserId: userId,
        metadata: { repliedBy: userId },
      });

      await storage.createAuditLog({
        action: "inbox_email_reply_sent",
        entityType: "contact",
        entityId: contactId,
        actorType: "user",
        actorId: userId,
        details: { contactId, subject: subject || null, to: contact.email, deliveryOutcome, timestamp: new Date().toISOString() },
      });

      res.json({ ok: true, to: contact.email, deliveryOutcome });
    } catch (err: any) {
      console.error("[Inbox] reply error:", err.message);
      serverError(res, err);
    }
  });
}
