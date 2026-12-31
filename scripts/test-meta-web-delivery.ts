import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import express from "express";
import { Pool } from "pg";
import { createMetaEvent, quoteTicket } from "../server/services/meta-capi";
import { websiteLedger } from "../server/services/meta-web-ledger";
import {
  metaConsentVersion,
  metaWebPaths,
  originalMetaPaths,
} from "../shared/meta-web-events";

const url = new URL(process.env.META_WEB_TEST_DATABASE_URL!);
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.endsWith("_test") &&
    !url.search,
);
const schema = "pixel_" + randomUUID().replaceAll("-", "");
const socket = process.env.META_WEB_TEST_SOCKET;
if (socket) assert.ok(socket.startsWith("/tmp/"));
const pool = new Pool({
  ...(socket
    ? { host: socket, port: Number(url.port), database: url.pathname.slice(1) }
    : { connectionString: url.href }),
  options: "-c search_path=" + schema,
});
const app = express();
app.use(express.json());
app.post("/api/public/meta-events", createMetaEvent(websiteLedger(pool)));
const server = app.listen(0, "127.0.0.1");
const http = global.fetch;
const sent: any[] = [];
let expected = 1;
Object.assign(process.env, {
  META_CAPI_ENABLED: "true",
  META_CAPI_ACCESS_TOKEN: "fixture",
  VITE_FB_PIXEL_ID: "1569730127713593",
});
global.fetch = async (target, init) => {
  assert.equal(
    target,
    "https://graph.facebook.com/v25.0/1569730127713593/events",
  );
  sent.push(JSON.parse(String(init?.body)).data[0]);
  return new Response(JSON.stringify({ events_received: expected }));
};
try {
  await pool.query("CREATE SCHEMA " + schema);
  const migration = readFileSync(
    "migrations/0481_meta_website_delivery.sql",
    "utf8",
  );
  await pool.query(migration);
  await pool.query(migration);
  process.env.DATABASE_URL = url.href;
  const { websiteMeasurement } = await import("../server/services/meta-website-intake");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const database = drizzle(pool);
  await pool.query(`
    CREATE TABLE inbound_requests(id uuid, contact_id int, attribution_refs jsonb, lifecycle_state text, caller_scope text);
    CREATE TABLE contacts(id int, archived_at timestamp, record_class text, email text);
    CREATE TABLE staff_test_records(source_kind text, source_id text);
    CREATE TABLE tasks(id int, source text);
    CREATE TABLE inbound_request_work_links(request_id uuid,task_id int);
    CREATE TABLE crm_intake_accountability(source_kind text,source_id text,trashed_at timestamp);
    INSERT INTO contacts VALUES(1,null,'production');
  `);
  const requestReceipt=randomUUID();
  const saved={success:true,requestReceipt,status:"completed"};
  await pool.query("INSERT INTO inbound_requests VALUES($1,1,'{}','completed','public:fixture')",[requestReceipt]);
  assert.ok((await websiteMeasurement(saved,database)).metaLeadTicket);
  await pool.query("INSERT INTO staff_test_records VALUES('forms',$1)",[requestReceipt]);
  assert.deepEqual(await websiteMeasurement(saved,database),{});
  await pool.query("DELETE FROM staff_test_records; UPDATE inbound_requests SET caller_scope='provider:liberty-meta'");
  assert.deepEqual(await websiteMeasurement(saved,database),{});
  await pool.query("UPDATE inbound_requests SET caller_scope='public:fixture',lifecycle_state='review_required'");
  assert.deepEqual(await websiteMeasurement(saved,database),{leadCountable:true});
  assert.deepEqual(await websiteMeasurement({...saved,status:"review_required"},database),{leadCountable:true});
  await pool.query("INSERT INTO staff_test_records VALUES('forms',$1)",[requestReceipt]);
  assert.deepEqual(await websiteMeasurement({...saved,status:"review_required"},database),{});
  await pool.query("DELETE FROM staff_test_records");
  await pool.query("UPDATE contacts SET email='Staff@LibertyBancard.com'");
  assert.deepEqual(await websiteMeasurement({...saved,status:"review_required"},database),{});
  await pool.query("UPDATE contacts SET email=NULL");
  console.log("PASS a new lead under review counts for Google, not Meta; staff tests and native forms count nowhere");
  const post = async (body: object) =>
    (
      await http(
        "http://127.0.0.1:" +
          (server.address() as any).port +
          "/api/public/meta-events",
        {
          method: "POST",
          headers: {
            Origin: "https://libertybancard.com",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      )
    ).status;
  for (const path of metaWebPaths) {
    const ticket = quoteTicket({
      success: true,
      status: "completed",
    }).metaLeadTicket!;
    const body = {
      path,
      ticket,
      id: ticket.split(".")[0],
      name: "Lead",
      fbp: "fb.1.1760000000000.123456",
      consent: true,
    };
    if (!originalMetaPaths.has(path)) assert.equal(await post(body), 403);
    const accepted = { ...body, version: metaConsentVersion };
    const before = sent.length;
    const statuses = await Promise.all([
      post(accepted),
      post(accepted),
      post(accepted),
    ]);
    assert.ok(
      statuses.includes(204) &&
        statuses.every((status) => status === 204 || status === 503),
    );
    assert.equal(await post(accepted), 204);
    assert.equal(sent.length, before + 1);
    assert.equal(sent.at(-1).event_id, body.id);
  }
  const pv = {
    path: "/payment-processing",
    name: "PageView",
    id: randomUUID(),
    fbp: "fb.1.1760000000000.123456",
    consent: true,
  };
  expected = 0;
  assert.equal(await post(pv), 502);
  expected = 1;
  assert.equal(await post(pv), 204);
  assert.equal(
    (
      await pool.query(
        "select attempts from meta_website_delivery where event_id=$1",
        [pv.id],
      )
    ).rows[0].attempts,
    2,
  );
  const a = websiteLedger(pool),
    b = websiteLedger(pool),
    id = randomUUID();
  const first = await a.claim("PageView", id);
  assert.ok(typeof first === "object");
  assert.equal(await b.claim("PageView", id), "busy");
  await pool.query(
    "UPDATE meta_website_delivery SET lease_until=now()-interval '1 minute' WHERE event_id=$1",
    [id],
  );
  const second = await b.claim("PageView", id);
  assert.ok(typeof second === "object");
  await assert.rejects(a.finish("PageView", id, first.lease, true));
  await b.finish("PageView", id, second.lease, true);
  assert.equal(await a.claim("PageView", id), "done");
  console.log(
    "PASS PostgreSQL migration, HTTP, all nine paths, consent versions, concurrent retries, provider rejection, restart and lease recovery",
  );
} finally {
  global.fetch = http;
  server.close();
  await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  await pool.end();
}
