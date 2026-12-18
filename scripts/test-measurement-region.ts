import assert from "node:assert/strict";
import { measurementPolicy, inFlorida } from "../server/services/measurement-region";
const now = Date.UTC(2026,11,18);
process.env.INTAKE_PROXY_PATH = "127.0.0.1/32;35.191.0.0/16";
const check = (chain: string, extra = {}) => measurementPolicy({
  socket: {remoteAddress:"127.0.0.1"} as any,
  headers: {"x-forwarded-for":chain, ...extra}
}, now);
const local = "2.18.177.0,35.191.1.1";
assert.equal(check(local),"opt-out");
assert.equal(check(local,{"sec-gpc":"1"}),"blocked");
assert.equal(check(local,{dnt:"1"}),"blocked");
assert.equal(check("2.18.177.0,8.8.8.8,35.191.1.1"),"opt-in");
assert.equal(check("2.18.177.0,1.1.1.1"),"opt-in");
assert.equal(check(""),"opt-in");
assert.equal(inFlorida("2.18.177.0",Date.UTC(2027,3,1)),false);
console.log("Region, stale data, proxy and privacy signals passed");
