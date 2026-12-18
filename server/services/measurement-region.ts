import { gunzipSync } from "node:zlib";
import type { Request } from "express";
import ipaddr from "ipaddr.js";
import { visitor } from "./intake-evidence";
import data from "./florida-ranges.json";

const ranges = gunzipSync(Buffer.from(data.ranges, "base64"));
// Offline DB-IP City Lite subset. Never send the visitor IP to a lookup service.
export function inFlorida(address: string | null, now = Date.now()) {
  const start = Date.parse(data.release + "-01T00:00:00Z");
  if (!address || !(now >= start && now < start + 90 * 86400000)) return false;
  const key = Buffer.alloc(16);
  const bytes = ipaddr.process(address).toByteArray();
  key.set(bytes, 16 - bytes.length);
  let low = 0, high = ranges.length / 32 - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const pos = mid * 32;
    if (key.compare(ranges, pos, pos + 16) < 0) high = mid - 1;
    else if (key.compare(ranges, pos + 16, pos + 32) > 0) low = mid + 1;
    else return true;
  }
  return false;
}

export function measurementPolicy(req: Pick<Request, "headers" | "socket">, now = Date.now()) {
  if (req.headers["sec-gpc"] === "1" || req.headers.dnt === "1") return "blocked";
  // Production observation on 2026-12-18, socket first. Only this Liberty
  // frontend and Google's proxy ranges qualify. Never trust a leftmost XFF.
  const path = process.env.INTAKE_PROXY_PATH || (!!process.env.REPLIT_DEPLOYMENT
    ? "127.0.0.1/32;35.191.0.0/16,130.211.0.0/22;34.111.179.208/32"
    : "");
  return inFlorida(visitor(req, path).address, now) ? "opt-out" : "opt-in";
}
