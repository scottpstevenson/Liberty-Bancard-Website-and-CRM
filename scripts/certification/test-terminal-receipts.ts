// Standalone process. No network, database, or provider calls.
import assert from "node:assert/strict";
import { terminalIntentSlot, submitPublicIntake, clearIntent, loadIntent } from "../../client/src/lib/public-intake";

const slots = new Map<string, string>();
Object.assign(globalThis, {
  document: { cookie: "" },
  window: { sessionStorage: {
    getItem: (key: string) => slots.get(key) ?? null,
    setItem: (key: string, value: string) => slots.set(key, value),
    removeItem: (key: string) => slots.delete(key),
  } },
});
const auto = terminalIntentSlot("auto-repair");
const restaurant = terminalIntentSlot("restaurants");
const generic = terminalIntentSlot();
assert.equal(generic, "equipment_inquiry");
let pending = false;
let calls = 0;
globalThis.fetch = async (url, init) => {
  assert.equal(url, "/api/public/get-started");
  calls++;
  const requestReceipt = new Headers(init?.headers).get("Idempotency-Key");
  assert.ok(requestReceipt);
  return Response.json({ success: !pending, requestReceipt }, { status: pending ? 202 : 201 });
};
const submit = (slot: typeof auto, name: string) =>
  submitPublicIntake(slot, "/api/public/get-started", { mode: "equipment_inquiry", name });
await submit(auto, "A");
const first = loadIntent(auto);
assert.ok(first?.receipt);
assert.equal(loadIntent(restaurant), null);
assert.equal(loadIntent(generic), null);
pending = true;
assert.equal((await submit(restaurant, "B")).kind, "recoverable");
const second = loadIntent(restaurant);
assert.ok(second?.receipt);
assert.notEqual(second.receipt, first.receipt);
assert.equal((await submit(restaurant, "C")).kind, "unresolved");
assert.equal(calls, 2);
pending = false;
const replay = await submit(auto, "A");
assert.ok(replay.kind === "saved" && !replay.fresh && replay.receipt === first.receipt);
clearIntent(auto);
assert.deepEqual(loadIntent(restaurant), second);
await submit(restaurant, "B");
assert.equal(loadIntent(restaurant)?.receipt, second.receipt);
assert.equal(loadIntent(restaurant)?.state, "saved");
console.log("PASS separate offers, generic slot, replay deduplication, pending recovery and dismissal");
