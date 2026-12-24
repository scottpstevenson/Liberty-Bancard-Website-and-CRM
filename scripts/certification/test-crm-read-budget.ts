import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { boundedCrmRead } from "../../client/src/hooks/crm-read-budget";

async function check() {
  const parent = new AbortController();
  assert.equal(await boundedCrmRead(parent.signal, () => 17), 17);
  await assert.rejects(boundedCrmRead(parent.signal, () => delay(65, "late"), 5), {name:"TimeoutError"});
  const pending = boundedCrmRead(parent.signal, () => delay(60, "ignored"));
  parent.abort();
  await assert.rejects(pending, {name:"AbortError"});
  let started = false;
  await assert.rejects(boundedCrmRead(parent.signal, () => {started = true}), {name:"AbortError"});
  assert.equal(started, false);
  await assert.rejects(boundedCrmRead(new AbortController().signal, () => {throw new Error("read failed")}), /read failed/);
  console.log("PASS immediate result, stalled custom read, cancellation, pre-aborted read, original error");
}
check().catch(error=>{console.error(error);process.exitCode=1});
