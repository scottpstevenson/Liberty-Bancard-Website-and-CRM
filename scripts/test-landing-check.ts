import assert from "node:assert/strict";
import express from "express";
import { installLandingCheck } from "../server/landing-check";
import { landingGroup, expires } from "../shared/landing-check";
import { once } from "node:events";
import { mock } from "node:test";
async function run() {
  mock.timers.enable({apis:["Date","setInterval"], now:expires-120000});
  const path = "/payment-processing";
  const tag = "?utm_source=ig&utm_medium=paid_social";
  assert.equal(landingGroup(path, tag),"paidTag");
  assert.equal(landingGroup("/", tag),undefined);
  assert.equal(landingGroup(path,"?utm_source=google"),undefined);
  const app = express();
  installLandingCheck(app);
  app.get(path,(_,res)=>{res.send("ok")});
  const server = app.listen(0,"127.0.0.1");
  await once(server,"listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const base = "http://127.0.0.1:"+addr.port;
  const logs = mock.method(console,"info",()=>{});
  try {
    await fetch(base+path+tag+"&fbclid=private");
    const post = (stage:string,origin="https://libertybancard.com")=>fetch(base+"/landing-check",{method:"POST",headers:{origin,"x-landing-group":"paidClick","x-landing-stage":stage}});
    assert.equal((await post("boot")).status,204);
    assert.equal((await post("private")).status,400);
    assert.equal((await post("boot","https://example.com")).status,400);
    mock.timers.tick(60000);
    const result = JSON.parse(logs.mock.calls[0].arguments[1]);
    assert.deepEqual(Object.keys(result).map(k=>k.split("/").slice(1).join("/")).sort(),["paidClick/boot","paidClick/ok","paidClick/request"]);
    mock.timers.tick(60000);
    assert.equal(landingGroup(path,tag),undefined);
    assert.equal((await post("boot")).status,410);
    console.log("Landing stage, origin, redaction and expiry checks passed");
  } finally { server.close(); mock.restoreAll(); mock.timers.reset(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
