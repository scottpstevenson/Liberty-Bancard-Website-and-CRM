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
delete process.env.INTAKE_PROXY_PATH;
process.env.REPLIT_DEPLOYMENT = "1";
const edge = "34.111.179.208,35.191.20.37";
assert.equal(check("2.18.177.0,"+edge),"opt-out");
assert.equal(check("2.18.177.0,8.8.8.8,"+edge),"opt-in");
assert.equal(check("2.18.177.0,34.117.33.233,35.191.20.37"),"opt-in");
assert.equal(check("2.18.177.0,34.111.179.208,8.8.8.8"),"opt-in");
assert.equal(check("2.18.177.0,"+edge,{"sec-gpc":"1"}),"blocked");
for (const ip of ["1.178.100.0", "1.118.32.0", "1.178.7.0", "1.178.10.0", "1.178.21.0", "1.178.22.0", "1.178.90.0", "1.178.94.0"]) {
  // CA, Netherlands, Ireland, Germany, Switzerland, Spain, France, UK.
  assert.equal(check(ip + "," + edge), "opt-in", ip);
  assert.equal(check(ip + "," + edge, {"sec-gpc":"1"}), "blocked", ip);
  assert.equal(check(ip + "," + edge, {dnt:"1"}), "blocked", ip);
}
delete process.env.REPLIT_DEPLOYMENT;
assert.equal(check("2.18.177.0,"+edge),"opt-in");
console.log("Region, stale data, proxy and privacy signals passed");
