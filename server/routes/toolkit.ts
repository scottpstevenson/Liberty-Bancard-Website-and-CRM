import type { Express } from "express";
import crypto from "crypto";
import { isAuthenticated, isDashboardUser, isAdmin, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { serverError, safeMessage } from "../utils/server-error";
import { getRoundRobinPool, assignNextRep, mutateRoundRobinPool, getEligibleRoundRobinReps } from "../services/round-robin-policy";
import { resolveWorkAssignee, WorkCommandError } from "../services/work-item-command";
import { canAccessOwner, denyCrmObject } from "../services/crm-object-access";
import { isAiPaused } from "../services/ai-audit-logger";
import { db } from "../db";
import { contacts } from "@shared/schema";
import { inArray } from "drizzle-orm";
export {getRoundRobinPool,assignNextRep};

const GHL_API_BASE = "https://services.leadconnectorhq.com";

function getGhlConfig() {
  const apiKey = process.env.GHL_PRIVATE_INTEGRATION_TOKEN || process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;
  if (!apiKey || !locationId) return null;
  // Reader selection is independent of the legacy booking-link calendar.
  return { apiKey, locationId, calendarId: process.env.GHL_APPOINTMENT_CALENDAR_ID || process.env.GHL_CALENDAR_ID };
}

async function ghlFetch(path: string, options: RequestInit = {}): Promise<any> {
  const config = getGhlConfig();
  if (!config) throw new Error("GHL not configured");
  const url = `${GHL_API_BASE}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
    Version: "2021-07-28",
    ...(options.headers as Record<string, string> || {}),
  };
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`GHL ${response.status}: ${body}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

export function registerToolkitRoutes(app: Express, readerDependencies?: {
  appointments?: {config:()=>ReturnType<typeof getGhlConfig>;read:(path:string)=>Promise<any>};
}) {
  // Read-only presentation of transport restrictions; not an authorization,
  // release approval, provider probe, or replacement for command-side gates.
  app.get("/api/tools/capabilities", isDashboardUser, async (_req, res) => {
    try {
    const denied = process.env.VG_PROVIDER_DENY_MODE === "1";
    const generationConfigured = !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    const paused = await isAiPaused();
    res.json({
      ai: { blocked: denied, reason: denied
        ? "The AI service is switched off on this copy of the CRM."
        : "Answers come from the AI service. Check them before you use them." },
      // What a person sees before asking the advisor or starting a practice call. Unlike `ai`, it also knows a pause and a missing account.
      assistant: { blocked: denied || !generationConfigured || paused, reason: denied
        ? "The AI service is switched off on this copy of the CRM."
        : !generationConfigured ? "No AI account is connected." : paused ? "AI is paused for the whole CRM."
          : "Answers come from the AI service. Check them before you use them." },
      followups: { blocked: denied || !generationConfigured, reason: denied
        ? "The AI service is switched off on this copy of the CRM, so follow-ups cannot be drafted."
        : generationConfigured ? "The AI service writes a draft. Nothing is sent and nobody is added to a sequence."
          : "Follow-ups cannot be drafted because no AI service is connected." },
      bin: { blocked: denied, reason: denied
        ? "Card lookup is switched off on this copy of the CRM."
        : "Looks up the card in an outside directory. No payment is taken." },
      asOf: new Date().toISOString(), capability: "transport_observation_only",
    });
    } catch (err) { serverError(res, err); }
  });
  // === SMS INBOX ===
  // C-01 (#1626): SMS inbox routes are admin/manager only, except that a rep may read one
  // conversation when its contact is theirs (GET thread/:conversationId). These routes
  // read GHL conversations (PII) and can send SMS to arbitrary contacts —
  // requireRole gates them; the reply route also validates that the target
  // conversation/contact maps to a known local CRM contact before sending.
  app.get("/api/sms-inbox/threads", requireRole("admin", "manager"), async (req, res) => {
    try {
      const config = getGhlConfig();
      if (!config) {
        return res.json({ threads: [], configured: false });
      }
      const limit = Number(req.query.limit) || 20;
      const result = await ghlFetch(
        `/conversations/search?locationId=${config.locationId}&limit=${limit}&type=SMS`
      );
      const conversations = result?.conversations || result?.data || [];
      const threads = conversations.map((c: any) => ({
        id: c.id,
        contactId: c.contactId,
        contactName: c.fullName || c.contactName || `${c.firstName || ""} ${c.lastName || ""}`.trim() || "Unknown",
        lastMessage: c.lastMessage || c.lastMessageBody || "",
        lastMessageDate: c.lastMessageDate || c.dateUpdated || null,
        unread: c.unreadCount > 0 || c.unread === true,
        unreadCount: c.unreadCount || 0,
        phone: c.phone || "",
      }));
      const totalUnread = threads.reduce((acc: number, t: any) => acc + (t.unreadCount || 0), 0);
      res.json({ threads, configured: true, totalUnread });
    } catch (err: any) {
      console.error("[SMS Inbox] threads error:", err.message);
      res.json({ threads: [], configured: false, error: safeMessage(err.message, "SMS inbox unavailable") });
    }
  });

  app.get("/api/sms-inbox/thread/:conversationId", isDashboardUser, async (req, res) => {
    try {
      const config = getGhlConfig();
      if (!config) return res.status(503).json({ message: "GHL not configured" });
      // The id becomes part of a provider path, so anything but a plain id stops here.
      if (!/^[\w-]{1,128}$/.test(String(req.params.conversationId))) return denyCrmObject(res);
      // A provider conversation ID is not sufficient authority: resolve it to
      // the configured account's local CRM contact before returning its PII.
      const conversation = await ghlFetch(`/conversations/${req.params.conversationId}`);
      const ghlContactId = conversation?.contactId || conversation?.conversation?.contactId;
      const contact = ghlContactId ? await storage.getContactByGhlContactId(ghlContactId) : undefined;
      const user = req.user as Parameters<typeof canAccessOwner>[0];
      if (user?.role === "agent" && (!contact || contact.archivedAt || !canAccessOwner(user, contact.assignedTo, true))) return denyCrmObject(res);
      if (!contact) {
        return res.status(404).json({ message: "Conversation is not linked to a CRM contact" });
      }
      const result = await ghlFetch(
        `/conversations/${req.params.conversationId}/messages?limit=50`
      );
      const messages = result?.messages || result?.data || [];
      res.json({ messages });
    } catch (err: any) {
      console.error("[SMS Inbox] thread error:", err.message);
      serverError(res, err);
    }
  });

  app.post("/api/sms-inbox/reply", requireRole("admin", "manager"), async (req, res) => {
    try {
      const config = getGhlConfig();
      if (!config) return res.status(503).json({ message: "GHL not configured" });
      const { conversationId, contactId, message } = req.body;
      // Authority-bearing fields are decided by the server; a caller-supplied one is refused, never trusted.
      const forged = ["purpose", "commercialPurpose", "boundPhone", "leadStateId", "inboundRequestId", "intendedRecipientContactId", "phone", "to"]
        .filter(key => req.body && Object.prototype.hasOwnProperty.call(req.body, key));
      if (forged.length) return res.status(400).json({ message: "Request contains fields only the server may set", fields: forged });
      if (!message || (!conversationId && !contactId)) {
        return res.status(400).json({ message: "message and conversationId or contactId required" });
      }

      // ── C-01 (#1626): ownership/identity validation ────────────────────────
      // The target must resolve to a known local CRM contact. Arbitrary GHL
      // contact/conversation IDs that don't map to our CRM are rejected.
      let ghlContactId: string | undefined;
      let localContact: Awaited<ReturnType<typeof storage.getContact>> | undefined;

      // Whenever a conversationId is supplied it is the actual send target, so
      // it must ALWAYS be resolved and verified — even when a contactId is
      // also supplied. Otherwise a caller could pair a benign contactId with
      // an unrelated conversation and send into that conversation.
      let convoGhlContactId: string | undefined;
      if (conversationId) {
        try {
          const convo = await ghlFetch(`/conversations/${conversationId}`);
          convoGhlContactId = convo?.contactId || convo?.conversation?.contactId;
          if (!convoGhlContactId) {
            return res.status(403).json({ message: "Conversation does not resolve to a contact" });
          }
        } catch (convoErr: any) {
          console.error("[SMS Inbox] conversation ownership lookup failed:", convoErr.message);
          return res.status(403).json({ message: "Conversation could not be verified" });
        }
      }

      if (contactId) {
        localContact = await storage.getContact(Number(contactId));
        if (!localContact) {
          return res.status(403).json({ message: "Contact is not a known CRM contact" });
        }
        if (!localContact.ghlContactId) {
          return res.status(400).json({ message: "Contact has no linked GHL contact" });
        }
        // If both identifiers were supplied, they must refer to the same
        // contact — reject mismatched pairs.
        if (convoGhlContactId && convoGhlContactId !== localContact.ghlContactId) {
          return res.status(403).json({ message: "Conversation does not belong to the specified contact" });
        }
        ghlContactId = localContact.ghlContactId;
      } else {
        // conversationId-only send: the conversation's contact must map to a
        // local CRM contact. Contactability is applied to that contact.
        localContact = await storage.getContactByGhlContactId(convoGhlContactId!);
        if (!localContact) {
          return res.status(403).json({ message: "Conversation contact is not a known CRM contact" });
        }
        ghlContactId = convoGhlContactId;
      }

      // ── C-12 (#1626): canonical contactability gate before dispatch ────────
      const { evaluateContactability } = await import("../services/contactability");
      const contactability = await evaluateContactability({
        contactId: localContact.id,
        channel: "sms",
        campaignType: "manual_reply",
        mode: "enforcement",
      });
      if (!contactability.allowed) {
        console.warn(`[SMS Inbox] reply denied by contactability: ${contactability.reason} (contactId=${localContact.id})`);
        return res.status(409).json({
          message: "Send blocked by contactability policy",
          reason: contactability.reason,
        });
      }

      // The send goes through the one SMS transport boundary (commercial class, pause authority, canonical consent and
      // number binding, per-attempt recheck). The conversation was verified above to belong to this exact contact.
      const { sendGhlSms } = await import("../services/ghl");
      const sent = await sendGhlSms({
        contactId: localContact.id,
        body: String(message),
        commercialPurpose: "transactional_response",
        purpose: "manual_inbox_reply",
      });
      const { recordSend } = await import("../services/communications/send-record");
      await recordSend({ user: req.user as any, contactId: localContact.id, channel: "sms", body: String(message), source: "text_reply", result: sent });
      if (!sent.success) {
        const reason = String(sent.error ?? "send_failed");
        const status = /^Outbound paused|Pause gate error/i.test(reason) ? 503
          : /sms_not_permitted|COMMERCIAL_CLASS|consent|suppress/i.test(reason) ? 409 : 502;
        return res.status(status).json({ message: "SMS reply was not sent", reason });
      }
      const result = { messageId: sent.messageId };
      res.json({ success: true, messageId: result?.messageId });
    } catch (err: any) {
      console.error("[SMS Inbox] reply error:", err.message);
      serverError(res, err);
    }
  });

  app.get("/api/sms-inbox/unread-count", requireRole("admin", "manager"), async (req, res) => {
    try {
      const config = getGhlConfig();
      if (!config) return res.status(503).json({ message: "SMS unread count unavailable" });
      let totalUnread = 0;
      let lastId: string | null = null;
      const MAX_PAGES = 5;
      for (let page = 0; page < MAX_PAGES; page++) {
        const qs = lastId
          ? `/conversations/search?locationId=${config.locationId}&limit=100&type=SMS&startAfterId=${lastId}`
          : `/conversations/search?locationId=${config.locationId}&limit=100&type=SMS`;
        const result = await ghlFetch(qs);
        const conversations: any[] = result?.conversations || result?.data;
        if (!Array.isArray(conversations)) throw new Error("Invalid response");
        totalUnread += conversations.reduce((acc: number, c: any) => acc + (c.unreadCount || (c.unread ? 1 : 0)), 0);
        if (!result?.nextPage || conversations.length === 0) break;
        lastId = result?.lastId || conversations[conversations.length - 1]?.id || null;
        if (!lastId || page === MAX_PAGES - 1) throw new Error("Incomplete SMS count");
      }
      res.json({ count: totalUnread });
    } catch {
      res.status(503).json({ message: "SMS unread count unavailable" });
    }
  });

  app.post("/api/sms-inbox/mark-read/:conversationId", requireRole("admin", "manager"), async (req, res) => {
    try {
      const config = getGhlConfig();
      if (!config) return res.status(503).json({ message: "GHL not configured" });
      const { conversationId } = req.params;
      const conversation = await ghlFetch(`/conversations/${conversationId}`);
      const ghlContactId = conversation?.contactId || conversation?.conversation?.contactId;
      if (!ghlContactId || !await storage.getContactByGhlContactId(ghlContactId)) {
        return res.status(404).json({ message: "Conversation is not linked to a CRM contact" });
      }
      await ghlFetch(`/conversations/${conversationId}`, {
        method: "PUT",
        body: JSON.stringify({ unreadCount: 0 }),
      });
      res.json({ success: true });
    } catch (err: any) {
      console.error("[SMS Inbox] mark-read error:", err.message);
      serverError(res, err);
    }
  });


  // === CALENDAR / APPOINTMENTS ===
  app.get("/api/appointments", isDashboardUser, async (req, res) => {
    let configured=false;
    try {
      const config = readerDependencies?.appointments ? readerDependencies.appointments.config() : getGhlConfig();
      configured=!!config;
      if (!config) return res.json({ appointments: [], configured: false, status:"not_configured",
        source:"ghl_appointments", completeness:"unavailable", queueLimit:10 });

      const now = Date.now();
      const lookbackMs = 24 * 60 * 60 * 1000;
      const startTime = now - lookbackMs;
      const endTime = now + 30 * 24 * 60 * 60 * 1000;
      const calendarId = config.calendarId;

      // GHL rejects an unsupported `limit` on this endpoint with HTTP 422.
      // Bound the local queue below; do not claim a provider-side page limit.
      let path = `/calendars/events?locationId=${encodeURIComponent(config.locationId)}&startTime=${startTime}&endTime=${endTime}`;
      if (calendarId) path += `&calendarId=${encodeURIComponent(calendarId)}`;

      const result = await (readerDependencies?.appointments?.read ?? ghlFetch)(path);
      const events = result?.events ?? result?.data;
      if(!Array.isArray(events)) throw new Error("APPOINTMENT_PROVIDER_SHAPE_INVALID");
      const externalIds = [...new Set(events.map((e:any)=>e.contact?.id || e.contactId).filter((id:unknown)=>typeof id==="string"))] as string[];
      const localContacts = externalIds.length ? await db.select({id:contacts.id,ghlId:contacts.ghlContactId,owner:contacts.assignedTo})
        .from(contacts).where(inArray(contacts.ghlContactId,externalIds)) : [];
      const authorizedContacts = new Map(localContacts.filter(c=>canAccessOwner(req.user as any,c.owner,false)).map(c=>[c.ghlId,c.id]));
      const agent = (req.user as any)?.role==="agent";

      const appointments = events
        .filter((e: any) => e.status !== "cancelled" && (!agent || authorizedContacts.has(e.contact?.id || e.contactId)))
        .map((e: any) => {
          const isNoShow =
            e.status === "noShow" ||
            e.appointmentStatus === "noShow" ||
            e.appointmentStatus === "no_show" ||
            e.status === "no_show";
          const startTs = e.startTime || e.start?.dateTime || e.startDate;
          const startMs = typeof startTs === "number" ? startTs : (startTs ? Date.parse(startTs) : NaN);
          const isPast = !isNaN(startMs) && startMs < now;
          return {
            id: e.id,
            title: e.title || e.summary || "Appointment",
            contactName: e.contact?.name || e.contactName || e.attendees?.[0]?.name || "Contact",
            contactId: authorizedContacts.get(e.contact?.id || e.contactId) ?? null,
            externalContactId: e.contact?.id || e.contactId || null,
            source:"ghl_appointments",
            startTime: startTs,
            endTime: e.endTime || e.end?.dateTime || e.endDate,
            status: e.status || "booked",
            calendarType: e.calendarType || e.appointmentStatus || "booked",
            ghlLink: e.meetingLocationType === "zoom" || e.locationType === "zoom"
              ? e.zoomLink || null
              : null,
            noShow: isNoShow && isPast,
            locationName: e.calendarName || e.calendarId || null,
          };
        })
        .sort((a: any, b: any) => {
          const toMs = (ts: any) => typeof ts === "number" ? ts : (ts ? Date.parse(ts) : 0);
          return toMs(a.startTime) - toMs(b.startTime);
        })
        .slice(0, 10);

      res.json({ appointments, configured: true, status:"available", source:"ghl_appointments",
        queueLimit:10, providerLimit:null, completeness:"bounded_queue", exact:false,
        scope:agent?"authorized_local_mapping":"management", asOf:new Date(now).toISOString(),
        window:{start:new Date(startTime).toISOString(),endExclusive:new Date(endTime).toISOString(),timezone:"UTC"} });
    } catch (err: any) {
      console.error("[Appointments] error:", err.message);
      res.status(503).json({ appointments: [], configured, status:"provider_failed",
        source:"ghl_appointments", completeness:"unavailable", error:"Appointments unavailable" });
    }
  });


  // Selected-range reader for the month calendar: exact window (exclusive end) and calendar purpose, with source
  // completeness. The bounded /api/appointments queue above stays backward-compatible for its existing consumers.
  app.get("/api/appointments/range", isDashboardUser, async (req, res) => {
    const { buildRangeRequest, providerRangePath, eventsInRange } = await import("../services/appointment-range");
    const request = buildRangeRequest(req.query);
    if (!request.ok) return res.status(request.status).json({ appointments: [], status: request.status === 409 ? "not_configured" : "invalid_request", error: request.error, completeness: "unavailable" });
    try {
      const config = readerDependencies?.appointments ? readerDependencies.appointments.config() : getGhlConfig();
      if (!config) return res.json({ appointments: [], configured: false, status: "not_configured", source: "ghl_appointments", completeness: "unavailable" });
      const result = await (readerDependencies?.appointments?.read ?? ghlFetch)(providerRangePath(config.locationId, request));
      const rawEvents = result?.events ?? result?.data;
      if (!Array.isArray(rawEvents)) throw new Error("APPOINTMENT_PROVIDER_SHAPE_INVALID");
      const events = eventsInRange(rawEvents, request.startMs, request.endMs);
      const externalIds = [...new Set(events.map((e: any) => e.contact?.id || e.contactId).filter((id: unknown) => typeof id === "string"))] as string[];
      const localContacts = externalIds.length ? await db.select({ id: contacts.id, ghlId: contacts.ghlContactId, owner: contacts.assignedTo })
        .from(contacts).where(inArray(contacts.ghlContactId, externalIds)) : [];
      const authorized = new Map(localContacts.filter(c => canAccessOwner(req.user as any, c.owner, false)).map(c => [c.ghlId, c.id]));
      const agent = (req.user as any)?.role === "agent";
      const appointments = events
        .filter((e: any) => !agent || authorized.has(e.contact?.id || e.contactId))
        .map((e: any) => ({
          id: e.id, title: e.title || e.summary || "Appointment",
          contactName: e.contact?.name || e.contactName || "Contact",
          contactId: authorized.get(e.contact?.id || e.contactId) ?? null,
          startTime: e.startTime || e.start?.dateTime || e.startDate, endTime: e.endTime || e.end?.dateTime || e.endDate,
          status: e.status || "booked", purpose: request.purpose, source: "ghl_appointments",
        }));
      res.json({ appointments, configured: true, status: "available", source: "ghl_appointments", purpose: request.purpose,
        completeness: "provider_range", providerLimit: null, scope: agent ? "authorized_local_mapping" : "management",
        asOf: new Date().toISOString(),
        window: { start: new Date(request.startMs).toISOString(), endExclusive: new Date(request.endMs).toISOString(), timezone: "UTC" } });
    } catch (err: any) {
      console.error("[Appointments/range] error:", err.message);
      res.status(503).json({ appointments: [], configured: true, status: "provider_failed", source: "ghl_appointments", completeness: "unavailable", error: "Appointments unavailable" });
    }
  });

  // Read-only detail for one appointment, from recorded state only (no provider call): current occurrence, last
  // recorded observation, and booking-command state. Registered after `/range`; the shapes differ so they cannot collide.
  app.get("/api/appointments/:appointmentId/detail", isDashboardUser, async (req, res) => {
    try {
      const { readAppointmentDetail, APPOINTMENT_ID_PATTERN } = await import("../services/appointment-detail");
      const appointmentId = String(req.params.appointmentId);
      if (!APPOINTMENT_ID_PATTERN.test(appointmentId)) return res.status(400).json({ message: "Invalid appointment id" });
      const detail = await readAppointmentDetail(appointmentId, req.user as any);
      if (!detail) return res.status(404).json({ message: "Not found" });
      res.json(detail);
    } catch (err: any) {
      console.error("[Appointments/detail] error:", err.message);
      res.status(503).json({ message: "Appointment detail unavailable" });
    }
  });

  // Explicit provider booking command. Preview is read-only. Execute is admin-only and DENIED unless the owner has
  // enabled the writer (system setting ghl_booking_writer_enabled = "true"); the browser cannot select notification or
  // slot-validation behavior: those come from the reviewed payload hash.
  const bookingRequestFromBody = (body: any) => ({
    operation: body?.operation, purpose: body?.purpose === "account" ? "account" : "sales",
    ghlContactId: String(body?.ghlContactId ?? ""), startTimeIso: body?.startTime, endTimeIso: body?.endTime,
    title: typeof body?.title === "string" ? body.title : undefined, appointmentId: typeof body?.appointmentId === "string" ? body.appointmentId : undefined,
  } as import("../services/ghl-booking-command").BookingRequest);
  // The Calendar drawer knows only the local contact. The provider contact id is resolved on the server from that
  // contact (never taken from the browser when a local contact is named), identically for preview and execute.
  const withResolvedProviderContact = async (body: any) => {
    const localId = Number(body?.contactId);
    if (!Number.isSafeInteger(localId) || localId <= 0) return body;
    const contact = await storage.getContact(localId);
    return { ...body, ghlContactId: contact?.ghlContactId ?? "" };
  };
  // A NEW booking must name an existing local contact that carries a provider contact id: the provider contact is never
  // taken from the browser for a create, and a missing/invalid/foreign local id is refused, not passed through as the
  // legacy raw-provider path (which stays only for reschedule/cancel of an already-bound appointment).
  const resolveCreateContact = async (body: any): Promise<{ ok: true; body: any } | { ok: false; reason: string }> => {
    const localId = Number(body?.contactId);
    if (!Number.isSafeInteger(localId) || localId <= 0) return { ok: false, reason: "local_contact_required" };
    const contact = await storage.getContact(localId);
    if (!contact) return { ok: false, reason: "local_contact_not_found" };
    if (!contact.ghlContactId) return { ok: false, reason: "local_contact_not_linked_to_provider" };
    return { ok: true, body: { ...body, ghlContactId: contact.ghlContactId } };
  };
  const readProviderAppointment = async (id: string) => {
    const read = await ghlFetch(`/calendars/events/appointments/${encodeURIComponent(id)}`);
    const event = read?.appointment ?? read?.event ?? read;
    if (!event?.id) return { found: false };
    const updated = Date.parse(event.dateUpdated ?? event.updatedAt ?? "");
    return {
      found: true, id: typeof event.id === "string" ? event.id : undefined, status: event.appointmentStatus ?? event.status, calendarId: event.calendarId,
      contactId: typeof event.contactId === "string" ? event.contactId : undefined,
      locationId: typeof event.locationId === "string" ? event.locationId : undefined,
      startTime: event.startTime, endTime: event.endTime, version: Number.isFinite(updated) ? updated : null,
    };
  };
  app.post("/api/appointments/booking/preview", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    const { previewBookingCommand } = await import("../services/ghl-booking-command");
    if (!["create", "reschedule", "cancel"].includes(req.body?.operation)) return res.status(400).json({ message: "Invalid operation" });
    let previewBody = req.body;
    if (req.body?.operation === "create") {
      const resolved = await resolveCreateContact(req.body);
      if (!resolved.ok) return res.status(422).json({ ok: false, reason: resolved.reason });
      previewBody = resolved.body;
    } else previewBody = await withResolvedProviderContact(req.body);
    const preview = previewBookingCommand(bookingRequestFromBody(previewBody));
    if (!preview.ok) return res.status(422).json({ ok: false, reason: preview.reason });
    // The reviewed resource version for reschedule/cancel comes from the provider's own record (read only).
    let currentVersion: number | null = null;
    if (preview.operation !== "create") {
      const live = await readProviderAppointment(String(req.body?.appointmentId)).catch(() => null);
      if (!live?.found) return res.status(422).json({ ok: false, reason: "appointment_not_readable" });
      currentVersion = typeof live.version === "number" ? live.version : null;
    }
    // Display-only context for the reviewed request (never part of the reviewed hash and never browser-authoritative).
    const requestedZone = typeof req.body?.displayTimezone === "string" ? req.body.displayTimezone : "";
    const validZone = (() => { try { return requestedZone && new Intl.DateTimeFormat("en-US", { timeZone: requestedZone }).resolvedOptions().timeZone; } catch { return ""; } })();
    const calendarId = String((preview.payload as any)?.calendarId ?? "");
    let calendarConfig: { available: boolean; slotMinutes?: number; reason?: string } = { available: false, reason: "not_read" };
    if (preview.operation === "create" && calendarId) {
      // The reviewed calendar's own slot length (read-only). Unreadable is reported as unavailable, never guessed.
      try {
        const read = await ghlFetch(`/calendars/${encodeURIComponent(calendarId)}`);
        const cal = read?.calendar ?? read;
        const unit = String(cal?.slotDurationUnit ?? "mins").toLowerCase();
        const raw = Number(cal?.slotDuration);
        const minutes = Number.isFinite(raw) && raw > 0 ? (unit.startsWith("hour") ? raw * 60 : raw) : NaN;
        calendarConfig = Number.isFinite(minutes) ? { available: true, slotMinutes: minutes } : { available: false, reason: "slot_duration_not_configured" };
      } catch { calendarConfig = { available: false, reason: "calendar_unreadable" }; }
    }
    res.json({
      ...preview, currentVersion, sent: false, note: "Preview only. Nothing was booked or sent.",
      context: {
        purpose: req.body?.purpose === "account" ? "account" : "sales",
        calendarRef: calendarId ? `…${calendarId.slice(-6)}` : null,
        displayTimezone: validZone || null,
        notificationPolicy: (preview.payload as any)?.toNotify === true ? "contact_notified" : "contact_not_notified",
        revision: preview.payloadHash.slice(0, 12),
        calendarConfig,
      },
    });
  });
  app.post("/api/appointments/booking/execute", isDashboardUser, requireRole("admin"), async (req, res) => {
    try {
      const { executeBookingCommand } = await import("../services/ghl-booking-command");
      const { ghlCalendarAppointmentWrite } = await import("../services/ghl");
      if (!["create", "reschedule", "cancel"].includes(req.body?.operation)) return res.status(400).json({ message: "Invalid operation" });
      let executeBody = req.body;
      if (req.body?.operation === "create") {
        const resolved = await resolveCreateContact(req.body);
        if (!resolved.ok) return res.status(422).json({ state: "denied", reason: resolved.reason });
        executeBody = resolved.body;
      } else executeBody = await withResolvedProviderContact(req.body);
      const writerEnabled = (await storage.getSystemSetting("ghl_booking_writer_enabled")) === "true";
      const result = await executeBookingCommand({
        actorId: String((req.user as any)?.id ?? ""), commandId: String(req.body?.commandId ?? ""),
        expectedVersion: typeof req.body?.expectedVersion === "number" ? req.body.expectedVersion : null,
        reviewedPayloadHash: String(req.body?.payloadHash ?? ""), request: bookingRequestFromBody(executeBody), writerEnabled,
        provider: {
          write: (method, path, body) => ghlCalendarAppointmentWrite(method, path, body),
          readAppointment: readProviderAppointment,
        },
      });
      res.status(result.state === "denied" ? (result.reason === "command_id_bound_to_different_request" || result.reason === "unresolved_prior_create" ? 409 : result.reason === "intent_record_unavailable" ? 503 : 403) : 200).json(result);
    } catch (err: any) {
      console.error("[Booking command] error:", err.message);
      res.status(503).json({ state: "unavailable", message: "Booking command unavailable" });
    }
  });

  // Read-only status/reconcile for one booking command: the durable receipt plus an exact provider readback compared with
  // the reviewed intent recorded before execution. It never sends, retries or settles anything. 404 means only "not
  // observed" (no receipt yet or not visible to you): it is not proof that nothing was or will be sent.
  app.get("/api/appointments/booking/command/:commandId", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const commandId = String(req.params.commandId);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commandId)) return res.status(400).json({ message: "Invalid command id" });
      const actor = req.user as any;
      const { reconcileBookingCommand } = await import("../services/ghl-booking-command");
      const result = await reconcileBookingCommand(commandId, { id: String(actor?.id ?? ""), role: String(actor?.role ?? "") }, readProviderAppointment);
      if (!result) return res.status(404).json({ message: "Not observed", observed: false });
      res.json(result);
    } catch (err: any) {
      console.error("[Booking command status] error:", err.message);
      res.status(503).json({ message: "Command status unavailable" });
    }
  });

  // Explicit recorded resolution for a command trusted reconciliation cannot settle (admin only, audited, sends nothing).
  app.post("/api/appointments/booking/command/:commandId/resolve", isDashboardUser, requireRole("admin"), async (req, res) => {
    try {
      const commandId = String(req.params.commandId);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(commandId)) return res.status(400).json({ message: "Invalid command id" });
      const resolution = req.body?.resolution;
      if (resolution !== "not_created" && resolution !== "created_verified") return res.status(400).json({ message: "resolution must be not_created or created_verified" });
      const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
      if (note.length < 5) return res.status(400).json({ message: "A note saying what was checked is required" });
      const { resolveBookingCommand } = await import("../services/ghl-booking-command");
      const result = await resolveBookingCommand(commandId, String((req.user as any)?.id ?? ""), resolution, note);
      if (!result.ok) return res.status(result.status).json({ message: result.reason, reason: result.reason });
      res.json({ resolved: true, resolution, sent: false });
    } catch (err: any) {
      console.error("[Booking command resolve] error:", err.message);
      res.status(503).json({ message: "Resolution unavailable" });
    }
  });

  // === BIN LOOKUP ===
  app.get("/api/tools/bin-lookup", isAuthenticated, async (req, res) => {
    try {
      const bin = String(req.query.bin || "").replace(/\D/g, "").slice(0, 8);
      if (bin.length < 6) return res.status(400).json({ message: "Enter at least 6 digits." });

      const response = await fetch(`https://lookup.binlist.net/${bin}`, {
        headers: { "Accept-Version": "3" },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return res.json({ found: false, message: "Nothing is listed for these digits." });
        }
        return res.status(response.status).json({ message: "The BIN directory did not answer. Try again in a minute." });
      }

      const data = await response.json() as any;

      const brandRaw = (data?.scheme || data?.network || "").toLowerCase();
      const brandMap: Record<string, string> = {
        visa: "Visa",
        mastercard: "Mastercard",
        amex: "American Express",
        american_express: "American Express",
        discover: "Discover",
        jcb: "JCB",
        diners: "Diners Club",
        unionpay: "UnionPay",
      };
      const brand = brandMap[brandRaw] || (brandRaw ? brandRaw.charAt(0).toUpperCase() + brandRaw.slice(1) : null);

      const cardType = (data?.type || "").toLowerCase();
      const cardTypeMapped = cardType === "debit" ? "Debit" : cardType === "credit" ? "Credit" : cardType || null;

      const prepaid = data?.prepaid === true ? "Prepaid" : null;
      // The directory leaves this out for many cards; a missing value is not "Consumer".
      const commercial = data?.commercial === true ? "Business" : data?.commercial === false ? "Consumer" : null;

      let interchangeCategory: string | null = null;
      if (data?.commercial) interchangeCategory = "Business";
      else if (data?.type === "debit") interchangeCategory = "Debit";
      else if (data?.prepaid) interchangeCategory = "Prepaid";
      else if (data?.type === "credit") interchangeCategory = "Credit";

      res.json({
        found: true,
        bin: bin.slice(0, 6),
        brand,
        cardType: cardTypeMapped,
        usage: commercial,
        prepaid: !!data?.prepaid,
        country: data?.country?.name || null,
        countryCode: data?.country?.alpha2 || null,
        bank: data?.bank?.name || null,
        bankPhone: data?.bank?.phone || null,
        bankUrl: data?.bank?.url || null,
        interchangeCategory,
        rewardsIndicator: data?.type === "credit" && data?.scheme === "visa" ? "May be a rewards card. Check on the terminal." : null,
        raw: {
          scheme: data?.scheme,
          type: data?.type,
          brand: data?.brand,
          prepaid: data?.prepaid,
          commercial: data?.commercial,
        },
      });
    } catch (err: any) {
      console.error("[BIN Lookup] error:", err.message);
      serverError(res, err);
    }
  });


  // === ROUND-ROBIN ASSIGNMENT ===
  app.get("/api/admin/round-robin/eligible-reps",requireRole("admin","manager"),async(req,res)=>{
    try {res.json(await getEligibleRoundRobinReps(req.user as any));}
    catch(err) {if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message}); serverError(res,err);}
  });
  app.get("/api/admin/round-robin", requireRole("admin", "manager"), async (req, res) => {
    try { res.json(await getRoundRobinPool()); } catch (err) { serverError(res,err); }
  });

  app.put("/api/admin/round-robin", requireRole("admin", "manager"), async (req, res) => {
    try {
      const { reps, enabled } = req.body;
      if ((enabled!==undefined && typeof enabled!=="boolean") || (reps!==undefined && !Array.isArray(reps))) return res.status(400).json({message:"Unsupported pool configuration"});
      const updated = await mutateRoundRobinPool(req.user as any,req.body.expectedVersion,async (pool,tx)=>{
        if (reps!==undefined) {
          if (reps.length>200 || new Set(reps.map((r:any)=>r.userId)).size!==reps.length) throw new WorkCommandError("Duplicate or oversized roster. Reload before saving.",409);
          const next=[];
          for (const rep of reps) {
            const current=await resolveWorkAssignee(rep.userId,tx,undefined,true);
            if (typeof rep.paused!=="boolean") throw new WorkCommandError("Paused must be a boolean.",409);
            next.push({userId:current.id,name:String(rep.name || current.email),email:current.email!,
              paused:rep.paused,assignedCount:pool.reps.find(r=>r.userId===current.id)?.assignedCount ?? 0});
          }
          pool.reps=next;
        }
        if (enabled!==undefined) pool.enabled=enabled;
      });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.patch("/api/admin/round-robin/rep/:userId", requireRole("admin", "manager"), async (req, res) => {
    try {
      const userId = String(req.params.userId);
      const { paused, name, email } = req.body;
      const pool=await mutateRoundRobinPool(req.user as any,req.body.expectedVersion,async (pool,tx)=>{
        const rep=pool.reps.find(r=>r.userId===userId);
        if (!rep) throw new WorkCommandError("Rep unavailable in this pool.",404);
        if (paused!==undefined && typeof paused!=="boolean") throw new WorkCommandError("Paused must be a boolean.",409);
        if (paused===false || email!==undefined) {
          const current=await resolveWorkAssignee(userId,tx,undefined,true);
          rep.email=current.email!;
        }
        if (paused!==undefined) rep.paused=paused;
        if (name!==undefined) rep.name=String(name);
      });
      res.json(pool);
    } catch (err: any) {
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.delete("/api/admin/round-robin/rep/:userId", requireRole("admin", "manager"), async (req, res) => {
    try {
      const pool=await mutateRoundRobinPool(req.user as any,req.body.expectedVersion,pool=>{
        pool.reps=pool.reps.filter(r=>r.userId!==req.params.userId); pool.currentIndex=0;
      });
      res.json(pool);
    } catch (err: any) {
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.post("/api/admin/round-robin/rep", requireRole("admin", "manager"), async (req, res) => {
    try {
      const { userId, name, email } = req.body;
      if (!userId || !name) return res.status(400).json({ message: "userId and name required" });
      const pool=await mutateRoundRobinPool(req.user as any,req.body.expectedVersion,async(pool,tx)=>{
        const current=await resolveWorkAssignee(userId,tx,undefined,true);
        if (pool.reps.some(r=>r.userId===current.id)) throw new WorkCommandError("Rep already in pool.",409);
        pool.reps.push({userId:current.id,name:String(name),email:current.email!,paused:false,assignedCount:0});
      });
      res.json(pool);
    } catch (err: any) {
      if (err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.get("/api/admin/round-robin/log", requireRole("admin", "manager"), async (req, res) => {
    const pool = await getRoundRobinPool();
    let log = pool.log || [];

    const { rep, startDate, endDate, page, pageSize, export: exportFormat } = req.query;

    if (rep && typeof rep === "string" && rep.trim()) {
      const repLower = rep.trim().toLowerCase();
      log = log.filter((e) => e.assignedName.toLowerCase().includes(repLower));
    }

    if (startDate && typeof startDate === "string") {
      const start = new Date(startDate).getTime();
      if (!isNaN(start)) {
        log = log.filter((e) => new Date(e.assignedAt).getTime() >= start);
      }
    }

    if (endDate && typeof endDate === "string") {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      if (!isNaN(end.getTime())) {
        log = log.filter((e) => new Date(e.assignedAt).getTime() <= end.getTime());
      }
    }

    if (exportFormat === "csv") {
      const header = "Contact,Assigned To,Assigned At\n";
      const rows = log
        .map((e) => `"${e.contactName.replace(/"/g, '""')}","${e.assignedName.replace(/"/g, '""')}","${new Date(e.assignedAt).toLocaleString()}"`)
        .join("\n");
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", "attachment; filename=\"round-robin-log.csv\"");
      return res.send(header + rows);
    }

    const total = log.length;
    const parsedPage = Math.max(1, parseInt(String(page || "1"), 10));
    const parsedPageSize = Math.min(200, Math.max(1, parseInt(String(pageSize || "25"), 10)));
    const offset = (parsedPage - 1) * parsedPageSize;
    const paginated = log.slice(offset, offset + parsedPageSize);

    res.json({
      log: paginated,
      total,
      page: parsedPage,
      pageSize: parsedPageSize,
      totalPages: Math.ceil(total / parsedPageSize),
    });
  });
}
