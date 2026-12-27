/** The new-requests review lane and the "Original request" card. Mounted by registerIntakeCenterRoutes. */
import type { Express, Response } from "express";
import { z } from "zod";
import { requireRole } from "../replit_integrations/auth";
import { NEW_REQUEST_REJECT_REASONS } from "@shared/new-requests";
import { approveNewRequest, listNewRequests, markRequestStaffTest, previewNewRequests, rejectNewRequest } from "../services/new-request-review";
import { readOriginalRequests } from "../services/original-request";
import { bindWorkActor, WorkCommandError } from "../services/work-item-command";
import { serverError } from "../utils/server-error";

const id = z.string().uuid();
const positive = z.coerce.number().int().positive().max(2147483647);
const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), offset: z.coerce.number().int().min(0).max(100000).default(0),
  view: z.enum(["waiting", "rejected"]).default("waiting") });
const decision = { idempotencyKey: z.string().uuid(), expectedVersion: z.number().int().min(0).nullable().optional() };
const approveBody = z.object({ ...decision, metaSharing: z.literal(true).optional(), ownerEmail: z.string().trim().email().max(320),
  company: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("none") }).strict(),
    z.object({ mode: z.literal("existing"), companyId: z.number().int().positive().max(2147483647) }).strict(),
    z.object({ mode: z.literal("create"), legalName: z.string().trim().min(2).max(200) }).strict(),
  ]).optional() }).strict();
const rejectBody = z.object({ ...decision, reason: z.enum(NEW_REQUEST_REJECT_REASONS) }).strict();
const originalQuery = z.object({ contactId: positive.optional(), companyId: positive.optional(), dealId: positive.optional() }).strict()
  .refine((value) => Object.values(value).filter((entry) => entry !== undefined).length === 1);

function fail(res: Response, error: unknown) {
  if (error instanceof WorkCommandError) return res.status(error.status).json({ message: error.message });
  const conflict = error instanceof Error && /^(REVIEWED_REQUEST_|CLASSIFICATION_GRAPH_STALE|COMMERCIAL_)/.test(error.message);
  if (conflict) return res.status(409).json({ message: "This request changed while you were reviewing it. Refresh the list and try again." });
  return serverError(res, error);
}

export function registerNewRequestRoutes(app: Express) {
  app.use("/api/crm/new-requests", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

  app.get("/api/crm/new-requests", requireRole("admin", "manager", "agent"), async (req, res) => {
    const query = listQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ message: "Choose a valid page of requests." });
    try {
      res.json(await listNewRequests(bindWorkActor(req.user), { limit: query.data.limit, offset: query.data.offset, rejected: query.data.view === "rejected" }));
    } catch (error) { fail(res, error); }
  });

  app.post("/api/crm/new-requests/preview", requireRole("admin", "manager"), async (req, res) => {
    const body = z.object({ ids: z.array(id).min(1).max(50) }).strict().safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Choose between 1 and 50 requests." });
    try { res.json(await previewNewRequests(bindWorkActor(req.user), [...new Set(body.data.ids)])); } catch (error) { fail(res, error); }
  });

  app.post("/api/crm/new-requests/:id/approve", requireRole("admin", "manager"), async (req, res) => {
    const requestId = id.safeParse(req.params.id), body = approveBody.safeParse(req.body);
    if (!requestId.success || !body.success) return res.status(400).json({ message: "Choose an owner before approving this request." });
    try { res.json(await approveNewRequest(bindWorkActor(req.user), requestId.data.toLowerCase(), body.data)); } catch (error) { fail(res, error); }
  });

  app.post("/api/crm/new-requests/:id/reject", requireRole("admin", "manager"), async (req, res) => {
    const requestId = id.safeParse(req.params.id), body = rejectBody.safeParse(req.body);
    if (!requestId.success || !body.success) return res.status(400).json({ message: "Choose why this request is being rejected." });
    try { res.json(await rejectNewRequest(bindWorkActor(req.user), requestId.data.toLowerCase(), body.data)); } catch (error) { fail(res, error); }
  });

  app.post("/api/crm/new-requests/:id/staff-test", requireRole("admin", "manager"), async (req, res) => {
    const requestId = id.safeParse(req.params.id), body = z.object({ idempotencyKey: id }).strict().safeParse(req.body);
    if (!requestId.success || !body.success) return res.status(400).json({ message: "Refresh the list and try again." });
    try { res.json(await markRequestStaffTest(bindWorkActor(req.user), requestId.data.toLowerCase(), body.data.idempotencyKey)); } catch (error) { fail(res, error); }
  });

  app.get("/api/crm/original-request", requireRole("admin", "manager", "agent"), async (req, res) => {
    const query = originalQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ message: "Choose one contact, company or deal." });
    res.setHeader("Cache-Control", "no-store");
    try { res.json(await readOriginalRequests(bindWorkActor(req.user), query.data)); } catch (error) { fail(res, error); }
  });
}
