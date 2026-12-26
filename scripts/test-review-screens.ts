/** Mounted screens with synthetic HTTP: a proposal is saved to its own deal, a cleared goal is cleared, and typed text is not thrown away unasked. */
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: "http://localhost/dashboard/statement-review", pretendToBeVisual: true });
for (const name of ["window", "document", "location", "history", "sessionStorage", "localStorage", "navigator", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent",
  "MutationObserver", "CustomEvent", "DocumentFragment", "NodeFilter", "HTMLInputElement", "HTMLSelectElement", "HTMLButtonElement", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"]) {
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "window" ? dom.window : (dom.window as any)[name] });
}
for (const key of ["addEventListener", "removeEventListener", "dispatchEvent"]) Object.defineProperty(globalThis, key, { configurable: true, value: (dom.window as any)[key].bind(dom.window) });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: (run: () => void) => setTimeout(run, 0), cancelAnimationFrame: clearTimeout, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });

const { createRoot } = await import("react-dom/client");
const { QueryClientProvider } = await import("@tanstack/react-query");
const { queryClient, transitionProtectedActor } = await import("../client/src/lib/queryClient");
const { default: StatementReview } = await import("../client/src/pages/dashboard/StatementReview");
const { default: Executive } = await import("../client/src/pages/dashboard/Executive");
const { ProposalNextStep } = await import("../client/src/components/public/ProposalNextStep");
const { default: WinLoss } = await import("../client/src/pages/dashboard/WinLoss");
const actor = { id: "screen-admin", email: "screen-admin@example.test", role: "admin", authEpoch: 1, accountVersion: 1, accountState: "active" };
await transitionProtectedActor(actor as any);
queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
queryClient.setQueryData(["/api/auth/user"], actor);

const plan = { name: "Plan", shortName: "interchangePlus", headline: "", effectiveRate: "2%", monthlyFees: 1, monthlySavings: 1, annualSavings: 12, savingsPercent: 1, howItWorks: "", pros: [], cons: [], bestFor: "", libertyMarginBps: 1, libertyMonthlyRevenue: 1 };
const proposal = (merchantName: string) => ({ merchantName, generatedAt: "2026-12-20T12:00:00Z", currentState: { monthlyVolume: 1, effectiveRate: "3%", monthlyFees: 1, annualFees: 12, avgTicket: 1, topIssues: [] },
  plans: [plan], recommendedPlan: "interchangePlus", recommendedReason: "Because", urgencyCtas: [], complianceDisclaimer: "", feeBreakdown: { currentInterchange: "", currentMarkup: "", currentMonthlyFees: "", currentPciFees: "", hiddenFees: [] } });
const deals = [11, 22].map((id) => ({ id, name: `Deal ${id}`, stage: "Statement Received", contactId: null, savingsProposal: proposal(`Merchant ${id}`) }));
const writes: Array<{ path: string; body: any }> = [];
let acceptStatus = 500;
(globalThis as any).fetch = async (raw: string, init: RequestInit = {}) => {
  const path = String(raw), body = init.body ? JSON.parse(String(init.body)) : undefined;
  if (path.includes("/auth/user")) return Response.json(actor);
  if (path.includes("/csrf")) return Response.json({ csrfToken: "test" });
  if (path.endsWith("/accept")) { writes.push({ path, body }); return Response.json({}, { status: acceptStatus }); }
  if (init.method && init.method !== "GET") { writes.push({ path, body }); return Response.json(path.includes("edit-proposal") ? { proposal: { ...proposal("Merchant 11"), recommendedReason: body.recommendedReason } } : { ok: true, goals: [] }); }
  if (path.startsWith("/api/deals")) return Response.json({ data: deals, total: 2 });
  if (path.startsWith("/api/contacts")) return Response.json({ data: [], total: 0 });
  if (path.startsWith("/api/executive/goals")) return Response.json([{ id: 1, key: "weekly_deals", value: "10", periodType: "weekly" }, { id: 2, key: "gross_margin_pct", value: "0", periodType: "weekly" }]);
  if (path.startsWith("/api/executive/snapshot")) return Response.json({ asOf: "2026-12-24T12:00:00Z", snapshot: { weekStart: "2026-12-21", weekEnd: "2026-12-27", closedWonRevenue: 0, prevClosedWonRevenue: 0, grossProfit: 0, netProfit: 0,
    prevGrossMarginPct: 0, pipelineValue: 0, pipelineByStageSummary: [], newDealsClosed: 0, prevDealsClosed: 0, proposalsSent: 0, statementsReceived: 0, meetingsBooked: 0, perRepBreakdown: [], goalsVsActuals: [],
    basis: { wonDeals: 0, wonVolumeMissing: 0, wonGrossMissing: 0, wonNetMissing: 0, prevWonDeals: 0, prevWonVolumeMissing: 0, prevWonGrossMissing: 0, openDeals: 0, openValueMissing: 0, activityDays: 0 } } });
  return Response.json([]);
};
const host = document.getElementById("root")!, settle = () => act(async () => { for (let n = 0; n < 6; n++) await new Promise((r) => setTimeout(r, 15)); });
const get = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const click = async (el: HTMLElement) => { assert.ok(el, "control is on screen"); await act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true })); }); await settle(); };
const type = async (el: HTMLElement, value: string) => { await act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value); el.dispatchEvent(new window.Event("input", { bubbles: true })); }); };
const mount = async (Page: any) => { const root = createRoot(host); await act(async () => { root.render(React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(Page))); }); await settle(); return () => act(async () => root.unmount()); };

