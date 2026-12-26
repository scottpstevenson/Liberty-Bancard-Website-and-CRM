/** Shared CRM parts: merchant steps, notice button, filter buttons, page tabs and named progress bars. No server, database or provider calls. */
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";
import { MERCHANT_ONBOARDING_STAGE_KEYS, ONBOARDING_STAGES } from "../shared/schema";
import { MERCHANT_STEPS, STEP_OF_TASK, merchantProgress, showSetupChecklist, stepOfNamedRow, type MerchantProgressInput } from "../shared/merchant-progress";

const read = (input: MerchantProgressInput) => { const p = merchantProgress(input); return [p.current, p.outcome, p.steps.map(s => s.state[0]).join("")]; };
// d = done, c = current, u = upcoming, s = stopped
assert.deepEqual(read({}), [null, "unknown", "uuuu"], "nothing on record is never guessed");
assert.deepEqual(read({ dealStage: "Something new" }), [null, "unknown", "uuuu"]);
assert.deepEqual(read({ dealStage: "constructor", applicationStatus: "toString" }), [null, "unknown", "uuuu"]);
assert.deepEqual(read({ dealStage: "Contract Sent" }), ["application", "in_progress", "cuuu"], "agreements belong to Application");
assert.deepEqual(read({ dealStage: "Application Started", applicationStatus: "submitted" }), ["underwriting", "in_progress", "dcuu"]);
assert.deepEqual(read({ dealStage: "Approved" }), ["boarding", "in_progress", "ddcu"], "approval ends Underwriting");
assert.deepEqual(read({ dealStage: "Terminal Ordered" }), ["boarding", "in_progress", "ddcu"], "the terminal belongs to Boarding & Activation");
assert.deepEqual(read({ hasMerchantId: true }), ["boarding", "in_progress", "ddcu"], "a merchant ID alone is not live");
assert.deepEqual(read({ boardingStatus: "queued" }), [null, "unknown", "uuuu"], "a queued attempt proves nothing");
assert.deepEqual(read({ dealStage: "Active (7 Days)" }), ["live", "live", "dddd"]);
assert.deepEqual(read({ dealStage: "Contract Sent", accountStatus: "active" }), ["live", "live", "dddd"], "lagging records never move a merchant back");
assert.deepEqual(read({ accountStatus: "suspended" }), [null, "unknown", "uuuu"], "suspended does not mean live");
assert.deepEqual(read({ applicationStatus: "declined" }), ["underwriting", "declined", "dsuu"]);
assert.deepEqual(read({ applicationStatus: "withdrawn" }), ["application", "withdrawn", "suuu"]);
assert.deepEqual(read({ dealStage: "Approved", boardingStatus: "declined" }), ["boarding", "declined", "ddsu"]);
assert.deepEqual(read({ dealStage: "Cancelled" }), [null, "closed", "uuuu"]);
assert.deepEqual(read({ dealStage: "Cancelled", applicationStatus: "approved" }), ["boarding", "closed", "ddsu"]);
for (const stage of ONBOARDING_STAGES) assert.notEqual(merchantProgress({ dealStage: stage }).outcome, "unknown", `${stage} belongs to a step`);
assert.deepEqual(Object.keys(STEP_OF_TASK), [...MERCHANT_ONBOARDING_STAGE_KEYS], "every staff task sits inside one step");
assert.deepEqual([...new Set(Object.values(STEP_OF_TASK))], [...MERCHANT_STEPS], "tasks follow the order of the steps");
assert.equal(stepOfNamedRow(" Terminal Ordered "), "boarding"); assert.equal(stepOfNamedRow("Call the owner"), null);
assert.equal(showSetupChecklist(merchantProgress({ accountStatus: "active" })), false); assert.equal(showSetupChecklist(merchantProgress({})), true);

const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/dashboard", pretendToBeVisual: true });
for (const n of ["window", "document", "navigator", "HTMLElement", "HTMLSelectElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "FocusEvent", "CustomEvent", "MutationObserver", "DocumentFragment", "NodeFilter", "getComputedStyle"])
  Object.defineProperty(globalThis, n, { configurable: true, value: n === "window" ? dom.window : (dom.window as any)[n] });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) });
const { createRoot } = await import("react-dom/client");
const { Progress } = await import("../client/src/components/ui/progress");
const { Toast, ToastClose, ToastProvider, ToastViewport } = await import("../client/src/components/ui/toast");
const { FilterButtons } = await import("../client/src/components/crm/FilterButtons");
const { PageTabs } = await import("../client/src/components/crm/PageTabs");
const { MerchantProgress } = await import("../client/src/components/crm/MerchantProgress");
const { initialsOf } = await import("../client/src/components/crm/PersonAvatar");
assert.equal(initialsOf("Ana Maria de la Cruz"), "AC"); assert.equal(initialsOf("sam@example.test"), "S"); assert.equal(initialsOf(""), "–");
assert.equal(initialsOf("(Test) Rep"), "TR");

const root = createRoot(document.getElementById("root")!), $ = (s: string) => document.querySelector<HTMLElement>(s), all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
let picked = "";
try {
  const h = React.createElement as (type: any, props?: any, ...children: any[]) => React.ReactElement;
  await act(async () => root.render(h(React.Fragment, null,
    h(Progress, { label: "Goal", value: 140, "data-testid": "over" }), h(Progress, { label: "Goal", value: Number.NaN, "data-testid": "nan" }),
    h(ToastProvider, null, h(Toast, { open: true }, h(ToastClose)), h(ToastViewport)),
    h(FilterButtons, { label: "Status", value: "open", onChange: (v: string) => { picked = v; }, options: [{ value: "open", label: "Open", count: 2 }, { value: "all", label: "All", testId: "all" }] }),
    h(PageTabs, { label: "Sections", value: "b", onChange: (v: string) => { picked = v; }, tabs: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }, h("p", { id: "panel" }, "B content")),
    h(MerchantProgress, { progress: merchantProgress({ dealStage: "Approved" }) }), h(MerchantProgress, { compact: true, testId: "compact", progress: merchantProgress({ applicationStatus: "declined" }) }))));
  assert.equal($('[data-testid="over"]')?.getAttribute("aria-valuenow"), "100"); assert.equal($('[data-testid="nan"]')?.getAttribute("aria-valuenow"), "0");
  assert.equal($('[data-testid="over"]')?.getAttribute("aria-label"), "Goal");
  const close = $("[toast-close]")!; assert.equal(close.getAttribute("aria-label"), "Close notice"); assert.match(close.className, /h-11 w-11/); assert.doesNotMatch(close.className, /opacity-0/);
  assert.deepEqual(all('[role="group"][aria-label="Status"] button').map(b => b.getAttribute("aria-pressed")), ["true", "false"]);
  await act(async () => $('[data-testid="all"]')!.click()); assert.equal(picked, "all");
  for (const tab of all('[role="tab"]')) assert.ok(document.getElementById(tab.getAttribute("aria-controls")!), "every tab points at a panel that exists");
  assert.equal(all("#panel").length, 1); assert.equal($('[role="tab"][aria-selected="true"]')?.textContent, "B");
  assert.deepEqual(all('[data-testid="merchant-progress"] li').map(li => li.dataset.state), ["done", "done", "current", "upcoming"]);
  assert.equal(all('[aria-current="step"]').length, 1); assert.match($('[data-testid="compact"]')!.textContent!, /Declined at Underwriting/);
  console.log("PASS shared CRM parts and merchant steps");
} finally { await act(async () => root.unmount()); dom.window.close(); }
