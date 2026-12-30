import type { Express } from "express";
import { FAST_CHAT } from "../config/ai-models";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import { z } from "zod";
import { contacts, insertCalendarEventSchema, insertCallLogSchema, insertCommentSchema, insertEmailLogSchema, insertNoteSchema } from "@shared/schema";
import { and } from "drizzle-orm";
// sendGhlEmail / sendGhlSms now routed through ChannelOrchestrator below
import { isGhlConfigured } from "../services/ghl";
import { advanceDealStage } from "../services/deal-stage-service";
import { parse } from "csv-parse/sync";
import { logAiCall } from "../services/ai-audit-logger";
import { resolveCollateralPacket } from "../services/workflow-executor";
import { serverError } from "../utils/server-error";
import { authorizeContactAccess, authorizeDealAccess } from "../services/crm-object-access";
import { LifecycleService } from "../services/lifecycle-service";
import { decideCr06SequenceLifecycle } from "../services/cr06-promotional-lifecycle-decision";
import {noteCommandFields,noteEntityKind,commandNote,readContextNotes} from "../services/note-command";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {strictRecordId} from "@shared/work-item-commands";
import { readLatestContactEvents } from "../services/latest-contact-events";
import {followUpDue,saveCall} from "../services/call-log-command";

export function registerActivityRoutes(app: Express) {

  // === STATEMENT UPLOAD CHAIN FAILURES (Operator Dashboard) ===
  app.get("/api/operator/statement-upload-failures", requireRole("admin", "manager"), async (req, res) => {
    try {
      const limit = Math.min(Number(req.query.limit) || 50, 200);
      const allLogs = await storage.getAuditLogs({ limit: 500 });
      const failures = allLogs
        .filter(l => l.action === "statement_chain_step_failed")
        .slice(0, limit)
        .map(l => {
          const d = (l.details || {}) as Record<string, unknown>;
          return {
            id: l.id,
            dealId: l.entityId || null,
            step: d.step ?? null,
            stepName: d.stepName ?? null,
            error: d.error ?? null,
            timestamp: d.timestamp ?? l.createdAt,
            createdAt: l.createdAt,
          };
        });
      res.json(failures);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === ACTIVITY TIMELINE ===
  app.get("/api/activity", isDashboardUser, async (req, res) => {
    try {
      const { entityType, entityId } = req.query;
      if ((req.user as any)?.role === "agent" && (!entityType || !entityId)) return res.status(404).json({ message: "Not found", code: "CRM_OBJECT_NOT_FOUND" });
      if (entityType === "contact" && !await authorizeContactAccess(req, res, Number(entityId))) return;
      if (entityType === "deal" && !await authorizeDealAccess(req, res, Number(entityId))) return;
      const allLogs = await storage.getAuditLogs();
      let filtered = allLogs;
      if (entityType && entityId) {
        filtered = allLogs.filter(l =>
          l.entityType === entityType && l.entityId === Number(entityId)
        );
      }
      const ghlLogs = await storage.getGhlActivityLogs(entityType === "contact" && entityId ? Number(entityId) : undefined);
      const timeline = [
        ...filtered.map(l => ({
          id: `audit-${l.id}`,
          type: "audit" as const,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId,
          details: l.details,
          createdAt: l.createdAt,
        })),
        ...ghlLogs.map(g => ({
          id: `ghl-${g.id}`,
          type: "ghl" as const,
          action: g.channel,
          entityType: "contact",
          entityId: g.contactId,
          details: { direction: g.direction, channel: g.channel, subject: g.subject },
          createdAt: g.createdAt,
        })),
      ];
      timeline.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      res.json(timeline.slice(0, 100));
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === LATEST CONVERSATION ===
  /** The last few notes, calls and messages with this person, for the contact summary. The full record is /activity. */
  app.get("/api/contacts/:id/latest", isDashboardUser, async (req, res) => {
    try {
      const contactId = Number(req.params.id);
      if (!await authorizeContactAccess(req, res, contactId)) return;
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ events: await readLatestContactEvents(contactId, req.user as any) });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === CONTACT ACTIVITY TIMELINE ===
  app.get("/api/contacts/:id/activity", isDashboardUser, async (req, res) => {
    try {
      const contactId = Number(req.params.id);
      if (!await authorizeContactAccess(req, res, contactId)) return;
      const events: any[] = [];

      const auditEntries = await storage.getAuditLogs();
      const contactAudit = auditEntries.filter(a =>
        (a.entityType === "contact" && a.entityId === contactId) ||
        (a.details as any)?.contactId === contactId
      );
      contactAudit.forEach(a => {
        events.push({
          id: `audit_${a.id}`,
          type: "audit",
          action: a.action,
          entityType: a.entityType,
          entityId: a.entityId || 0,
          details: a.details || {},
          createdAt: a.createdAt,
        });
      });

      const contactNotes = await storage.getNotes("contact", contactId);
      contactNotes.forEach(n => {
        events.push({
          id: `note_${n.id}`,
          type: "note",
          action: "note_added",
          entityType: "note",
          entityId: n.id,
          details: { content: (n.content || "").substring(0, 200), author: n.authorId || "" },
          createdAt: n.createdAt,
        });
      });

      const contactEmails = await storage.getEmailLogs(contactId);
      contactEmails.forEach(e => {
        events.push({
          id: `email_${e.id}`,
          type: "ghl",
          action: "email",
          entityType: "email",
          entityId: e.id,
          details: { subject: e.subject, direction: e.direction, status: e.status },
          createdAt: e.createdAt,
        });
      });

      const contactCalls = await storage.getCallLogs(contactId);
      contactCalls.forEach(c => {
        events.push({
          id: `call_${c.id}`,
          type: "call",
          action: "call_logged",
          entityType: "call",
          entityId: c.id,
          details: { outcome: c.outcome, duration: c.duration, notes: c.summary },
          createdAt: c.createdAt,
        });
      });

      // Include lifecycle transition history as activity events
      try {
        const lifecycleHistory = await LifecycleService.getHistory(contactId, 50);
        lifecycleHistory.forEach((h) => {
          events.push({
            id: `lifecycle_${h.id}`,
            type: "lifecycle_transition",
            action: "lifecycle_transition",
            entityType: "contact",
            entityId: contactId,
            details: {
              fromState: h.fromState,
              toState: h.toState,
              trigger: h.trigger,
              actorType: h.actorType,
              actorId: h.actorId,
              source: h.source,
              reason: h.reason,
              automationKey: h.automationKey,
              description: h.fromState
                ? `Moved from ${h.fromState} to ${h.toState}`
                : `Entered ${h.toState}`,
            },
            createdAt: h.transitionedAt,
          });
        });
      } catch (lcErr: any) {
        console.warn(`[Activity] Could not load lifecycle history for contact #${contactId}:`, lcErr.message);
      }

      events.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      res.json(events);
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === NOTES ===
  app.get("/api/notes", isDashboardUser, async (req, res) => {
    try {
      res.json(await readContextNotes(bindWorkActor(req.user),noteEntityKind.parse(req.query.entityType),strictRecordId.parse(req.query.entityId)));
    } catch (err: any) {
      if(err instanceof z.ZodError) return res.status(400).json({message:"Supported note kind and positive entity ID required"});
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.post("/api/notes", isDashboardUser, async (req, res) => {
    try {
      const fields=noteCommandFields.omit({expectedVersion:true,pinned:true}).extend({entityType:noteEntityKind,entityId:z.number().int().positive().max(2147483647),content:z.string().trim().min(1).max(20000)}).parse(req.body);
      const result=await commandNote(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),"create",fields);
      res.status(result.replayed?200:201).json({...result.note,changed:result.changed,replayed:result.replayed});
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  // #243 — Inline note editing
  app.patch("/api/notes/:id", isDashboardUser, async (req, res) => {
    try {
      const fields=noteCommandFields.omit({entityType:true,entityId:true,pinned:true}).extend({expectedVersion:z.number().int().positive(),content:z.string().trim().min(1).max(20000)}).parse(req.body);
      res.json(await commandNote(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),"edit",fields,strictRecordId.parse(req.params.id)));
    } catch (err: any) {
      if(err instanceof z.ZodError) return res.status(400).json({message:err.issues[0].message});
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  app.delete("/api/notes/:id", isDashboardUser, async (req, res) => {
    try {
      const fields=noteCommandFields.omit({entityType:true,entityId:true,pinned:true,content:true}).extend({expectedVersion:z.number().int().positive()}).parse(req.body);
      res.json(await commandNote(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),"delete",fields,strictRecordId.parse(req.params.id)));
    } catch (err: any) {
      if(err instanceof z.ZodError) return res.status(400).json({message:err.issues[0].message});
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });


  // === COMMENTS (Threaded) ===
  app.get("/api/comments", isDashboardUser, async (req, res) => {
    const { entityType, entityId } = req.query;
    if (!entityType || !entityId) return res.status(400).json({ message: "entityType and entityId required" });
    if (entityType === "contact" && !await authorizeContactAccess(req, res, Number(entityId))) return;
    if (entityType === "deal" && !await authorizeDealAccess(req, res, Number(entityId))) return;
    const result = await storage.getComments(String(entityType), Number(entityId));
    res.json(result);
  });

  app.post("/api/comments", isDashboardUser, async (req, res) => {
    try {
      const input = insertCommentSchema.parse(req.body);
      if (input.entityType === "contact" && !await authorizeContactAccess(req, res, input.entityId)) return;
      if (input.entityType === "deal" && !await authorizeDealAccess(req, res, input.entityId)) return;
      const comment = await storage.createComment({
        ...input,
        authorId: (req.user as any)?.id || null,
        authorName: (req.user as any)?.firstName ? `${(req.user as any).firstName} ${(req.user as any).lastName || ''}`.trim() : (req.user as any)?.email || 'System',
      });
      res.status(201).json(comment);
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      throw err;
    }
  });

  app.delete("/api/comments/:id", isDashboardUser, async (req, res) => {
    const comment = await storage.getComment(Number(req.params.id));
    if (!comment) return res.status(404).json({ message: "Not found" });
    if (comment.entityType === "contact" && !await authorizeContactAccess(req, res, comment.entityId)) return;
    if (comment.entityType === "deal" && !await authorizeDealAccess(req, res, comment.entityId)) return;
    await storage.deleteComment(Number(req.params.id));
    res.json({ success: true });
  });

  app.put("/api/comments/:id", isDashboardUser, async (req, res) => {
    const comment = await storage.getComment(Number(req.params.id));
    if (!comment) return res.status(404).json({ message: "Not found" });
    if (comment.entityType === "contact" && !await authorizeContactAccess(req, res, comment.entityId)) return;
    if (comment.entityType === "deal" && !await authorizeDealAccess(req, res, comment.entityId)) return;
    const updated = await storage.updateComment(Number(req.params.id), req.body);
    if (!updated) return res.status(404).json({ message: "Not found" });
    res.json(updated);
  });


  // === EMAIL LOGS ===
  app.get("/api/email-logs", isDashboardUser, async (req, res) => {
    const contactId = req.query.contactId ? Number(req.query.contactId) : undefined;
    if ((req.user as any)?.role === "agent" && !contactId) return res.status(404).json({ message: "Not found", code: "CRM_OBJECT_NOT_FOUND" });
    if (contactId && !await authorizeContactAccess(req, res, contactId)) return;
    const logs = await storage.getEmailLogs(contactId);
    res.json(logs);
  });

  app.get("/api/email-logs/contact/:contactId", isDashboardUser, async (req, res) => {
    const contactId = Number(req.params.contactId);
    if (!await authorizeContactAccess(req, res, contactId)) return;
    const logs = await storage.getEmailLogs(contactId);
    res.json(logs);
  });

  app.post("/api/email-logs", isDashboardUser, async (req, res) => {
    try {
      const input = insertEmailLogSchema.parse(req.body);
      if (input.contactId && !await authorizeContactAccess(req, res, input.contactId)) return;
      if (input.dealId && !await authorizeDealAccess(req, res, input.dealId)) return;
      const log = await storage.createEmailLog(input);
      await storage.createAuditLog({ action: "email_logged", entityType: "contact", entityId: log.contactId || 0, details: { direction: log.direction, subject: log.subject || "" } });
      res.status(201).json(log);
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      throw err;
    }
  });


  // === CALL LOGS ===
  app.get("/api/call-logs", isDashboardUser, async (req, res) => {
    const contactId = req.query.contactId ? Number(req.query.contactId) : undefined;
    if ((req.user as any)?.role === "agent" && !contactId) return res.status(404).json({ message: "Not found", code: "CRM_OBJECT_NOT_FOUND" });
    if (contactId && !await authorizeContactAccess(req, res, contactId)) return;
    const logs = await storage.getCallLogs(contactId);
    res.json(logs);
  });

  app.get("/api/call-logs/contact/:contactId", isDashboardUser, async (req, res) => {
    const contactId = Number(req.params.contactId);
    if (!await authorizeContactAccess(req, res, contactId)) return;
    const logs = await storage.getCallLogs(contactId);
    res.json(logs);
  });

  app.post("/api/call-logs", isDashboardUser, async (req, res) => {
    try {
      const input = insertCallLogSchema.parse(req.body);
      if ((input.contactId != null && (!Number.isSafeInteger(input.contactId) || input.contactId <= 0))
        || (input.duration != null && (!Number.isSafeInteger(input.duration) || input.duration < 0))) {
        return res.status(400).json({message:"A positive local contact ID and nonnegative duration are required"});
      }
      if (input.contactId && !await authorizeContactAccess(req, res, input.contactId)) return;
      if (input.dealId) {
        const deal = await authorizeDealAccess(req, res, input.dealId);
        if (!deal) return;
        if (input.contactId != null && deal.contactId !== input.contactId) return res.status(409).json({message:"The selected deal is not linked to this contact"});
      }
      const followUpOn = req.body.followUpOn ?? null;
      const due = typeof followUpOn === "string" ? followUpDue(followUpOn, req.body.followUpTime) : null;
      if (followUpOn !== null && (!due || !input.contactId)) return res.status(400).json({message:"Choose a contact and a real follow-up date"});
      const { log, followUpTask, replayed } = await saveCall({ log: input, actor: req.user as { id: string; email?: string | null }, followUp: due ? { due } : null });
      if (replayed) return res.json({ ...log, followUpTask });
      await storage.createAuditLog({ action: "call_logged", entityType: "contact", entityId: log.contactId || 0, details: { direction: log.direction, outcome: log.outcome || "", duration: String(log.duration || 0) } });
      if (log.outcome === "Appointment Set" || log.outcome === "Interested") {
        await storage.createNotification({ channel: "internal", title: "Positive Call Outcome", message: `Call with contact #${log.contactId}: ${log.outcome}`, type: "info", metadata: { contactId: log.contactId || undefined, entityType: "contact", entityId: log.contactId || undefined } });
      }
      res.status(201).json({ ...log, followUpTask });
    } catch (err) {
      if (err instanceof WorkCommandError) return res.status(err.status).json({ message: err.message });
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      throw err;
    }
  });

  app.post("/api/call-follow-ups/generate", isDashboardUser, async (req, res) => {
    try {
      const { contactId, dealId, outcome, callNotes, firefliesRecap, duration } = req.body;
      if (!contactId || !outcome) return res.status(400).json({ message: "contactId and outcome are required" });

      const contact = await authorizeContactAccess(req, res, Number(contactId));
      if (!contact) return;

      let deal = null;
      if (dealId) {
        deal = await authorizeDealAccess(req, res, Number(dealId));
        if (!deal) return;
      }

      const contactName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || "there";
      const companyName = contact.companyName || "";
      const vertical = contact.vertical || "";
      const monthlyVolume = contact.monthlyVolume || deal?.totalVolume || "";

      const outcomeContext: Record<string, string> = {
        "Connected - Send Review Summary": "The merchant had a good call and wants to see a summary of how Liberty Bancard can save them money. They're interested but want to see the numbers. Follow up should reference the conversation specifics and promise the detailed review is coming.",
        "Connected - Needs Proposal": "The merchant is ready for a formal proposal. They're comparing options and want specifics on pricing. Follow up should be confident, reference what was discussed, and set expectations for when they'll receive the proposal.",
        "Connected - Not a Fit": "The merchant isn't a match for our services right now. Send a polite, professional wrap-up thanking them for their time. Leave the door open in case things change.",
        "No Show": "The merchant missed the scheduled call. Follow up should be understanding (not guilt-trippy), offer to reschedule, and gently convey that you had valuable info to share.",
        "Not Now (Nurture)": "The merchant is interested but the timing isn't right. Maybe they're in a contract, busy season, or just not ready to switch. Follow up should be warm, no-pressure, and position you as someone they can reach out to when they're ready.",
        "Closed Won": "Congratulations! The merchant signed up. Send a warm welcome message, set expectations for onboarding next steps, and make them feel confident about their decision.",
        "Closed Lost": "The merchant decided to go another direction. Send a gracious, professional message. No hard feelings. Leave the door open and wish them well.",
      };

      const context = outcomeContext[outcome] || "Follow up after a sales call. Be professional and personable.";

      const recapSection = firefliesRecap
        ? `\n\nCALL TRANSCRIPT/RECAP FROM FIREFLIES:\n${firefliesRecap.slice(0, 3000)}`
        : "";
      const notesSection = callNotes ? `\n\nAGENT'S CALL NOTES:\n${callNotes}` : "";

      const { OpenAI } = await import("openai");
      const openai = new OpenAI({ apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY, baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL });

      const autoReplyMessages = [
        {
          role: "system" as const,
          content: `You are a sales follow-up writer for Liberty Bancard, a merchant payment processing company. You write follow-up emails and texts that sound like they're from a real person — not a template, not a bot.

Rules:
- Use the merchant's first name naturally
- Reference specific things from the call if recap/notes are provided
- Keep SMS under 300 characters, conversational, no formal sign-offs
- Emails should be 3-5 short paragraphs, warm but professional
- Never use phrases like "per our conversation" or "as discussed" — those sound corporate
- Include the phone number 954-266-8214 for direct contact
- Sign emails as "The Liberty Bancard Team" or the agent's name if available
- For SMS, end with "- Liberty Bancard" and "Reply STOP to opt out"
- Never promise specific savings percentages or make unsubstantiated claims
- Always include: "Reply STOP to opt out" in SMS messages`
        },
        {
          role: "user" as const,
          content: `Generate a follow-up email AND SMS for this sales call:

MERCHANT: ${contactName}${companyName ? ` (${companyName})` : ""}
INDUSTRY: ${vertical || "Not specified"}
MONTHLY VOLUME: ${monthlyVolume || "Not specified"}
CALL OUTCOME: ${outcome}
CALL DURATION: ${duration ? `${duration} minutes` : "Not recorded"}

CONTEXT: ${context}${recapSection}${notesSection}

Respond in this exact JSON format:
{
  "emailSubject": "...",
  "emailBody": "...",
  "smsBody": "...",
  "callSummary": "Brief 2-3 sentence summary of the call for internal records",
  "nextSteps": "What should happen next with this lead",
  "sentiment": "positive/neutral/negative"
}`
        },
      ];
      const { completion: aiResponse, flagged: autoReplyFlagged, reviewQueueId: autoReplyReviewId } = await logAiCall(
        { triggerType: "auto-reply", actorType: (req as any).user?.role || "agent", actorId: (req as any).user?.id?.toString(), rawPrompt: JSON.stringify(autoReplyMessages) },
        () => openai.chat.completions.create({
          ...FAST_CHAT,
          messages: autoReplyMessages,
        }));

      let parsed;
      try {
        const raw = aiResponse.choices[0]?.message?.content || "{}";
        const cleaned = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = {
          emailSubject: `Following up on our call, ${contactName}`,
          emailBody: `Hi ${contactName},\n\nThanks for taking the time to chat today. I wanted to follow up while everything's fresh.\n\nI'll be pulling together the details we talked about and will have something over to you shortly. In the meantime, if anything comes to mind or you have questions, just reply here or call me directly at 954-266-8214.\n\nTalk soon,\nThe Liberty Bancard Team`,
          smsBody: `Hey ${contactName}, thanks for the call today! I'll have those details over to you soon. Questions? Call me at 954-266-8214. - Liberty Bancard. Reply STOP to opt out`,
          callSummary: `Call with ${contactName}. Outcome: ${outcome}.`,
          nextSteps: "Follow up with details discussed on the call.",
          sentiment: "neutral",
        };
      }

      res.json({
        email: {
          subject: parsed.emailSubject || `Following up, ${contactName}`,
          body: parsed.emailBody || "",
        },
        sms: {
          body: parsed.smsBody || "",
        },
        callSummary: parsed.callSummary || "",
        nextSteps: parsed.nextSteps || "",
        sentiment: parsed.sentiment || "neutral",
        contactName,
        companyName,
        _flagged: autoReplyFlagged,
        _reviewQueueId: autoReplyReviewId,
      });
    } catch (err: any) {
      console.error("Follow-up generation error:", err);
      serverError(res, err);
    }
  });

  app.post("/api/call-follow-ups/send", isDashboardUser, async (req, res) => {
    try {
      const {
        contactId, dealId, outcome, callNotes, firefliesRecap, duration,
        emailSubject, emailBody, smsBody,
        sendEmail, sendSms,
        callSummary, nextSteps, sentiment,
        nextFollowUpDate,
        nextFollowUpTime,
        interestedIn0Percent, needsTerminal, sendPacketNow, packetId,
      } = req.body;

      if (!contactId || !outcome) return res.status(400).json({ message: "contactId and outcome are required" });

      const contact = await authorizeContactAccess(req, res, Number(contactId), { exactAssignment: true });
      if (!contact) return;
      if (dealId && !await authorizeDealAccess(req, res, Number(dealId), { exactAssignment: true })) return;

      const OUTCOME_TO_STAGE: Record<string, string> = {
        "Connected - Send Review Summary": "Review In Progress",
        "Connected - Needs Proposal": "Proposal Sent",
        "Connected - Not a Fit": "Closed Lost",
        "No Show": "Negotiation / Follow-Up",
        "Not Now (Nurture)": "Nurture / Not Now",
        "Closed Won": "Closed Won",
        "Closed Lost": "Closed Lost",
      };

      const followUpDay = nextFollowUpDate ? followUpDue(String(nextFollowUpDate), nextFollowUpTime) : null;
      if (nextFollowUpDate && !followUpDay) return res.status(400).json({ message: "Choose a real follow-up date" });
      const { log: callLog, followUpTask } = await saveCall({ actor: req.user as { id: string; email?: string | null },
        followUp: followUpDay ? { due: followUpDay, description: nextSteps || undefined } : null, log: {
        direction: "outbound",
        contactId: Number(contactId),
        dealId: dealId ? Number(dealId) : undefined,
        duration: duration ? Number(duration) : undefined,
        outcome,
        summary: callNotes || undefined,
        aiSummary: callSummary || undefined,
        nextSteps: nextSteps || undefined,
        sentiment: sentiment || undefined,
        metadata: firefliesRecap ? { firefliesRecap: firefliesRecap.slice(0, 5000) } : undefined,
      } });

      await storage.createAuditLog({
        action: "call_logged",
        entityType: "contact",
        entityId: Number(contactId),
        details: { direction: "outbound", outcome, duration: String(duration || 0), hasRecap: !!firefliesRecap },
      });

      if (dealId) {
        const newStage = OUTCOME_TO_STAGE[outcome];
        if (newStage) {
          await advanceDealStage(Number(dealId), newStage, "call_log_outcome");
          if (followUpDay) {
            await storage.updateDeal(Number(dealId), { nextFollowUp: followUpDay });
          }
        }
      }

      let emailSent = false;
      let smsSent = false;
      // Truthful SMS result state — the UI must never say "sent" unless a real
      // provider send was attempted and confirmed successful.
      let smsResult: "sent" | "not_configured" | "failed" | "skipped" = "skipped";
      let smsMessage = "Follow-up SMS was not requested.";

      if (sendEmail && emailBody && contact.email) {
        try {
          // ChannelOrchestrator performs the authoritative server-side contactability check.
          const { channelOrchestrator } = await import("../services/transports/index");
          const result = await channelOrchestrator.sendEmail({
            contactId: Number(contactId),
            dealId: dealId ? Number(dealId) : undefined,
            subject: emailSubject || "Following up on our call",
            body: emailBody,
            category: "call_followup",
          });
          const { recordSend } = await import("../services/communications/send-record");
          await recordSend({ user: req.user as any, contactId: Number(contactId), dealId, channel: "email", subject: emailSubject || "Following up on our call", body: emailBody, source: "call_follow_up", result });
          emailSent = result?.success === true;
        } catch (emailErr: any) {
          console.log("[Call Follow-Up] Email send error:", emailErr.message);
        }
        // A blocked/failed provider result must remain unsent. Do not create a
        // pending fallback row that the UI could mistake for a delivered follow-up.
      }

      if (sendSms) {
        if (!smsBody) {
          smsResult = "skipped";
          smsMessage = "Follow-up SMS was not sent — no message body was provided.";
        } else if (!contact.phone) {
          smsResult = "skipped";
          smsMessage = "Follow-up SMS was not sent — contact has no phone number on file.";
        } else if (!contact.consentSms) {
          smsResult = "skipped";
          smsMessage = "Follow-up SMS was not sent — contact has not consented to SMS.";
        } else if (!isGhlConfigured()) {
          smsResult = "not_configured";
          smsMessage = "Follow-up SMS was not sent — SMS provider is not configured.";
        } else {
          try {
            // ChannelOrchestrator performs the authoritative server-side contactability check.
            const { channelOrchestrator: smsOrch } = await import("../services/transports/index");
            const result = await smsOrch.sendSms({
              contactId: Number(contactId),
              dealId: dealId ? Number(dealId) : undefined,
              body: smsBody,
            });
            const { recordSend } = await import("../services/communications/send-record");
            await recordSend({ user: req.user as any, contactId: Number(contactId), dealId, channel: "sms", body: smsBody, source: "call_follow_up", result });
            if (result?.success === true) {
              smsSent = true;
              smsResult = "sent";
              smsMessage = "Follow-up SMS sent.";
            } else {
              smsResult = "failed";
              smsMessage = `Follow-up SMS failed to send${result?.error ? `: ${result.error}` : "."}`;
            }
          } catch (smsErr: any) {
            console.log("[Call Follow-Up] SMS send error:", smsErr.message);
            smsResult = "failed";
            smsMessage = `Follow-up SMS failed to send: ${smsErr.message}`;
          }
        }
      }

      // Truthful packet-send state — mirrors the smsResult pattern above.
      // The rep may optionally override which packet gets sent via
      // `packetId`; otherwise it falls back to the same
      // offerPath -> vertical -> General/Local Business resolution used by
      // the automated send_packet workflow action.
      let packetResult: "sent" | "not_requested" | "not_configured" | "no_match" | "failed" = "not_requested";
      let packetMessage = "Packet send was not requested.";
      let packetName: string | null = null;
      if (sendPacketNow) {
        const { isGhlConfigured } = await import("../services/ghl");
        if (!isGhlConfigured()) {
          packetResult = "not_configured";
          packetMessage = "Packet was not sent — email provider is not configured.";
        } else {
          const packets = await storage.getCollateralPackets();
          const deal = dealId ? await storage.getDeal(Number(dealId)) : undefined;
          const matchedPacket = resolveCollateralPacket(packets, {
            packetId: packetId ? Number(packetId) : undefined,
            deal,
          });
          if (!matchedPacket) {
            packetResult = "no_match";
            packetMessage = "Packet was not sent — no matching collateral packet was found.";
          } else {
            packetName = matchedPacket.name;
            try {
              // Route collateral packet through ChannelOrchestrator
              const { channelOrchestrator: pkgOrch } = await import("../services/transports/index");
              const result = await pkgOrch.sendEmail({
                contactId: Number(contactId),
                dealId: dealId ? Number(dealId) : undefined,
                subject: `Your Custom Pricing Breakdown - ${matchedPacket.name}`,
                body: `<p>Hi {{contact.firstName}},</p><p>Here is your personalized information packet.</p><p>Best,<br/>Liberty Bancard</p><p style="font-size:11px;color:#999;">Eligibility, underwriting, card brand rules, and applicable laws apply.</p>`,
                category: "collateral_packet",
              });
              if (result?.success) {
                packetResult = "sent";
                packetMessage = `Packet sent: ${matchedPacket.name}.`;
              } else {
                packetResult = "failed";
                packetMessage = `Packet failed to send${result?.error ? `: ${result.error}` : "."}`;
              }
            } catch (packetErr: any) {
              packetResult = "failed";
              packetMessage = `Packet failed to send: ${packetErr.message}`;
            }
          }
        }
        await storage.createAuditLog({
          action: "call_outcome_packet_send",
          entityType: "contact",
          entityId: Number(contactId),
          details: { dealId: dealId ? Number(dealId) : undefined, packetIdOverride: packetId ? Number(packetId) : undefined, packetResult, packetName },
        });
      }

      const OUTCOME_TO_SEQUENCE: Record<string, string> = {
        "Connected - Send Review Summary": "Post-Call Review Follow-Up",
        "Connected - Needs Proposal": "Proposal Follow-Up",
        "No Show": "No-Show Reschedule",
        "Not Now (Nurture)": "Long-Term Nurture",
      };

      let sequenceEnrolled: string | null = null;
      if (sendEmail || sendSms) {
        const sequenceName = OUTCOME_TO_SEQUENCE[outcome];
        if (sequenceName) {
          const allSequences = await storage.getFollowUpSequences();
          const matchedSeq = allSequences.find((s) => s.name === sequenceName);
          if (matchedSeq && decideCr06SequenceLifecycle(matchedSeq).allowed) {
            await storage.createSequenceEnrollment({
              sequenceId: matchedSeq.id,
              contactId: Number(contactId),
              currentStep: 0,
              status: "active",
            });
            sequenceEnrolled = sequenceName;
          }
        }
      }

      const isPositive = ["Connected - Send Review Summary", "Connected - Needs Proposal", "Closed Won"].includes(outcome);
      if (isPositive) {
        await storage.createNotification({
          channel: "#sales",
          title: "Positive Call Outcome",
          message: `${contact.firstName} ${contact.lastName || ""} (${contact.companyName || "N/A"}) — ${outcome}. ${nextSteps || ""}`.trim(),
          type: "info",
          metadata: { contactId: Number(contactId), dealId: dealId ? Number(dealId) : undefined, callLogId: callLog.id },
        });
      }

      res.json({
        success: true,
        callLogId: callLog.id,
        followUpTask,
        emailSent,
        smsSent,
        smsResult,
        smsMessage,
        packetResult,
        packetMessage,
        packetName,
        stageUpdated: !!dealId && !!OUTCOME_TO_STAGE[outcome],
        newStage: dealId ? (OUTCOME_TO_STAGE[outcome] || null) : null,
        sequenceEnrolled,
      });
    } catch (err: any) {
      console.error("Call follow-up send error:", err);
      serverError(res, err);
    }
  });


  // === CALENDAR EVENTS ===
  // Authority: calendar_events.owner_id stores users.id (server-derived, never from request body).
  // Agents see/edit only their own events. Managers/admins see all events.

  app.get("/api/calendar-events", isDashboardUser, async (req, res) => {
    try {
      const user = req.user as { id?: string; role?: string } | undefined;
      const { start, end } = req.query;
      const isAgent = user?.role === "agent";
      if ((start && !end) || (!start && end) ||
        (start && end && (typeof start!=="string" || typeof end!=="string" ||
          !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(end)<=Date.parse(start)))) {
        return res.status(400).json({message:"Calendar window requires valid start and exclusive end"});
      }

      if (start && end) {
        let events = await storage.getCalendarEventsByDateRange(new Date(start as string), new Date(end as string));
        if (isAgent && user?.id) events = events.filter(e => e.ownerId === user.id);
        res.json(events);
      } else {
        let events = await storage.getCalendarEvents();
        if (isAgent && user?.id) events = events.filter(e => e.ownerId === user.id);
        res.json(events);
      }
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/calendar-events", isDashboardUser, async (req, res) => {
    {
      const user = req.user as { id?: string } | undefined;
      // The owner always comes from the session; a supplied owner is ignored. Every other field must be on the DTO.
      const { ownerId: _ownerId, owner_id: _ownerSnake, ...body } = (req.body ?? {}) as Record<string, unknown>;
      const { calendarEventCreateSchema } = await import("../services/calendar-event-command");
      const parsed = calendarEventCreateSchema.safeParse(body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "Invalid calendar event", errors: parsed.error.flatten() });
      const input = parsed.data;
      if (input.endTime <= input.startTime) return res.status(400).json({ message: "End must be after start" });
      if (input.contactId && !await authorizeContactAccess(req, res, input.contactId)) return;
      if (input.dealId && !await authorizeDealAccess(req, res, input.dealId)) return;
      const event = await storage.createCalendarEvent({ ...input, ownerId: user?.id ?? null } as any);
      res.status(201).json(event);
    }
  });

  app.put("/api/calendar-events/:id", isDashboardUser, async (req, res) => {
    try {
      const user = req.user as { id?: string; role?: string } | undefined;
      const eventId = Number(req.params.id);
      if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ message: "Invalid event id" });
      const isAgent = user?.role === "agent";
      const isPrivileged = user?.role === "admin" || user?.role === "manager";
      if (!isAgent && !isPrivileged) return res.status(403).json({ message: "Forbidden" });

      const { ownerId: bodyOwner, owner_id: bodyOwnerSnake, ...body } = (req.body ?? {}) as Record<string, unknown>;
      const requestedOwner = bodyOwner ?? bodyOwnerSnake;
      if (requestedOwner !== undefined && (typeof requestedOwner !== "string" || !requestedOwner)) {
        return res.status(400).json({ message: "ownerId must be a user id" });
      }
      // Only managers/admins may reassign; an agent naming an owner is refused rather than ignored.
      if (requestedOwner !== undefined && !isPrivileged) return res.status(403).json({ message: "Only a manager or admin may reassign an event" });

      const existingEvent = await storage.getCalendarEventById(eventId);
      if (!existingEvent) return res.status(404).json({ message: "Not found" });
      if (isAgent && existingEvent.ownerId !== user?.id) return res.status(403).json({ message: "You do not own this calendar event" });
      const { calendarEventFields, updateCalendarEventAtomic } = await import("../services/calendar-event-command");
      const parsed = calendarEventFields.safeParse(body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid calendar event", errors: parsed.error.flatten() });
      if (parsed.data.contactId && !await authorizeContactAccess(req, res, parsed.data.contactId)) return;
      if (parsed.data.dealId && !await authorizeDealAccess(req, res, parsed.data.dealId)) return;

      const result = await updateCalendarEventAtomic({
        id: eventId, patch: parsed.data, newOwnerId: requestedOwner as string | undefined, actorId: user?.id ?? null,
      });
      if (!result.ok) {
        if (result.reason === "not_found") return res.status(404).json({ message: "Not found" });
        if (result.reason === "invalid_interval") return res.status(400).json({ message: "End must be after start" });
        return res.status(400).json({ message: "Unknown owner" });
      }
      res.json(result.event);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.delete("/api/calendar-events/:id", isDashboardUser, async (req, res) => {
    try {
      const user = req.user as { id?: string; role?: string } | undefined;
      const eventId = Number(req.params.id);
      const isAgent = user?.role === "agent";
      if (isAgent) {
        const existing = await storage.getCalendarEventById(eventId);
        if (!existing) return res.status(404).json({ message: "Not found" });
        if (existing.ownerId !== user?.id) return res.status(403).json({ message: "You do not own this calendar event" });
      }
      await storage.deleteCalendarEvent(eventId);
      res.json({ success: true });
    } catch (err: any) {
      serverError(res, err);
    }
  });

}
