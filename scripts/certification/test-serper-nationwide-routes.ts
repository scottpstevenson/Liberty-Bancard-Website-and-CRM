#!/usr/bin/env tsx
/** Admin routes for the nationwide Serper lookup: who may use them, what they store, and that counting never searches. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { assertDisposableTestInfrastructure } from "../test-infrastructure-guard";

process.env.SERPER_API_KEY = "stub-key-not-real";
await assertDisposableTestInfrastructure({ operation: "serper-nationwide-routes" });

const realFetch = globalThis.fetch;
let outside = 0;
globalThis.fetch = (async (input: any, init: any) => {
  if (new URL(String(input?.url ?? input)).hostname === "127.0.0.1") return realFetch(input, init);
  outside++; throw new Error("offline");
}) as any;

const { pool } = await import("../../server/db");
const { registerSerperNationwideRoutes } = await import("../../server/routes/serper-nationwide");
const { readFileSync } = await import("node:fs");
let checks = 0;
const check = (ok: unknown, label: string, detail?: unknown) => {
  if (!ok) console.error(`  ✗ ${label}`, detail ?? "");
  assert.ok(ok, label); checks++; console.log(`  ✓ ${label}`);
};

let role: string | null = null;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.isAuthenticated = () => role !== null; req.user = role ? { role } : undefined; next(); });
registerSerperNationwideRoutes(app);
const server = createServer(app);
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() as any };
};
const SETTING = "/api/admin/serper/nationwide-lookup", COUNT = `${SETTING}/count`, REGISTRY = "/api/admin/serper/registry-lookup";
const stored = async (key: string) => (await pool.query(`SELECT value FROM system_settings WHERE key=$1`, [key])).rows[0]?.value ?? null;
const audits = async (action: string) => (await pool.query(`SELECT details FROM audit_logs WHERE action=$1 ORDER BY id`, [action])).rows.map(r => r.details);

console.log("Access");
for (const [who, expected] of [[null, 401], ["agent", 403], ["manager", 403], ["partner", 403]] as const) {
  role = who;
  const all = [await call("GET", SETTING), await call("PUT", SETTING, { enabled: false, reason: "x" }), await call("GET", COUNT), await call("GET", REGISTRY), await call("PUT", REGISTRY, { enabled: true, reason: "x" })];
  check(all.every(r => r.status === expected), `${who ?? "a signed-out visitor"} gets ${expected}`, all.map(r => r.status));
}
role = "admin";

console.log("Nationwide setting");
let r = await call("GET", SETTING);
check(r.status === 200 && r.body.setting.enabled === false && r.body.last24Hours.requests === 0, "closed until set", r.body);
const good = { enabled: true, perRunRequests: 100, dailyRequests: 1000 };
check((await call("PUT", SETTING, good)).status === 400, "a reason is required");
for (const bad of [{ perRunRequests: undefined }, { dailyRequests: undefined }, { perRunRequests: 1 }, { dailyRequests: "1000" }, { dailyCredits: 0 }, { maxCreditsPerRequest: 0 }, { enabled: "yes" }]) {
  check((await call("PUT", SETTING, { ...good, ...bad, reason: "test" })).status === 400, `refused: ${JSON.stringify(bad)}`);
}
check(await stored("serper_nationwide_lookup") === null, "nothing refused was stored");
r = await call("PUT", SETTING, { ...good, reason: "first trial", extra: "ignored" });
check(r.status === 200 && r.body.setting.enabled && r.body.setting.maxCreditsPerRequest === 1, "a valid setting opens it", r.body);
check(!("extra" in (await stored("serper_nationwide_lookup"))) && !("reason" in (await stored("serper_nationwide_lookup"))), "only known fields are stored");
const [entry] = await audits("serper_nationwide_lookup_setting_updated");
check(entry?.reason === "first trial" && entry.before === null && entry.after.dailyRequests === 1000, "the change is in the audit log", entry);

console.log("Count");
await pool.query(`INSERT INTO businesses(canonical_name,normalized_name,street_address,city,state,postal_code,record_class,status) VALUES
  ('Cedar Dental','cedar dental','101 Health Ave','Tulsa','OK','74103','canonical','new'),('Harbor Law','harbor law',NULL,NULL,NULL,NULL,'canonical','new')`);
r = await call("GET", COUNT);
check(r.status === 200 && r.body.totals.eligible === 1 && r.body.totals.excluded.name_only === 1 && r.body.states.some((s: any) => s.state === "OK" && s.eligible === 1), "per-state numbers come back", r.body);
check(outside === 0 && (await pool.query(`SELECT count(*)::int n FROM serper_call_log`)).rows[0].n === 0, "and nothing was searched");
r = await call("PUT", SETTING, { enabled: false, reason: "stop" });
check(r.status === 200 && r.body.setting.enabled === false && (await stored("serper_nationwide_lookup")).enabled === false, "it can be closed with only a reason");

console.log("Registry setting");
check((await call("GET", REGISTRY)).body.enabled === false, "off until set");
check((await call("PUT", REGISTRY, { enabled: true })).status === 400 && (await call("PUT", REGISTRY, { enabled: "true", reason: "x" })).status === 400, "needs a reason and a true or false");
check((await call("PUT", REGISTRY, { enabled: true, reason: "trial" })).body.enabled === true && (await call("GET", REGISTRY)).body.enabled === true, "can be turned on");
check((await audits("serper_registry_lookup_setting_updated")).length === 1, "and is audited");

check(/registerSerperNationwideRoutes\(app\)/.test(readFileSync("server/routes/admin.ts", "utf8")), "the admin routes register these");
console.log(`\n${checks} checks passed`);
server.close(); await pool.end(); process.exit(0);
