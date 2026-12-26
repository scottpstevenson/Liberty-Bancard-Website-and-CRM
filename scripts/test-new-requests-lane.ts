/** Mounted "New requests to review" lane and original-request card with synthetic HTTP. The real authority is tested in test-new-request-review.ts. */
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: "http://localhost/dashboard/deals", pretendToBeVisual: true });
for (const name of ["window", "document", "location", "history", "sessionStorage", "localStorage", "navigator", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent",
  "MutationObserver", "CustomEvent", "DocumentFragment", "NodeFilter", "HTMLInputElement", "HTMLSelectElement", "HTMLButtonElement", "getComputedStyle"]) {
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "window" ? dom.window : (dom.window as any)[name] });
}
for (const key of ["addEventListener", "removeEventListener", "dispatchEvent"]) Object.defineProperty(globalThis, key, { configurable: true, value: (dom.window as any)[key].bind(dom.window) });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });

const { createRoot } = await import("react-dom/client");
const { QueryClientProvider } = await import("@tanstack/react-query");
const { queryClient, transitionProtectedActor } = await import("../client/src/lib/queryClient");
const { NewRequestsLane } = await import("../client/src/components/crm/NewRequestsLane");
const { OriginalRequestCard } = await import("../client/src/components/crm/OriginalRequestCard");
const actor = { id: "lane-manager", email: "lane-manager@example.test", role: "manager", authEpoch: 1, accountVersion: 1, accountState: "active" };
await transitionProtectedActor(actor as any);
queryClient.setDefaultOptions({ queries: { retry: false } });
queryClient.setQueryData(["/api/auth/user"], actor);

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  requestId: `80000000-0000-4000-8000-00000000000${n}`, shortRef: `8000000${n}`, contactId: n, dealId: n, contactName: `Person ${n}`, businessName: `Shop ${n}`, phone: "3055550100",
  email: `person${n}@example.test`, statedVolume: "$25,000–$99,999", source: "Terminal inquiry form", owner: null, createdAt: new Date(Date.now() - 7_200_000).toISOString(),
  contactClass: "unknown", dealClass: "unknown", likelySpam: false, spamReasons: [], possibleTest: false, version: 3, dealOnly: false, rejectedReason: null, ...extra,
});
let rows = [row(1), row(2, { likelySpam: true, spamReasons: ["The business name looks like random letters"] })], canReview = true, failList = false, failApprove = 0;
const writes: Array<{ path: string; body: any }> = [];
(globalThis as any).fetch = async (raw: string, init: RequestInit = {}) => {
  const path = String(raw), body = init.body ? JSON.parse(String(init.body)) : undefined;
  if (path.includes("/auth/user")) return Response.json(actor);
  if (path.includes("/csrf")) return Response.json({ csrfToken: "test" });
  if (path.includes("/preview")) return Response.json({ defaultOwnerEmail: null, items: body.ids.map((id: string) => ({ requestId: id, row: rows.find((item) => item.requestId === id) ?? null, blocked: null,
    changes: ["The deal appears in the Pipeline"], companies: id.endsWith("1") ? [{ id: 44, name: "Shop 1 LLC", match: "name", approved: true }] : [] })) });
  if (init.method === "POST") {
    writes.push({ path, body });
    if (path.endsWith("/approve") && failApprove-- > 0) return Response.json({ message: "This request changed. Refresh the list." }, { status: 409 });
    return Response.json({ requestId: "x", decision: "approved", contactId: 1, dealIds: [1], companyId: 44, owner: body.ownerEmail ?? null, taskId: 1, version: 4 });
  }
  if (path.includes("/records/staff")) return Response.json([{ id: "a", name: "Avery Stone", email: "avery@example.test", role: "agent" }]);
  if (path.includes("/original-request")) return Response.json(path.endsWith("=1")
    ? { canOpen: true, data: [{ requestId: row(1).requestId, shortRef: "80000001", source: "Website inquiry form", receivedAt: "2026-12-23T12:00:00Z", submittedEmail: "person1@example.test", answers: [{ label: "Business", value: "Shop 1" }] }] }
    : { canOpen: true, data: [] });
  if (failList) return Response.json({ message: "unavailable" }, { status: 503 });
  return Response.json({ data: rows, total: rows.length, canReview, defaultOwnerEmail: null });
};

