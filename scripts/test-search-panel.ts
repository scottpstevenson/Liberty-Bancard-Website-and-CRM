/** Search panel: closing keeps filters, "See all" opens one type, and a failure is never shown as "no results". */
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/dashboard", pretendToBeVisual: true });
for (const name of ["window", "document", "location", "history", "sessionStorage", "localStorage", "navigator", "HTMLElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "MutationObserver", "CustomEvent", "DocumentFragment", "NodeFilter", "HTMLInputElement", "getComputedStyle"])
  Object.defineProperty(globalThis, name, { configurable: true, value: name === "window" ? dom.window : (dom.window as any)[name] });
for (const name of ["addEventListener", "removeEventListener", "dispatchEvent"]) Object.defineProperty(globalThis, name, { configurable: true, value: (dom.window as any)[name].bind(dom.window) });
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as any;

const { createRoot } = await import("react-dom/client");
const { QueryClientProvider } = await import("@tanstack/react-query");
const { queryClient, transitionProtectedActor } = await import("../client/src/lib/queryClient");
const { default: UniversalSearch } = await import("../client/src/components/UniversalSearch");
const actor = { id: "search-panel", role: "admin", email: "search-panel@example.test", accountVersion: 1, authEpoch: 0, accountState: "active" };
await transitionProtectedActor(actor as any);
queryClient.setDefaultOptions({ queries: { retry: false, gcTime: 0 } });
queryClient.setQueryData(["/api/auth/user"], actor);

let checks = 0, broken = false;
const ok = (value: unknown, what: string) => { assert.ok(value, what); checks++; };
const urls: string[] = [];
const contact = (id: number) => ({ type: "contact", id, title: `Dana ${id}`, subtitle: "Harbor Bakery", href: `/dashboard/contacts/${id}` });
globalThis.fetch = (async (input: unknown) => {
  const url = String(input); urls.push(url);
  if (broken) return new Response("<!DOCTYPE html><title>502 Bad Gateway</title>", { status: 502 });
  if (url.includes("/advanced")) return Response.json({ contacts: Array.from({ length: 14 }, (_, n) => ({ id: n + 1, firstName: "Dana", lastName: String(n + 1) })), deals: [], tickets: [], tasks: [] });
  return url.includes("type=contact")
    ? Response.json({ results: Array.from({ length: 9 }, (_, n) => contact(n + 1)), more: [] })
    : Response.json({ results: Array.from({ length: 5 }, (_, n) => contact(n + 1)), more: ["contact"] });
}) as typeof fetch;

const root = createRoot(document.getElementById("root")!);
const wait = (ms = 40) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const at = <T extends HTMLElement>(id: string) => document.querySelector<T>(`[data-testid="${id}"]`);
const click = async (id: string) => { assert.ok(at(id), id); await act(async () => at(id)!.click()); await wait(); };
const type = async (id: string, value: string) => { await act(async () => {
  const input = at<HTMLInputElement>(id)!; input.focus();
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}); };
try {
  await act(async () => root.render(React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(UniversalSearch))));
  await type("input-universal-search", "dana"); await wait(400);
  ok(document.querySelectorAll('[data-testid^="search-result-contact-"]').length === 5 && at("button-search-see-all-contact"), "Five people and a way to see all of them");
  await click("button-search-see-all-contact"); await wait(60);
  ok(document.querySelectorAll('[data-testid^="search-result-contact-"]').length === 9 && !at("button-search-see-all-contact"), "See all lists every person");
  await click("button-search-back"); await wait(400);
  ok(!urls.at(-1)!.includes("type=") && document.querySelectorAll('[data-testid^="search-result-contact-"]').length === 5, "Back returns to all types");
  broken = true; await type("input-universal-search", "dana b"); await wait(400);
  const failure = at("text-no-results")?.textContent ?? "";
  ok(failure && !/Nothing matches|DOCTYPE|502|Bad Gateway/.test(failure), "A failed search says so in plain words");
  broken = false;

  await click("button-advanced-search");
  await type("input-advanced-assigned-to", "Avery"); await click("button-run-advanced-search"); await wait(60);
  ok(urls.at(-1)!.includes("assignedTo=Avery"), "The owner filter is sent");
  ok(document.querySelectorAll('[data-testid^="advanced-result-contacts-"]').length === 10, "Ten are listed first");
  await click("button-advanced-see-all-contacts");
  ok(document.querySelectorAll('[data-testid^="advanced-result-contacts-"]').length === 14, "See all lists the rest");
  await click("button-close-advanced");
  ok(!at("input-advanced-assigned-to"), "Close closes the panel");
  ok(/1 filter set/.test(at("button-advanced-search")!.getAttribute("aria-label")!), "The closed panel says a filter is still set");
  await click("button-advanced-search");
  ok(at<HTMLInputElement>("input-advanced-assigned-to")!.value === "Avery", "Closing did not clear the filter");
  ok(document.querySelector('[data-testid^="advanced-result-contacts-"]'), "The results are still there");
  await click("button-clear-advanced");
  ok(at<HTMLInputElement>("input-advanced-assigned-to")!.value === "" && !document.querySelector('[data-testid^="advanced-result-contacts-"]'), "Clear filters clears them and leaves the panel open");
  broken = true; await type("input-advanced-assigned-to", "Avery"); await click("button-run-advanced-search"); await wait(60);
  ok(at("text-advanced-problem")?.textContent && !at("text-no-advanced-results"), "A failed advanced search says so");
  console.log(`PASS ${checks} search panel checks`);
} finally { await act(async () => root.unmount()); queryClient.clear(); dom.window.close(); }
process.exit(0);
