import type { Express, Request } from "express";
import { z } from "zod";
import { LEAD_FOLLOWUP_STEPS, firstEmail, leadFollowupInputSchema, stepMessage } from "@shared/lead-followup";
import { requireRole } from "../replit_integrations/auth";
import { getBackgroundProfile } from "../services/background-profile";
import { getLeadFollowupSettings, markLead, readLeadFollowupStatus, saveLeadFollowupSettings, startLeadFollowupWorker } from "../services/lead-followup";
import { serverError } from "../utils/server-error";

const actor = (req: Request) => (req.user as { email?: string; id?: string } | undefined)?.email ?? (req.user as { id?: string } | undefined)?.id ?? "staff";
/** Sample leads for the wording preview. */
const SAMPLES = [
  ["Cost estimate", "estimate_form"], ["Statement upload", "statement_upload"], ["Call request", "callback_form"],
  ["Equipment question", "equipment_inquiry"], ["Software connection", "integration_request"], ["General question", "general_inquiry"],
] as const;

export function registerLeadFollowupRoutes(app: Express) {
  if (getBackgroundProfile() !== "off") startLeadFollowupWorker();

  app.get("/api/admin/lead-followup", requireRole("admin", "manager"), async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try { res.json(await readLeadFollowupStatus()); } catch (err) { serverError(res, err, "lead_followup_status"); }
  });

  /** The exact words, with a made-up lead. Nothing is prepared or sent. */
  app.get("/api/admin/lead-followup/preview", requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { senderFirstName } = await getLeadFollowupSettings();
      const input = (sourceType: string) => ({ sourceType, intent: null, firstName: "Maria", businessName: "Rosa's Kitchen", statementReceived: sourceType === "statement_upload", senderFirstName });
      res.json({
        firstEmails: SAMPLES.map(([label, type]) => ({ label, ...firstEmail(input(type)) })),
        followUps: LEAD_FOLLOWUP_STEPS.flatMap((s) => s.channels.map((channel) => ({ day: s.day, channel, ...stepMessage(s.key, channel, input("general_inquiry")) }))),
      });
    } catch (err) { serverError(res, err, "lead_followup_preview"); }
  });

  app.put("/api/admin/lead-followup", requireRole("admin"), async (req, res) => {
    const body = leadFollowupInputSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: body.error.issues[0].message });
    try { res.json({ settings: await saveLeadFollowupSettings(body.data, actor(req)) }); }
    catch (err) {
      if (err instanceof Error && err.message === "INVALID_BACKUP_PERSON") return res.status(400).json({ message: "Choose an active admin or manager as the backup." });
      serverError(res, err, "lead_followup_save");
    }
  });

  app.post("/api/admin/lead-followup/:requestId/:mark", requireRole("admin", "manager"), async (req, res) => {
    const p = z.object({ requestId: z.string().uuid(), mark: z.enum(["stop", "answered"]) }).safeParse(req.params);
    if (!p.success) return res.status(404).json({ message: "Request not found." });
    try { return (await markLead(p.data.requestId, p.data.mark, actor(req))) ? res.json({ ok: true }) : res.status(404).json({ message: "Request not found." }); }
    catch (err) { serverError(res, err, "lead_followup_mark"); }
  });
}
