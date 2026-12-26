import type { Express } from "express";
import { requireRole } from "../replit_integrations/auth";
import { storage } from "../storage";
import {
  estimateNationwideEmailChecks, parseNationwideCheckSettings, readNationwideCheckSettings, runNationwideEmailChecks, saveNationwideCheckSettings,
} from "../services/nationwide-email-checks";
import { nationwideReadiness } from "../services/nationwide-readiness";

/** Whole-country reads take seconds, so one answer is shared for ten minutes and by everyone asking at once. */
function shared<T>(read: () => Promise<T>) {
  let kept: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (!kept || Date.now() - kept.at > 10 * 60_000) {
      const value = read();
      const entry = kept = { at: Date.now(), value };
      value.catch(() => { if (kept === entry) kept = null; });
    }
    return kept.value;
  };
}

export function registerNationwideEmailCheckRoutes(app: Express) {
  const readiness = shared(nationwideReadiness);
  const failed = (res: any, error: any) => {
    console.error("[nationwide-email-checks]", String(error?.cause?.code ?? error?.code ?? "error"));
    res.status(500).json({ message: "Could not read the nationwide email checks" });
  };

  app.get("/api/admin/nationwide-readiness", requireRole("admin", "manager"), async (_req, res) => {
    try { res.json(await readiness()); } catch (error) { failed(res, error); }
  });
  app.get("/api/admin/nationwide-email-checks/estimate", requireRole("admin", "manager"), async (_req, res) => {
    try { res.json(await estimateNationwideEmailChecks()); } catch (error) { failed(res, error); }
  });
  app.get("/api/admin/nationwide-email-checks/settings", requireRole("admin", "manager"), async (_req, res) => {
    try { res.json(await readNationwideCheckSettings()); } catch (error) { failed(res, error); }
  });
  app.put("/api/admin/nationwide-email-checks/settings", requireRole("admin"), async (req, res) => {
    try {
      if (!parseNationwideCheckSettings(req.body)) {
        return res.status(400).json({ message: "enabled, perRunCredits (up to 5,000) and perDayCredits (up to 25,000) are required" });
      }
      const settings = await saveNationwideCheckSettings(req.body);
      await storage.createAuditLog({ action: "nationwide_email_checks_updated", entityType: "system", userId: (req.user as any)?.id ?? null, details: { ...settings } });
      res.json(settings);
    } catch (error) { failed(res, error); }
  });
  /** Starts one run and answers at once; the run's own limits and the off switch still decide what is spent. */
  app.post("/api/admin/nationwide-email-checks/run", requireRole("admin"), async (req, res) => {
    try {
      if (!(await readNationwideCheckSettings()).enabled) return res.status(409).json({ message: "Nationwide email checks are turned off" });
      const userId = (req.user as any)?.id ?? null;
      await storage.createAuditLog({ action: "nationwide_email_checks_run_requested", entityType: "system", userId, details: {} });
      void runNationwideEmailChecks({ startedBy: `user:${userId ?? "unknown"}` })
        .catch(error => console.error("[nationwide-email-checks] run failed", String(error?.cause?.code ?? error?.code ?? "error")));
      res.status(202).json({ started: true });
    } catch (error) { failed(res, error); }
  });
}
