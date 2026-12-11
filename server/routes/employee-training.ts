import type { Express } from "express";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { employeeTrainingProgress as progress, users } from "@shared/schema";
import { TRAINING_GUIDE_IDS } from "@shared/employee-training";
import { db } from "../db";
import { isDashboardUser, requireRole } from "../replit_integrations/auth";
import { serverError } from "../utils/server-error";

const staffRoles = ["admin", "manager", "agent"];
const guide = z.enum(TRAINING_GUIDE_IDS);
const teamChange = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), dueOn: z.string().date().nullable() }),
  z.object({ action: z.literal("sign_off") }),
]);
const view = {
  userId: progress.userId, guideId: progress.guideId, assignedAt: progress.assignedAt,
  dueOn: progress.dueOn, completedAt: progress.completedAt, signedOffAt: progress.signedOffAt,
};
const staffFilter = and(inArray(users.role, staffRoles), eq(users.accountState, "active"));

export function registerEmployeeTrainingRoutes(app: Express) {
  app.get("/api/training/progress", isDashboardUser, async (req, res) => {
    try {
      const { id } = req.user as { id: string };
      res.json(await db.select(view).from(progress).where(eq(progress.userId, id)));
    } catch (error) { serverError(res, error); }
  });

  app.put("/api/training/progress/:guideId", isDashboardUser, async (req, res) => {
    const id = guide.safeParse(req.params.guideId);
    if (!id.success) return res.status(404).json({ message: "Guide not found" });
    try {
      const { id: userId } = req.user as { id: string };
      const [row] = await db.insert(progress).values({ userId, guideId: id.data, completedAt: new Date() })
        .onConflictDoUpdate({
          target: [progress.userId, progress.guideId],
          set: { completedAt: sql`coalesce(${progress.completedAt}, now())` },
        }).returning(view);
      res.json(row);
    } catch (error) { serverError(res, error); }
  });

  app.get("/api/training/team-progress", isDashboardUser, requireRole("admin", "manager"), async (_req, res) => {
    try {
      const [employees, guides] = await Promise.all([
        db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email })
          .from(users).where(staffFilter).orderBy(asc(users.firstName), asc(users.lastName), asc(users.id)),
        db.select(view).from(progress).innerJoin(users, eq(progress.userId, users.id)).where(staffFilter),
      ]);
      res.json({ employees, guides });
    } catch (error) { serverError(res, error); }
  });

  app.put("/api/training/team-progress/:userId/:guideId", isDashboardUser, requireRole("admin", "manager"), async (req, res) => {
    const id = guide.safeParse(req.params.guideId);
    const operation = teamChange.safeParse(req.body);
    if (!id.success || !operation.success) return res.status(400).json({ message: "Check the guide, action and due date." });
    const userId = String(req.params.userId);
    const { id: actorId } = req.user as { id: string };
    try {
      const row = await db.transaction(async tx => {
        const [employee] = await tx.select({ id: users.id }).from(users)
          .where(and(eq(users.id, userId), staffFilter)).for("share");
        if (!employee) return null;
        const key = { userId, guideId: id.data };
        if (operation.data.action === "assign") {
          const assignment = { assignedAt: new Date(), assignedBy: actorId, dueOn: operation.data.dueOn };
          const [assigned] = await tx.insert(progress).values({ ...key, ...assignment }).onConflictDoUpdate({
            target: [progress.userId, progress.guideId],
            set: {
              assignedAt: sql`coalesce(${progress.assignedAt}, now())`,
              assignedBy: sql`coalesce(${progress.assignedBy}, ${actorId})`,
              dueOn: assignment.dueOn,
            },
          }).returning(view);
          return assigned;
        }
        const [signed] = await tx.update(progress).set({
          signedOffAt: sql`coalesce(${progress.signedOffAt}, now())`,
          signedOffBy: sql`coalesce(${progress.signedOffBy}, ${actorId})`,
        }).where(and(eq(progress.userId, userId), eq(progress.guideId, id.data), isNotNull(progress.completedAt))).returning(view);
        return signed;
      });
      if (row === null) return res.status(404).json({ message: "Employee not found." });
      if (!row) return res.status(409).json({ message: "The employee needs to complete this guide before sign-off." });
      res.json(row);
    } catch (error) { serverError(res, error); }
  });
}
