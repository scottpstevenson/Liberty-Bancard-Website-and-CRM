import type { Express } from "express";
import { z } from "zod";
import { requireRole } from "../replit_integrations/auth";
import {
  funnelQuerySchema,
  defaultFunnelDates,
} from "../../shared/conversion-funnel";
import {
  readConversionFunnel,
  exportConversionFunnel,
} from "../services/conversion-funnel";
import { readLeadScorecard } from "../services/lead-scorecard";
import { scorecardQuerySchema } from "../../shared/lead-scorecard";
import { serverError } from "../utils/server-error";
import { reconcilePhase7ConversionEvidence } from "../services/phase7-evidence-reconciliation";
export function registerConversionFunnelRoutes(app: Express) {
  app.get("/api/analytics/lead-scorecard", requireRole("admin", "manager"), async (req, res) => {
    const query = scorecardQuerySchema.safeParse(req.query);
    if (!query.success) return res.status(400).json({ message: "Choose 30, 90 or 365 days." });
    try {
      res.set("Cache-Control", "private, no-store");
      res.json(await readLeadScorecard(query.data.days));
    } catch (error) {
      serverError(res, error, "lead_scorecard");
    }
  });
  app.post("/api/analytics/conversion-cohort/reconcile", requireRole("admin"), async (_req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      res.json(await reconcilePhase7ConversionEvidence());
    } catch {
      res.status(503).json({ message: "Conversion evidence could not be reconciled. Retry after the current work finishes." });
    }
  });
  app.get(
    "/api/analytics/conversion-cohort",
    requireRole("admin", "manager"),
    async (req, res) => {
      try {
        const q = funnelQuerySchema.parse({
          ...defaultFunnelDates(),
          ...req.query,
        });
        res.set("Cache-Control", "private, no-store");
        res.json(await readConversionFunnel(q));
      } catch (e) {
        if (e instanceof z.ZodError)
          return res
            .status(400)
            .json({
              code: "FUNNEL_INVALID_FILTERS",
              message:
                "Check the dates and filters, then try again.",
            });
        const code = e instanceof Error ? e.message : "";
        res
          .status(code === "FUNNEL_FUTURE_SNAPSHOT" ? 400 : 503)
          .json({
            code:
              code === "FUNNEL_FUTURE_SNAPSHOT" ? code : "FUNNEL_UNAVAILABLE",
            message:
              "The conversion funnel could not be loaded. Try again in a moment.",
          });
      }
    },
  );
  app.get(
    "/api/analytics/conversion-cohort/export",
    requireRole("admin", "manager"),
    async (req, res) => {
      try {
        const q = funnelQuerySchema.parse({
          ...defaultFunnelDates(),
          ...req.query,
        });
        res.set({
          "Cache-Control": "private, no-store",
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="liberty-conversion-funnel.csv"',
          "X-Content-Type-Options": "nosniff",
        });
        for await (const chunk of exportConversionFunnel(q)) {
          if (res.destroyed) break;
          if (!res.write(chunk))
            await new Promise<void>((resolve) => res.once("drain", resolve));
        }
        res.end();
      } catch (e) {
        if (res.headersSent) {
          res.destroy();
          return;
        }
        res
          .status(e instanceof z.ZodError ? 400 : 503)
          .json({
            code: "FUNNEL_EXPORT_UNAVAILABLE",
            message:
              "Export not completed; retry with the same observation cutoff.",
          });
      }
    },
  );
}
