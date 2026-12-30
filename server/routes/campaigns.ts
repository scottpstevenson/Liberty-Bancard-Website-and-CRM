import {retainEditableCampaignStep} from '../services/communications/draft-step-trash';
import { AI_MODELS, FAST_CHAT } from "../config/ai-models";
import {bindWorkActor as bindDraftStepActor} from '../services/work-item-command';
import { readSequenceFacts } from "../services/communications/sequence-facts";
import { assertCampaignTemplateSupported } from "../services/campaign-merge-fields";
import type { Express, Request, Response } from "express";
import { canMutateOwnedCampaignObject as canMutateOwned, type OwnershipActor } from "../services/campaign-ownership";
import { readSequenceRuntimeStatus } from "../services/sequence-runtime-status";
import { SEQUENCE_REPORT_SQL } from "../services/sequence-report-query";
import { isAuthenticated, isDashboardUser, requireRole } from "../replit_integrations/auth";
import { logAiCall } from "../services/ai-audit-logger";
import { storage } from "../storage";
import { z } from "zod";
import { DateValidationError } from "../utils/date-coerce";
import { contacts, followUpSequences, sequenceEnrollments, sequenceSteps, insertFollowUpSequenceSchema, insertSequenceEnrollmentSchema, insertSequenceStepSchema, editableSequenceStepSchema } from "@shared/schema";
import type { AbTestConfig, AbTestResults } from "@shared/schema";
import { getCampaignAnalytics, startCampaignPreviewAsync, getCampaignPreviewState } from "../services/campaign-engine";
import { validateGhlWebhookSignature } from "../services/ghl";
import { parse } from "csv-parse/sync";
import { checkAbTestWinners } from "../services/ab-test-worker";
import { pool, db } from "../db";
import { eq, and, count, sql } from "drizzle-orm";
import { campaigns, campaignSteps, campaignApprovals } from "@shared/schema";
import { serverError } from "../utils/server-error";
import {commandSequence,createSequenceCommand,sequenceCommandFields,sequenceCreateCommandFields,sequenceEditorSteps} from "../services/sequence-command";
import {bindWorkActor,WorkCommandError} from "../services/work-item-command";
import {strictRecordId} from "@shared/work-item-commands";
import { applyConsentCommand, recordReachabilityObservation } from "../services/consent-authority";
import { decideCr06SequenceLifecycle } from "../services/cr06-promotional-lifecycle-decision";

interface AbTestResultRow {
  measurementStatus:"legacy_unverified_history";dispatchSupported:false;
  sequenceId: number;
  sequenceName: string;
  stepId: number;
  stepOrder: number;
  actionType: string;
  variantA: { subject?: string; body?: string };
  variantB: { subject?: string; body?: string };
  abTestConfig: { splitRatio: number; minSampleSize: number; winnerCriteria: string };
  abTestResults: Partial<AbTestResults>;
}

const HUMAN_SEQUENCE_DISPATCH_DISABLED: boolean = true;

type CampaignTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LockedCampaignRow = {
  id: number; status: string; createdBy: string | null; contentRevision: number; approvedRevision: number | null;
  name: string; targetVerticals: string[] | null; filterCriteria: unknown; dailySendLimit: number | null; readinessThreshold: number | null;
};

// Runs `fn` inside a single drizzle transaction holding a row lock
// (SELECT ... FOR UPDATE) on the campaign, so a concurrent request touching
// the same campaign (a step edit, an approval, an activation) is serialized
// behind this one rather than interleaving reads/writes across separate
// connections/transactions. `fn` receives the transaction handle (use it, not
// `db`/`pool`, for every statement in this operation, or you'll deadlock
// against your own lock) and the campaign row as it exists under the lock.
// Returns `fn`'s result, or `undefined` if the campaign doesn't exist.
async function withLockedCampaign<T>(
  campaignId: number,
  fn: (tx: CampaignTx, campaign: LockedCampaignRow) => Promise<T>
): Promise<T | undefined> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute(sql`
      SELECT id, status, created_by AS "createdBy",
             COALESCE(content_revision, 1) AS "contentRevision", approved_revision AS "approvedRevision",
             name, target_verticals AS "targetVerticals", filter_criteria AS "filterCriteria",
             daily_send_limit AS "dailySendLimit", readiness_threshold AS "readinessThreshold"
      FROM campaigns WHERE id = ${campaignId} FOR UPDATE
    `);
    if (rows.length === 0) return undefined;
    return fn(tx, rows[0] as LockedCampaignRow);
  });
}

// Bumps content_revision and clears approved_revision on the locked campaign
// row. Must be called with the same tx that holds the row lock.
async function invalidateApprovalTx(tx: CampaignTx, campaignId: number): Promise<void> {
  await tx.execute(sql`
    UPDATE campaigns SET content_revision = COALESCE(content_revision, 1) + 1, approved_revision = NULL WHERE id = ${campaignId}
  `);
}

function canMutateOwnedCampaignObject(req: Request, createdBy: string | null | undefined): boolean {
  return canMutateOwned(req.user as OwnershipActor | undefined, createdBy);
}

// Current SFP package content is versioned as a pair (campaign + sequence) and pinned by content hash. A single-sided
// edit through the generic routes would drift one half away from the pinned version, so those routes refuse it and
// point to the package publication command. Pin membership is monotonic (the home rows stay current across versions),
// so checking before the write is sufficient.
async function currentPackageKeyFor(kind: "campaign" | "sequence", id: number, executor: Pick<typeof db, "execute"> = db): Promise<string | null> {
  const col = kind === "campaign" ? sql`campaign_id` : sql`sequence_id`;
  const r: any = await executor.execute(sql`SELECT package_key FROM sfp_campaign_package_versions WHERE (lifecycle_state='current' OR id IN (SELECT package_version_id FROM crm_campaign_future_revisions)) AND ${col}=${id} LIMIT 1`);
  return (r?.rows ?? r ?? [])[0]?.package_key ?? null;
}
async function refuseIfPinned(res: Response, kind: "campaign" | "sequence", id: number): Promise<boolean> {
  const key = await currentPackageKeyFor(kind, id);
  if (!key) return false;
  res.status(409).json({
    code: "pinned_package_content",
    message: `This ${kind} belongs to the current SFP package ${key}. Its campaign and sequence content change together through package publication (Content workspace); nothing was changed.`,
  });
  return true;
}

/** Managers may read every campaign and sequence. Changing one still needs canMutateOwnedCampaignObject. */
function canReadCampaignObject(req: Request): boolean {
  return ["admin", "manager"].includes(String((req.user as OwnershipActor | undefined)?.role));
}
/** Lists give only what the person may change unless the page asks for everything and marks the rest view-only. */
const wantsEverything = (req: Request) => req.query.scope === "all" && canReadCampaignObject(req);

function denyManagerOwnership(res: Response) {
  return res.status(403).json({ message: "You do not own this resource" });
}

function registerAbTestResultsReader(app: Express) {
  app.get("/api/sequences/ab-test-results", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const actor=req.user as any;
      const facts=(await pool.query(`SELECT q.id AS "sequenceId",q.name AS "sequenceName",s.id,s.step_order AS "stepOrder",s.action_type AS "actionType",s.subject,s.body,s.variant_b_subject AS "variantBSubject",s.variant_b_body AS "variantBBody",s.ab_test_config AS "abTestConfig",s.ab_test_results AS "abTestResults" FROM follow_up_sequences q JOIN sequence_steps s ON s.sequence_id=q.id WHERE ($1::boolean OR q.created_by=$2 OR q.created_by=$3) AND s.ab_test_config IS NOT NULL AND (s.variant_b_subject IS NOT NULL OR s.variant_b_body IS NOT NULL) ORDER BY q.id,s.step_order,s.id`,[actor?.role==='admin',String(actor?.id??''),String(actor?.email??'')])).rows;
      const results:AbTestResultRow[]=[];
      for(const row of facts){const step=row,cfg=step.abTestConfig as AbTestConfig,r=(step.abTestResults??{}) as Partial<AbTestResults>;
            results.push({
              measurementStatus:'legacy_unverified_history',dispatchSupported:false,
              sequenceId: row.sequenceId,
              sequenceName: row.sequenceName ?? "",
              stepId: step.id,
              stepOrder: step.stepOrder ?? 1,
              actionType: step.actionType ?? "email",
              variantA: { subject: step.subject ?? undefined, body: step.body ?? undefined },
              variantB: { subject: step.variantBSubject ?? undefined, body: step.variantBBody ?? undefined },
              abTestConfig: {
                splitRatio: cfg.splitRatio ?? 50,
                minSampleSize: cfg.minSampleSize ?? 100,
                winnerCriteria: cfg.winnerCriteria ?? "open_rate",
              },
              abTestResults: {
                variantASent: r.variantASent ?? undefined,
                variantBSent: r.variantBSent ?? undefined,
                aOpens: r.aOpens ?? undefined,
                bOpens: r.bOpens ?? undefined,
                aClicks: r.aClicks ?? undefined,
                bClicks: r.bClicks ?? undefined,
                aReplies: r.aReplies ?? undefined,
                bReplies: r.bReplies ?? undefined,
                winnerSelected: r.winnerSelected ?? null,
                winnerAt: r.winnerAt ?? null,
                startedAt: r.startedAt ?? null,
                statisticallySignificant: r.statisticallySignificant,
              },
            });
      }
      res.json(results);
    } catch (err: any) {
      serverError(res, err);
    }
  });
}