const root = createRoot(document.getElementById("root")!);
let checks = 0;
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const text = () => document.body.textContent ?? "";
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
/** Waits for the page to finish loading or saving instead of for a fixed time, so a busy machine cannot change the result. */
const flush = async () => {
  await tick(); await tick();
  for (let tries = 0; tries < 300 && (document.querySelector(".animate-pulse") || /Loading staff…|Saving…/.test(text())); tries++) await tick();
};
const button = (label: string) => [...document.querySelectorAll<HTMLElement>("button,a")].find((item) => (item.getAttribute("aria-label") ?? item.textContent) === label);
const click = async (item: HTMLElement | null | undefined, name: string) => { assert.ok(item, name); await act(async () => item!.click()); await flush(); };
const choose = async (selector: string, value: string) => { await act(async () => {
  const item = document.querySelector<HTMLSelectElement>(selector); assert.ok(item, selector);
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")!.set!.call(item, value); item!.dispatchEvent(new Event("change", { bubbles: true }));
}); await flush(); };
const show = async (content: React.ReactNode) => {
  await act(async () => root.render(React.createElement("div"))); queryClient.removeQueries({ queryKey: ["/api/crm/new-requests"] });
  await act(async () => root.render(React.createElement(QueryClientProvider, { client: queryClient }, content))); await flush(); await flush();
};

await show(React.createElement(NewRequestsLane, { variant: "pipeline" }));
ok(text().includes("New requests to review (2)"), "The lane states how many requests wait");
for (const shown of ["Shop 1", "Person 1", "(305) 555-0100", "person1@example.test", "$25,000–$99,999", "Terminal inquiry form", "2 h"]) ok(text().includes(shown), `Each lead shows ${shown}`);
ok(text().includes("Possible spam"), "A likely spam request is marked, not removed");

await click(button("Approve and assign Shop 1"), "approve button");
ok(text().includes("The deal appears in the Pipeline"), "The dialog previews the change first");
const confirm = () => document.querySelector<HTMLButtonElement>('[data-testid="button-new-request-confirm"]');
ok(confirm()!.disabled && !writes.length, "Nothing is saved before an owner is chosen");
ok([...document.querySelectorAll("select")].some((item) => item.value === "existing:44"), "An exact company match is offered first");
await choose('[data-testid="select-new-request-owner"]', "avery@example.test");
failApprove = 1;
await click(confirm(), "confirm");
ok(text().includes("This request changed. Refresh the list."), "A refused approval explains why and keeps the form open");
await click(confirm(), "confirm again");
ok(writes.length === 2 && writes[0].path.endsWith(`/${row(1).requestId}/approve`), "The approval goes to the chosen request");
assert.deepEqual({ ...writes[1].body, idempotencyKey: "key" }, { ownerEmail: "avery@example.test", idempotencyKey: "key", expectedVersion: 3, company: { mode: "existing", companyId: 44 } }); checks++;
ok(writes[0].body.idempotencyKey === writes[1].body.idempotencyKey, "Trying again reuses the same command key");
ok(!document.querySelector('[role="dialog"]') && text().includes("1 request approved and assigned to Avery Stone"), "The result is confirmed in the lane");
ok((document.activeElement as HTMLElement)?.dataset?.testid === "text-new-requests-result", "Focus moves to the result, because the row that was decided is gone");

await show(React.createElement(NewRequestsLane, { variant: "page" }));
ok([...document.querySelectorAll("th")].some((item) => item.textContent === "Received") && text().includes("2 hr ago") && !/Age/.test(document.querySelector("thead")?.textContent ?? ""), "The table says when each request was received");
await click(document.querySelector<HTMLElement>('[aria-label="Select all requests on this page"]'), "select all");
await click(document.querySelector<HTMLElement>('[data-testid="button-review-selected"]'), "review selection");
ok(text().includes("Approve and assign 2 requests"), "A selection is reviewed together before anything changes");

rows = [row(1, { dealOnly: true, contactClass: "production" })];
await show(React.createElement(NewRequestsLane, { variant: "page" }));
ok(text().includes("Deal not in Pipeline yet") && !text().includes("Deal still hidden"), "An approved contact whose deal still waits says so in plain words");

canReview = false;
await show(React.createElement(NewRequestsLane, { variant: "page" }));
ok(text().includes("Shop 1") && !button("Approve and assign Shop 1") && !document.querySelector('[role="checkbox"]'), "Without review rights the list is read-only");
canReview = true; failList = true;
await show(React.createElement(NewRequestsLane, { variant: "pipeline" }));
ok(text().includes("New requests could not be loaded") && button("Try again"), "A failed read is stated and can be retried");
failList = false; rows = [];
await show(React.createElement(NewRequestsLane, { variant: "pipeline" }));
ok(!document.querySelector('[data-testid="new-requests-lane"]'), "The Pipeline lane disappears when nothing waits");

await show(React.createElement(OriginalRequestCard, { contactId: 1 }));
ok(text().includes("Original request") && text().includes("Shop 1") && text().includes("Website inquiry form") && button("Open request 80000001"), "The original answers, source and link are shown");
await show(React.createElement(OriginalRequestCard, { contactId: 2 }));
ok(!document.querySelector('[data-testid="card-original-request"]'), "A record without a website request shows no card");

await act(async () => root.unmount());
queryClient.clear();
dom.window.close();
console.log(`PASS ${checks} new-request lane checks`);
