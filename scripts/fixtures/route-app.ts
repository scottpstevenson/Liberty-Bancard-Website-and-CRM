import express, { type Express } from "express";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";

/**
 * Registered routes with their own role guards on a loopback listener, over persisted users. The signed-in user is
 * chosen per request; there is no session store, so suites that must prove sessions or CSRF use stage3-b-http instead.
 */
export async function routeApp(register: (app: Express) => void | Promise<void>) {
  const { pool } = await import("../../server/db");
  const { crmObjectAccessGuard } = await import("../../server/services/crm-object-access");
  const prefix = `route-app-${randomUUID().slice(0, 8)}`;
  const roles = ["admin", "manager", "agent", "other", "merchant", "partner"] as const;
  type Role = (typeof roles)[number];
  const users = new Map<string, Record<string, unknown>>();
  for (const role of roles) {
    const { rows } = await pool.query(
      "INSERT INTO users(id, email, role, auth_provider, email_verified) VALUES($1, $2, $3, 'local', now()) RETURNING *",
      [`${prefix}-${role}`, `${prefix}-${role}@example.test`, role === "other" ? "agent" : role]);
    const user = rows[0];
    users.set(role, { ...user, authEpoch: user.auth_epoch, accountVersion: user.account_version, claims: { sub: user.id } });
  }
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const user = users.get(String(req.headers["x-test-role"] ?? ""));
    (req as any).isAuthenticated = () => !!user;
    (req as any).user = user;
    next();
  });
  app.use(crmObjectAccessGuard);
  await register(app);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any) => {
    if (!String(input).startsWith(`${base}/`)) throw new Error("FIXTURE_PROVIDER_DENIED");
    return realFetch(input, init);
  }) as typeof fetch;
  return {
    base, pool, prefix,
    email: (role: Role) => `${prefix}-${role}@example.test`,
    userId: (role: Role) => `${prefix}-${role}`,
    async request(role: Role | null, method: string, path: string, body?: unknown) {
      const response = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", ...(role ? { "x-test-role": role } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      let json: any = text;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: response.status, body: json, text, headers: response.headers };
    },
    async close() {
      globalThis.fetch = realFetch;
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.query("DELETE FROM users WHERE id = ANY($1)", [roles.map((role) => `${prefix}-${role}`)]).catch(() => {});
      await pool.end();
    },
  };
}
