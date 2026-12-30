/** The server's list of app addresses must match App.tsx, or a real page would answer 404. Run: npx tsx scripts/test-client-routes.ts */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLIENT_ROUTES, isClientRoute } from "../shared/client-routes";

const app = readFileSync("client/src/App.tsx", "utf8");
const inApp = new Set([...app.matchAll(/<Route\s+path="(\/[^"]*)"/g)].map((m) => m[1]).filter((p) => !/^\/(dashboard|mobile)(\/|$)/.test(p)));
assert.deepEqual([...inApp].sort(), [...CLIENT_ROUTES].sort());
// A <Route path={...}> or a differently ordered attribute would escape the check above.
assert.equal([...app.matchAll(/<Route\b(?!\s+path="|\s+component=|>)/g)].length, 0, "A <Route> in App.tsx is written in a form this check cannot read");
for (const path of ["/", "/estimate", "/estimate/", "/Shop", "/blog/any-post", "/proposal/abc123", "/dashboard", "/dashboard/anything/here", "/mobile/tasks"]) assert.equal(isClientRoute(path), true, path);
for (const path of ["/nope", "/estimate/extra", "/dashboards", "/wp-login.php", "/api/none", "/blog/a/b"]) assert.equal(isClientRoute(path), false, path);
console.log(`Client route list matches App.tsx (${CLIENT_ROUTES.length} addresses).`);
