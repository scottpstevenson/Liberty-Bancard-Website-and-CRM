import type { Express } from "express";
import { z } from "zod";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { isOptionalService, systemStatus } from "@shared/system-status";
import { readNotUsed, readSystemFacts, setNotUsed } from "../services/system-status";
import { auditChange } from "../services/audit-change";
import { serverError } from "../utils/server-error";

export function registerSystemStatusRoutes(app: Express) {
  app.get("/api/system/status", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const [facts, notUsed] = await Promise.all([readSystemFacts(), readNotUsed()]);
      res.set("Cache-Control", "private, no-store").json(systemStatus(facts, { notUsed, isAdmin: (req.user as any)?.role === "admin" }));
    } catch (error) { serverError(res, error); }
  });
  /** Changes only what the status page counts. It connects, disconnects and switches nothing. */
  app.put("/api/system/status/:id/not-used", isDashboardUser, requireRole("admin"), async (req, res) => {
    try {
      const id = String(req.params.id), body = z.object({ notUsed: z.boolean() }).strict().safeParse(req.body);
      if (!isOptionalService(id) || !body.success) return res.status(400).json({ message: "This service cannot be marked as not used." });
      await setNotUsed(id, body.data.notUsed);
      await auditChange({ userId: String((req.user as any).id), entityType: "system_status", entityKey: id, action: body.data.notUsed ? "service_marked_not_used" : "service_marked_used", details: { service: id } });
      res.json({ ok: true });
    } catch (error) { serverError(res, error); }
  });
}
