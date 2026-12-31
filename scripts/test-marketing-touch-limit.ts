#!/usr/bin/env npx tsx
/** Shared marketing limit: pure rule, plus real reservations on a disposable database. No provider is contacted. */
import assert from "node:assert/strict";
import { assertDisposableTestInfrastructure } from "./test-infrastructure-guard";

await assertDisposableTestInfrastructure({ operation: "marketing-touch-limit" });
const { decideMarketingTouch, reserveMarketingTouch, settleMarketingTouch, checkMarketingTouchInTx } = await import("../server/services/marketing-touch-limit");
const { db, pool } = await import("../server/db");
const { sql } = await import("drizzle-orm");

const at = (s: string) => new Date(s);
const now = at("2027-01-13T15:00:00Z"); // Wed 10 AM New York
assert.deepEqual(decideMarketingTouch([], now), { allowed: true });
const sameDay = decideMarketingTouch([at("2027-01-13T05:30:00Z")], now); // 12:30 AM the same New York day
assert.equal(sameDay.allowed, false);
assert.equal(!sameDay.allowed && sameDay.nextEligibleAt.toISOString(), "2027-01-14T14:00:00.000Z");
assert.equal(decideMarketingTouch([at("2027-01-13T04:30:00Z")], now).allowed, true, "11:30 PM the evening before is another day");
const three = [at("2027-01-12T15:00:00Z"), at("2027-01-09T15:00:00Z"), at("2027-01-07T16:00:00Z")];
const week = decideMarketingTouch(three, now);
assert.equal(!week.allowed && week.reason, "WEEKLY_LIMIT");
assert.equal(!week.allowed && week.nextEligibleAt.toISOString(), "2027-01-14T16:00:00.000Z");
assert.equal(decideMarketingTouch([...three.slice(0, 2), at("2027-01-06T15:00:00Z")], now).allowed, true, "exactly seven days old no longer counts");
const dst = decideMarketingTouch([at("2027-03-13T15:00:00Z")], at("2027-03-13T16:00:00Z"));
assert.equal(!dst.allowed && dst.nextEligibleAt.toISOString(), "2027-03-14T13:00:00.000Z", "9 AM after the clocks change");

const run = Date.now();
const email = `limit-${run}@example.test`;
const contact = async (address: string) => Number((await db.execute(sql`
  INSERT INTO contacts (first_name, last_name, email, phone) VALUES ('Limit', 'Test', ${address}, '') RETURNING id`)).rows[0].id);
const a = await contact(email);
const other = await contact(`other-${run}@example.test`);
const real = new Date();
const send = (contactId: number, key: string, when = real) =>
  reserveMarketingTouch({ contactId, channel: "email", key: `${run}:${key}`, to: email, now: when });
try {
  const race = await Promise.all([send(a, "one"), send(a, "two"), send(a, "three")]);
  assert.equal(race.filter((r) => r.allowed).length, 1, "three senders at once: exactly one goes");
  const winner = ["one", "two", "three"][race.findIndex((r) => r.allowed)];
  const again = await send(a, winner);
  assert.equal(!again.allowed && again.reason, "ALREADY_ATTEMPTED", "the same message is never claimed twice");
  assert.equal((await send(other, "x")).allowed, true, "another person is unaffected");
  assert.equal(await settleMarketingTouch(`${run}:${winner}`, "not_sent"), true);
  assert.equal((await send(a, winner)).allowed, true, "a proven unsent message may be retried");
  assert.equal(await settleMarketingTouch(`${run}:${winner}`, "sent", { providerMessageId: "m1" }), true);
  assert.equal(await settleMarketingTouch(`${run}:${winner}`, "not_sent"), false, "a sent message cannot be reopened");

  // The same mailbox saved twice, once in capitals or with a space, is still one person.
  const lower = await contact(`twice-${run}@example.test`), upper = await contact(`Twice-${run}@EXAMPLE.test`), spaced = await contact(` twice-${run}@example.test`);
  const twins = await Promise.all([send(lower, "t1"), send(upper, "t2"), send(spaced, "t3")]);
  assert.equal(twins.filter((r) => r.allowed).length, 1, "duplicate contacts share one limit however the address was typed");
  const blankA = await contact(""), blankB = await contact("");
  assert.deepEqual([(await send(blankA, "b1")).allowed, (await send(blankB, "b2")).allowed], [true, true], "people with no address are not treated as one person");

  // Staff replies in the same log never count; a campaign send does.
  const c = await contact(`mixed-${run}@example.test`);
  await db.execute(sql`INSERT INTO outbound_send_log (idempotency_key, contact_id, channel, to_address, status, sent_at)
    VALUES (${`sales-reply-${run}`}, ${c}, 'email_smtp', 'x@example.test', 'sent', now())`);
  assert.equal((await db.transaction((tx) => checkMarketingTouchInTx(tx, { contactId: c }))).allowed, true);
  await db.execute(sql`INSERT INTO outbound_messages (contact_id, channel, status, sent_at)
    VALUES (${c}, 'email', 'sent', now() AT TIME ZONE 'UTC')`);
  assert.equal((await db.transaction((tx) => checkMarketingTouchInTx(tx, { contactId: c }))).allowed, false, "campaign sends count");

  const missing = await send(2147483000, "missing");
  assert.equal(!missing.allowed && missing.reason, "UNAVAILABLE", "a check that cannot run refuses the send");
  console.log("PASS marketing touch limit");
} finally { await pool.end(); }