export function registerCampaignsRoutes(app: Express) {
  const campaignCreateSchema = z.object({
    name: z.string().trim().min(1).max(500),
    description: z.string().max(10000).nullable().optional(),
    targetListId: z.coerce.number().int().positive().nullable().optional(),
    targetVerticals: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
    targetScores: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
    filterCriteria: z.record(z.string(), z.unknown()).nullable().optional(),
    aiPersonalization: z.boolean().optional(),
    dailySendLimit: z.coerce.number().int().min(1).max(10000).optional(),
    readinessThreshold: z.coerce.number().int().min(0).max(100).nullable().optional(),
  }).strict();
  const campaignUpdateSchema = campaignCreateSchema.omit({ name: true }).extend({
    name: z.string().trim().min(1).max(500).optional(),
    // The version the editor opened. When given, a draft that changed since is refused instead of overwritten.
    expectedContentRevision: z.number().int().positive().optional(),
  }).strict();
  const campaignStepCreateSchema = z.object({
    stepOrder: z.coerce.number().int().min(1).max(100),
    stepType: z.string().trim().min(1).max(100),
    delayDays: z.coerce.number().int().min(0).max(3650).optional(),
    subject: z.string().trim().max(500).nullable().optional(),
    bodyTemplate: z.string().max(50000).nullable().optional(),
    aiPrompt: z.string().max(50000).nullable().optional(),
    useAiPersonalization: z.boolean().optional(),
    channel: z.literal("email").optional(),
  }).strict();
  const sequenceCreateSchema = insertFollowUpSequenceSchema.omit({
    status: true,
    totalSteps: true,
    createdBy: true,
  }).strict();
  const sequenceUpdateSchema = sequenceCreateSchema.partial().strict();
  const sequenceStepCreateSchema = editableSequenceStepSchema;
  const sequenceStepUpdateSchema = sequenceStepCreateSchema.partial().strict();
  // === CAMPAIGNS ===
  app.get("/api/campaigns", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaigns = await storage.getCampaigns();
      const visibleCampaigns = campaigns.filter((campaign) => wantsEverything(req) || canMutateOwnedCampaignObject(req, campaign.createdBy));
      // Attach computed send stats from outbound_messages for each campaign
      const totals = await storage.getOutboundStatsByCampaign(visibleCampaigns.map((campaign) => campaign.id));
      res.json(visibleCampaigns.map((campaign) => {
        const stats = totals.get(campaign.id);
        return {
          ...campaign,
          canEdit: canMutateOwnedCampaignObject(req, campaign.createdBy),
          totalSent: stats?.sent ?? 0,
          totalOpened: stats?.opened ?? 0,
          totalReplied: stats?.replied ?? 0,
          totalBounced: stats?.bounced ?? 0,
        };
      }));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/campaigns/:id", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaign = await storage.getCampaign(Number(req.params.id));
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      res.json(campaign);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/campaigns", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const input = campaignCreateSchema.parse(req.body);
      const createdBy = (req as any).user?.email ?? (req as any).user?.id?.toString();
      const campaign = await storage.createCampaign({ ...input, status: "draft", createdBy });
      res.status(201).json(campaign);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.put("/api/campaigns/:id", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const existing = await storage.getCampaign(campaignId);
      if (!existing) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, existing.createdBy)) return denyManagerOwnership(res);
      if (await refuseIfPinned(res, "campaign", campaignId)) return;
      const { expectedContentRevision, ...updates } = campaignUpdateSchema.parse(req.body);
      // Status re-checked under the row lock (not just here) so a concurrent
      // activation can't slip through between this pre-check and the write.
      // Material edit: bump content_revision and clear approved_revision so any
      // prior launch approval is automatically invalidated, atomically with the
      // edit itself.
      const updated = await withLockedCampaign(campaignId, async (tx, campaign) => {
        if (campaign.status !== "draft") {
          throw Object.assign(new Error("Only a draft campaign can be edited."), { httpStatus: 409 });
        }
        if (expectedContentRevision !== undefined && campaign.contentRevision !== expectedContentRevision) {
          throw Object.assign(new Error("Someone else changed this draft after you opened it. Review the latest version, then save again."), { httpStatus: 409 });
        }
        const [updatedCampaign] = await tx.update(campaigns).set({ ...updates, updatedAt: new Date() }).where(eq(campaigns.id, campaignId)).returning();
        await invalidateApprovalTx(tx, campaignId);
        return updatedCampaign;
      });
      if (!updated) return res.status(404).json({ message: "Campaign not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err?.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
      serverError(res, err);
    }
  });

  // PUT /api/campaigns/:id/toggle-status — activate/pause a campaign.
  // Separate from the generic edit route: that route requires draft status
  // and a `.strict()` schema with no `status` field, so a bare {status} body
  // always failed. This is a dedicated, narrowly-scoped status transition:
  // draft/paused -> active, active -> paused. No other fields may change here.
  // Activation fails closed unless the campaign's current content_revision has
  // been approved (POST /api/campaigns/:id/approve, admin-only) — otherwise a
  // manager could flip a campaign live without ever going through admin launch
  // approval, defeating the whole campaign_approvals model.
  app.put("/api/campaigns/:id/toggle-status", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const preCheck = await storage.getCampaign(id);
      if (!preCheck) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, preCheck.createdBy)) return denyManagerOwnership(res);

      // Everything below runs under the same row lock: status is re-read here
      // (not trusted from the pre-check above), and for activation the
      // approved_revision = content_revision check happens against that same
      // locked read, so a concurrent step edit or approval can never be
      // interleaved between the check and the write.
      const outcome = await withLockedCampaign(id, async (tx, campaign) => {
        if (campaign.status === "active") {
          const [updated] = await tx.update(campaigns).set({ status: "paused" }).where(eq(campaigns.id, id)).returning();
          return { updated, auditAction: "campaign_paused" as const, previousStatus: campaign.status };
        }
        if (campaign.status === "paused" || campaign.status === "draft") {
          if (await currentPackageKeyFor("campaign", id, tx)) throw Object.assign(new Error("This campaign is part of the current South Florida package. Release it from Enrichment instead."), { httpStatus: 409 });
          const steps = await tx.select().from(campaignSteps).where(eq(campaignSteps.campaignId, id));
          for (const step of steps) assertCampaignTemplateSupported(step.subject ?? "", step.bodyTemplate ?? "");
          if (campaign.approvedRevision == null || campaign.approvedRevision !== campaign.contentRevision) {
            throw Object.assign(
              new Error("An administrator must approve this campaign as it is now before you can activate it."),
              { httpStatus: 409 }
            );
          }
          const [updated] = await tx.update(campaigns).set({ status: "active" }).where(eq(campaigns.id, id)).returning();
          return { updated, auditAction: "campaign_activated" as const, previousStatus: campaign.status, approvedRevision: campaign.approvedRevision };
        }
        throw Object.assign(new Error(`This campaign is ${campaign.status}, so it cannot be paused or activated.`), { httpStatus: 409 });
      });
      if (!outcome) return res.status(404).json({ message: "Campaign not found" });
      await storage.createAuditLog({
        action: outcome.auditAction, entityType: "campaign", entityId: id,
        details: { name: outcome.updated.name, previousStatus: outcome.previousStatus, approvedRevision: (outcome as any).approvedRevision },
      });
      res.json(outcome.updated);
    } catch (err: any) {
      if (err?.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
      serverError(res, err);
    }
  });

  // === CAMPAIGN APPROVAL ===
  // Immutable launch approval. Admins (or explicitly authorized managers) must
  // call this before a campaign can be queued for sending.  The approval is
  // scoped to the current content_revision; any subsequent edit invalidates it.
  app.post("/api/campaigns/:id/approve", isAuthenticated, requireRole("admin"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const preCheck = await storage.getCampaign(campaignId);
      if (!preCheck) return res.status(404).json({ message: "Campaign not found" });

      const approveSchema = z.object({
        confirm: z.string().min(1),
        notes: z.string().max(1000).optional(),
      }).strict();
      const { confirm, notes } = approveSchema.parse(req.body);
      const REQUIRED_CONFIRM = "APPROVE CAMPAIGN LAUNCH";
      if (confirm !== REQUIRED_CONFIRM) {
        return res.status(400).json({
          message: `Approval requires confirm="${REQUIRED_CONFIRM}"`,
        });
      }

      const approvedBy = (req as any).user?.email ?? (req as any).user?.id?.toString();

      // The content_revision read, the campaign_approvals write, and the
      // approved_revision write all happen under the same row lock as any
      // concurrent step/campaign edit, so an edit racing this approval can
      // never be approved-around: either it commits first (and this approval
      // then targets its bumped revision, which is correct) or it waits for
      // this transaction to finish (and then bumps past whatever we just
      // approved, which is also correct).
      const result = await withLockedCampaign(campaignId, async (tx, campaign) => {
        if (await currentPackageKeyFor("campaign", campaignId, tx)) throw Object.assign(new Error("This campaign is part of the current South Florida package. Review it in the content workspace and release it from Enrichment instead."), { httpStatus: 409 });
        const steps = await tx.select().from(campaignSteps).where(eq(campaignSteps.campaignId, campaignId));
        for (const step of steps) assertCampaignTemplateSupported(step.subject ?? "", step.bodyTemplate ?? "");
        // Paused campaigns must be re-approvable too: a campaign that has
        // gone live and been paused (or a pre-existing campaign that predates
        // this approval system and has approvedRevision = NULL) otherwise has
        // no route back to "active", since editing content requires "draft".
        if (campaign.status !== "draft" && campaign.status !== "paused") {
          throw Object.assign(new Error("Only a draft or paused campaign can be approved."), { httpStatus: 409 });
        }
        // Compute the scope hash from the row read under this same lock, not
        // an earlier unlocked read — otherwise a concurrent edit that commits
        // between the unlocked read and this transaction's approval write
        // would record an approval fingerprinted against stale content.
        const scopeSource = JSON.stringify({
          targetVerticals: campaign.targetVerticals,
          filterCriteria: campaign.filterCriteria,
          dailySendLimit: campaign.dailySendLimit,
          readinessThreshold: campaign.readinessThreshold,
          name: campaign.name,
        });
        const crypto = await import("crypto");
        const scopeHash = crypto.createHash("sha256").update(scopeSource).digest("hex").slice(0, 16);
        const contentRevision = campaign.contentRevision;

        await tx.insert(campaignApprovals).values({
          campaignId, revision: contentRevision, approvedBy, scopeHash, confirmToken: confirm, notes: notes ?? null,
        }).onConflictDoUpdate({
          target: [campaignApprovals.campaignId, campaignApprovals.revision],
          set: { approvedBy, scopeHash, confirmToken: confirm, notes: notes ?? null, approvedAt: new Date() },
        });
        await tx.update(campaigns).set({ approvedRevision: contentRevision }).where(eq(campaigns.id, campaignId));

        return { contentRevision, scopeHash };
      });
      if (!result) return res.status(404).json({ message: "Campaign not found" });

      res.json({
        message: "Campaign approved for launch",
        campaignId,
        revision: result.contentRevision,
        approvedBy,
        scopeHash: result.scopeHash,
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err?.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
      serverError(res, err);
    }
  });

  // GET approval status for a campaign.
  app.get("/api/campaigns/:id/approval", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);

      const revRow = await pool.query(
        `SELECT COALESCE(content_revision, 1) AS content_revision,
                approved_revision
         FROM campaigns WHERE id = $1`,
        [campaignId]
      );
      const { content_revision: contentRevision, approved_revision: approvedRevision } = revRow.rows[0] ?? {};

      const approved = approvedRevision != null && approvedRevision === contentRevision;
      let latestApproval = null;
      if (approved) {
        const apRow = await pool.query(
          `SELECT approved_by, approved_at, scope_hash, notes
           FROM campaign_approvals
           WHERE campaign_id = $1 AND revision = $2`,
          [campaignId, approvedRevision]
        );
        latestApproval = apRow.rows[0] ?? null;
      }

      res.json({
        approved,
        contentRevision,
        approvedRevision: approvedRevision ?? null,
        latestApproval,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/campaigns/:id/analytics", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      const analytics = await getCampaignAnalytics(campaignId);
      res.json(analytics);
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === CAMPAIGN STEPS ===
  app.get("/api/campaigns/:id/steps", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      const steps = await storage.getCampaignSteps(campaignId);
      res.json(steps);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/campaigns/:id/steps", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaignPreCheck = await storage.getCampaign(campaignId);
      if (!campaignPreCheck) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, campaignPreCheck.createdBy)) return denyManagerOwnership(res);
      if (await refuseIfPinned(res, "campaign", campaignId)) return;
      const input = campaignStepCreateSchema.parse(req.body);

      // Step insert + approval invalidation happen under the same row lock as
      // activation/approval, and re-check status inside the lock (not just at
      // the top of the handler) so a concurrent activation can't slip through
      // between our pre-check and this write.
      const step = await withLockedCampaign(campaignId, async (tx, campaign) => {
        if (campaign.status !== "draft") {
          throw Object.assign(new Error("Only a draft campaign can be edited."), { httpStatus: 409 });
        }
        const [created] = await tx.insert(campaignSteps).values({ ...input, campaignId }).returning();
        await invalidateApprovalTx(tx, campaignId);
        return created;
      });
      if (!step) return res.status(404).json({ message: "Campaign not found" });
      res.status(201).json(step);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err?.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
      serverError(res, err);
    }
  });

  const updateCampaignStepSchema = campaignStepCreateSchema.partial().omit({ stepOrder: true, stepType: true }).strict();

  app.put("/api/campaign-steps/:id", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const existing = await storage.getCampaignStep(Number(req.params.id));
      if (!existing) return res.status(404).json({ message: "Step not found" });
      if (!existing.campaignId) return res.status(404).json({ message: "Campaign not found" });
      const campaignPreCheck = await storage.getCampaign(existing.campaignId);
      if (!campaignPreCheck) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, campaignPreCheck.createdBy)) return denyManagerOwnership(res);
      if (await refuseIfPinned(res, "campaign", existing.campaignId)) return;
      const parsed = updateCampaignStepSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
      if (Object.keys(parsed.data).length === 0) return res.status(400).json({ message: "No fields to update" });

      const stepId = Number(req.params.id);
      const campaignId = existing.campaignId;
      const updated = await withLockedCampaign(campaignId, async (tx, campaign) => {
        if (campaign.status !== "draft") {
          throw Object.assign(new Error("Only a draft campaign can be edited."), { httpStatus: 409 });
        }
        const [updatedStep] = await tx.update(campaignSteps).set(parsed.data).where(eq(campaignSteps.id, stepId)).returning();
        await invalidateApprovalTx(tx, campaignId);
        return updatedStep;
      });
      if (!updated) return res.status(404).json({ message: "Campaign or step not found" });
      res.json(updated);
    } catch (err: any) {
      if (err?.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
      serverError(res, err);
    }
  });

  app.delete("/api/campaign-steps/:id", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const existing = await storage.getCampaignStep(Number(req.params.id));
      if (!existing) return res.status(404).json({ message: "Step not found" });
      if (!existing.campaignId) return res.status(404).json({ message: "Campaign not found" });
      const campaignPreCheck = await storage.getCampaign(existing.campaignId);
      if (!campaignPreCheck) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, campaignPreCheck.createdBy)) return denyManagerOwnership(res);

      if (await refuseIfPinned(res, "campaign", existing.campaignId)) return;
      const stepId = existing.id;
      const campaignId = existing.campaignId;
      const result = await withLockedCampaign(campaignId, async (tx, campaign) => {
        if (campaign.status !== "draft") {
          throw Object.assign(new Error("Only a draft campaign can be edited."), { httpStatus: 409 });
        }
        await retainEditableCampaignStep(tx,bindDraftStepActor(req.user),campaignId,stepId);
        await invalidateApprovalTx(tx, campaignId);
        return true;
      });
      if (!result) return res.status(404).json({ message: "Campaign not found" });
      res.json({ message: "Step moved to Trash; restore is available in draft Trash." });
    } catch (err: any) {
      if (err?.httpStatus || err?.status===409 || err?.status===404) return res.status(err.httpStatus??err.status).json({ message: err.message });
      serverError(res, err);
    }
  });


  // === OUTBOUND MESSAGES ===
  app.get("/api/outbound-messages", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = req.query.campaignId ? Number(req.query.campaignId) : undefined;
      if (!campaignId && (req.user as any)?.role !== "admin") return denyManagerOwnership(res);
      if (campaignId) {
        const campaign = await storage.getCampaign(campaignId);
        if (!campaign) return res.status(404).json({ message: "Campaign not found" });
        if (!canMutateOwnedCampaignObject(req, campaign.createdBy)) return denyManagerOwnership(res);
      }
      const messages = await storage.getOutboundMessages(campaignId);
      res.json(messages);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/outbound-messages/stuck-sending
  // Returns messages that have been in `sending` status for more than 60 seconds.
  // Used by the campaign dashboard to warn operators before the 5-minute
  // stale-cleanup fires and marks them `failed`.
  app.get("/api/outbound-messages/stuck-sending", isAuthenticated, requireRole("admin"), async (_req, res) => {
    try {
      const messages = await storage.getStuckSendingMessages();
      res.json({ count: messages.length, messages });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/campaigns/:id/queue", isAuthenticated, requireRole("admin", "manager"), async (_req, res) => {
    return res.status(403).json({ message: "Messages cannot be queued from here. People are released from Enrichment." });
  });
  // POST — create and fully materialize a durable audience preview. The route
  // does not report "accepted" before membership ownership exists.
  app.post("/api/campaigns/:id/audience-preview", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, campaign.createdBy)) return denyManagerOwnership(res);
      const requestedBy = (req as any).user?.email ?? (req as any).user?.id?.toString();
      const previewId = await startCampaignPreviewAsync(campaignId, requestedBy);
      res.status(202).json({ status: "done", previewId, pollingUrl: `/api/campaigns/${campaignId}/audience-preview` });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET — poll for preview status and result.
  // Returns { status, previewId?, result?, error? }.
  // status: "idle" | "running" | "done" | "error" | "interrupted"
  // Queue is only unlocked server-side when status === "done" and previewId is valid.
  app.get("/api/campaigns/:id/audience-preview", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const campaignId = Number(req.params.id);
      const campaign = await storage.getCampaign(campaignId);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (!canMutateOwnedCampaignObject(req, campaign.createdBy)) return denyManagerOwnership(res);
      const state = await getCampaignPreviewState(campaignId);
      res.json(state);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === OUTBOUND WEBHOOK (for GHL tracking) ===
  app.post("/api/outbound/webhook", async (req, res) => {
    try {
      // --- Signature verification (HMAC-SHA256) ---
      // Always verify using the shared GHL HMAC helper.  It checks GHL_WEBHOOK_SECRET
      // and uses isLocalhostEnv() (not NODE_ENV) to decide whether to allow unsigned
      // requests.  When the secret is configured, an absent or wrong signature
      // always fails regardless of environment.
      const rawBody = req.rawBody instanceof Buffer ? req.rawBody.toString("utf8") : JSON.stringify(req.body);
      const sig = (req.headers["x-wh-signature"] || req.headers["x-hub-signature-256"] || "") as string;

      if (!validateGhlWebhookSignature(rawBody, sig)) {
        console.error("[Outbound Webhook] Signature verification failed (missing or invalid)");
        return res.status(401).json({ message: "Invalid or missing webhook signature" });
      }
      // --- End signature verification ---

      const { messageId, event } = req.body;
      if (!messageId || !event) return res.status(400).json({ message: "Missing messageId or event" });

      const msg = await storage.getOutboundMessage(Number(messageId));
      if (!msg) return res.status(404).json({ message: "Message not found" });

      const updates: Record<string, any> = {};
      if (event === "opened") { updates.status = "opened"; updates.openedAt = new Date(); }
      if (event === "replied") { updates.status = "replied"; updates.repliedAt = new Date(); }

      if (event === "bounced") {
        updates.status = "bounced";
        updates.bouncedAt = new Date();
        // Hard bounce: canonically mark the email channel as unreachable so
        // all future contactability checks (campaigns, sequences, manual) block.
        // Uses stable event keys for replay-safety.
        if (msg.contactId) {
          await recordReachabilityObservation({
            subject: { type: "contact", id: msg.contactId },
            channel: "email",
            state: "bounced",
            eventNamespace: "campaign_webhook",
            eventKey: `outbound_msg:${msg.id}:bounced:contact`,
            source: "campaign_bounce",
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
        if (msg.prospectId) {
          await recordReachabilityObservation({
            subject: { type: "prospect", id: msg.prospectId },
            channel: "email",
            state: "bounced",
            eventNamespace: "campaign_webhook",
            eventKey: `outbound_msg:${msg.id}:bounced:prospect`,
            source: "campaign_bounce",
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
      }

      if (event === "complained") {
        // Spam complaint: suppress globally — treat the same as an unsubscribe
        // and mark the channel as unreachable via both consent opt-out and
        // reachability observation.
        updates.status = "complained";
        if (msg.contactId) {
          await applyConsentCommand({
            subject: { type: "contact", id: msg.contactId },
            kind: "opt_out",
            channel: "email",
            purpose: "outreach",
            eventNamespace: "campaign_webhook",
            eventKey: `outbound_msg:${msg.id}:complaint:contact:optout`,
            source: "campaign_complaint",
            evidence: { messageId: msg.id, campaignId: msg.campaignId },
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
          await recordReachabilityObservation({
            subject: { type: "contact", id: msg.contactId },
            channel: "email",
            state: "invalid",
            eventNamespace: "campaign_webhook",
            eventKey: `outbound_msg:${msg.id}:complaint:contact:reach`,
            source: "campaign_complaint",
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
        if (msg.prospectId) {
          await applyConsentCommand({
            subject: { type: "prospect", id: msg.prospectId },
            kind: "global_dnc",
            purpose: "outreach",
            eventNamespace: "campaign_webhook",
            eventKey: `outbound_msg:${msg.id}:complaint:prospect:optout`,
            source: "campaign_complaint",
            evidence: { messageId: msg.id, campaignId: msg.campaignId },
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
      }

      if (event === "unsubscribed") {
        updates.status = "unsubscribed";
        if (msg.prospectId) {
          await applyConsentCommand({
            subject: { type: "prospect", id: msg.prospectId },
            kind: "global_dnc",
            purpose: "outreach",
            eventNamespace: "campaign_webhook",
            eventKey: `${msg.id}:prospect:${msg.prospectId}:unsubscribe`,
            source: "campaign_unsubscribe",
            evidence: { messageId: msg.id, campaignId: msg.campaignId },
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
        // CAN-SPAM: contact-mode campaigns target the contacts table directly.
        // Apply the same suppression to the linked contacts record so the
        // contactability gate blocks future automated email to this address.
        // Raw SQL: bypass Drizzle set() cast which can silently drop boolean/enum cols.
        if (msg.contactId) {
          const contactId = msg.contactId;
          await applyConsentCommand({
            subject: { type: "contact", id: contactId },
            kind: "opt_out",
            channel: "email",
            purpose: "outreach",
            eventNamespace: "campaign_webhook",
            eventKey: `${msg.id}:contact:${contactId}:unsubscribe`,
            source: "campaign_unsubscribe",
            evidence: { messageId: msg.id, campaignId: msg.campaignId },
            details: { messageId: msg.id, campaignId: msg.campaignId },
          });
        }
      }

      if (Object.keys(updates).length > 0) {
        await storage.updateOutboundMessage(msg.id, updates);
      }

      res.json({ message: "Webhook processed" });
    } catch (err: any) {
      serverError(res, err);
    }
  });


  // === FOLLOW-UP SEQUENCES (DRIP CAMPAIGNS) ===
  app.get("/api/sequences", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const allSequences = await storage.getFollowUpSequences();
      const sequences = allSequences.filter(sequence => wantsEverything(req) || canMutateOwnedCampaignObject(req, sequence.createdBy));
      // #1443 — Augment each sequence with avgDelayDays computed from its steps
      if (sequences.length === 0) return res.json(sequences);
      const seqIds = sequences.map((s: any) => s.id);
      const placeholders = seqIds.map((_: any, i: number) => `$${i + 1}`).join(",");
      const avgResult = await pool.query(
        `SELECT sequence_id, ROUND(AVG(delay_days)::numeric, 1) AS avg_delay_days, array_agg(DISTINCT action_type) AS step_kinds
         FROM sequence_steps
         WHERE sequence_id IN (${placeholders})
         GROUP BY sequence_id`,
        seqIds,
      ).catch(() => ({ rows: [] as any[] }));
      const avgMap = new Map<number, number>();
      const kindMap = new Map<number, string[]>();
      for (const row of avgResult.rows) {
        avgMap.set(Number(row.sequence_id), Number(row.avg_delay_days));
        kindMap.set(Number(row.sequence_id), row.step_kinds ?? []);
      }
      const facts=await readSequenceFacts(pool,seqIds);
      const enriched = sequences.map((s: any) => ({
        ...s,
        canEdit: canMutateOwnedCampaignObject(req, s.createdBy),
        totalSent: facts.get(s.id)?.acceptedAttempts ?? 0,
        runtimeFacts:facts.get(s.id),
        avgDelayDays: avgMap.get(s.id) ?? null,
        stepKinds: kindMap.get(s.id) ?? [],
      }));
      res.json(enriched);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Which sequences say this in a step. It gives ids only, so the wording itself is still read one sequence at a time.
  app.get("/api/sequences/step-matches", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const words = String(req.query.q ?? "").trim().slice(0, 100).split(/\s+/).filter(Boolean);
      if (!words.length) return res.json([]);
      const readable = (await storage.getFollowUpSequences()).filter(sequence => wantsEverything(req) || canMutateOwnedCampaignObject(req, sequence.createdBy)).map(sequence => sequence.id);
      const found = await pool.query(
        `SELECT DISTINCT sequence_id FROM sequence_steps
         WHERE sequence_id = ANY($1::int[])
           AND NOT EXISTS (SELECT 1 FROM unnest($2::text[]) word
             WHERE strpos(lower(coalesce(subject,'') || ' ' || regexp_replace(coalesce(body,''), '<[^>]*>', ' ', 'g')), lower(word)) = 0)`,
        [readable, words]);
      res.json(found.rows.map((row: { sequence_id: number }) => Number(row.sequence_id)));
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/sequences/vertical-coverage", isAuthenticated, requireRole("admin"), async (_req, res) => {
    try {
      const client = await pool.connect();
      try {
        const result = await client.query(`
          SELECT
            s.id,
            s.name,
            s.status,
            s.version,
            s.retired_at,
            COALESCE((SELECT COUNT(*) FROM sequence_steps ss WHERE ss.sequence_id = s.id), 0)::int AS total_steps,
            COUNT(e.id)::int AS enrolled,
            COUNT(CASE WHEN e.current_step >= 1 THEN 1 END)::int AS step1_complete,
            COUNT(CASE WHEN e.current_step >= 3 THEN 1 END)::int AS step3_complete,
            COUNT(CASE WHEN e.status = 'completed' THEN 1 END)::int AS completed,
            COUNT(*) FILTER (
              WHERE e.status = 'completed'
                AND e.metadata->'terminal'->>'category' = 'no_response'
            )::int AS no_response_completed,
            MAX(e.created_at) AS last_enrolled_at
          FROM follow_up_sequences s
          LEFT JOIN sequence_enrollments e ON e.sequence_id = s.id
          GROUP BY s.id, s.name, s.status
          ORDER BY s.name
        `);

        const now = new Date();
        const rows = result.rows.map((row: any) => {
          const name: string = row.name || "";
          const dashIdx = name.indexOf(" \u2014 ");
          const vertical = dashIdx !== -1 ? name.substring(0, dashIdx).trim() : name;
          const sequenceType = dashIdx !== -1 ? name.substring(dashIdx + 3).trim() : "";
          const enrolled = row.enrolled ?? 0;
          const completed = row.completed ?? 0;
          const noResponseCompleted = row.no_response_completed ?? 0;
          const convertedCompleted = Math.max(0, completed - noResponseCompleted);
          const conversionRate = enrolled > 0 ? Math.round((convertedCompleted / enrolled) * 1000) / 10 : 0;
          const lastEnrolledAt: string | null = row.last_enrolled_at ? row.last_enrolled_at.toISOString() : null;
          const daysSinceEnrollment = lastEnrolledAt
            ? Math.floor((now.getTime() - new Date(lastEnrolledAt).getTime()) / 86400000)
            : null;
          return {
            id: row.id,
            sequenceName: name,
            vertical,
            sequenceType,
            sequenceStatus: row.status,
            version:row.version,
            retiredAt:row.retired_at,
            totalSteps: row.total_steps ?? 0,
            enrolled,
            step1Complete: row.step1_complete ?? 0,
            step3Complete: row.step3_complete ?? 0,
            completed,
            noResponseCompleted,
            convertedCompleted,
            conversionRate,
            lastEnrolledAt,
            daysSinceEnrollment,
          };
        });

        res.json(rows);
      } finally {
        client.release();
      }
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === SEQUENCE GROUPING / FILTERING / GHL WIRING STATUS (read-only) ===
  app.get("/api/sequences/grouping-meta", isDashboardUser, requireRole("admin", "manager"), async (_req, res) => {
    try {
      const { classifySequenceBucket, getSequenceWiringMap } = await import("../services/sequence-grouping");
      const sequences = await storage.getFollowUpSequences();
      const wiringMap = await getSequenceWiringMap(sequences.map(s => ({ name: s.name, triggerType: s.triggerType })));
      const routes = await pool.query("SELECT s.id AS sequence_id,coalesce(bool_or(step.action_type='ghl_workflow'),false) AS uses_ghl FROM follow_up_sequences s LEFT JOIN sequence_steps step ON step.sequence_id=s.id GROUP BY s.id");
      const crmOnly = new Set(routes.rows.filter(row=>row.uses_ghl===false).map(row=>Number(row.sequence_id)));
      const meta = sequences.map(s => ({
        id: s.id,
        name: s.name,
        bucket: classifySequenceBucket(s),
        wiring: crmOnly.has(s.id) && wiringMap[s.name]?.status==="missing" ? {status:"not_applicable",workflowId:null,source:"none"} : wiringMap[s.name] || { status: "missing" as const, workflowId: null, source: "none" as const },
      }));
      res.json(meta);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // PUT /api/sequences/:id/toggle-status — activate/pause a sequence.
  // Separate from the generic edit route: that route only allows edits while
  // paused/draft, so it can never itself flip a sequence to active, and it
  // 409s outright on an active sequence. This is a dedicated, narrowly-scoped
  // status transition: draft/paused -> active, active -> paused. No other
  // fields may change here.
  app.put("/api/sequences/:id/toggle-status", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const fields=sequenceCommandFields.parse(req.body);
      res.json(await commandSequence(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),
        strictRecordId.parse(req.params.id),"toggle",fields));
    } catch (err: any) {
      if(err instanceof z.ZodError) return res.status(400).json({message:err.issues[0].message});
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });

  // Register literal sequence readers before the parameterized detail reader.
  registerAbTestResultsReader(app);
  app.get("/api/sequences/:id", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const seq = await storage.getFollowUpSequence(Number(req.params.id));
      if (!seq) return res.status(404).json({ message: "Not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      res.json(seq);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // Loads the ten education emails for review. Paused, nobody enrolled, and only ever one copy.
  app.post("/api/sequences/education-drafts", isDashboardUser, requireRole("admin"), async (req: any, res) => {
    try {
      const { loadEducationDrafts } = await import("../services/education-sequence");
      const result = await loadEducationDrafts(req.user);
      res.status(result.created ? 201 : 200).json(result);
    } catch (err: any) { serverError(res, err); }
  });

  app.post("/api/sequences", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const {commandId,expectedActorId,expectedAccountVersion,...rest}=req.body ?? {};
      const fields = sequenceCreateCommandFields.parse({commandId,expectedActorId,expectedAccountVersion});
      const input = sequenceCreateSchema.parse(rest);
      const created = await createSequenceCommand(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),fields,input);
      res.status(created.replayed ? 200 : 201).json(created);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      if (err instanceof WorkCommandError) return res.status(err.status).json({ message: err.message });
      serverError(res, err);
    }
  });

  app.put("/api/sequences/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const {commandId,expectedVersion,expectedActorId,expectedAccountVersion,steps,...updates}=req.body;
      if (await refuseIfPinned(res, "sequence", Number(req.params.id))) return;
      const fields=sequenceCommandFields.parse({commandId,expectedVersion,expectedActorId,expectedAccountVersion});
      const input = sequenceUpdateSchema.parse(updates);
      res.json(await commandSequence(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),
        strictRecordId.parse(req.params.id),"edit",fields,input,steps===undefined?undefined:sequenceEditorSteps.parse(steps)));
    } catch (err: any) {
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.delete("/api/sequences/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const fields=sequenceCommandFields.parse(req.body);
      res.json({success:true,...await commandSequence(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),
        strictRecordId.parse(req.params.id),"retire",fields)});
    } catch (err: any) {
      if(err instanceof z.ZodError) return res.status(400).json({message:err.issues[0].message});
      if(err instanceof WorkCommandError) return res.status(err.status).json({message:err.message});
      serverError(res, err);
    }
  });
  app.post("/api/sequences/:id/restore",isDashboardUser,requireRole("admin","manager"),async(req,res)=>{
    try {
      const fields=sequenceCommandFields.parse(req.body);
      res.json(await commandSequence(bindWorkActor(req.user,fields.expectedActorId,fields.expectedAccountVersion),
        strictRecordId.parse(req.params.id),"restore",fields));
    } catch(error:any) {
      if(error instanceof z.ZodError) return res.status(400).json({message:error.issues[0].message});
      if(error instanceof WorkCommandError) return res.status(error.status).json({message:error.message});
      serverError(res,error);
    }
  });


  // ============================================================
  // Phase 2 — Readiness backfill + stats admin endpoints
  // All three are admin/manager gated.
  // ============================================================

  // POST /api/admin/readiness-backfill/start
  // Starts (or restarts) a readiness score backfill run.
  // Optional body: { force: boolean } — interrupts stale/active runs.
  app.post("/api/admin/readiness-backfill/start", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { startReadinessBackfill } = await import("../services/contact-readiness-backfill");
      const force = req.body?.force === true;
      const result = await startReadinessBackfill(force);
      res.status(202).json(result);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/admin/readiness-backfill/status
  // Returns the most recent backfill run status (any terminal state).
  app.get("/api/admin/readiness-backfill/status", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { getReadinessBackfillStatus } = await import("../services/contact-readiness-backfill");
      const status = await getReadinessBackfillStatus();
      res.json(status);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // GET /api/contacts/readiness-stats
  // Aggregated readiness score distribution — computed in Postgres via CASE on
  // the integer column, never loads JSONB blobs into Node.
  // Returns: grade distribution, 10-bucket histogram, top-10 missing reason codes
  // (derived from readiness_breakdown JSONB), and the latest backfill run status.
  app.get("/api/contacts/readiness-stats", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { sql } = await import("drizzle-orm");
      const { db } = await import("../db");
      const { READINESS_MODEL_VERSION, READINESS_GRADE_THRESHOLDS } = await import("../services/contact-readiness");
      const { storage } = await import("../storage");

      // All three queries run in parallel — none depends on another.
      const startedAtMs = Date.now();
      const settled = await Promise.allSettled([
        // 1. Summary + grade breakdown
        db.execute(sql`
          SELECT
            COUNT(*)                                                                            AS total,
            COUNT(*) FILTER (WHERE data_readiness_score IS NULL)                                AS null_score,
            COUNT(*) FILTER (WHERE readiness_model_version < ${READINESS_MODEL_VERSION}
                              OR readiness_model_version IS NULL)                               AS stale_model,
            COUNT(*) FILTER (WHERE data_readiness_score IS NOT NULL
                              AND readiness_updated_at < last_meaningful_contact_mutation_at)   AS mutation_stale,
            COUNT(*) FILTER (WHERE data_readiness_score >= ${READINESS_GRADE_THRESHOLDS.A})     AS grade_a,
            COUNT(*) FILTER (WHERE data_readiness_score >= ${READINESS_GRADE_THRESHOLDS.B}
                              AND  data_readiness_score <  ${READINESS_GRADE_THRESHOLDS.A})     AS grade_b,
            COUNT(*) FILTER (WHERE data_readiness_score >= ${READINESS_GRADE_THRESHOLDS.C}
                              AND  data_readiness_score <  ${READINESS_GRADE_THRESHOLDS.B})     AS grade_c,
            COUNT(*) FILTER (WHERE data_readiness_score >= ${READINESS_GRADE_THRESHOLDS.D}
                              AND  data_readiness_score <  ${READINESS_GRADE_THRESHOLDS.C})     AS grade_d,
            COUNT(*) FILTER (WHERE data_readiness_score < ${READINESS_GRADE_THRESHOLDS.D}
                              AND  data_readiness_score IS NOT NULL)                            AS grade_f,
            ROUND(AVG(data_readiness_score), 1)                                                 AS avg_score,
            MIN(data_readiness_score)                                                           AS min_score,
            MAX(data_readiness_score)                                                           AS max_score
          FROM contacts
          WHERE archived_at IS NULL
        `),

        // 2. 10-bucket score histogram (0-9, 10-19, …, 90-100)
        db.execute(sql`
          SELECT
            CASE
              WHEN data_readiness_score >= 100 THEN 90
              ELSE (data_readiness_score / 10) * 10
            END AS bucket_start,
            COUNT(*) AS cnt
          FROM contacts
          WHERE archived_at IS NULL AND data_readiness_score IS NOT NULL
          GROUP BY bucket_start
          ORDER BY bucket_start
        `),

        // 3. Top-10 missing reason codes — aggregated from the missingReasons array
        //    stored at readiness_breakdown->'missingReasons'.  The array contains
        //    canonical REASON_CODE strings (e.g. "missing_email", "missing_city").
        db.execute(sql`
          SELECT reason, COUNT(*) AS cnt
          FROM contacts,
               jsonb_array_elements_text(readiness_breakdown->'missingReasons') AS reason
          WHERE archived_at IS NULL
            AND readiness_breakdown IS NOT NULL
            AND jsonb_typeof(readiness_breakdown->'missingReasons') = 'array'
          GROUP BY reason
          ORDER BY cnt DESC
          LIMIT 10
        `),

        // 4. Latest backfill run (any status) for run-status reporting
        storage.getLatestReadinessRun(),
      ]);
      // One failed reader must not hide independent siblings, and a failure is
      // never rendered as zero. Exact errors (with SQLSTATE) go to the server log.
      const names = ["summary", "histogram", "missingReasons", "backfillRun"] as const;
      const unavailable: Record<string, { code: string | null; message: string }> = {};
      settled.forEach((outcome, index) => {
        if (outcome.status === "rejected") {
          const reason: any = outcome.reason;
          const code = reason?.code ?? reason?.cause?.code ?? null;
          console.error(`[readiness-stats] ${names[index]} reader failed after ${Date.now() - startedAtMs}ms sqlstate=${code ?? "n/a"}: ${reason?.cause?.message ?? reason?.message}`);
          unavailable[names[index]] = { code, message: `${names[index]} could not be read` };
        }
      });
      const value = (i: number) => (settled[i].status === "fulfilled" ? (settled[i] as PromiseFulfilledResult<any>).value : null);
      const summaryResult = value(0);
      const histogramResult = value(1);
      const reasonResult = value(2);
      const latestRun = value(3);

      // Normalise drizzle execute result — may be array or {rows:[…]}
      const toRows = (r: unknown) => Array.isArray(r) ? r : (r as any)?.rows ?? [];
      const [summary] = summaryResult ? toRows(summaryResult) : [null];
      const histRows: Array<{ bucket_start: number; cnt: number }> = (histogramResult ? toRows(histogramResult) : [])
        .map((r: any) => ({ bucket_start: Number(r.bucket_start), cnt: Number(r.cnt) }));
      const reasonRows: Array<{ reason: string; cnt: number }> = (reasonResult ? toRows(reasonResult) : [])
        .map((r: any) => ({ reason: String(r.reason), cnt: Number(r.cnt) }));

      // Build full 10-bucket histogram (0–90 step 10) filling missing buckets with 0
      const histogramMap: Record<number, number> = {};
      for (const r of histRows) histogramMap[r.bucket_start] = r.cnt;
      const histogram = Array.from({ length: 10 }, (_, i) => ({
        bucketStart: i * 10,
        bucketEnd: i === 9 ? 100 : i * 10 + 9,
        count: histogramMap[i * 10] ?? 0,
      }));

      if (unavailable.summary && unavailable.histogram && unavailable.missingReasons) {
        return res.status(503).json({ message: "Readiness statistics are unavailable; nothing was counted.", unavailable });
      }
      const n = (v: unknown) => (summary ? Number(v) : null);
      res.json({
        total: n(summary?.total),
        nullScore: n(summary?.null_score),
        staleModel: n(summary?.stale_model),
        mutationStale: n(summary?.mutation_stale),
        grades: summary ? {
          A: Number(summary.grade_a),
          B: Number(summary.grade_b),
          C: Number(summary.grade_c),
          D: Number(summary.grade_d),
          F: Number(summary.grade_f),
        } : null,
        avgScore: summary && summary.avg_score !== null ? Number(summary.avg_score) : null,
        minScore: summary && summary.min_score !== null ? Number(summary.min_score) : null,
        maxScore: summary && summary.max_score !== null ? Number(summary.max_score) : null,
        histogram: unavailable.histogram ? null : histogram,
        topMissingReasons: unavailable.missingReasons ? null : reasonRows,
        unavailable,
        asOf: new Date().toISOString(),
        modelVersion: READINESS_MODEL_VERSION,
        backfillRun: latestRun
          ? {
              runId: latestRun.runId,
              status: latestRun.status,
              processed: latestRun.processed,
              updated: latestRun.updated,
              errors: latestRun.errors,
              startedAt: latestRun.startedAt,
              completedAt: latestRun.completedAt,
              lastHeartbeatAt: latestRun.lastHeartbeatAt,
              lastProcessedContactId: latestRun.lastProcessedContactId,
            }
          : null,
      });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === SEQUENCE STEPS ===
  app.get("/api/sequences/:sequenceId/steps", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = Number(req.params.sequenceId);
      const sequence = await storage.getFollowUpSequence(sequenceId);
      if (!sequence) return res.status(404).json({ message: "Sequence not found" });
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      const steps = await storage.getSequenceSteps(sequenceId);
      // #902 — Annotate each step with how many outbound sends it has produced
      const sentCountsResult = await pool.query(
        `SELECT sequence_step_id, COUNT(*) AS sent_count
         FROM communication_events
         WHERE sequence_id = $1
           AND direction = 'outbound'
           AND status IN ('sent', 'delivered')
           AND sequence_step_id IS NOT NULL
         GROUP BY sequence_step_id`,
        [sequenceId]
      ).catch(() => ({ rows: [] as any[] }));
      const sentByStepId = new Map<number, number>();
      for (const row of sentCountsResult.rows) {
        sentByStepId.set(Number(row.sequence_step_id), Number(row.sent_count));
      }
      const stepsWithCounts = steps.map((s: any) => ({
        ...s,
        sentCount: sentByStepId.get(s.id) ?? 0,
      }));
      res.json(stepsWithCounts);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/sequences/:sequenceId/steps", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = Number(req.params.sequenceId);
      const seq = await storage.getFollowUpSequence(sequenceId);
      if (!seq) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, seq.createdBy)) return denyManagerOwnership(res);
      if (seq.status !== "paused" && seq.status !== "draft") {
        return res.status(409).json({ message: "Pause this sequence before you edit it." });
      }
      if (await refuseIfPinned(res, "sequence", sequenceId)) return;
      const input = sequenceStepCreateSchema.parse(req.body);
      const step = await storage.createSequenceStep({ ...input, sequenceId });
      const steps = await storage.getSequenceSteps(seq.id);
      await storage.updateFollowUpSequence(seq.id, { totalSteps: steps.length });
      res.status(201).json(step);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.put("/api/sequence-steps/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(sequenceSteps).where(eq(sequenceSteps.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Not found" });
      const seq = existing.sequenceId ? await storage.getFollowUpSequence(existing.sequenceId) : null;
      if (!seq) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, seq.createdBy)) return denyManagerOwnership(res);
      if (seq.status !== "paused" && seq.status !== "draft") {
        return res.status(409).json({ message: "Pause this sequence before you edit it." });
      }
      if (await refuseIfPinned(res, "sequence", seq.id)) return;
      const input = sequenceStepUpdateSchema.parse(req.body);
      const updated = await storage.updateSequenceStep(id, input);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.delete("/api/sequence-steps/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(sequenceSteps).where(eq(sequenceSteps.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Not found" });
      const seq = existing.sequenceId ? await storage.getFollowUpSequence(existing.sequenceId) : null;
      if (!seq) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, seq.createdBy)) return denyManagerOwnership(res);
      if (seq.status !== "paused" && seq.status !== "draft") {
        return res.status(409).json({ message: "Pause this sequence before you edit it." });
      }
      res.status(409).json({message:"Step deletion unavailable until retained-history dependencies are certified. Edit this step or retire its sequence; no history or fields were changed.",
        code:"retention_contract_unverified"});
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === SEQUENCE TIER BREAKDOWN ===
  app.get("/api/sequences/:id/enrollments/by-tier", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id) || id <= 0) {
        return res.status(400).json({ message: "Invalid sequence id" });
      }
      const [seq] = await db.select().from(followUpSequences).where(eq(followUpSequences.id, id)).limit(1);
      if (!seq) {
        return res.status(404).json({ message: "Sequence not found" });
      }
      if (!canReadCampaignObject(req)) return denyManagerOwnership(res);
      const rows = await db
        .select({
          consentTier: contacts.consentTier,
          count: count(),
        })
        .from(sequenceEnrollments)
        .innerJoin(contacts, eq(sequenceEnrollments.contactId, contacts.id))
        .where(
          and(
            eq(sequenceEnrollments.sequenceId, id),
            eq(sequenceEnrollments.status, "active")
          )
        )
        .groupBy(contacts.consentTier);

      const normalized = rows
        .map((r) => ({
          consentTier: r.consentTier === null ? "unknown" : r.consentTier,
          count: Number(r.count),
        }))
        .sort((a, b) => b.count - a.count);

      return res.json(normalized);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === SEQUENCE ENROLLMENTS ===
  app.get("/api/sequence-enrollments/owned", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequences = await storage.getFollowUpSequences();
      const owned = sequences.filter(sequence => (req.user as any)?.role === "admin"
        || wantsEverything(req) || canMutateOwnedCampaignObject(req, sequence.createdBy));
      const enrollments = (await Promise.all(owned.map(sequence => storage.getSequenceEnrollments(sequence.id)))).flat();
      res.json(enrollments);
    } catch (err: any) { serverError(res, err); }
  });

  app.get("/api/sequence-enrollments", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = req.query.sequenceId ? Number(req.query.sequenceId) : undefined;
      if ((req.user as any)?.role === "manager") {
        if (!sequenceId) return denyManagerOwnership(res);
        const sequence = await storage.getFollowUpSequence(sequenceId);
        if (!sequence) return res.status(404).json({ message: "Sequence not found" });
        if (!canMutateOwnedCampaignObject(req, sequence.createdBy)) return denyManagerOwnership(res);
      }
      const enrollments = await storage.getSequenceEnrollments(sequenceId);
      res.json(enrollments);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/sequence-enrollments", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    if (HUMAN_SEQUENCE_DISPATCH_DISABLED) return res.status(403).json({ message: "Human sequence enrollment creation is disabled" });
    try {
      // Strict request schema — clients may only supply identity fields.
      // status, currentStep, nextActionAt, and metadata are server-derived.
      const enrollRequestSchema = z.object({
        sequenceId: z.number().int().positive(),
        contactId: z.number().int().positive().optional(),
        dealId: z.number().int().positive().optional(),
      }).refine(d => d.contactId || d.dealId, {
        message: "Either contactId or dealId is required.",
      });
      const input = enrollRequestSchema.parse(req.body);

      // ── Global pause hard-stop ──────────────────────────────────────────
      const pausedRaw = await storage.getSystemSetting("outboundGlobalPaused");
      const isPaused = pausedRaw === true || pausedRaw === "true";
      if (isPaused) {
        const reason = await storage.getSystemSetting("outboundGlobalPausedReason");
        return res.status(409).json({
          message: `Enrollment blocked: ${typeof reason === "string" ? reason : "Global outbound pause active"}`,
          code: "GLOBAL_PAUSE_ACTIVE",
        });
      }

      const seq = await storage.getFollowUpSequence(input.sequenceId);
      if (!seq) return res.status(404).json({ message: "Sequence not found." });
      if (seq.status !== "active") return res.status(409).json({ message: `Sequence "${seq.name}" is ${seq.status}. Activate it before enrolling contacts.` });
      const cr06Decision = decideCr06SequenceLifecycle(seq);
      if (!cr06Decision.allowed) {
        return res.status(409).json({ message: cr06Decision.reasonCode, code: cr06Decision.reasonCode });
      }

      // ── Resolve contact — always required for eligibility evaluation ────
      // Fix deal-only bypass: when only dealId is provided the original code
      // skipped all eligibility checks.  We now always resolve a contactId.
      let resolvedContactId = input.contactId;
      if (!resolvedContactId && input.dealId) {
        const deal = await storage.getDeal(input.dealId);
        if (!deal) return res.status(404).json({ message: "Deal not found." });
        if (!deal.contactId) return res.status(400).json({ message: "Deal has no linked contact — cannot evaluate enrollment eligibility." });
        resolvedContactId = deal.contactId;
      }

      if (resolvedContactId) {
        const { canEnrollContactInSequence, sequenceHasEmailSteps } = await import("../services/sequence-eligibility");

        // DBPR-lineage / existing-customer gate — the canonical promotion
        // dimension from evaluateContactDecisions() (server/services/contactability.ts).
        // Every enumerated consumer of that authority (incl. sequence
        // enrollment) must call it rather than re-deriving DBPR/existing-
        // customer logic locally (see #1963).
        const { evaluateContactDecisions } = await import("../services/contactability");
        const { promotion } = await evaluateContactDecisions({ contactId: resolvedContactId });
        if (promotion.status === "blocked") {
          await storage.createAuditLog({
            action: "sequence_enrollment_blocked_promotion",
            entityType: "contact",
            entityId: resolvedContactId,
            actorType: "system",
            details: {
              sequenceId: seq.id,
              sequenceName: seq.name,
              reasonCodes: promotion.reasonCodes,
              reason: promotion.reason,
            },
          });
          return res.status(400).json({
            message: promotion.reason || "Contact is not eligible for sequence enrollment.",
            code: promotion.reasonCodes.includes("EXISTING_CUSTOMER") ? "ENROLLMENT_BLOCKED_EXISTING_CUSTOMER" : "ENROLLMENT_BLOCKED_DBPR",
          });
        }

        // DNC / consent-tier gate
        const eligibility = await canEnrollContactInSequence(resolvedContactId, seq);
        if (!eligibility.allowed) {
          await storage.createAuditLog({
            action: "sequence_enrollment_blocked_consent",
            entityType: "contact",
            entityId: resolvedContactId,
            actorType: "system",
            details: {
              sequenceId: seq.id,
              sequenceName: seq.name,
              sequenceFamily: seq.sequenceFamily,
              reason: eligibility.reason,
              contactConsentTier: eligibility.contactConsentTier,
              eligibleConsentTiers: eligibility.eligibleConsentTiers,
            },
          });
          return res.status(400).json({
            message: eligibility.reason || "Contact is not eligible for this sequence.",
            code: "ENROLLMENT_BLOCKED_CONSENT",
            contactConsentTier: eligibility.contactConsentTier,
            eligibleConsentTiers: eligibility.eligibleConsentTiers,
            campaignFamily: eligibility.campaignFamily,
          });
        }

        // Email-channel contactability gate (only when the sequence has email steps)
        const hasEmailSteps = await sequenceHasEmailSteps(seq.id);
        if (hasEmailSteps) {
          const { evaluateContactability } = await import("../services/contactability");
          const emailCheck = await evaluateContactability({
            contactId: resolvedContactId,
            channel: "email",
            campaignType: "sequence_enrollment",
            mode: "enforcement",
          });
          if (!emailCheck.allowed) {
            await storage.createAuditLog({
              action: "sequence_enrollment_blocked_email_status",
              entityType: "contact",
              entityId: resolvedContactId,
              actorType: "system",
              details: { sequenceId: seq.id, sequenceName: seq.name, reason: emailCheck.reason },
            });
            return res.status(400).json({
              message: emailCheck.reason || "Contact email is not eligible for this sequence.",
              code: "ENROLLMENT_BLOCKED_EMAIL",
            });
          }
        }
      }

      // Server-derives all state — clients cannot set status, currentStep, or timestamps
      const enrollment = await storage.createSequenceEnrollment({
        sequenceId: input.sequenceId,
        contactId: resolvedContactId,
        dealId: input.dealId,
        status: "active",
        currentStep: 0,
        nextActionAt: new Date(),
      });
      if (enrollment === null) {
        return res.status(409).json({ message: "Contact is already enrolled in an active or paused sequence." });
      }
      await storage.createAuditLog({ action: "sequence_enrolled", entityType: "contact", entityId: enrollment.contactId || 0, details: { sequenceId: String(enrollment.sequenceId) } });
      res.status(201).json(enrollment);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.put("/api/sequence-enrollments/:id", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const enrollmentId = Number(req.params.id);
      const existing = (await storage.getSequenceEnrollments()).find((row: any) => row.id === enrollmentId);
      if (!existing) return res.status(404).json({ message: "Not found" });
      if (!existing.sequenceId) return res.status(409).json({ message: "Enrollment has no parent sequence" });
      const sequence = await storage.getFollowUpSequence(existing.sequenceId);
      if (!sequence) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, sequence.createdBy)) return denyManagerOwnership(res);
      // Strict allowlist — clients may only reschedule nextActionAt or record
      // completion/pause timestamps.  status, currentStep, contactId, sequenceId,
      // dealId, and metadata are not writable from the client.
      const enrollmentUpdateSchema = z.object({
        nextActionAt: z.coerce.date().optional().nullable(),
        completedAt: z.coerce.date().optional().nullable(),
        pausedAt: z.coerce.date().optional().nullable(),
      });
      const body = enrollmentUpdateSchema.parse(req.body);
      const updated = await storage.updateSequenceEnrollment(enrollmentId, body);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message, field: err.issues[0].path.join(".") });
      if (err instanceof DateValidationError) return res.status(400).json({ message: err.message, field: err.field });
      serverError(res, err);
    }
  });

  app.get("/api/contacts/:contactId/enrollments", isAuthenticated, requireRole("admin", "manager"), async (req, res) => {
    try {
      const enrollments = await storage.getContactEnrollments(Number(req.params.contactId));
      if ((req.user as any)?.role === "admin") return res.json(enrollments);
      const visible = [];
      for (const enrollment of enrollments) {
        if (!enrollment.sequenceId) continue;
        const sequence = await storage.getFollowUpSequence(enrollment.sequenceId);
        if (sequence && canMutateOwnedCampaignObject(req, sequence.createdBy)) visible.push(enrollment);
      }
      res.json(visible);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // POST /api/sequences/:id/enrollments/bulk-cancel
  // #553 — Batch-remove multiple contacts from a sequence.
  app.post("/api/sequences/:id/enrollments/bulk-cancel", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = Number(req.params.id);
      const sequence = await storage.getFollowUpSequence(sequenceId);
      if (!sequence) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, sequence.createdBy)) return denyManagerOwnership(res);
      const { contactIds } = req.body;
      if (!Array.isArray(contactIds) || contactIds.length === 0) {
        return res.status(400).json({ message: "contactIds must be a non-empty array." });
      }
      if (contactIds.length > 500) {
        return res.status(400).json({ message: "Maximum 500 contacts per batch." });
      }

      let cancelled = 0;
      let skipped = 0;
      for (const contactId of contactIds) {
        const result = await storage.cancelSequenceEnrollment(sequenceId, Number(contactId));
        if (result) cancelled++; else skipped++;
      }

      await storage.createAuditLog({
        action: "sequence_bulk_enrollment_cancelled",
        entityType: "sequence",
        entityId: sequenceId,
        actorId: String((req as any).user?.id ?? ""),
        actorType: "user",
        details: { sequenceId, cancelled, skipped, totalRequested: contactIds.length },
      });

      res.json({ success: true, cancelled, skipped });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // DELETE /api/sequences/:id/enrollments/:contactId
  // Cancels an active or paused enrollment for the given contact+sequence pair.
  // Admins and managers may cancel any enrollment; agents may cancel as well
  // (contacts have no ownedBy field so ownership scoping is not possible at the DB level).
  // Cancelled enrollments are retained in history with status = "cancelled".
  app.delete("/api/sequences/:id/enrollments/:contactId", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = Number(req.params.id);
      const contactId = Number(req.params.contactId);
      if (isNaN(sequenceId) || isNaN(contactId)) {
        return res.status(400).json({ message: "Invalid sequenceId or contactId" });
      }
      const sequence = await storage.getFollowUpSequence(sequenceId);
      if (!sequence) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, sequence.createdBy)) return denyManagerOwnership(res);

      const cancelled = await storage.cancelSequenceEnrollment(sequenceId, contactId);
      if (!cancelled) {
        return res.status(404).json({ message: "No active or paused enrollment found for this contact in this sequence." });
      }

      await storage.createAuditLog({
        action: "sequence_enrollment_cancelled",
        entityType: "contact",
        entityId: contactId,
        actorId: String((req as any).user?.id ?? ""),
        actorType: "user",
        details: {
          sequenceId,
          contactId,
          enrollmentId: cancelled.id,
          cancelledByUserId: (req as any).user?.id,
          cancelledByEmail: (req as any).user?.email,
        },
      });

      res.json({ success: true, enrollment: cancelled });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // PATCH /api/sequences/:id/enrollments/:contactId/pause
  // Safety-reducing operation only: active -> paused. Resume is never available over HTTP.
  app.patch("/api/sequences/:id/enrollments/:contactId/pause", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const sequenceId = Number(req.params.id);
      const contactId = Number(req.params.contactId);
      if (isNaN(sequenceId) || isNaN(contactId)) {
        return res.status(400).json({ message: "Invalid sequenceId or contactId" });
      }
      const sequence = await storage.getFollowUpSequence(sequenceId);
      if (!sequence) return res.status(404).json({ message: "Sequence not found" });
      if (!canMutateOwnedCampaignObject(req, sequence.createdBy)) return denyManagerOwnership(res);

      // Look up current enrollment
      const enrollments = await storage.getContactEnrollments(contactId);
      const enrollment = enrollments.find((e: any) => e.sequenceId === sequenceId && (e.status === "active" || e.status === "paused"));
      if (!enrollment) {
        return res.status(404).json({ message: "No active or paused enrollment found." });
      }
      if (enrollment.status === "paused") {
        return res.status(409).json({ message: "This member is already paused. Members cannot be resumed from here." });
      }
      const newStatus = "paused";
      await storage.updateSequenceEnrollment(enrollment.id, { status: newStatus, pausedAt: new Date() });

      await storage.createAuditLog({
        action: "sequence_enrollment_paused",
        entityType: "contact",
        entityId: contactId,
        actorId: String((req as any).user?.id ?? ""),
        actorType: "user",
        details: { sequenceId, contactId, enrollmentId: enrollment.id, newStatus },
      });

      res.json({ success: true, status: newStatus });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.get("/api/contacts/:id/sequence-suggestions", isAuthenticated, requireRole("admin"), async (req, res) => {
    try {
      const { suggestSequenceFamiliesForContact } = await import("../services/sequence-eligibility");
      const contactId = Number(req.params.id);
      const suggestions = await suggestSequenceFamiliesForContact(contactId);
      res.json(suggestions);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === A/B TEST RESULTS ===
  // The reader is registered above sequence detail; mutation authority stays here.

  // Results are a server-owned projection.  This retired mutation endpoint
  // remains only to return an explicit, non-successful response to stale UIs.
  app.post("/api/sequence-steps/:id/ab-test-results", isAuthenticated, (_req, res) => {
    res.status(410).json({ code: "AB_RESULTS_SERVER_OWNED", message: "A/B results are computed from immutable delivery facts." });
  });

  app.post("/api/sequences/trigger-ab-check", requireRole("admin"), async (_req, res) => {
    try {
      const result = await checkAbTestWinners();
      res.json({ message: "A/B test check complete", ...result });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // === VERTICAL BULK ENROLLMENT ===

  app.get("/api/contacts/verticals", isAuthenticated, requireRole("admin"), async (_req, res) => {
    try {
      const verticals = await storage.getContactVerticalCounts();
      res.json(verticals);
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/sequences/:id/enroll-vertical/preview", requireRole("admin", "manager"), async (req, res) => {
    try {
      const seqId = Number(req.params.id);
      const seq = await storage.getFollowUpSequence(seqId);
      if (!seq) return res.status(404).json({ message: "Sequence not found." });
      if (!canMutateOwnedCampaignObject(req, seq.createdBy)) return denyManagerOwnership(res);
      const schema = z.object({ vertical: z.string().min(1) });
      const { vertical } = schema.parse(req.body);

      if (seq.status !== "active") return res.status(409).json({ message: `Sequence "${seq.name}" is ${seq.status}. Activate it before enrolling contacts.` });

      // Surface global-pause state without blocking preview — admins need to
      // preview before deciding whether to lift the pause.
      const pausedRaw = await storage.getSystemSetting("outboundGlobalPaused");
      const globalPauseActive = pausedRaw === true || pausedRaw === "true";

      const { canEnrollContactInSequence, sequenceHasEmailSteps } = await import("../services/sequence-eligibility");
      const hasEmailSteps = await sequenceHasEmailSteps(seqId);
      const contactsInVertical = await storage.getContactsByVertical(vertical);
      const totalMatching = contactsInVertical.length;

      // Include paused enrollments in the already-enrolled set — the DB unique
      // index prevents re-enrollment of active OR paused contacts, so preview
      // must match that semantic.
      const existingEnrollments = await storage.getSequenceEnrollments(seqId);
      const enrolledContactIds = new Set(
        existingEnrollments
          .filter(e => e.status === "active" || e.status === "paused" || e.status === "completed")
          .map(e => e.contactId)
          .filter(Boolean) as number[]
      );

      let eligible = 0;
      let alreadyEnrolled = 0;
      let notEligible = 0;
      const skippedBreakdown: Record<string, number> = {};
      const previewContacts: Array<{ id: number; firstName: string; lastName: string; email: string }> = [];

      for (const c of contactsInVertical) {
        if (enrolledContactIds.has(c.id)) {
          alreadyEnrolled++;
          continue;
        }
        // Missing contact info (mirrors live route)
        if (!c.email && !c.phone) {
          notEligible++;
          skippedBreakdown["missing_contact_info"] = (skippedBreakdown["missing_contact_info"] ?? 0) + 1;
          continue;
        }
        const eligibility = await canEnrollContactInSequence(c.id, seq);
        if (!eligibility.allowed) {
          notEligible++;
          const reason = eligibility.reason ?? "ineligible";
          skippedBreakdown[reason] = (skippedBreakdown[reason] ?? 0) + 1;
          continue;
        }
        // Email-channel contactability check (same gate as live route)
        if (hasEmailSteps) {
          const { evaluateContactability } = await import("../services/contactability");
          const emailCheck = await evaluateContactability({
            contactId: c.id,
            channel: "email",
            campaignType: "sequence_enrollment",
            mode: "enforcement",
          });
          if (!emailCheck.allowed) {
            notEligible++;
            const reason = emailCheck.reason ?? "email_blocked";
            skippedBreakdown[reason] = (skippedBreakdown[reason] ?? 0) + 1;
            continue;
          }
        }
        eligible++;
        if (previewContacts.length < 5) {
          previewContacts.push({ id: c.id, firstName: c.firstName, lastName: c.lastName, email: c.email });
        }
      }

      const userId = (req as any).user?.id?.toString() ?? null;
      const cr06Decision = decideCr06SequenceLifecycle(seq, "bulk_enrollment");
      if (!cr06Decision.allowed) {
        return res.status(409).json({ message: cr06Decision.reasonCode, code: cr06Decision.reasonCode });
      }
      await storage.createAuditLog({
        action: "sequence_vertical_bulk_enroll_previewed",
        entityType: "sequence",
        entityId: seqId,
        userId,
        actorType: "user",
        details: { sequenceId: seqId, vertical, totalMatching, eligible, alreadyEnrolled, notEligible, globalPauseActive, dryRun: true },
      });

      res.json({ totalMatching, eligible, alreadyEnrolled, notEligible, skippedBreakdown, previewContacts, globalPauseActive });
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.post("/api/sequences/:id/enroll-vertical", requireRole("admin", "manager"), async (req, res) => {
    if (HUMAN_SEQUENCE_DISPATCH_DISABLED) return res.status(403).json({ message: "Human sequence cohort enrollment is disabled" });
    try {
      const seqId = Number(req.params.id);
      const schema = z.object({
        vertical: z.string().min(1),
        confirmed: z.literal(true),
      });
      const { vertical } = schema.parse(req.body);

      // ── Global pause hard-stop ──────────────────────────────────────────
      // Reject enrollment while outbound is globally paused.  The sequence
      // worker would pause each active row on its next tick anyway, but that
      // creates a stuck-paused cohort requiring manual per-enrollment resume.
      // Blocking here gives the admin clear feedback and keeps the DB clean.
      // Global pause check — upgraded to OutboundPauseAuthority + coordinator (#1532)
      {
        const { authorize } = await import("../services/outbound-pause-authority");
        const { canExecute } = await import("../services/outbound-queue-coordinator");
        const decision = await authorize({});
        const coordOk = decision.allowed ? await canExecute("discovery-enrollment") : false;
        if (!decision.allowed || !coordOk) {
          const reason = !decision.allowed
            ? (decision.reasonCode ?? "Global outbound pause active")
            : "Coordinator hold active for discovery-enrollment";
          const userId = (req as any).user?.id?.toString() ?? null;
          await storage.createAuditLog({
            action: "sequence_vertical_bulk_enroll_blocked_global_pause",
            entityType: "sequence",
            entityId: seqId,
            userId,
            actorType: "user",
            details: {
              sequenceId: seqId,
              vertical,
              reason,
              reasonCode: decision.reasonCode,
              coordBlocked: !coordOk,
            },
          });
          return res.status(409).json({
            message: `Enrollment blocked: ${reason}`,
            code: "GLOBAL_PAUSE_ACTIVE",
          });
        }
      }

      const seq = await storage.getFollowUpSequence(seqId);
      if (!seq) return res.status(404).json({ message: "Sequence not found." });
      if (seq.status !== "active") return res.status(409).json({ message: `Sequence "${seq.name}" is ${seq.status}. Activate it before enrolling contacts.` });

      // ── Resolve email-step presence once for the whole batch ────────────
      const { canEnrollContactInSequence, sequenceHasEmailSteps } = await import("../services/sequence-eligibility");
      const hasEmailSteps = await sequenceHasEmailSteps(seqId);

      // ── Cohort size guard ───────────────────────────────────────────────
      // Synchronous bulk loop is only safe for moderate cohort sizes.
      // Above the threshold, route the request to a background job.
      const COHORT_SIZE_LIMIT = 500;
      const contactsInVertical = await storage.getContactsByVertical(vertical);
      if (contactsInVertical.length > COHORT_SIZE_LIMIT) {
        return res.status(400).json({
          message: `Cohort size (${contactsInVertical.length}) exceeds the per-request limit of ${COHORT_SIZE_LIMIT}. Please contact an admin to run a background bulk-enrollment job for larger cohorts.`,
          code: "COHORT_TOO_LARGE",
          cohortSize: contactsInVertical.length,
          limit: COHORT_SIZE_LIMIT,
        });
      }

      // Include paused enrollments in already-enrolled set — the DB unique index
      // treats active AND paused as duplicates; the route must match that semantic.
      const existingEnrollments = await storage.getSequenceEnrollments(seqId);
      const enrolledContactIds = new Set(
        existingEnrollments
          .filter(e => e.status === "active" || e.status === "paused" || e.status === "completed")
          .map(e => e.contactId)
          .filter(Boolean) as number[]
      );

      const userId = (req as any).user?.id?.toString() ?? null;

      await storage.createAuditLog({
        action: "sequence_vertical_bulk_enroll_requested",
        entityType: "sequence",
        entityId: seqId,
        userId,
        actorType: "user",
        details: { sequenceId: seqId, vertical, requestedBy: userId, totalMatching: contactsInVertical.length, dryRun: false },
      });

      let queued = 0;
      let skippedAlreadyEnrolled = 0;
      let skippedIneligible = 0;
      let skippedMissingInfo = 0;
      let errors = 0;
      const skippedBreakdown: Record<string, number> = {};

      const BATCH_SIZE = 50;
      for (let i = 0; i < contactsInVertical.length; i += BATCH_SIZE) {
        const batch = contactsInVertical.slice(i, i + BATCH_SIZE);
        for (const c of batch) {
          try {
            if (enrolledContactIds.has(c.id)) {
              skippedAlreadyEnrolled++;
              continue;
            }
            if (!c.email && !c.phone) {
              skippedMissingInfo++;
              skippedBreakdown["missing_contact_info"] = (skippedBreakdown["missing_contact_info"] ?? 0) + 1;
              continue;
            }
            // DBPR-lineage / existing-customer gate — same canonical promotion
            // dimension enforced on the single-contact /api/sequence-enrollments
            // route (see #1963). This bulk path has its own inline eligibility
            // loop rather than delegating to that route, so it needs the same
            // check applied directly.
            const { evaluateContactDecisions } = await import("../services/contactability");
            const { promotion } = await evaluateContactDecisions({ contactId: c.id });
            if (promotion.status === "blocked") {
              skippedIneligible++;
              const reason = promotion.reasonCodes[0] ?? "promotion_blocked";
              skippedBreakdown[reason] = (skippedBreakdown[reason] ?? 0) + 1;
              continue;
            }
            const eligibility = await canEnrollContactInSequence(c.id, seq);
            if (!eligibility.allowed) {
              skippedIneligible++;
              const reason = eligibility.reason ?? "ineligible";
              skippedBreakdown[reason] = (skippedBreakdown[reason] ?? 0) + 1;
              continue;
            }
            // Email-channel contactability check — only when the sequence has
            // email steps.  This correctly blocks opted_out, unsubscribed,
            // bounced, invalid, unsafe, and blocked email addresses while NOT
            // over-blocking contacts in SMS-only or manual-task sequences.
            if (hasEmailSteps) {
              const { evaluateContactability } = await import("../services/contactability");
              const emailCheck = await evaluateContactability({
                contactId: c.id,
                channel: "email",
                campaignType: "sequence_enrollment",
                mode: "enforcement",
              });
              if (!emailCheck.allowed) {
                skippedIneligible++;
                const reason = emailCheck.reason ?? "email_blocked";
                skippedBreakdown[reason] = (skippedBreakdown[reason] ?? 0) + 1;
                continue;
              }
            }
            // Only count as queued when the writer confirms a new row was created.
            // createSequenceEnrollment() returns null for paused/active duplicates
            // (the DB unique index is the hard backstop).
            const created = await storage.createSequenceEnrollment({
              sequenceId: seqId,
              contactId: c.id,
              status: "active",
              currentStep: 0,
              nextActionAt: new Date(),
            });
            if (created !== null) {
              enrolledContactIds.add(c.id);
              queued++;
            } else {
              // Writer returned null — duplicate that slipped through the pre-check
              skippedAlreadyEnrolled++;
            }
          } catch (contactErr: any) {
            // Per-contact errors are isolated — log and continue the batch
            console.error(`[enroll-vertical] Error enrolling contact ${c.id}:`, contactErr?.message);
            errors++;
          }
        }
      }

      const skipped = skippedAlreadyEnrolled + skippedIneligible + skippedMissingInfo;

      await storage.createAuditLog({
        action: "sequence_vertical_bulk_enroll_completed",
        entityType: "sequence",
        entityId: seqId,
        userId,
        actorType: "user",
        details: {
          sequenceId: seqId,
          vertical,
          requestedBy: userId,
          eligible: queued,
          queued,
          skipped,
          errors,
          skippedBreakdown: { alreadyEnrolled: skippedAlreadyEnrolled, ineligible: skippedIneligible, missingInfo: skippedMissingInfo, ...skippedBreakdown },
          dryRun: false,
        },
      });

      res.json({
        queued,
        skipped,
        errors,
        skippedBreakdown: {
          alreadyEnrolled: skippedAlreadyEnrolled,
          ineligible: skippedIneligible,
          missingInfo: skippedMissingInfo,
          ...skippedBreakdown,
        },
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.issues[0].message });
      serverError(res, err);
    }
  });

  app.post("/api/email-logs/:id/track-click", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!id || isNaN(id)) return res.status(400).json({ message: "Invalid id" });
      await storage.updateEmailLog(id, { clickedAt: new Date(), status: "clicked" });
      res.json({ message: "Click recorded" });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // ─── Sequence Report ─────────────────────────────────────────────────────────
  app.get("/api/sequence-report", isDashboardUser, requireRole("admin"), async (_req, res) => {
    try {
      const client = await pool.connect();
      try {
        const seqRows = await client.query(SEQUENCE_REPORT_SQL);

        const siRows = await client.query(`
          SELECT id, label, domain, email_address, mailbox_type, provider,
                 is_active, warmup_status, daily_limit, sent_today,
                 bounces_today, complaints_today, health_score, vertical_assignment, last_used_at
          FROM sending_identities ORDER BY id
        `);

        const enrollRows = await client.query(`
          SELECT
            se.status,
            COUNT(*)::int AS count,
            COUNT(DISTINCT se.sequence_id)::int AS unique_sequences,
            COUNT(DISTINCT se.contact_id)::int AS unique_contacts
          FROM sequence_enrollments se
          GROUP BY se.status
        `);

        const sequences = seqRows.rows;
        const active = sequences.filter((s: any) => s.status === "active");
        const paused = sequences.filter((s: any) => s.status === "paused");
        const stalled = sequences.filter((s: any) => s.status === "paused" && (s.active_enrollments ?? 0) > 0);

        const totalEmailSteps = sequences.reduce((a: number, s: any) => a + (s.email_steps ?? 0), 0);
        const totalSmsSteps = sequences.reduce((a: number, s: any) => a + (s.sms_steps ?? 0), 0);
        const dailyCap = siRows.rows.filter((i: any) => i.is_active).reduce((a: number, i: any) => a + (i.daily_limit ?? 0), 0);
        const stallCount = stalled.reduce((a: number, s: any) => a + (s.active_enrollments ?? 0), 0);

        const enrollTotals: Record<string, number> = {};
        for (const r of enrollRows.rows) enrollTotals[r.status] = r.count;

        const pausedByFamily: Record<string, any[]> = {};
        for (const s of paused) {
          const key = s.sequence_family || "Legacy / Ungrouped";
          if (!pausedByFamily[key]) pausedByFamily[key] = [];
          pausedByFamily[key].push(s);
        }

        res.json({
          runtime: await readSequenceRuntimeStatus(),
          metricContract: { version: 1, unit: "memberships", pausedActiveMeaning: "held by sequence state; not proven stalled or unique people",
            verifiedDelivery: "not_observed" },
          generatedAt: new Date().toISOString(),
          summary: {
            total: sequences.length,
            active: active.length,
            paused: paused.length,
            totalEmailSteps,
            totalSmsSteps,
            dailyCap,
            stallCount,
            activeIdentities: siRows.rows.filter((i: any) => i.is_active).length,
          },
          sendingIdentities: siRows.rows,
          activeSequences: active,
          stalledEnrollments: stalled,
          enrollmentTotals: enrollTotals,
          pausedByFamily,
          sequences,
        });
      } finally {
        client.release();
      }
    } catch (err: any) {
      serverError(res, err);
    }
  });

  app.post("/api/sequence-report/analyze", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    try {
      const { summary, activeSequences, stalledEnrollments, sendingIdentities, enrollmentTotals, pausedByFamily } = req.body;
      const OpenAI = (await import("openai")).default;
      const openai = new OpenAI({ apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY, baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL });

      const activeNames = (activeSequences || []).map((s: any) => `  • [${s.trigger_type}] ${s.name} — ${s.email_steps}E/${s.sms_steps}S over ${s.max_delay_days}d (${s.active_enrollments} enrolled)`).join("\n");
      const stalledNames = (stalledEnrollments || []).map((s: any) => `  • "${s.name}" — ${s.active_enrollments} contacts stalled (sequence is PAUSED)`).join("\n");
      const identityList = (sendingIdentities || []).map((i: any) => `  • ${i.label} <${i.email_address}> | ${i.warmup_status} | health ${i.health_score} | daily_limit ${i.daily_limit} | sent_today ${i.sent_today}`).join("\n");
      const familyNames = Object.keys(pausedByFamily || {}).slice(0, 20).join(", ");
      // ── kill-switch gate (also records spend for daily cap accounting) ──

      const systemPrompt = `You are a senior revenue operations and email deliverability consultant auditing a payment processing company's (Liberty Bancard) outbound sales automation system. 
Analyze the sequence data objectively. Flag risks, gaps, and opportunities clearly. Be direct and concise. Use markdown with ## headings and bullet points. 
Focus on: business impact, deliverability risk, compliance, sales coverage gaps, and go-live readiness.`;

      const userPrompt = `## Liberty Bancard — Sequence & Sending Audit

**Business Model:** B2B payment processing sales targeting Florida merchants (auto repair, med spa, dental, salon, gym, restaurant, construction). Revenue from merchant processing volume (interchange + margin). Goal: convert small-to-mid merchants away from incumbents (Square, Stripe, local ISOs).

**System Snapshot:**
- Total sequences: ${summary?.total ?? 0}
- Active: ${summary?.active ?? 0} | Paused: ${summary?.paused ?? 0}
- Sending identities: ${summary?.activeIdentities ?? 0} active | Daily email cap: ${summary?.dailyCap ?? 0} emails/day
- Enrollment totals: ${JSON.stringify(enrollmentTotals)}
- Stalled contacts (active enrollments in PAUSED sequences): ${summary?.stallCount ?? 0}

**Active Sequences:**
${activeNames || "  (none)"}

**Stalled Enrollments (URGENT):**
${stalledNames || "  (none — good)"}

**Sending Infrastructure:**
${identityList || "  (none configured)"}

**Paused Sequence Families:**
${familyNames || "  (all ungrouped)"}

Please provide:
1. **Executive Summary** — 3-sentence read on overall system health
2. **Critical Issues** — anything blocking revenue or creating compliance/deliverability risk
3. **Sending Infrastructure Assessment** — capacity vs. business needs
4. **Sequence Coverage Analysis** — are the right verticals and funnel stages covered?
5. **Stalled Enrollment Action Plan** — what to do with the ${summary?.stallCount ?? 0} stuck contacts
6. **Go-Live Readiness Score** (0–100) with rationale
7. **Top 5 Priority Actions** — ordered by revenue impact`;

      const { completion } = await logAiCall(
        {
          triggerType: "sequence-analysis",
          actorType: "admin",
          actorId: String((req.user as any)?.id ?? "system"),
          model: AI_MODELS.fast,
        },
        () => openai.chat.completions.create({
          ...FAST_CHAT,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_completion_tokens: 2000,
        })
      );

      const analysis = completion.choices[0]?.message?.content ?? "No analysis generated.";
      res.json({ analysis, generatedAt: new Date().toISOString() });
    } catch (err: any) {
      serverError(res, err);
    }
  });

  // POST /api/sequences/steps/test-send
  // Provider transport invocation is never available to a human HTTP caller.
  app.post("/api/sequences/steps/test-send", isDashboardUser, async (_req, res) => {
    return res.status(403).json({ message: "Human sequence provider test sends are disabled" });
  });

}
