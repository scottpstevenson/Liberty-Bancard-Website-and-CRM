/**
 * The three background groups that .replit turns on, run for real against a disposable database.
 * Proves: which queues the two profiles select, that no sending queue comes with them, that each handler changes only its
 * own tables, and that no network connection leaves the process except to this database.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import pg from "pg";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";
import { applyCertificationProviderDenyBoundary, getBlockedCertificationNetworkAttemptCount } from "./certification-provider-deny";
import { WORKER_CAPABILITY_GROUPS, getQueuesForCapabilityGroups, getSelectiveGroups, isQueueSelectedByBackgroundProfile } from "../server/services/background-profile";

// 1. What the configuration selects.
const LOCAL = ["crm-local-upkeep", "crm-deadline-checks", "crm-directory-refresh"] as const;
for (const group of LOCAL) assert.deepEqual([...WORKER_CAPABILITY_GROUPS[group]], [group], `${group} selects only its own queue`);
const profiles = [...fs.readFileSync(".replit", "utf8").matchAll(/^BACKGROUND_JOB_PROFILE = "([^"]+)"$/gm)].map(m => m[1]);
assert.equal(profiles.length, 2);
const saved = process.env.BACKGROUND_JOB_PROFILE;
for (const profile of profiles) {
  process.env.BACKGROUND_JOB_PROFILE = profile;
  const groups = getSelectiveGroups(), queues = getQueuesForCapabilityGroups(groups);
  assert.equal(groups.length, profile.slice("selective:".length).split(",").length, "Every group name is recognised");
  for (const name of LOCAL) assert.ok(isQueueSelectedByBackgroundProfile(name), name);
  assert.ok(!groups.includes("operations" as any) && !groups.includes("outreach" as any), "No broad group is enabled");
  for (const name of ["sla-checks", "digests", "outreach", "winback-outreach", "activation-monitor", "voicemail-sync", "scheduled-reports"]) assert.ok(!queues.includes(name), `${name} stays off`);
  const without = profile.split(",").filter(g => !LOCAL.includes(g as any)).join(",");
  process.env.BACKGROUND_JOB_PROFILE = without;
  assert.deepEqual(queues.filter(q => !getQueuesForCapabilityGroups(getSelectiveGroups()).includes(q)).sort(), [...LOCAL].sort(), "Exactly three queues are new");
}
if (saved === undefined) delete process.env.BACKGROUND_JOB_PROFILE; else process.env.BACKGROUND_JOB_PROFILE = saved;
// The worker runs exactly the functions tested below.
const manager = fs.readFileSync("server/services/queue-manager.ts", "utf8");
for (const [queue, call] of [["CRM_LOCAL_UPKEEP", "runCommunicationUpkeepTick"], ["CRM_DEADLINE_CHECKS", "runDeadlineChecks"], ["CRM_DIRECTORY_REFRESH", "refreshSavedDirectory"]]) {
  const body = manager.split(`case QUEUE_NAMES.${queue}: {`)[1]?.split("}\n        case ")[0] ?? "";
  assert.deepEqual([...body.matchAll(/await (?!import)(\w+)\(/g)].map(m => m[1]), [call], `${queue} runs only ${call}`);
}
console.log("PASS both profiles add exactly three local queues and no sending or operations queue");

// 2. Each handler, run for real.
await assertDisposableTestInfrastructure({ operation: "Local job group effects" });
applyCertificationProviderDenyBoundary({ fatal: true });
// The driver decides the port: it can sit in the address, or beside a socket folder as ?host=…&port=….
const port = new pg.Client({ connectionString: process.env.DATABASE_URL }).port;
const connections: string[] = [], connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (this: net.Socket, ...args: any[]) {
  const target = (Array.isArray(args[0]) ? args[0][0] : args[0]) ?? {}, path = typeof target === "string" ? target : target.path, socket = typeof path === "string", name = socket ? path : `${target.host ?? args[1] ?? ""}:${target.port ?? target}`;
  if (!(socket ? name.endsWith(`.s.PGSQL.${port}`) : ["127.0.0.1", "localhost", "::1"].includes(String(target.host ?? args[1] ?? "localhost")) && Number(target.port ?? target) === port)) connections.push(name);
  return (connect as any).apply(this, args);
} as any;
const realFetch = globalThis.fetch; let fetches = 0;
globalThis.fetch = (async () => { fetches++; throw new Error("NETWORK_DENIED"); }) as any;
const { pool } = await import("../server/db");
const { runDeadlineChecks } = await import("../server/services/communications/deadline-checks");
const { runCommunicationUpkeepTick } = await import("../server/services/communications/upkeep-worker");
const { refreshSavedDirectory, directoryFreshness } = await import("../server/services/communications/directory-refresh");
const { readLocalJobHealth } = await import("../server/services/communications/job-health");
const { saveDirectory } = await import("../server/services/crm-directory");
const q = async (s: string, p: unknown[] = []) => (await pool.query(s, p)).rows;
try {
  const [contact] = await q("INSERT INTO contacts(first_name,last_name,phone,email,assigned_to,record_class,lead_score,next_sla_due_at,last_contacted_at) VALUES('Late','Lead','+15555550140','late@example.test','Rep@Example.test','production',90,now()-interval '2 days',NULL) RETURNING id");
  await q("INSERT INTO deals(contact_id,name,stage,owner,record_class,updated_at) VALUES($1,'Late deal','New Lead','rep@example.test','production',now()-interval '30 days')", [contact.id]);
  await q("INSERT INTO tickets(contact_id,subject,description,status,sla_deadline) VALUES($1,'Late ticket','Fixture','Open',now()-interval '1 day')", [contact.id]);
  const metadata = { nativeAccountId: "fixture", nativeThreadId: "thread-1" };
  await q("ALTER TABLE communication_events DISABLE TRIGGER USER");
  for (let n = 0; n < 30; n++) await q("INSERT INTO communication_events(contact_id,direction,channel,provider,body,status,metadata,created_at) VALUES($1,'inbound',$2,'ghl',$3,'received',$4,now()-make_interval(days=>30-$5))", [contact.id, n % 3 ? "sms" : "voicemail", `old ${n}`, metadata, n]);
  await q("ALTER TABLE communication_events ENABLE TRIGGER USER");
  await saveDirectory(pool); await pool.query("ANALYZE");

  const tables = (await q("SELECT relname AS name FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY 1")).map(r => r.name as string);
  const picture = async () => new Map(await Promise.all(tables.map(async name => [name, (await q(`SELECT count(*)||':'||coalesce(md5(string_agg(md5(t::text),'' ORDER BY md5(t::text))),'') AS v FROM public."${name}" t`))[0].v] as const)));
  const changed = async (work: () => Promise<unknown>) => { const before = await picture(); await work(); const after = await picture(); return tables.filter(name => before.get(name) !== after.get(name)); };

  const health = await readLocalJobHealth(pool);
  assert.equal(health.deadlines.run, "never_run"); assert.equal(health.workflows.run, "never_run");
  let result: any;
  assert.deepEqual(await changed(async () => { result = await runDeadlineChecks(pool); }), ["system_settings"], "The deadline check saves its own status rows only");
  assert.ok(result.deadlines.deals.count >= 1 && result.deadlines.tickets.count === 1 && result.deadlines.leads.count === 1); assert.equal(result.messagesSent, 0);
  assert.equal((await q("SELECT count(*)::int n FROM tasks"))[0].n + (await q("SELECT count(*)::int n FROM notifications"))[0].n, 0, "No task or notification is created");
  assert.equal((await readLocalJobHealth(pool)).deadlines.run, "on_time");
  assert.equal((await q("SELECT count(*)::int n FROM system_settings WHERE key='workflow_executor_heartbeat'"))[0].n, 0, "The watch never claims that workflow steps ran");
  assert.equal((await readLocalJobHealth(pool, Date.now() + 3_600_000)).deadlines.run, "late");
  console.log("PASS deadline check counts what is late and writes only its own status rows");

  const source = fs.readFileSync("server/services/communications/deadline-checks.ts", "utf8");
  assert.deepEqual([...source.matchAll(/^import (?!type).*from '([^']+)'/gm)].map(m => m[1]), ["../../../shared/sla-rules"], "The deadline check imports no sender, provider client or queue");
  assert.match(source, /READ ONLY/);

  const first = await readLocalJobHealth(pool); assert.equal(first.sources.find(s => s.source === "ghl_sms")!.history.state, "not_started");
  const touched = await changed(async () => { result = await runCommunicationUpkeepTick(pool, 50); });
  assert.deepEqual(touched.filter(name => !["inbox_items", "crm_inbox_backfill_progress"].includes(name)), [], "Loading history writes the Inbox copy and its progress only");
  assert.equal(result.providerEffects, 0); assert.equal(result.historyComplete, true); assert.equal(result.historyCopied >= 30, true);
  assert.equal((await q("SELECT count(*)::int n FROM inbox_items WHERE contact_id=$1", [contact.id]))[0].n, 30);
  assert.equal((await q("SELECT count(*)::int n FROM inbox_items WHERE source_item_type='voicemail'"))[0].n, 10, "Older voicemail is copied");
  await runCommunicationUpkeepTick(pool, 50); assert.equal((await q("SELECT count(*)::int n FROM inbox_items"))[0].n, 30, "A second run copies nothing twice");
  assert.equal((await readLocalJobHealth(pool)).sources.find(s => s.source === "ghl_voicemail")!.history.state, "done");
  console.log("PASS history loading copies older SMS and voicemail once and touches no contact, consent, task or send record");

  assert.equal((await directoryFreshness(pool)).state, "current"); assert.equal((await directoryFreshness(pool, Date.now() + 25 * 3_600_000)).state, "stale");
  assert.equal((await refreshSavedDirectory(pool)).refreshed, false, "A copy under 6 hours old is left alone");
  const holder = await pool.connect();
  try { await holder.query("BEGIN"); await holder.query("SELECT pg_advisory_xact_lock(261222,912)"); assert.equal(await saveDirectory(pool), false, "Only one refresh runs at a time"); } finally { await holder.query("ROLLBACK"); holder.release(); }
  const otherSettings = () => q("SELECT * FROM system_settings WHERE key <> 'crm_directory_refresh_v3' ORDER BY key");
  const beforeSettings = await otherSettings();
  assert.deepEqual(await changed(() => saveDirectory(pool)), ["system_settings"], "Only the refresh receipt changes");
  assert.deepEqual(await otherSettings(), beforeSettings, "All other settings are unchanged");
  assert.equal((await directoryFreshness(pool)).state, "current");
  console.log("PASS merchant scores refresh once at a time, skip a fresh copy and update only their receipt");

  assert.equal(fetches, 0, "No HTTP request was attempted"); assert.deepEqual(connections, [], "Nothing connected anywhere except this database");
  assert.equal(getBlockedCertificationNetworkAttemptCount(), 0);
  console.log("PASS none of the three groups made a network call");
} finally { globalThis.fetch = realFetch; net.Socket.prototype.connect = connect; await pool.end(); }