window.history.replaceState(null, "", "/dashboard/statement-review?statementView=proposals");
let leave = await mount(StatementReview);
await click(get("button-view-deal-22")); assert.match(get("text-proposal-merchant").textContent!, /Merchant 22/);
await click(get("button-view-deal-11")); assert.match(get("text-proposal-merchant").textContent!, /Merchant 11/);
for (const reason of ["First edit", "Second edit"]) {
  await click(get("button-edit-proposal")); await type(get("input-edit-recommendation-reason"), reason); await click(get("button-save-proposal-edits"));
}
assert.deepEqual(writes.map((w) => [w.path, w.body.recommendedReason]), [["/api/deals/11/edit-proposal", "First edit"], ["/api/deals/11/edit-proposal", "Second edit"]], "each save goes to the deal on screen");
await click(get("button-edit-proposal")); await type(get("input-edit-recommendation-reason"), "Unsaved"); await click(get("button-view-deal-22"));
assert.equal(get("card-edit-mode"), null, "one merchant's half-finished edit never carries over to another");
await leave(); writes.length = 0;

leave = await mount(Executive);
await click([...document.querySelectorAll("button")].find((b) => b.textContent === "Set goals")!);
const goal = document.getElementById("goal-weekly_deals") as HTMLInputElement;
assert.equal(goal.value, "10"); assert.equal((document.getElementById("goal-gross_margin_pct") as HTMLInputElement).value, "", "a cleared goal reads as blank");
await type(goal, ""); await click([...document.querySelectorAll("button")].find((b) => b.textContent === "Save goals")!);
assert.deepEqual(writes[0]?.body, [{ key: "weekly_deals", value: 0, periodType: "weekly" }], "clearing a goal is saved");
await leave(); writes.length = 0;

leave = await mount(WinLoss);
let asked = 0, answer = false; window.confirm = () => { asked++; return answer; };
const open = async () => click([...document.querySelectorAll("button")].find((b) => /add entry|add competitor/i.test(b.textContent!))!);
const cancel = () => click([...document.querySelectorAll("button")].find((b) => b.textContent === "Cancel")!);
await open(); await cancel(); assert.equal(asked, 0, "nothing typed, nothing asked");
await open(); await type(document.getElementById("competitorName")!, "Other processor"); await cancel();
assert.equal(asked, 1); assert.equal((document.getElementById("competitorName") as HTMLInputElement).value, "Other processor", "the text stays when the person says no");
answer = true; await cancel(); assert.equal(document.getElementById("competitorName"), null);
await leave();
leave = await mount(() => {
  const [accepted, setAccepted] = React.useState(false);
  return React.createElement(ProposalNextStep, { token: "test-token", accepted, choosing: true, plan: { name: "Flat rate", shortName: "flatRate" }, onAccepted: () => setAccepted(true) });
});
assert.match(get("text-accepting-plan").textContent!, /Flat rate/, "the plan being accepted is named beside the button");
await click(get("button-accept-proposal")); assert.match(get("text-accept-error").textContent!, /was not saved/, "a refused acceptance says so");
assert.equal(get("text-proposal-accepted"), null, "and is never shown as accepted");
acceptStatus = 200; await click(get("button-accept-proposal"));
assert.match(get("text-proposal-accepted").textContent!, /Proposal accepted/); assert.equal(get("button-accept-proposal"), null, "an accepted proposal cannot be accepted again");
assert.deepEqual(writes.map((w) => w.body), [{ plan: "flatRate" }, { plan: "flatRate" }], "one request for each click, with the plan on screen");
await leave(); writes.length = 0;

console.log("PASS customers can accept a proposal; proposals save to their own deal, cleared goals clear, and typed text is kept until the person agrees");
process.exit(0);
