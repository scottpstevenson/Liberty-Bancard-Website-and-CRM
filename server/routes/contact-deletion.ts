import type { Express } from "express";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";

// A frozen selection and its preview belong to the purge workflow. Neither
// should create snapshots or coordinate pending jobs under local retention.
export function registerContactDeletionRoutes(app: Express): void {
  app.post([
    "/api/admin/contacts/bulk-delete-snapshot",
    "/api/admin/contacts/bulk-hard-delete/preview",
    "/api/admin/contacts/bulk-hard-delete",
  ], isDashboardUser, requireRole("admin"), (_req, res) => {
    res.status(403).json({message:"Permanent deletion is disabled. Use local archive and restore."});
  });
}
