#!/usr/bin/env tsx
/** Admin routes for the free industry labels: who may use them, and that they can never open a paid step. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import express from "express";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

await assertDisposableTestInfrastructure({ operation: "industry-label-routes" });
const { pool } = await import("../../server/db");
const { registerIndustryLabelRoutes } = await import("../../server/routes/industry-labels");
const { readIndustrySettings, INDUSTRY_SETTINGS_KEY } = await import("../../server/services/industry/industry-store");
const { processIndustryAssignmentTick } = await import("../../server/services/industry/industry-assignment");
let checks = 0;
const check = (ok: unknown, label: string, detail?: unknown) => {
  if (!ok) console.error(`  ✗ ${label}`, detail ?? "");
  assert.ok(ok, label); checks++; console.log(`  ✓ ${label}`);
};

let role: string | null = null;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.isAuthenticated = () => role !== null; req.user = role ? { role } : undefined; next(); });
registerIndustryLabelRoutes(app);
const server = createServer(app);
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const PATH = "/api/admin/industry-labels";
const call = async (method: string, body?: unknown) => {
  const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}${PATH}`, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() as any };
};
const stored = async () => (await pool.query(`SELECT value FROM system_settings WHERE key=$1`, [INDUSTRY_SETTINGS_KEY])).rows[0]?.value ?? null;

for (const [who, expected] of [[null, 401], ["agent", 403], ["manager", 403], ["partner", 403]] as const) {
  role = who;
  const all = [await call("GET"), await call("PUT", { freeEnabled: true, reason: "x" })];
  check(all.every(r => r.status === expected), `${who ?? "a signed-out visitor"} gets ${expected}`, all.map(r => r.status));
}
role = "admin";

let r = await call("GET");
check(r.status === 200 && r.body.settings.freeEnabled === false && r.body.labels.total === 0, "off until set", r.body);
for (const bad of [{ freeEnabled: true }, { freeEnabled: true, reason: "  " }, { freeEnabled: "true", reason: "x" }, { reason: "x" },
  { freeEnabled: true, reason: "x", aiHeldEnabled: true }, { freeEnabled: true, reason: "x", totalLimitUsd: 50 }]) {
  check((await call("PUT", bad)).status === 400, `refused: ${JSON.stringify(bad)}`);
}
check(await stored() === null, "nothing refused was stored");

r = await call("PUT", { freeEnabled: true, reason: "first pass" });
let settings = await readIndustrySettings();
check(r.status === 200 && r.body.settings.freeEnabled === true && settings.freeEnabled, "a valid request turns the free rules on", r.body);
check(!settings.aiHeldEnabled && !settings.aiWebsiteEnabled && settings.totalLimitUsd === 0 && settings.dailyLimitUsd === 0, "and leaves every paid step off");
const audits = (await pool.query(`SELECT details FROM audit_logs WHERE action='industry_labels_setting_updated' ORDER BY id`)).rows;
check(audits.length === 1 && audits[0].details.reason === "first pass" && audits[0].details.before === null && audits[0].details.after.freeEnabled === true, "the change is in the audit log", audits);

const id = Number((await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,city,state,record_class,status) VALUES('Cedar Dental','cedar dental','Tulsa','OK','canonical','new') RETURNING id`)).rows[0].id);
const tick = await processIndustryAssignmentTick({ budgetMs: 30_000, fetchImpl: (async () => { throw new Error("no request expected"); }) as any });
const label = (await pool.query(`SELECT status FROM business_industries WHERE business_id=$1`, [id])).rows[0];
check(tick.state === "ran" && tick.aiAsked === 0 && tick.spentMicros === 0 && label, "the next pass labels businesses without a paid request", { tick, label });
r = await call("GET");
check(r.body.labels.total >= 1 && !JSON.stringify(r.body).includes("leaseToken"), "progress shows as counts only", r.body);

await pool.query(`UPDATE system_settings SET value=value||'{"aiHeldEnabled":true,"totalLimitUsd":5,"dailyLimitUsd":1}'::jsonb WHERE key=$1`, [INDUSTRY_SETTINGS_KEY]);
r = await call("PUT", { freeEnabled: false, reason: "stop" });
settings = await readIndustrySettings();
check(r.status === 200 && !settings.freeEnabled && settings.aiHeldEnabled && settings.totalLimitUsd === 5, "turning it off keeps the other settings as they were", settings);

check(/registerIndustryLabelRoutes\(app\)/.test(readFileSync("server/routes/admin.ts", "utf8")), "the admin routes register these");
console.log(`\n${checks} checks passed`);
server.close(); await pool.end(); process.exit(0);
