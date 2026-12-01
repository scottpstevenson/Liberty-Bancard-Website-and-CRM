import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { authActions, users } from "@shared/models/auth";
import { db } from "../db";
import { storage } from "../storage";
import { AccountCommandError, commandAccount } from "./account-lifecycle";
import { issueAuthAction } from "./auth-actions";

const purpose = "merchant_activation";
const testInviteLifetimeMs = 30 * 60 * 1000;

function testIdentity(actorId: string) {
  const key = createHash("sha256").update(actorId).digest("hex");
  return { id: `merchant-portal-test-${key}`, email: `portal-test-${key.slice(0, 32)}@example.invalid` };
}

function assertTestAccount(user: typeof users.$inferSelect, expectedEmail: string) {
  if (user.role !== "merchant" || user.email !== expectedEmail || user.authProvider !== "local") {
    throw new AccountCommandError("The reserved test account could not be verified.", 409);
  }
}

export async function readStaffMerchantPortalTest(actorId: string) {
  const { id, email } = testIdentity(actorId);
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user) return { state: "idle", activatedAt: null, expiresAt: null };
  assertTestAccount(user, email);
  const [action] = await db.select({
    activatedAt: authActions.consumedAt,
    expiresAt: authActions.expiresAt,
    revokedAt: authActions.revokedAt,
  }).from(authActions).where(and(eq(authActions.subjectType, "user"),
    eq(authActions.subjectId, id), eq(authActions.purpose, purpose)))
    .orderBy(desc(authActions.version)).limit(1);
  const activatedAt = action?.activatedAt ?? null;
  const expiresAt = action?.expiresAt ?? null;
  if (user.accountState === "deactivated") return { state: "closed", activatedAt, expiresAt };
  if (user.passwordHash && activatedAt) return { state: "activated", activatedAt, expiresAt };
  const pending = expiresAt && expiresAt.getTime() > Date.now() && !action?.revokedAt;
  return { state: pending ? "pending" : "expired", activatedAt, expiresAt };
}

export async function issueStaffMerchantPortalTest(actorId: string) {
  const { id, email } = testIdentity(actorId);
  await db.transaction(async tx => {
    await tx.insert(users).values({
      id, email, firstName: "Staff Portal", lastName: "Test", role: "merchant", authProvider: "local",
    }).onConflictDoNothing({ target: users.id });
    const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    assertTestAccount(user, email);
    if (user.accountState === "active" && user.passwordHash) {
      throw new AccountCommandError("Close the active portal test before starting another.", 409);
    }
    if (user.accountState === "deactivated") {
      // Close already revoked the previous credential continuations and sessions.
      await tx.update(users).set({
        accountState: "active", passwordHash: null, emailVerified: null,
        accountVersion: user.accountVersion + 1, updatedAt: new Date(),
      }).where(eq(users.id, id));
    }
  });
  const action = await issueAuthAction({ purpose, subject: { type: "user", id }, ttlMs: testInviteLifetimeMs });
  await storage.createAuditLog({
    action: "staff_merchant_portal_test_invite_issued", entityType: "user", entityKey: id,
    userId: actorId, actorType: "user", actorId, details: { version: action.version },
  });
  return { activationPath: `/activate-portal#token=${action.token}`, expiresAt: action.expiresAt };
}

export async function closeStaffMerchantPortalTest(actorId: string) {
  const { id, email } = testIdentity(actorId);
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (user) {
    assertTestAccount(user, email);
    if (user.accountState !== "deactivated") {
      await commandAccount({ actorId, userId: id, expectedVersion: user.accountVersion, action: "deactivate" });
    }
  }
  return readStaffMerchantPortalTest(actorId);
}
