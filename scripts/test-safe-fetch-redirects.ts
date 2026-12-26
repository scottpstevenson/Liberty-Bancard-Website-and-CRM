/**
 * Website fetch redirects and address protection. DNS and the connection are stubs: nothing leaves this process.
 */
import assert from "node:assert/strict";
import { isAllowedRedirectHost, safeFetchDetailed, type SafeFetchDeps } from "../server/services/sdr/safe-fetch";

let checks = 0;
const check = (value: unknown, message: string) => { assert(value, message); checks++; };

type Reply = { status: number; location?: string; body?: string | null } | "timeout" | "error";
function web(pages: Record<string, Reply>, dns: Record<string, string[]> = {}) {
  const sent: Array<{ url: string; ip: string }> = [];
  const deps: SafeFetchDeps = {
    resolve4: async host => dns[host] ?? ["203.0.113.10"],
    resolve6: async () => [],
    rateLimit: async () => {},
    send: async ({ url, ip }) => {
      sent.push({ url: url.href, ip });
      const r = pages[url.href];
      if (r === "timeout") return { failure: "timeout" };
      if (!r || r === "error") return { failure: "network_error" };
      return { statusCode: r.status, headers: { location: r.location }, body: Promise.resolve(r.body === undefined ? "ok" : r.body) };
    },
  };
  return { sent, get: (url: string) => safeFetchDetailed(url, {}, deps) };
}
const failure = (r: Awaited<ReturnType<typeof safeFetchDetailed>>) => (r.result ? "none" : r.failure);

// www <-> bare domain, both directions.
let w = web({ "https://acme.test/": { status: 301, location: "https://www.acme.test/" }, "https://www.acme.test/": { status: 200, body: "home" } });
let r = await w.get("https://acme.test");
check(r.result?.ok && r.result.body === "home" && r.result.url === "https://www.acme.test/", "acme.test → www.acme.test is followed");
w = web({ "https://www.acme.test/": { status: 301, location: "https://acme.test/" }, "https://acme.test/": { status: 200, body: "home" } });
r = await w.get("https://www.acme.test");
check(r.result?.ok && r.result.url === "https://acme.test/", "www.acme.test → acme.test is followed");
w = web({ "https://www.acme.test/contact": { status: 302, location: "/contact-us" }, "https://www.acme.test/contact-us": { status: 302, location: "http://acme.test/contact-us/" },
  "http://acme.test/contact-us/": { status: 200, body: "c" } });
check((await w.get("https://www.acme.test/contact")).result?.body === "c", "Relative and scheme redirects still work");

// The exception is only the www label.
for (const [from, to, ok] of [
  ["acme.test", "acme.test", true], ["acme.test", "www.acme.test", true], ["www.acme.test", "acme.test", true], ["acme.test", "shop.acme.test", true],
  ["WWW.Acme.test", "acme.test.", true],
  ["www.acme.test", "shop.acme.test", false], ["shop.acme.test", "acme.test", false], ["www.shop.acme.test", "acme.test", false],
  ["www.acme.test", "notacme.test", false], ["acme.test", "acme.test.evil.test", false], ["www.acme.test", "evil.test", false],
  ["www.test", "test", false], ["wwwacme.test", "acme.test", false],
] as Array<[string, string, boolean]>) check(isAllowedRedirectHost(from, to) === ok, `${from} → ${to} should be ${ok ? "allowed" : "blocked"}`);

w = web({ "https://www.acme.test/": { status: 301, location: "https://evil.test/" }, "https://evil.test/": { status: 200 } });
check(failure(await w.get("https://www.acme.test")) === "redirect_blocked" && w.sent.length === 1, "An unrelated host is never contacted");
// Being let through to the bare domain does not open further hosts.
w = web({ "https://www.acme.test/": { status: 301, location: "https://acme.test/" }, "https://acme.test/": { status: 301, location: "https://evil.test/" } });
check(failure(await w.get("https://www.acme.test")) === "redirect_blocked" && w.sent.length === 2, "A second hop is judged against the original site");

// Private addresses, checked again on every hop.
w = web({ "https://www.acme.test/": { status: 301, location: "https://acme.test/" }, "https://acme.test/": { status: 200 } }, { "acme.test": ["10.0.0.5"] });
check(failure(await w.get("https://www.acme.test")) === "blocked_address" && w.sent.length === 1, "A redirect to a private address is blocked before connecting");
for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"]) {
  w = web({ "https://acme.test/": { status: 200 } }, { "acme.test": [ip] });
  check(failure(await w.get("https://acme.test")) === "blocked_address" && w.sent.length === 0, `${ip} is blocked`);
}
w = web({ "https://acme.test/": { status: 200 } }, { "acme.test": ["203.0.113.10", "10.0.0.5"] });
check(failure(await w.get("https://acme.test")) === "blocked_address" && w.sent.length === 0, "One private address among several blocks the site");
w = web({});
check(failure(await w.get("http://localhost/")) === "blocked_address" && failure(await w.get("http://169.254.169.254/")) === "blocked_address"
  && failure(await w.get("http://[::1]/")) === "blocked_address" && w.sent.length === 0, "Local and metadata hosts are blocked");
w = web({ "https://acme.test/": { status: 200 } });
await w.get("https://acme.test");
check(w.sent[0].ip === "203.0.113.10", "The connection goes to the address that was checked");

// Loops stop, and failures say what happened.
w = web({ "https://acme.test/": { status: 301, location: "https://www.acme.test/" }, "https://www.acme.test/": { status: 301, location: "https://acme.test/" } });
check(failure(await w.get("https://acme.test")) === "redirect_loop" && w.sent.length === 2, "A www ↔ bare loop stops at the first repeat");
const chain: Record<string, Reply> = {};
for (let i = 0; i < 10; i++) chain[`https://acme.test/${i}`] = { status: 302, location: `/${i + 1}` };
w = web(chain);
check(failure(await w.get("https://acme.test/0")) === "too_many_redirects" && w.sent.length === 6, "The redirect limit is unchanged");
check(failure(await web({ "https://acme.test/": "timeout" }).get("https://acme.test")) === "timeout", "Timeout is reported");
check(failure(await web({ "https://acme.test/": { status: 200, body: null } }).get("https://acme.test")) === "timeout", "A body cut off by the timer is a timeout");
check(failure(await web({}).get("https://acme.test")) === "network_error", "Connection failure is reported");
check(failure(await web({}, { "acme.test": [] }).get("https://acme.test")) === "unresolvable", "Unknown host is reported");
check(failure(await web({ "https://acme.test/": { status: 302, location: "ftp://acme.test/" } }).get("https://acme.test")) === "redirect_invalid", "Other protocols are refused");
check((await web({ "https://acme.test/": { status: 503 } }).get("https://acme.test")).result?.status === 503, "An error page is a completed fetch");
console.log(`Safe fetch redirects: ${checks} checks passed`);
