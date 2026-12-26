import type { Express } from "express";
import { isDashboardUser } from "../replit_integrations/auth";
import { readMyMerchants } from "../services/my-merchants";
import { serverError } from "../utils/server-error";

export function registerMyMerchantsRoutes(app: Express) {
  /** Whose merchants is decided by the signed-in account alone. Nothing in the request can widen it. */
  app.get("/api/my-merchants", isDashboardUser, async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json({ merchants: await readMyMerchants((req.user as { email?: string }).email) });
    } catch (error) {
      serverError(res, error);
    }
  });
}
