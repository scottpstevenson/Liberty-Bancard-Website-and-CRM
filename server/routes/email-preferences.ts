import type { Express } from "express";
import { isDashboardUser } from "../replit_integrations/auth";
import { authorizeContactAccess } from "../services/crm-object-access";
import { verifyUnsubscribeToken } from "../services/unsubscribe-token";
import { auditChange } from "../services/audit-change";
import { emailPreferencesUrl, linkAddress, failedPreferencesPage, invalidPreferencesPage, preferencesPage, readEmailPreference, recordEmailOptIn } from "../services/email-preferences";
import { serverError } from "../utils/server-error";

/** Opening the link only shows the current choice. A yes needs the box ticked and the button pressed. */
export function registerEmailPreferencesRoutes(app: Express) {
  app.all("/email-preferences", async (req, res, next) => {
    if (!["GET", "HEAD", "POST"].includes(req.method)) return next();
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "same-origin" });
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const link = verifyUnsubscribeToken(token);
    if (!link.valid) return res.status(400).send(invalidPreferencesPage());
    try {
      const email = await linkAddress(link.contactId, token);
      if (req.method !== "POST") return res.send(preferencesPage(await readEmailPreference(link.contactId), token, { canSignUp: !!email }));
      if (!email || req.body?.tips !== "yes") return res.status(400).send(preferencesPage(await readEmailPreference(link.contactId), token, { canSignUp: !!email, missed: true }));
      const state = await recordEmailOptIn({ contactId: link.contactId, email, occurrenceId: link.occurrenceId, ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null });
      return res.send(preferencesPage(state, token, { canSignUp: true, saved: true }));
    } catch (error) {
      console.error("[email-preferences] choice not saved:", (error as Error)?.message);
      return res.status(500).send(failedPreferencesPage());
    }
  });

  // The link acts for the customer, so who took a copy is recorded.
  app.post("/api/contacts/:id/email-preferences-link", isDashboardUser, async (req: any, res) => {
    try {
      const contact = await authorizeContactAccess(req, res, Number(req.params.id));
      if (!contact || !("email" in contact)) return;
      if (!contact.email) return res.status(409).json({ message: "Add an email address first." });
      const url = emailPreferencesUrl(contact.id, contact.email);
      await auditChange({ userId: req.user.id, actorType: "user", action: "email_preferences_link_created", entityType: "contact", entityId: contact.id });
      res.set("Cache-Control", "private, no-store").json({ url });
    } catch (error) { serverError(res, error as Error); }
  });
}
