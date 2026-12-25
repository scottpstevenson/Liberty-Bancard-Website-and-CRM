import type { Express, Request } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { serverError } from "../utils/server-error";

/** Store one Serper setting with who, why and what it replaced. */
async function saveSetting(req: Request, key: string, value: Record<string, unknown>, reason: string) {
  const before = ((await db.execute(sql`SELECT value FROM system_settings WHERE key=${key}`)) as any).rows?.[0]?.value ?? null;
  await db.execute(sql`INSERT INTO system_settings (key,value,updated_at) VALUES (${key},${JSON.stringify(value)}::jsonb,NOW())
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`);
  await storage.createAuditLog({
    action: `${key}_setting_updated`, entityType: "system_setting", userId: (req.user as any)?.id ?? null, details: { before, after: value, reason },
  });
}
const reasonOf = (body: Record<string, unknown>) => (typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "");

export function registerSerperNationwideRoutes(app: Express) {
  const admin = [isDashboardUser, requireRole("admin")] as const;

  app.get("/api/admin/serper/nationwide-lookup", ...admin, async (_req, res) => {
    try {
      const { readNationwideLookupGate, readNationwideLookupUsage } = await import("../services/serper-nationwide-lookup");
      res.json({ setting: await readNationwideLookupGate(), last24Hours: await readNationwideLookupUsage() });
    } catch (err) { serverError(res, err); }
  });

  // Checked with the parser the lookup itself uses, so an accepted value is exactly what will be enforced.
  app.put("/api/admin/serper/nationwide-lookup", ...admin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>, reason = reasonOf(body);
      if (!reason) return res.status(400).json({ message: "reason is required" });
      const { parseNationwideLookupGate, NATIONWIDE_LOOKUP_SETTING_KEY } = await import("../services/serper-nationwide-lookup");
      const value: Record<string, unknown> = { enabled: body.enabled };
      if (body.enabled !== false) {
        for (const field of ["perRunRequests", "dailyRequests", "maxCreditsPerRequest", "dailyCredits"]) {
          if (body[field] !== undefined && body[field] !== null) value[field] = body[field];
        }
        if (!parseNationwideLookupGate(value).enabled) {
          return res.status(400).json({
            message: "enabled must be true or false; perRunRequests and dailyRequests must be whole numbers of at least 2; maxCreditsPerRequest, when given, at least 1; dailyCredits, when given, at least twice maxCreditsPerRequest",
          });
        }
      }
      await saveSetting(req, NATIONWIDE_LOOKUP_SETTING_KEY, value, reason);
      res.json({ setting: parseNationwideLookupGate(value) });
    } catch (err) { serverError(res, err); }
  });

  // Reads the database only. Who would be looked up, by state, and how many searches that means.
  app.get("/api/admin/serper/nationwide-lookup/count", ...admin, async (_req, res) => {
    try {
      const { countNationwideLookupByState } = await import("../services/serper-nationwide-lookup");
      res.json(await countNationwideLookupByState());
    } catch (err) { serverError(res, err); }
  });

  app.get("/api/admin/serper/registry-lookup", ...admin, async (_req, res) => {
    try {
      const { readRegistrySerperEnabled } = await import("../services/sunbiz-enrichment");
      res.json({ enabled: await readRegistrySerperEnabled() });
    } catch (err) { serverError(res, err); }
  });

  app.put("/api/admin/serper/registry-lookup", ...admin, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>, reason = reasonOf(body);
      if (!reason) return res.status(400).json({ message: "reason is required" });
      if (typeof body.enabled !== "boolean") return res.status(400).json({ message: "enabled must be true or false" });
      const { REGISTRY_SERPER_SETTING_KEY } = await import("../services/sunbiz-enrichment");
      await saveSetting(req, REGISTRY_SERPER_SETTING_KEY, { enabled: body.enabled }, reason);
      res.json({ enabled: body.enabled });
    } catch (err) { serverError(res, err); }
  });
}
