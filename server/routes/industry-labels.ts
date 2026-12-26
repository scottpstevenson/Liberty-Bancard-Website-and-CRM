import type { Express } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { storage } from "../storage";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { INDUSTRY_SETTINGS_KEY, INDUSTRY_STATE_KEY, readIndustrySettings } from "../services/industry/industry-store";
import { serverError } from "../utils/server-error";

const rows = (r: any): any[] => r?.rows ?? r ?? [];
// Strict on purpose: the paid OpenAI steps and their spending limits cannot be opened from here.
const change = z.object({ freeEnabled: z.boolean(), reason: z.string().trim().min(1).max(500) }).strict();

/** Turns the free industry rules on or off. Labels are stored apart from outreach and change no targeting. */
export function registerIndustryLabelRoutes(app: Express) {
  const admin = [isDashboardUser, requireRole("admin")] as const;

  app.get("/api/admin/industry-labels", ...admin, async (_req, res) => {
    try {
      const byStatus = rows(await db.execute(sql`SELECT status, count(*)::int AS count FROM business_industries GROUP BY status`));
      const state = rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${INDUSTRY_STATE_KEY}`))[0]?.value ?? {};
      res.json({
        settings: await readIndustrySettings(),
        labels: { total: byStatus.reduce((sum, r) => sum + r.count, 0), byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.count])) },
        lastRunAt: state.lastRunAt ?? null, sweepCompletedAt: state.sweepCompletedAt ?? null, lastResult: state.lastResult ?? null,
      });
    } catch (err) { serverError(res, err); }
  });

  app.put("/api/admin/industry-labels", ...admin, async (req, res) => {
    const parsed = change.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Send only freeEnabled (true or false) and a reason" });
    try {
      const patch = JSON.stringify({ freeEnabled: parsed.data.freeEnabled });
      const before = rows(await db.execute(sql`SELECT value FROM system_settings WHERE key=${INDUSTRY_SETTINGS_KEY}`))[0]?.value ?? null;
      const after = rows(await db.execute(sql`INSERT INTO system_settings (key,value,updated_at) VALUES (${INDUSTRY_SETTINGS_KEY},${patch}::jsonb,NOW())
        ON CONFLICT (key) DO UPDATE SET updated_at=NOW(),
          value=(CASE WHEN jsonb_typeof(system_settings.value)='object' THEN system_settings.value ELSE '{}'::jsonb END)||EXCLUDED.value
        RETURNING value`))[0].value;
      await storage.createAuditLog({
        action: "industry_labels_setting_updated", entityType: "system_setting", userId: (req.user as any)?.id ?? null,
        details: { before, after, reason: parsed.data.reason },
      });
      res.json({ settings: await readIndustrySettings() });
    } catch (err) { serverError(res, err); }
  });
}
