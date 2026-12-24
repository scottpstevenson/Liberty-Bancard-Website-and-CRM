/** Merchant logins stay out of CRM areas, and odd address spellings cannot skip the record ownership check. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isStaffApiPath, recordIdInPath, staffApiGuard } from "../server/services/api-boundary";

const contact = /^\/api\/contacts\/([^/]+)/i;
for (const [path, expected] of [
  ["/api/contacts/2", 2], ["/api/contacts/2/timeline", 2], ["/API/Contacts/2/timeline", 2],
  ["/api/contacts/%32/timeline", "invalid"], ["/api/contacts/2abc/timeline", "invalid"], ["/api/contacts/2.0", "invalid"],
  ["/api/contacts/%202", "invalid"], ["/api/contacts/+2", "invalid"], ["/api/contacts/0x2", "invalid"], ["/api/contacts/%", "invalid"],
  ["/api/contacts/export", null], ["/api/contacts/duplicates/review", null], ["/api/contacts", null],
] as const) assert.equal(recordIdInPath(path, contact), expected, path);

for (const path of ["/api/sunbiz/export", "/API/SDR/leads", "/api/lead-intelligence/full/2/", "/api/conversations/1"]) assert.equal(isStaffApiPath("GET", path), true, path);
for (const [method, path] of [["GET", "/api/merchant-portal/tickets"], ["GET", "/api/notifications"], ["POST", "/api/ai/chat"], ["POST", "/api/ghl/permission-check"], ["GET", "/api/authors"], ["GET", "/api/blog/generated/published"]]) assert.equal(isStaffApiPath(method, path), false, path);

const run = (role: string | null) => {
  let status = 0, passed = false;
  const res = { status(code: number) { status = code; return this; }, json() { return this; } };
  staffApiGuard({ method: "GET", path: "/api/sdr/leads", user: role === null ? undefined : { role } } as any, res as any, () => { passed = true; });
  return passed ? "next" : status;
};
assert.deepEqual(["admin", "manager", "agent", null, "merchant", "partner", ""].map(run), ["next", "next", "next", "next", 403, 403, 403]);

// Every route that only asks "is somebody signed in?" must sit in a staff area or be named here on purpose.
const OWN_CHECK = new Set(["ai", "analytics", "auth", "authors", "blog", "contacts", "deals", "equipment-shipments", "merchant", "merchant-applications",
  "merchant-documents", "merchant-mids", "merchant-portal", "merchant-profile", "merchant-profiles", "merchants", "notification-preferences",
  "notifications", "onboarding-steps", "push", "tools"]);
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") && !entry.name.includes(".test.") ? [join(dir, entry.name)] : []);
const loose: string[] = [];
let checked = 0;
for (const file of files(join(process.cwd(), "server"))) {
  for (const match of readFileSync(file, "utf8").matchAll(/\.(get|post|put|patch|delete)\(\s*["'`](\/api\/([^/"'`]+)[^"'`]*)["'`]\s*,\s*isAuthenticated\s*,/g)) {
    checked++;
    if (!OWN_CHECK.has(match[3]) && !isStaffApiPath(match[1].toUpperCase(), match[2])) loose.push(`${match[1]} ${match[2]} (${file})`);
  }
}
assert.ok(checked > 150, `expected to find the sign-in-only routes, found ${checked}`);
assert.deepEqual(loose, [], "add these to a staff area, or list the area here once its handler checks who is asking");
console.log(`staff API boundary: ${checked} sign-in-only routes accounted for`);
process.exit(0);
