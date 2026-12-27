import assert from "node:assert/strict";
import pg from "pg";
import { launchLocalPostgres16 } from "../local-rehearsal-core";
import { clearSfpSenderHold, claimSfpSlot, sfpSlotAvailable, applySfpFailure, sfpFailure, sfpRetryMinutes } from "../../server/services/sfp-delivery";

assert.equal(sfpFailure({command:"RCPT TO",responseCode:550,response:"550 5.1.1 unknown"}),"recipient");
assert.equal(sfpFailure({command:"RCPT TO",responseCode:550,response:"550 5.7.1 blocked"}),"policy");
assert.equal(sfpFailure({responseCode:554,response:"554 5.7.1 HM08"}),"policy");
assert.equal(sfpFailure({code:"EAUTH",responseCode:535}),"authentication");
assert.equal(sfpFailure({code:"EAUTH",responseCode:454}),"temporary");
assert.equal(sfpFailure({responseCode:451}),"temporary");
assert.equal(sfpFailure({command:"DATA",responseCode:552}),"permanent");
assert.deepEqual([1,2,3,4].map(sfpRetryMinutes),[60,120,240,480]);

const cluster = await launchLocalPostgres16();
const pool = new pg.Pool({host:cluster.socket.realpath,port:cluster.port,user:process.env.USER,database:"postgres"});
try {
  await pool.query("CREATE TABLE system_settings(key text primary key,value jsonb,updated_at timestamp)");
  const box = "sales@example.invalid";
  assert(await sfpSlotAvailable(pool,box));
  const claims = await Promise.all(Array.from({length:12},()=>claimSfpSlot(pool,box)));
  assert.equal(claims.filter(Boolean).length,1);
  assert.equal(await sfpSlotAvailable(pool,box.toUpperCase()),false);
  const remaining = async () => Number((await pool.query(`SELECT extract(epoch FROM
    (value->>'nextAt')::timestamptz-now()) AS seconds FROM system_settings WHERE key=$1`,
    ["sfp_delivery_clock:"+box])).rows[0].seconds);
  const initial=await remaining();
  assert(initial>=2990 && initial<=3600);
  await applySfpFailure(pool,box,"recipient",1,42);
  assert(Math.abs(await remaining()-initial)<10);
  await applySfpFailure(pool,box,"temporary",3,42);
  await applySfpFailure(pool,box,"temporary",1,42);
  assert(Math.abs(await remaining()-14400)<10);
  const expire = () => pool.query("UPDATE system_settings SET value=value || jsonb_build_object('nextAt',now()-interval '2 days')");
  await expire();
  assert(await claimSfpSlot(pool,box));
  assert(!await claimSfpSlot(pool,box));
  for (const reason of ["authentication","policy"] as const) {
    const sender=reason+"@example.invalid";
    assert(await claimSfpSlot(pool,sender));
    await applySfpFailure(pool,sender,reason,1,42);
    await expire();
    assert(!await sfpSlotAvailable(pool,sender));
    assert(!await claimSfpSlot(pool,sender));
    const client = await pool.connect();
    try {
      assert(!await clearSfpSenderHold(client,sender,41,reason));
      assert(await clearSfpSenderHold(client,sender,42,reason));
      assert(!await clearSfpSenderHold(client,sender,42,reason));
    } finally { client.release(); }
    assert(await claimSfpSlot(pool,sender));
  }
  console.log("SFP clock, concurrency, failure classification, holds and cooldown checks passed");
} finally {
  await pool.end();
  await cluster.stop();
}
