/**
 * W-C public forms and CRM handoff: mounted-browser acceptance.
 *
 * The compiled production client (dist/public) is driven like a visitor and like staff, against the real public, Lead Ops and
 * statement-handoff route handlers on a disposable database with deny-by-default egress and the global outbound pause in force.
 * There is no queue consumer in this process, so every accepted statement is retained and deferred, and every surface must
 * say so truthfully. Unregistered APIs answer 501.
 *
 * Fault injection is browser-side only (a fetch/XHR wrapper that runs the REAL request and then loses or rewrites the answer,
 * or a status-read failure), so every ambiguous-response case is a request the server really processed. Nothing is sent: no
 * provider is configured, transports are denied and no worker runs.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { stage3BHttpFixture } from "../fixtures/stage3-b-http";
import { privateStage3Browser } from "../fixtures/private-stage3-browser";
import { verifyCandidateIdentity } from "../fixtures/candidate-build-identity";

await verifyCandidateIdentity();
const dir = "generated-artifacts/public-wc-intake-browser";
const clientRoot = path.resolve("dist/public");
await mkdir(dir, { recursive: true });

process.env.APP_URL = "https://libertybancard.com";
// The public lead limiter allows 10 submissions per caller address and this fixture's browser always arrives from loopback. The confirmed-save
// steps run as separate visitors by naming a caller address here (null = the real socket address, as in every other step). Test fixture only.
let callerAddress: string | null = null;
const h = await stage3BHttpFixture(async (app) => {
  app.use((req, _res, next) => { if (callerAddress) Object.defineProperty(req, "ip", { value: callerAddress, configurable: true }); next(); });
  (await import("../../server/routes/public")).registerPublicRoutes(app);
  (await import("../../server/routes/lead-ops")).registerLeadOpsRoutes(app);
  (await import("../../server/routes/boarding")).registerBoardingRoutes(app);
  (await import("../../server/routes/analytics")).registerAnalyticsRoutes(app);
  app.use("/api", (_req, res) => res.status(501).json({ message: "Source not registered in this isolated intake fixture" }));
  const { static: serveStatic } = await import("express");
  app.use((req, res, next) => serveStatic(clientRoot)(req, res, next));
  app.use((_req, res) => res.sendFile("index.html", { root: clientRoot }));
}, undefined, { backgroundProfile: "off" });

const checks: string[] = [];
const check = (value: unknown, message: string) => { assert.ok(value, message); checks.push(message); console.log(`✓ [WCB-${String(checks.length).padStart(2, "0")}] ${message}`); };
const settle = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));
const exceptionsByActor: Record<string, string[]> = {};
let b: Awaited<ReturnType<typeof privateStage3Browser>> | undefined;
let actor = "";
const count = async (sql: string, params: unknown[] = []) => Number((await h.pool.query(sql, params)).rows[0].n);

const failures: string[] = [];
const step = async (name: string, fn: () => Promise<void>) => {
  try { await fn(); } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).split("\n")[0].slice(0, 400);
    failures.push(`${name}: ${message}`);
    console.log(`✗ [${name}] ${message}`);
    await b?.screenshot(`failed-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`).catch(() => {});
  }
};
const until = async (fn: () => Promise<boolean>, label: string, tries = 80) => {
  for (let i = 0; i < tries; i++) { if (await fn()) return; await settle(250); }
  await b?.screenshot("failure").catch(() => {});
  throw new Error(`Timed out: ${label}`);
};
const present = (selector: string) => b!.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].some(e=>e.getClientRects().length>0)`) as Promise<boolean>;
const text = (selector: string) => b!.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`) as Promise<string>;
const tid = (id: string) => `[data-testid="${id}"]`;

/** Browser-side fault injection. The wrapper always performs the REAL request first, so the server really processed it. */
const FAULT_SCRIPT = `(() => {
  const realFetch = window.fetch.bind(window);
  const fault = () => sessionStorage.getItem('__wc_fault') || '';
  // Evidence counters kept in the tab's session so they survive reloads: every public POST the page sends, and every conversion event it
  // hands to gtag (a no-op recorder, so no analytics provider is ever contacted).
  const bump = (name, value) => { try { const list = JSON.parse(sessionStorage.getItem(name) || '[]'); list.push(value); sessionStorage.setItem(name, JSON.stringify(list)); } catch (e) { /* storage unavailable */ } };
  window.gtag = function () { const a = arguments; const p = a[2] || {}; bump('__wc_events', [String(a[0]), String(a[1]), String(p.form_name || p.event_label || '')]); };
  window.fetch = async (input, init) => {
    const mode = fault();
    const raw = typeof input === 'string' ? input : input.url;
    const pathname = new URL(raw, location.href).pathname;
    const method = String((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    if (method === 'POST' && /\\/api\\/public\\//.test(pathname)) bump('__wc_posts', pathname);
    if (mode && method === 'POST' && /\\/api\\/public\\/(get-started|support)$/.test(pathname)) {
      if (mode === 'lose-post') { await realFetch(input, init); throw new TypeError('Failed to fetch'); }
      if (mode === 'mangle-post') {
        const real = await realFetch(input, init);
        const body = await real.clone().json();
        return new Response(JSON.stringify({ success: true, requestReceipt: body.requestReceipt, status: 'processing' }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
    }
    const status = /^status-(\\d{3})$/.exec(mode);
    if (status && method === 'GET' && /\\/api\\/public\\/inbound-requests\\/[^/]+\\/status$/.test(pathname)) {
      return new Response('{"message":"fixture"}', { status: Number(status[1]), headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  };
  const realAdd = XMLHttpRequest.prototype.addEventListener;
  XMLHttpRequest.prototype.addEventListener = function (type, listener, options) {
    if (type === 'load' && fault() === 'lose-upload') {
      return realAdd.call(this, 'load', () => { this.dispatchEvent(new Event('error')); }, options);
    }
    // hold-response: the real request completes on the server, but the page never sees the answer (it is still awaiting it).
    if (type === 'load' && fault() === 'hold-response') {
      return realAdd.call(this, 'load', () => {}, options);
    }
    return realAdd.call(this, type, listener, options);
  };
  const realSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    // hold-upload: the bytes never leave the browser, so the page stays mid-transfer until it is reloaded.
    if (fault() === 'hold-upload') return;
    if (fault() === 'fail-upload' || fault() === 'conflict-upload') {
      // The real request still runs and the server really saves; only the answer the page sees is replaced.
      const failing = fault() === 'fail-upload';
      Object.defineProperty(this, 'status', { configurable: true, get() { return failing ? 400 : 409; } });
      Object.defineProperty(this, 'responseText', { configurable: true, get() { return failing ? '{"error":"STATEMENT_UPLOAD_FAILED"}' : '{"error":"IDEMPOTENCY_KEY_CONFLICT"}'; } });
    }
    if (fault() === 'mangle-upload') {
      const xhr = this;
      const getter = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText').get;
      Object.defineProperty(xhr, 'responseText', { configurable: true, get() {
        try { const json = JSON.parse(getter.call(xhr)); delete json.reference; delete json.statementProcessing; return JSON.stringify(json); } catch { return ''; }
      } });
    }
    return realSend.call(this, body);
  };
})();`;

const open = async (role: "admin" | "manager" | "agent" | "anonymous", nativeZoom?: number) => {
  if (b) { exceptionsByActor[actor] = [...(exceptionsByActor[actor] ?? []), ...b.exceptions]; await b.close(); }
  actor = role;
  const cookie = role === "anonymous" ? "" : h.sessions.get(role)!.cookie;
  b = await privateStage3Browser(h.base, cookie, h.originalFetch, dir, { realInput: true, startupTimeoutMs: 40000, ...(nativeZoom ? { zoom: nativeZoom } : {}) });
  await b.call("Network.setBypassServiceWorker", { bypass: true });
  await b.call("Page.addScriptToEvaluateOnNewDocument", { source: FAULT_SCRIPT });
  // A native browser-zoom run keeps the real window and persisted zoom; a metrics override would replace exactly what is being proven.
  if (!nativeZoom) await b.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.navigate("/upload-statement");
  if (role === "anonymous") {
    // A visitor's first act on a public page: answer the consent banner (declining non-essential cookies), which otherwise covers form controls.
    try { await until(async () => await present(tid("button-cookie-reject")), "consent banner", 40); await b.click(tid("button-cookie-reject")); await settle(300); } catch { /* banner already answered */ }
  }
  await b.evaluate(`localStorage.setItem('liberty_setup_notice_hidden','true');localStorage.setItem('libertycrm_tour_completed','true');localStorage.setItem('prefer_desktop','true')`);
};
const view = async (width: number, theme: "light" | "dark" = "light") => {
  await b!.call("Emulation.setDeviceMetricsOverride", { width, height: width < 500 ? 844 : 900, deviceScaleFactor: 1, mobile: false });
  await b!.evaluate(`localStorage.setItem('liberty-theme',${JSON.stringify(theme)})`);
};
const noPageOverflow = (label: string) => b!.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1").then((ok) => check(ok, `${label}: no horizontal page overflow`));
const fault = (mode: string | null) => b!.evaluate(mode ? `sessionStorage.setItem('__wc_fault',${JSON.stringify(mode)})` : `sessionStorage.removeItem('__wc_fault')`);
const freshForm = async (route: string, readyTestId: string) => {
  await b!.navigate(route);
  await b!.evaluate(`Object.keys(sessionStorage).filter(k=>k.startsWith('lb:public-intake:')).forEach(k=>sessionStorage.removeItem(k))`);
  await b!.navigate(route);
  await until(async () => await present(tid(readyTestId)), `${route} form ready`);
};
const storedIntent = (form: string) => b!.evaluate(`JSON.parse(sessionStorage.getItem('lb:public-intake:${form}')||'null')`) as Promise<{ key: string; receipt: string | null; state: string } | null>;
const pick = (testId: string, value: string) => b!.evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(tid(testId))});const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(s,${JSON.stringify(value)});s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const scrollTo = (selector: string) => b!.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'center'})`);
const press = async (key: string, code: string, vk: number) => {
  await b!.call("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
  await b!.call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
};
const activeId = () => b!.evaluate("document.activeElement?.id || document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName || ''") as Promise<string>;
const contactByEmail = async (email: string) => (await h.pool.query(`SELECT * FROM contacts WHERE lower(email)=lower($1)`, [email])).rows[0];
const requestsFor = async (email: string) => (await h.pool.query(`SELECT r.* FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id WHERE lower(c.email)=lower($1) ORDER BY r.created_at`, [email])).rows;
const shortRef = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();
const reloadPage = async () => {
  const origin = await b!.evaluate("performance.timeOrigin");
  await b!.call("Page.reload", {});
  for (let attempt = 0; attempt < 300; attempt++) {
    try { if (await b!.evaluate(`performance.timeOrigin!==${JSON.stringify(origin)}&&document.readyState==="complete"`)) return; } catch { /* the execution context is replaced during a reload */ }
    await settle(100);
  }
  throw new Error("The reload did not reach a new complete document");
};

const tag = randomUUID().replaceAll("-", "").slice(0, 8);
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"), Buffer.alloc(2048, 0x20)]);
const goodPath = path.join(tmpdir(), `wcb-${tag}-statement.pdf`);
await writeFile(goodPath, PDF);
const otherPath = path.join(tmpdir(), `wcb-${tag}-statement-other.pdf`);
await writeFile(otherPath, Buffer.concat([PDF, Buffer.from("different statement\n")]));
const chooseFile = async (filePath: string) => {
  const { root } = await b!.call("DOM.getDocument", { depth: 1 });
  const { nodeId } = await b!.call("DOM.querySelector", { nodeId: root.nodeId, selector: tid("input-file") });
  assert(nodeId, "File input must exist");
  await b!.call("DOM.setFileInputFiles", { files: [filePath], nodeId });
};
const fillStatement = async (input: { business: string; name: string | null; email: string; phone?: string }) => {
  // Bring the first field into view and let the page's reveal/scroll motion finish so a real pointer lands on a stationary target.
  await scrollTo(tid("input-business-name"));
  await settle(600);
  await b!.set(tid("input-business-name"), input.business);
  if (input.name !== null) await b!.set(tid("input-contact-name"), input.name);
  await b!.set(tid("input-email"), input.email);
  if (input.phone) await b!.set(tid("input-mobile"), input.phone);
};

const outboundEvidence = async () => ({
  sent: await count(`SELECT count(*) n FROM outbound_send_log WHERE status IN ('sent','delivered')`),
  receipts: await count(`SELECT count(*) n FROM inbound_acknowledgements WHERE state IN ('sent','delivered')`),
});

try {
  await h.pool.query("UPDATE users SET tour_completed_at=NOW() WHERE id LIKE $1", [`${h.prefix}%`]);
  const terminalEmail = `wcb-${tag}-terminal@example.com`;
  const generalEmail = `wcb-${tag}-general@example.com`;
  const supportEmail = `wcb-${tag}-support@example.com`;
  const statementEmail = `wcb-${tag}-statement@example.com`;
  const terminalBusiness = `Terminal Cafe ${tag}`;
  const refs: Record<string, string> = {};

  await open("anonymous");

  // ═══ Layout matrix: every public form at every target width ═════════════════════════════════
  await step("Layout", async () => {
    const pages: Array<[string, string, string]> = [
      ["Terminal landing page", "/free-smart-terminal", "form-terminal-inquiry"],
      ["Terminal inquiry", "/get-started?offer=free-terminal", "form-terminal-inquiry"],
      ["General inquiry", "/about-contact", "form-general-inquiry"],
      ["Support", "/support", "form-support"],
      ["Statement review", "/upload-statement", "form-upload-statement"],
    ];
    for (const width of [320, 390, 768, 1024, 1440]) {
      await view(width);
      for (const [label, route, formId] of pages) {
        await b!.navigate(route);
        await until(async () => await present(tid(formId)), `${label} form at ${width}`);
        await settle(250);
        await noPageOverflow(`${label} ${width}px`);
        check(await b!.evaluate(`(()=>{const f=document.querySelector(${JSON.stringify(tid(formId))});const r=f.getBoundingClientRect();return r.left>=-1&&r.right<=window.innerWidth+1})()`), `${label} ${width}px: the form fits inside the viewport`);
        check(await b!.evaluate("document.querySelectorAll('h1').length") === 1, `${label} ${width}px: exactly one page heading`);
      }
    }
    await view(390);
    await b!.navigate("/upload-statement");
    await until(async () => await present(tid("section-upload-form")), "statement form");
    check(await b!.evaluate(`document.querySelector('[data-testid="section-upload-form"]').getBoundingClientRect().top + window.scrollY < window.innerHeight * 2.2`), "Statement review at 390px: the form is reached within two screens (form first, not after the explainer)");
    check(await present(tid("input-mobile")) && /optional/i.test(await b!.evaluate(`document.querySelector('label[for="statement-mobile"]')?.innerText || ''`) as string), "Statement review: the phone field is labelled optional");
    await b!.screenshot("statement-390");
  });

  // ═══ WC-PV01: both statement deep links work on a lazily rendered page ═══════════════════════════
  // The form region must sit under the fixed header (scroll-mt-24 = 96px), the page must actually be scrolled, and the form
  // heading must hold focus. A cold entry, a reload, an in-app link from another page, Back/Forward and a same-page link all
  // reach the same result, for both fragments.
  type AnchorSnapshot = { found: boolean; top: number | null; margin: number; headerBottom: number; scrollY: number; active: string; hash: string; history: number };
  const anchorState = () => b!.evaluate(`(()=>{const r=document.getElementById('statement-review-form');const a=document.activeElement;const fixedHeader=[...document.querySelectorAll('header,nav')].find((e)=>getComputedStyle(e).position==='fixed')||null;return {found:!!r,top:r?Math.round(r.getBoundingClientRect().top):null,margin:r?Math.round(parseFloat(getComputedStyle(r).scrollMarginTop)||0):0,headerBottom:fixedHeader?Math.round(fixedHeader.getBoundingClientRect().bottom):0,scrollY:Math.round(window.scrollY),active:a?(a.id||a.getAttribute('data-testid')||a.tagName):'',hash:location.hash,history:history.length}})()`) as Promise<AnchorSnapshot>;
  // Aligned = the region sits at its own scroll margin, clear of the fixed header, the page really scrolled, and the heading has focus.
  const anchored = (st: AnchorSnapshot) => st.found && st.top !== null && st.margin > 0 && Math.abs(st.top - st.margin) <= 6 && st.top >= st.headerBottom && st.scrollY > 0 && st.active === "statement-form-heading";
  const settleAnchor = async (label: string) => {
    await until(async () => anchored(await anchorState()), `${label}: the form is aligned under the header and its heading has focus`, 24);
    await settle(1800);
    const st = await anchorState();
    check(anchored(st), `${label}: the form stays aligned (${st.top}px from the top, margin ${st.margin}px, header ${st.headerBottom}px) and its heading keeps focus after the page settles`);
    return st;
  };
  const statementFormReady = async (label: string) => until(async () => await present(tid("form-upload-statement")), `${label}: the statement form is rendered`);

  await step("Statement anchors: cold entry and reload", async () => {
    for (const width of [1280, 390]) {
      await view(width);
      for (const alias of ["statement-review-form", "upload-form"]) {
        await b!.navigate("/about-contact");
        await until(async () => await present(tid("form-general-inquiry")), "general inquiry form");
        await b!.navigate(`/upload-statement#${alias}`);
        const historyAtLoad = (await b!.evaluate("history.length")) as number;
        const entered = await settleAnchor(`Cold entry at /upload-statement#${alias}, ${width}px`);
        check(entered.hash === `#${alias}` && entered.history === historyAtLoad, `Cold entry at #${alias}, ${width}px: the address keeps its fragment and the page added no history entry`);
        await reloadPage();
        const reloaded = await settleAnchor(`Reload on #${alias}, ${width}px`);
        check(reloaded.hash === `#${alias}`, `Reload on #${alias}, ${width}px: the address keeps its fragment`);
      }
    }
  });

  await step("Statement anchors: links from other pages, Back and Forward", async () => {
    await view(1280);
    const links: Array<{ label: string; route: string; ready: string; selector: string; history: boolean }> = [
      { label: "General inquiry link", route: "/about-contact", ready: "form-general-inquiry", selector: 'a[href="/upload-statement#statement-review-form"]', history: true },
      { label: "Terminal inquiry link", route: "/get-started?offer=free-terminal", ready: "form-terminal-inquiry", selector: tid("link-terminal-statement-review"), history: true },
      { label: "Support link (full page load)", route: "/support", ready: "form-support", selector: tid("link-support-statement-upload"), history: false },
    ];
    for (const link of links) {
      await b!.navigate(link.route);
      await until(async () => await present(tid(link.ready)), `${link.label}: the originating page`);
      const before = (await b!.evaluate("history.length")) as number;
      await b!.click(link.selector);
      await statementFormReady(link.label);
      const st = await settleAnchor(link.label);
      check(st.hash === "#statement-review-form" && st.history === before + 1, `${link.label}: exactly one history entry was added and the fragment is kept`);
      if (!link.history) continue;
      await b!.evaluate("history.back()");
      await until(async () => await present(tid(link.ready)) && !(await present(tid("form-upload-statement"))), `${link.label}: Back returns to the originating page`);
      await b!.evaluate("history.forward()");
      await statementFormReady(`${link.label} after Forward`);
      const forward = await settleAnchor(`${link.label}: Forward re-enters the statement page`);
      check(forward.hash === "#statement-review-form" && forward.history === st.history, `${link.label}: Forward restored the same fragment without adding an entry`);
    }
  });

  await step("Statement anchors: same-page links and both fragments", async () => {
    for (const width of [1280, 390]) {
      await view(width);
      await b!.navigate("/about-contact");
      await b!.navigate("/upload-statement");
      await statementFormReady(`Same-page links at ${width}px`);
      const before = await anchorState();
      check(before.hash === "", `Same-page links at ${width}px: the page starts without a fragment`);
      await b!.click(tid("link-hero-scroll-cta"));
      const clicked = await settleAnchor(`Hero link at ${width}px`);
      check(clicked.hash === "#statement-review-form" && clicked.history === before.history + 1, `Hero link at ${width}px: the browser recorded one history entry for the fragment`);
      // Back does not move focus by itself, so release it first: what is measured is whether the page pulls focus into the form.
      await b!.evaluate("document.activeElement?.blur()");
      await b!.evaluate("history.back()");
      await until(async () => (await anchorState()).hash === "", `Back from the hero link at ${width}px removes the fragment`);
      await settle(900);
      check((await anchorState()).active !== "statement-form-heading", `Back to the page without a fragment at ${width}px does not pull focus into the form`);
      await b!.evaluate("history.forward()");
      await settleAnchor(`Forward to the fragment at ${width}px`);
      // The fragment is already current: no hashchange fires, so the link itself must restore position and focus.
      await b!.evaluate("document.activeElement?.blur();window.scrollTo(0,document.documentElement.scrollHeight)");
      await settle(300);
      await b!.click(tid("link-closing-cta"));
      await settleAnchor(`Closing link with the fragment already current at ${width}px`);
      await b!.evaluate("document.activeElement?.blur();window.scrollTo(0,0);location.hash='#upload-form'");
      const alias = await settleAnchor(`Switching to #upload-form at ${width}px`);
      check(alias.hash === "#upload-form", `Switching to #upload-form at ${width}px: the alias is kept in the address`);
      await b!.evaluate("document.activeElement?.blur();window.scrollTo(0,0);location.hash='#statement-review-form'");
      await settleAnchor(`Switching back to #statement-review-form at ${width}px`);
    }
  });

  // A visitor who starts typing is never pulled back by the settling passes.
  await step("Statement anchors: the visitor keeps control", async () => {
    await view(1280);
    await b!.navigate("/about-contact");
    await b!.navigate("/upload-statement#statement-review-form");
    await until(async () => (await anchorState()).active === "statement-form-heading", "Initial alignment");
    await b!.click(tid("input-business-name"));
    await b!.call("Input.insertText", { text: "Typing wins" });
    await settle(2000);
    check((await b!.evaluate("document.activeElement?.getAttribute('data-testid')||''")) === "input-business-name" && (await b!.evaluate(`document.querySelector(${JSON.stringify(tid("input-business-name"))}).value`)) === "Typing wins", "A visitor who has started typing keeps their field, focus and text while the page settles");
  });

  // ═══ WC-PV02 (hydrated side): the terminal entrance is the same page the first HTML described ═══
  await step("Terminal entrance: hydrated page matches the first HTML", async () => {
    await view(1280);
    const shared = await import("../../shared/public-terminal-inquiry");
    const page$ = shared.TERMINAL_INQUIRY_PAGE;
    const meta = (selector: string, attribute: string) => `document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(attribute)}) ?? ''`;
    for (const query of ["?offer=free-terminal", "?terminal=yes", "?offer=free-terminal&utm_source=cert&utm_campaign=terminal"]) {
      await b!.navigate("/about-contact");
      await b!.navigate(`/get-started${query}`);
      await until(async () => await present(tid("form-terminal-inquiry")), `terminal entrance ${query}`);
      const seen = (await b!.evaluate(`({ h1: document.querySelector('h1')?.innerText ?? '', h1Count: document.querySelectorAll('h1').length, body: document.querySelector('[data-testid="text-terminal-inquiry-body"]')?.innerText ?? '', title: document.title, descriptions: [...document.querySelectorAll('meta[name="description"]')].map((m) => m.getAttribute('content') ?? ''), canonical: ${meta('link[rel="canonical"]', "href")} })`)) as { h1: string; h1Count: number; body: string; title: string; descriptions: string[]; canonical: string };
      check(seen.h1Count === 1 && seen.h1 === page$.heading && seen.body === page$.body, `/get-started${query.split("&")[0]}: the hydrated page shows the same heading and intro the first HTML carries`);
      check(seen.title.startsWith(page$.title) && seen.descriptions.includes(page$.description) && seen.canonical.endsWith("/get-started"), `/get-started${query.split("&")[0]}: the hydrated title, description and canonical agree with the first HTML`);
      check(!(await present(tid("section-get-started"))), `/get-started${query.split("&")[0]}: the goal quiz is not shown to a visitor who already chose the terminal`);
    }
    for (const query of ["", "?offer=unsupported", "?terminal=no"]) {
      await b!.navigate("/about-contact");
      await b!.navigate(`/get-started${query}`);
      await until(async () => await present(tid("section-get-started")), `generic entrance ${query || "(none)"}`);
      check(!(await present(tid("form-terminal-inquiry"))) && (await text("h1")) !== page$.heading, `/get-started${query || " (no query)"}: an unsupported entrance keeps the goal quiz and not the terminal inquiry`);
    }
  });

  // ═══ WC-PV05: one agreed control size across every public form ═══════════════════════════════
  // Fields and the choose-file control are 48px tall, primary actions 52px (the agreed public-form contract). Each control is
  // reachable by a real pointer at every target width and in a short viewport (an on-screen keyboard), never covered.
  const FIELD_SELECTOR = 'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], select, [role="combobox"], [data-testid="button-choose-file"]';
  const controlHeights = (formId: string) => b!.evaluate(`(()=>{const f=document.querySelector(${JSON.stringify(tid(formId))});const visible=(e)=>{const r=e.getBoundingClientRect();return e.getClientRects().length>0&&r.width>40&&r.height>10&&!e.closest('[aria-hidden="true"]')};const name=(e)=>e.getAttribute('data-testid')||e.id||e.getAttribute('name')||e.tagName;const pick=(sel)=>[...f.querySelectorAll(sel)].filter(visible).map(e=>({n:name(e),h:Math.round(e.getBoundingClientRect().height*10)/10}));return {fields:pick(${JSON.stringify(FIELD_SELECTOR)}),actions:pick('button[type="submit"]')}})()`) as Promise<{ fields: Array<{ n: string; h: number }>; actions: Array<{ n: string; h: number }> }>;
  const reachable = (formId: string, selector: string) => b!.evaluate(`(()=>{const f=document.querySelector(${JSON.stringify(tid(formId))});const e=f&&[...f.querySelectorAll(${JSON.stringify(selector)})].find(x=>x.getClientRects().length>0);if(!e)return 'missing';e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();const bad=[0.1,0.5,0.9].filter(p=>{const hit=document.elementFromPoint(r.left+r.width*p,r.top+r.height/2);return !hit||!(hit===e||e.contains(hit)||(!!hit.closest('label')&&hit.closest('label')===e.closest('label')))});return bad.length?'covered':'ok'})()`) as Promise<string>;
  // The landing page deliberately asks for no text permission (showTextConsent={!landing}).
  const sizingPages: Array<[string, string, string, boolean]> = [
    ["Terminal landing page", "/free-smart-terminal", "form-terminal-inquiry", false],
    ["Terminal inquiry", "/get-started?offer=free-terminal", "form-terminal-inquiry", true],
    ["General inquiry", "/about-contact", "form-general-inquiry", true],
    ["Support", "/support", "form-support", false],
    ["Statement review", "/upload-statement", "form-upload-statement", true],
  ];
  await step("Public form control sizing", async () => {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await view(width);
      for (const [label, route, formId] of sizingPages) {
        await b!.navigate(route);
        await until(async () => await present(tid(formId)), `${label} form at ${width}`);
        await settle(250);
        const sizes = await controlHeights(formId);
        const offFields = sizes.fields.filter((f) => f.h < 47.5 || f.h > 52.5);
        const offActions = sizes.actions.filter((a) => a.h < 51.5 || a.h > 52.5);
        check(sizes.fields.length >= 5 && sizes.actions.length === 1, `${label} ${width}px: the form has its fields (${sizes.fields.length}) and one submit action to measure`);
        check(offFields.length === 0, `${label} ${width}px: every field and the choose-file control is 48px tall (${sizes.fields.map((f) => `${f.n}=${f.h}`).join(", ")})`);
        check(offActions.length === 0, `${label} ${width}px: the primary submit action is 52px tall (${sizes.actions.map((a) => `${a.n}=${a.h}`).join(", ")})`);
        await noPageOverflow(`${label} control sizing ${width}px`);
      }
    }
  });

  await step("Public form control reach in a short viewport", async () => {
    for (const [width, height] of [[390, 420], [320, 380], [1024, 460]] as const) {
      await b!.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      for (const [label, route, formId, hasConsent] of sizingPages) {
        await b!.navigate(route);
        await until(async () => await present(tid(formId)), `${label} form at ${width}x${height}`);
        await settle(250);
        const submit = await reachable(formId, 'button[type="submit"]');
        const consentControl = await reachable(formId, '[role="checkbox"], input[type="checkbox"]');
        const consent = hasConsent ? consentControl : consentControl === "missing" ? "ok" : "unexpected";
        const field = await reachable(formId, 'input:not([type]), input[type="email"]');
        check(submit === "ok" && consent === "ok" && field === "ok", `${label} at ${width}x${height} (on-screen keyboard height): the submit action, the text-permission checkbox and a field are reachable and not covered (submit ${submit}, checkbox ${consent}, field ${field})`);
      }
    }
    await view(390);
  });

  // ═══ Terminal inquiry: no statement, no phone, no generic quiz ═══════════════════════════════
  await step("Terminal inquiry", async () => {
    for (const width of [1280, 768, 390, 320]) {
      await view(width);
      await freshForm("/get-started?offer=free-terminal", "form-terminal-inquiry");
      check(!(await present(tid("button-next"))) && !(await present('[data-testid^="card-goal-"]')), `Terminal ${width}px: the six-step goal quiz is not shown`);
      check(await b!.evaluate(`document.querySelector('[data-testid="checkbox-pewc-consent"]').getAttribute('aria-checked')`) === "false", `Terminal ${width}px: text permission starts unchecked`);
      await scrollTo(tid("button-terminal-submit"));
      await b!.click(tid("button-terminal-submit"));
      await until(async () => await present("#terminal-businessName-error"), "required errors");
      for (const field of ["businessName", "name", "email", "businessType", "volumeBand", "currentlyLeasing"]) {
        check(await present(`#terminal-${field}-error`), `Terminal ${width}px: an empty ${field} is named in an inline error`);
      }
      check(!(await present("#terminal-phone-error")), `Terminal ${width}px: the phone is optional, so leaving it blank is no error`);
      check(await activeId() === "terminal-businessName", `Terminal ${width}px: focus moves to the first field with an error`);
      check(await count(`SELECT count(*) n FROM contacts WHERE lower(email)=lower($1)`, [terminalEmail]) === 0, `Terminal ${width}px: a refused submit saves nothing`);
      await noPageOverflow(`Terminal errors ${width}px`);
    }
    await view(1280);
    await freshForm("/get-started?offer=free-terminal", "form-terminal-inquiry");
    await b!.set("#terminal-businessName", terminalBusiness);
    await b!.set("#terminal-name", "Tara Terminal");
    await b!.set("#terminal-email", terminalEmail);
    await pick("terminal-select-businessType", "Restaurant");
    await pick("terminal-select-volumeBand", "5000_24999");
    await pick("terminal-select-currentlyLeasing", "yes");
    await scrollTo('[data-testid="checkbox-pewc-consent"]');
    await b!.click('[data-testid="checkbox-pewc-consent"]');
    await scrollTo(tid("button-terminal-submit"));
    await b!.click(tid("button-terminal-submit"));
    await until(async () => await present(tid("terminal-pewcConsent-error")), "text permission needs a phone");
    check(await count(`SELECT count(*) n FROM contacts WHERE lower(email)=lower($1)`, [terminalEmail]) === 0, "Text permission without a phone is refused inline and saves nothing");
    await b!.click('[data-testid="checkbox-pewc-consent"]');
    await scrollTo(tid("button-terminal-submit"));
    await b!.click(tid("button-terminal-submit"));
    await until(async () => await present(tid("terminal-success")), "terminal inquiry accepted", 120);
    const shown = (await text(tid("terminal-success-reference"))).match(/[0-9A-F]{8}/)?.[0] ?? "";
    refs.terminal = shown;
    check(/^[0-9A-F]{8}$/.test(shown), `The visitor is shown a short reference (${shown})`);
    const rows = await requestsFor(terminalEmail);
    check(rows.length === 1 && shortRef(rows[0].id) === shown && rows[0].source_type === "equipment_inquiry", "The reference maps to exactly one stored equipment-inquiry occurrence");
    check(rows[0].attribution_refs?.schema === "wc-inquiry-v1" && rows[0].attribution_refs.volumeBand === "5000_24999" && rows[0].attribution_refs.currentlyLeasing === "yes"
      && rows[0].attribution_refs.phoneProvided === false && rows[0].attribution_refs.smsPermissionRequested === false, "The frozen context holds the volume band and lease answer, with no phone and no text permission");
    check((await contactByEmail(terminalEmail)).phone === "", "The contact was saved with an empty phone, never an invented one");
    check(await count(`SELECT count(*) n FROM inbound_request_work_links WHERE request_id=$1 AND work_type='task'`, [rows[0].id]) === 1
      && await count(`SELECT count(*) n FROM notifications WHERE inbound_request_id=$1`, [rows[0].id]) === 1, "That occurrence has exactly one review task and one internal notification");
    check(await count(`SELECT count(*) n FROM sequence_enrollments WHERE contact_id=$1`, [rows[0].contact_id]) === 0, "The contact is not enrolled in any sequence");
    check(!/approved|you qualify|savings|within \d|hours|same day/i.test(await text(tid("terminal-success"))) && /not an application or an approval/i.test(await text(tid("terminal-success"))), "The confirmation makes no approval, savings or response-time claim and says it is not an application or approval");
    await noPageOverflow("Terminal confirmation");
    await b!.click(tid("terminal-start-another"));
    await until(async () => await present(tid("form-terminal-inquiry")), "empty form after starting another");
    check(await storedIntent("equipment_inquiry") === null, "Starting another inquiry shows an empty form and keeps no stored intent for the confirmed one");
    await b!.navigate("/get-started?offer=free-terminal");
    await until(async () => await present(tid("form-terminal-inquiry")), "empty form after reload");
    check(await count(`SELECT count(*) n FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id WHERE lower(c.email)=lower($1)`, [terminalEmail]) === 1, "Reloading after a confirmed save created no second request");
  });

  // ═══ General inquiry on /about-contact ════════════════════════════════════════════════════════
  await step("General inquiry", async () => {
    await view(390);
    await freshForm("/about-contact", "form-general-inquiry");
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => await present("#inquiry-intent-error"), "intent required");
    check(await present("#inquiry-businessName-error") && await present("#inquiry-email-error"), "An empty general inquiry names the missing fields inline");
    await b!.set("#inquiry-businessName", `General Cafe ${tag}`);
    await b!.set("#inquiry-name", "Gina General");
    await b!.set("#inquiry-email", generalEmail);
    await pick("inquiry-select-intent", "new_business");
    await b!.set(tid("inquiry-input-note"), "Opening in the spring.");
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => await present(tid("inquiry-success")), "general inquiry accepted", 120);
    const shown = (await text(tid("inquiry-success-reference"))).match(/[0-9A-F]{8}/)?.[0] ?? "";
    refs.general = shown;
    const rows = await requestsFor(generalEmail);
    check(rows.length === 1 && shortRef(rows[0].id) === shown && rows[0].source_type === "general_inquiry" && rows[0].attribution_refs?.intent === "new_business", "The general inquiry is one stored occurrence with its intent frozen");
    check((await contactByEmail(generalEmail)).phone === "", "A general inquiry with no phone stores an empty phone");
    check(!/statement|bank|underwriting/i.test(await text(tid("inquiry-success"))), "The confirmation asks for no statement or bank detail");
    await noPageOverflow("General inquiry confirmation 390px");
    await b!.screenshot("general-confirmation-390");
  });

  // ═══ Support ══════════════════════════════════════════════════════════════════════════════════
  await step("Support", async () => {
    await view(390);
    await freshForm("/support", "form-support");
    await b!.set(tid("input-name"), "Sam Support");
    await b!.set(tid("input-business-name"), `Support Cafe ${tag}`);
    await b!.set(tid("input-email"), supportEmail);
    await scrollTo(tid("select-issue-type"));
    await b!.click(tid("select-issue-type"));
    await until(async () => await present(tid("select-item-other")), "issue types");
    await b!.click(tid("select-item-other"));
    await b!.set(tid("textarea-message"), "My deposit has not arrived.");
    await scrollTo(tid("button-support-submit"));
    await b!.click(tid("button-support-submit"));
    await until(async () => (await b!.evaluate("location.pathname")) === "/thanks-support", "support confirmation page", 120);
    const shown = new URL(String(await b!.evaluate("location.href"))).searchParams.get("ref") ?? "";
    refs.support = shown;
    const contact = await contactByEmail(supportEmail);
    const ticketCount = await count(`SELECT count(*) n FROM tickets WHERE contact_id=$1`, [contact.id]);
    const request = (await h.pool.query(`SELECT * FROM inbound_requests WHERE source_type='support_form' AND upper(substr(id::text,1,8))=$1`, [shown])).rows[0];
    check(ticketCount === 1 && request && await count(`SELECT count(*) n FROM notifications WHERE inbound_request_id=$1`, [request.id]) === 1, "A support request with no phone creates exactly one ticket and one internal notification");
    await until(async () => await present(tid("text-thanks-support-reference")), "reference on the confirmation page");
    check((await text(tid("text-thanks-support-reference"))).includes(shown), "The confirmation page shows the same reference the server issued");
    await noPageOverflow("Support confirmation 390px");
  });

  // ═══ WC-RESTORE: a confirmed direct save survives reload, Back and Forward; only an explicit choice starts a new request ═══
  // Evidence is read from outside the page code: the database (occurrences), the tab's own record of every public POST it sent, and the
  // conversion events handed to gtag (a no-op recorder installed before the app loads, so no analytics provider is contacted).
  const wcPosts = async () => ((await b!.evaluate(`JSON.parse(sessionStorage.getItem('__wc_posts')||'[]')`)) as string[]).filter((p) => /\/api\/public\/(get-started|support|callback)$/.test(p)).length;
  const wcFormEvents = async (formName: string) => ((await b!.evaluate(`JSON.parse(sessionStorage.getItem('__wc_events')||'[]')`)) as string[][])
    .filter((e) => e[0] === "event" && ["generate_lead", "form_submission"].includes(e[1]) && e[2] === formName).length;
  const resetCounters = () => b!.evaluate(`sessionStorage.removeItem('__wc_posts');sessionStorage.removeItem('__wc_events')`);
  const rawStored = (form: string) => b!.evaluate(`sessionStorage.getItem('lb:public-intake:${form}')||''`) as Promise<string>;
  type Retained = { key: string; receipt: string | null; state: string; pendingReview?: boolean; tracked?: boolean; thankYouTracked?: boolean };
  const retained = (form: string) => storedIntent(form) as Promise<Retained | null>;
  const asVisitor = (n: number | null) => { callerAddress = n === null ? null : `203.0.113.${n}`; };
  const onlyIdentity = (raw: string, secrets: string[]) => {
    const keys = Object.keys(JSON.parse(raw));
    return keys.every((k) => ["key", "fingerprint", "receipt", "state", "pendingReview", "tracked", "thankYouTracked"].includes(k)) && secrets.every((v) => !raw.includes(v));
  };

  await step("Confirmed save: general inquiry", async () => {
    asVisitor(11);
    try {
      await view(1280);
      const email = `wcb-${tag}-restore-general@example.com`;
      const business = `Restore General Cafe ${tag}`;
      const note = `Restore note ${tag}`;
      const fill = async () => {
        await b!.set("#inquiry-businessName", business);
        await b!.set("#inquiry-name", "Rae Restore");
        await b!.set("#inquiry-email", email);
        await pick("inquiry-select-intent", "equipment");
        await b!.set(tid("inquiry-input-note"), note);
        await scrollTo(tid("button-inquiry-submit"));
        await b!.click(tid("button-inquiry-submit"));
        await until(async () => await present(tid("inquiry-success")), "general inquiry accepted", 120);
      };
      const shown = async () => (await text(tid("inquiry-success-reference"))).match(/[0-9A-F]{8}/)?.[0] ?? "";
      await freshForm("/about-contact", "form-general-inquiry");
      await resetCounters();
      await fill();
      const first = (await requestsFor(email))[0];
      const ref1 = await shown();
      const key1 = (await retained("general_inquiry"))!.key;
      check(ref1 === shortRef(first.id) && await wcPosts() === 1 && await wcFormEvents("general_inquiry_submission") === 0, "General inquiry: one POST, one stored occurrence and no analytics event with consent denied");
      const kept = await retained("general_inquiry");
      check(kept?.state === "saved" && kept.receipt === first.id && kept.tracked === true && typeof kept.pendingReview === "boolean", "General inquiry: the confirmed save is retained in the tab (state saved, original receipt, review state, conversion claimed)");
      check(onlyIdentity(await rawStored("general_inquiry"), [email, business, "Rae Restore", note]), "General inquiry: the retained record holds identity and state only (no name, email, business or note)");

      await reloadPage();
      await until(async () => await present(tid("inquiry-success")), "saved general inquiry restored after reload");
      check(await shown() === ref1 && !(await present(tid("button-inquiry-submit"))), "General inquiry: after a reload the ORIGINAL reference is shown and the form is not");
      check(await wcPosts() === 1 && await wcFormEvents("general_inquiry_submission") === 0 && (await requestsFor(email)).length === 1 && (await retained("general_inquiry"))?.key === key1, "General inquiry: the reload sent no new POST, minted no new key, recorded no second conversion and created no second occurrence");

      await b!.navigate("/support");
      await until(async () => await present(tid("form-support")), "support page");
      await b!.evaluate("history.back()");
      await until(async () => await present(tid("inquiry-success")), "Back restores the saved general inquiry");
      check(await shown() === ref1, "General inquiry: Back shows the original reference");
      await b!.evaluate("history.forward()");
      await until(async () => await present(tid("form-support")), "Forward to support");
      await b!.evaluate("history.back()");
      await until(async () => await present(tid("inquiry-success")), "Back again restores the saved general inquiry");
      check(await shown() === ref1 && await wcPosts() === 1 && await wcFormEvents("general_inquiry_submission") === 0 && (await requestsFor(email)).length === 1 && (await retained("general_inquiry"))?.key === key1,
        "General inquiry: Back, Forward and Back again keep the same reference, key and single occurrence, with no new POST or conversion");

      // The deliberate choice: the same details become exactly one NEW request.
      await b!.click(tid("inquiry-start-another"));
      await until(async () => await present(tid("form-general-inquiry")), "empty form after Send another");
      check(await retained("general_inquiry") === null && (await requestsFor(email)).length === 1, "General inquiry: 'Send another' shows an empty form, clears the retained save and sends nothing by itself");
      await fill();
      const rows = await requestsFor(email);
      const second = rows[1];
      const key2 = (await retained("general_inquiry"))?.key;
      check(rows.length === 2 && second && second.id !== first.id && await shown() === shortRef(second.id) && key2 !== key1 && await wcPosts() === 2 && await wcFormEvents("general_inquiry_submission") === 0,
        "General inquiry: a deliberate new request is exactly one new occurrence under a new key with a new reference, one more POST and analytics stays off");
      check(await count(`SELECT count(*) n FROM notifications WHERE inbound_request_id IN ($1,$2)`, [first.id, second.id]) === 2, "General inquiry: each of the two occurrences has exactly one internal notification");
    } finally { asVisitor(null); }
  });

  await step("Confirmed save: equipment inquiry", async () => {
    asVisitor(12);
    try {
      await view(1280);
      const email = `wcb-${tag}-restore-terminal@example.com`;
      const business = `Restore Terminal Cafe ${tag}`;
      const fill = async () => {
        await b!.set("#terminal-businessName", business);
        await b!.set("#terminal-name", "Tess Restore");
        await b!.set("#terminal-email", email);
        await pick("terminal-select-businessType", "Restaurant");
        await pick("terminal-select-volumeBand", "5000_24999");
        await pick("terminal-select-currentlyLeasing", "no");
        await scrollTo(tid("button-terminal-submit"));
        await b!.click(tid("button-terminal-submit"));
        await until(async () => await present(tid("terminal-success")), "terminal inquiry accepted", 120);
      };
      const shown = async () => (await text(tid("terminal-success-reference"))).match(/[0-9A-F]{8}/)?.[0] ?? "";
      await freshForm("/free-smart-terminal", "form-terminal-inquiry");
      await resetCounters();
      await fill();
      const first = (await requestsFor(email))[0];
      const ref1 = await shown();
      const key1 = (await retained("equipment_inquiry"))!.key;
      check(ref1 === shortRef(first.id) && await wcPosts() === 1 && (await requestsFor(email)).length === 1,
        "Inline equipment inquiry saves one CRM occurrence and returns its reference");
      check(await wcFormEvents("terminal_inquiry_submission") === 0, "Inline equipment inquiry does not record a lead event with analytics consent denied");
      check((await retained("equipment_inquiry"))?.state === "saved" && onlyIdentity(await rawStored("equipment_inquiry"), [email, business, "Tess Restore"]), "Equipment inquiry: the confirmed save is retained as identity and state only");
      await reloadPage();
      await until(async () => await present(tid("terminal-success")), "saved equipment inquiry restored after reload");
      check(await shown() === ref1 && await wcPosts() === 1 && await wcFormEvents("terminal_inquiry_submission") === 0 && (await requestsFor(email)).length === 1 && (await retained("equipment_inquiry"))?.key === key1,
        "Equipment inquiry: after a reload the original reference is shown with no new POST, key, conversion or occurrence");
      await b!.navigate("/about-contact");
      await until(async () => await present(tid("form-general-inquiry")), "general page");
      await b!.evaluate("history.back()");
      await until(async () => await present(tid("terminal-success")), "Back restores the saved equipment inquiry");
      check(await shown() === ref1 && await wcPosts() === 1 && (await requestsFor(email)).length === 1, "Equipment inquiry: Back shows the original reference and adds nothing");
      await b!.click(tid("terminal-start-another"));
      await until(async () => await present(tid("form-terminal-inquiry")), "empty equipment form");
      await fill();
      const rows = await requestsFor(email);
      check(rows.length === 2 && rows[1].id !== first.id && await shown() === shortRef(rows[1].id) && (await retained("equipment_inquiry"))?.key !== key1 && await wcPosts() === 2 && await wcFormEvents("terminal_inquiry_submission") === 0,
        "Equipment inquiry: a deliberate new request is exactly one new occurrence under a new key, with one more POST and analytics still off");
    } finally { asVisitor(null); }
  });

  await step("Confirmed save: support request", async () => {
    asVisitor(13);
    try {
      await view(1280);
      const email = `wcb-${tag}-restore-support@example.com`;
      const message = `Restore support message ${tag}`;
      const fill = async () => {
        await b!.set(tid("input-name"), "Sue Restore");
        await b!.set(tid("input-business-name"), `Restore Support Cafe ${tag}`);
        await b!.set(tid("input-email"), email);
        await scrollTo(tid("select-issue-type"));
        await b!.click(tid("select-issue-type"));
        await until(async () => await present(tid("select-item-other")), "issue types");
        await b!.click(tid("select-item-other"));
        await b!.set(tid("textarea-message"), message);
        await scrollTo(tid("button-support-submit"));
        await b!.click(tid("button-support-submit"));
        await until(async () => (await b!.evaluate("location.pathname")) === "/thanks-support", "support confirmation page", 120);
        await until(async () => await present(tid("text-thanks-support-reference")), "reference on the confirmation page");
      };
      const thanksRef = async () => (await text(tid("text-thanks-support-reference"))).match(/[0-9A-F]{8}/)?.[0] ?? "";
      const supportRequests = async () => (await h.pool.query(`SELECT r.id FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id WHERE lower(c.email)=lower($1) AND r.source_type='support_form' ORDER BY r.created_at`, [email])).rows as Array<{ id: string }>;
      await freshForm("/support", "form-support");
      await resetCounters();
      await fill();
      const first = (await supportRequests())[0];
      const ref1 = await thanksRef();
      const contact = await contactByEmail(email);
      const key1 = (await retained("support"))!.key;
      check(ref1 === shortRef(first.id) && await wcPosts() === 1 && await wcFormEvents("support_request") === 0 && await count(`SELECT count(*) n FROM tickets WHERE contact_id=$1`, [contact.id]) === 1,
        "Support: one POST, one occurrence, one ticket and no analytics event with consent denied");
      const kept = await retained("support");
      check(kept?.state === "saved" && kept.receipt === first.id && kept.tracked === true && kept.thankYouTracked === true && onlyIdentity(await rawStored("support"), [email, message, "Sue Restore"]),
        "Support: the retained save records that the confirmation view was counted, and holds identity and state only");

      await reloadPage();
      await until(async () => await present(tid("text-thanks-support-reference")), "confirmation page after reload");
      check(await thanksRef() === ref1 && await wcPosts() === 1 && await wcFormEvents("support_request") === 0 && (await supportRequests()).length === 1 && (await retained("support"))?.key === key1,
        "Support: reloading the confirmation page shows the same reference with no new POST, key, conversion or occurrence");
      await b!.evaluate("history.back()");
      await until(async () => await present(tid("support-saved")), "Back restores the saved support request", 120);
      check((await text(tid("support-saved-reference"))).includes(ref1) && !(await present(tid("form-support"))) && await wcPosts() === 1 && (await supportRequests()).length === 1,
        "Support: Back to the form shows the saved request and its original reference instead of an empty form");
      await b!.evaluate("history.forward()");
      await until(async () => (await b!.evaluate("location.pathname")) === "/thanks-support" && await present(tid("text-thanks-support-reference")), "Forward to the confirmation page");
      check(await thanksRef() === ref1 && await wcPosts() === 1 && await wcFormEvents("support_request") === 0, "Support: Forward shows the same confirmation and adds no conversion");
      await b!.evaluate("history.back()");
      await until(async () => await present(tid("support-saved")), "Back again restores the saved support request", 120);
      await b!.click(tid("support-start-another"));
      await until(async () => await present(tid("form-support")), "empty support form");
      check(await retained("support") === null && (await supportRequests()).length === 1, "Support: 'Send another' shows an empty form and sends nothing by itself");
      await fill();
      const rows = await supportRequests();
      check(rows.length === 2 && rows[1].id !== first.id && await thanksRef() === shortRef(rows[1].id) && (await retained("support"))?.key !== key1 && await wcPosts() === 2 && await wcFormEvents("support_request") === 0
        && await count(`SELECT count(*) n FROM tickets WHERE contact_id=$1`, [contact.id]) === 2, "Support: a deliberate new request is exactly one new occurrence and ticket under a new key, with one more POST and analytics stays off");
    } finally { asVisitor(null); }
  });

  await step("Confirmed save: home callback", async () => {
    asVisitor(14);
    try {
      await view(1280);
      const phone = `(305) ${200 + (Number.parseInt(tag.slice(0, 4), 16) % 700)}-${String(1000 + (Number.parseInt(tag.slice(4, 8), 16) % 8000))}`;
      const digits = phone.replace(/\D/g, "");
      const callbackReady = async () => until(async () => { await b!.evaluate("window.scrollTo(0, document.body.scrollHeight)"); return await present(tid("form-callback")); }, "home callback form");
      const requestsForPhone = async () => (await h.pool.query(`SELECT r.id FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id WHERE regexp_replace(c.phone,'[^0-9]','','g') LIKE $1 AND r.source_type='callback_form' ORDER BY r.created_at`, [`%${digits}`])).rows as Array<{ id: string }>;
      const fill = async () => {
        await b!.set(tid("input-callback-name"), "Cal Restore");
        await b!.set(tid("input-callback-phone"), phone);
        await scrollTo(tid("button-callback-submit"));
        await b!.click(tid("button-callback-submit"));
        await until(async () => await present(tid("text-callback-success")), "callback saved", 120);
      };
      await b!.navigate("/");
      await b!.evaluate(`Object.keys(sessionStorage).filter(k=>k.startsWith('lb:public-intake:')).forEach(k=>sessionStorage.removeItem(k))`);
      await b!.navigate("/");
      await callbackReady();
      await resetCounters();
      await fill();
      const first = (await requestsForPhone())[0];
      const key1 = (await retained("callback_home"))!.key;
      check(first && (await text(tid("callback-home-receipt"))).trim() === first.id && await wcPosts() === 1 && (await retained("callback_home"))?.state === "saved", "Home callback: the confirmed save shows the real receipt and is retained in the tab");
      await reloadPage();
      await until(async () => await present(tid("text-callback-success")), "saved callback restored after reload");
      check((await text(tid("callback-home-receipt"))).trim() === first.id && await wcPosts() === 1 && (await requestsForPhone()).length === 1 && (await retained("callback_home"))?.key === key1 && !(await present(tid("button-callback-submit"))),
        "Home callback: after a reload the original reference is shown and nothing is sent again");
      await b!.click(tid("callback-home-start-another"));
      await until(async () => await present(tid("form-callback")), "empty callback form");
      check(await retained("callback_home") === null, "Home callback: 'Send another request' clears the retained save and shows an empty form");
      await fill();
      const rows = await requestsForPhone();
      check(rows.length === 2 && rows[1].id !== first.id && (await text(tid("callback-home-receipt"))).trim() === rows[1].id && (await retained("callback_home"))?.key !== key1 && await wcPosts() === 2,
        "Home callback: a deliberate new request is exactly one new occurrence under a new key");
    } finally { asVisitor(null); }
  });

  await step("Confirmed save: other forms restore their reference", async () => {
    await view(1280);
    const seed = (form: string, receipt: string) => b!.evaluate(`sessionStorage.setItem('lb:public-intake:${form}', JSON.stringify({key: crypto.randomUUID(), fingerprint: 'seeded', receipt: '${receipt}', state: 'saved', pendingReview: true, tracked: true}))`);
    const clearAll = () => b!.evaluate(`Object.keys(sessionStorage).filter(k=>k.startsWith('lb:public-intake:')).forEach(k=>sessionStorage.removeItem(k))`);
    // These two forms share the same retained-save contract as the ones driven end to end above. A confirmed save is placed in the tab's
    // session with a receipt, and the mounted page must restore that reference, send nothing, and leave only through "send another".
    for (const spec of [
      { label: "Estimate", route: "/estimate", form: "estimate", saved: "estimate-saved", ref: "estimate-saved-reference", another: "estimate-start-another", empty: "form-estimate" },
      { label: "Get started", route: "/get-started", form: "get_started", saved: "card-get-started-saved", ref: "get-started-saved-reference", another: "get-started-start-another", empty: "progress-indicator" },
    ]) {
      await b!.navigate(spec.route);
      await clearAll();
      const receipt = randomUUID();
      await seed(spec.form, receipt);
      await resetCounters();
      await b!.navigate(spec.route);
      await until(async () => await present(tid(spec.saved)), `${spec.label}: saved view restored`);
      check((await text(tid(spec.ref))).includes(shortRef(receipt)) && /pending review/i.test(await text(tid(spec.saved))) && !(await present(tid(spec.empty))) && await wcPosts() === 0,
        `${spec.label}: a retained confirmed save restores the original reference and the truthful pending-review wording, with no form and no POST`);
      await b!.click(tid(spec.another));
      await until(async () => await present(tid(spec.empty)), `${spec.label}: empty form after send another`);
      check(await retained(spec.form) === null && !(await present(tid(spec.saved))), `${spec.label}: 'send another' clears the retained save and shows the empty form`);
      await b!.navigate(spec.route);
      await until(async () => await present(tid(spec.empty)), `${spec.label}: still empty after a reload`);
      check(!(await present(tid(spec.saved))), `${spec.label}: after starting another request a reload shows the empty form, not the old save`);
    }
    await clearAll();
  });

  // ═══ Statement upload ═════════════════════════════════════════════════════════════════════════
  await step("Statement upload", async () => {
    await view(390);
    await freshForm("/upload-statement", "form-upload-statement");
    // Your name is required; the phone is not.
    await fillStatement({ business: `Statement Cafe ${tag}`, name: null, email: statementEmail });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present("#statement-contactName-error"), "name required");
    check(await count(`SELECT count(*) n FROM contacts WHERE lower(email)=lower($1)`, [statementEmail]) === 0, "A statement request without your name is refused inline and saves nothing");
    // Text permission needs a real number.
    await b!.set(tid("input-contact-name"), "Stan Statement");
    await scrollTo('[data-testid="checkbox-pewc-consent"]');
    await b!.click('[data-testid="checkbox-pewc-consent"]');
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("statement-pewcConsent-error")), "text permission needs a phone");
    check(await count(`SELECT count(*) n FROM contacts WHERE lower(email)=lower($1)`, [statementEmail]) === 0, "Text permission without a phone is refused inline and saves nothing");
    await b!.click('[data-testid="checkbox-pewc-consent"]');
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("section-upload-success")), "statement accepted", 120);
    const shown = (await text(tid("text-upload-reference"))).trim();
    refs.statement = shown;
    const rows = await requestsFor(statementEmail);
    check(rows.length === 1 && shortRef(rows[0].id) === shown && rows[0].source_type === "statement_upload", "The reference maps to exactly one stored statement occurrence");
    check(/^[0-9a-f]{64}$/.test(rows[0].request_fingerprint), "The occurrence is stored under a valid request fingerprint");
    check((await contactByEmail(statementEmail)).phone === "", "A statement request with no phone stores an empty phone");
    refs.statementKey = (await storedIntent("statement_upload"))?.key ?? "";
    check(await present(tid("text-processing-deferred")), "The visitor is told truthfully that automatic processing is behind and an advisor will handle it");
    check(!/approved|savings|\$\d/i.test(await text(tid("section-upload-success"))), "The confirmation makes no approval or financial claim");
    await noPageOverflow("Statement confirmation 390px");
    // Reload keeps the same reference.
    await b!.navigate("/upload-statement");
    await until(async () => await present(tid("section-upload-success")), "saved statement restored after reload");
    check((await text(tid("text-upload-reference"))).trim() === shown, "After a reload the same statement reference is still shown");
  });

  // ═══ Ambiguous answers: general inquiry (lost answer, changed details, reload, check, failed reads) ═══
  await step("Ambiguous general inquiry", async () => {
    await view(1280);
    const email = `wcb-${tag}-lost@example.com`;
    const business = `Lost Answer Cafe ${tag}`;
    const fill = async (address: string) => {
      await b!.set("#inquiry-businessName", business);
      await b!.set("#inquiry-name", "Lou Lost");
      await b!.set("#inquiry-email", address);
      await pick("inquiry-select-intent", "processing");
    };
    // 1. The server saves the request but the answer is lost.
    await freshForm("/about-contact", "form-general-inquiry");
    await fault("lose-post");
    await fill(email);
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => await present(tid("inquiry-intake-notice")), "unresolved notice");
    check(await b!.evaluate(`document.querySelector('[data-testid="inquiry-intake-notice"]').getAttribute('data-intake-phase')`) === "unresolved" && !(await present(tid("inquiry-success"))), "A lost answer is shown as unconfirmed, never as success");
    check((await requestsFor(email)).length === 1, "The server really saved exactly one request");
    const lost = await storedIntent("general_inquiry");
    check(lost?.state === "unresolved" && lost.receipt === null && Boolean(lost.key), "The unconfirmed intent keeps its idempotency key");
    // 2. Different details after an ambiguous answer are blocked, never sent under a new key.
    await fault(null);
    await b!.set("#inquiry-email", `wcb-${tag}-other@example.com`);
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => /changed details were not sent/i.test(await text(tid("inquiry-intake-notice"))), "blocked message");
    check(!(await present(tid("inquiry-intake-retry"))), "While blocked there is no one-click retry that could send different details");
    check(await count(`SELECT count(*) n FROM contacts WHERE lower(email)=lower($1)`, [`wcb-${tag}-other@example.com`]) === 0 && (await requestsFor(email)).length === 1, "The changed details created nothing and the key was not rotated");
    check((await storedIntent("general_inquiry"))?.key === lost!.key, "The stored key is unchanged after the blocked attempt");
    // Back and Forward keep the unconfirmed state: it lives in the browser session, not in the page.
    await b!.navigate("/support");
    await until(async () => await present(tid("form-support")), "support page");
    await b!.evaluate("history.back()");
    await until(async () => await present(tid("inquiry-intake-notice")), "Back restores the unconfirmed notice");
    check(await b!.evaluate(`document.querySelector('[data-testid="inquiry-intake-notice"]').getAttribute('data-intake-phase')`) === "unresolved" && !(await present(tid("inquiry-success"))), "Back to the form shows the request as still unconfirmed, never as saved");
    await b!.evaluate("history.forward()");
    await until(async () => await present(tid("form-support")), "Forward to support");
    check(!(await present(tid("inquiry-intake-notice"))), "Forward leaves the unconfirmed notice off the support page (storage slots are per form)");
    await b!.evaluate("history.back()");
    await until(async () => await present(tid("inquiry-intake-notice")), "Back again restores the notice");
    // 3. Reload: the unconfirmed intent is restored, and re-entering the same details finishes it without a duplicate.
    await b!.navigate("/about-contact");
    await until(async () => await present(tid("inquiry-intake-notice")), "restored notice after reload");
    check(await b!.evaluate(`document.querySelector('[data-testid="inquiry-intake-notice"]').getAttribute('data-intake-phase')`) === "unresolved", "After a reload the unconfirmed request is still shown as unconfirmed");
    await fill(email);
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => await present(tid("inquiry-success")), "same details finish the request", 120);
    const rows = await requestsFor(email);
    check(rows.length === 1 && (await text(tid("inquiry-success-reference"))).includes(shortRef(rows[0].id)), "Re-entering the same details finished the request: one occurrence, same reference");
    check(await count(`SELECT count(*) n FROM inbound_request_work_links WHERE request_id=$1 AND work_type='task'`, [rows[0].id]) === 1
      && await count(`SELECT count(*) n FROM notifications WHERE inbound_request_id=$1`, [rows[0].id]) === 1, "The replay left exactly one task and one notification");
  });

  // ═══ WC-09: the status read keeps the original receipt through reload, failure and success ═════
  await step("Status read keeps the receipt", async () => {
    await view(1280);
    const email = `wcb-${tag}-check@example.com`;
    await freshForm("/about-contact", "form-general-inquiry");
    await fault("mangle-post");
    await b!.set("#inquiry-businessName", `Check Cafe ${tag}`);
    await b!.set("#inquiry-name", "Cora Check");
    await b!.set("#inquiry-email", email);
    await pick("inquiry-select-intent", "equipment");
    await scrollTo(tid("button-inquiry-submit"));
    await b!.click(tid("button-inquiry-submit"));
    await until(async () => await present(tid("inquiry-intake-receipt")), "unresolved with a receipt");
    const stored = await storedIntent("general_inquiry");
    check(stored?.state === "unresolved" && Boolean(stored.receipt) && stored.receipt === (await requestsFor(email))[0]?.id, "An answer that does not confirm the save still carries the real receipt, and it is stored");
    await fault(null);
    await b!.navigate("/about-contact");
    await until(async () => await present(tid("inquiry-intake-receipt")), "receipt after reload");
    check((await text(tid("inquiry-intake-receipt"))).trim() === stored!.receipt, "After a reload the original, non-empty receipt is shown");
    for (const status of [404, 409, 500]) {
      await fault(`status-${status}`);
      await b!.click(tid("inquiry-intake-check"));
      await until(async () => await present(tid("inquiry-intake-check-note")), `check note after ${status}`);
      const after = await storedIntent("general_inquiry");
      check(after?.receipt === stored!.receipt && after.key === stored!.key && after.state === "unresolved" && (await text(tid("inquiry-intake-receipt"))).trim() === stored!.receipt,
        `A ${status} from the status read never clears the key or the receipt`);
      check(!(await present(tid("inquiry-success"))), `A ${status} from the status read is never shown as success`);
      await b!.navigate("/about-contact");
      await until(async () => await present(tid("inquiry-intake-receipt")), `receipt after ${status} and reload`);
    }
    await fault(null);
    await b!.click(tid("inquiry-intake-check"));
    await until(async () => await present(tid("inquiry-success")), "status read confirms the save", 60);
    const row = (await requestsFor(email))[0];
    check((await text(tid("inquiry-success-reference"))).includes(shortRef(row.id)), "A read-only status success shows the reference of the original request");
    const after = await storedIntent("general_inquiry");
    check(after?.receipt === row.id && after.state === "saved", "A confirmed read keeps the original receipt (saved), rather than clearing it first");
    await b!.navigate("/about-contact");
    await until(async () => await present(tid("inquiry-success")), "saved after reload");
    check((await text(tid("inquiry-success-reference"))).includes(shortRef(row.id)) && (await requestsFor(email)).length === 1, "After another reload the same reference is shown and still only one request exists");
  });

  // ═══ Statement: confirmed read after an unreadable answer, and a lost answer finished by the same submission ═══
  await step("Ambiguous statement", async () => {
    await view(390);
    const emailA = `wcb-${tag}-stmt-check@example.com`;
    await freshForm("/upload-statement", "form-upload-statement");
    await fault("mangle-upload");
    await fillStatement({ business: `Statement Check ${tag}`, name: "Sue Check", email: emailA });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("button-check-upload-status")), "unresolved with a status check");
    check(!(await present(tid("section-upload-success"))), "An upload answer that cannot be read is never shown as received");
    const rowA = (await requestsFor(emailA))[0];
    check(rowA && (await storedIntent("statement_upload"))?.receipt === rowA.id, "The unreadable answer still carried the real receipt");
    await fault(null);
    await b!.navigate("/upload-statement");
    await until(async () => await present(tid("button-check-upload-status")), "check available after reload");
    await fault("status-404");
    await b!.click(tid("button-check-upload-status"));
    await until(async () => await present(tid("text-upload-check-note")), "check note after a failed read");
    check((await storedIntent("statement_upload"))?.receipt === rowA.id && !(await present(tid("section-upload-success"))), "A failed status read keeps the receipt and is not shown as received");
    await fault(null);
    await b!.click(tid("button-check-upload-status"));
    await until(async () => await present(tid("section-upload-success")), "status read confirms the upload", 60);
    check((await text(tid("text-upload-reference"))).trim() === shortRef(rowA.id), "The status read shows the reference of the original upload");
    await b!.navigate("/upload-statement");
    await until(async () => await present(tid("section-upload-success")), "confirmed upload restored after reload");
    check((await text(tid("text-upload-reference"))).trim() === shortRef(rowA.id) && (await requestsFor(emailA)).length === 1, "After a reload the same reference is shown and only one occurrence exists");

    // The answer is lost entirely; the same submission finishes it without a second occurrence.
    const emailB = `wcb-${tag}-stmt-lost@example.com`;
    await freshForm("/upload-statement", "form-upload-statement");
    const objectsBefore = await count(`SELECT count(*) n FROM protected_objects`);
    await fault("lose-upload");
    await fillStatement({ business: `Statement Lost ${tag}`, name: "Len Lost", email: emailB });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("alert-submit-error")), "unconfirmed banner");
    check(!(await present(tid("section-upload-success"))) && (await requestsFor(emailB)).length === 1, "A lost answer is shown as unconfirmed while the server really saved one occurrence");
    await fault(null);
    await b!.navigate("/upload-statement");
    await until(async () => await present(tid("alert-submit-error")), "unconfirmed banner after reload");
    await fillStatement({ business: `Statement Lost ${tag}`, name: "Len Lost", email: emailB });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("section-upload-success")), "the same submission finishes the upload", 120);
    const rowsB = await requestsFor(emailB);
    check(rowsB.length === 1 && (await text(tid("text-upload-reference"))).trim() === shortRef(rowsB[0].id), "The identical resubmission replayed the stored occurrence: one request, the original reference");
    check(await count(`SELECT count(*) n FROM protected_objects`) - objectsBefore === 1 && await count(`SELECT count(*) n FROM statement_upload_commands WHERE request_id=$1`, [String((await storedIntent("statement_upload"))?.key)]) === 1, "The lost answer and its replay stored the file once and recorded one command");

    // A lost answer, then a changed detail or a different file: nothing is sent, the original key is kept, and only an
    // explicit "Start a new request" lets the visitor begin another one.
    const emailC = `wcb-${tag}-stmt-changed@example.com`;
    await freshForm("/upload-statement", "form-upload-statement");
    await fault("lose-upload");
    await fillStatement({ business: `Statement Changed ${tag}`, name: "Cy Changed", email: emailC });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("alert-submit-error")), "unconfirmed banner before the change");
    const lostIntent = await storedIntent("statement_upload");
    check((await requestsFor(emailC)).length === 1 && lostIntent?.state === "unresolved" && Boolean(lostIntent.key), "The lost answer left one saved request and an unresolved intent that holds its key");
    await fault(null);
    const objectsC = await count(`SELECT count(*) n FROM protected_objects`);
    const bannerText = () => text(tid("text-submit-error"));
    const heldBack = async (label: string) => {
      await scrollTo(tid("button-upload-submit"));
      await b!.click(tid("button-upload-submit"));
      await settle(900);
      await until(async () => (await bannerText()).includes("were not sent"), `${label}: held-back notice`);
      const kept = await storedIntent("statement_upload");
      check((await requestsFor(emailC)).length === 1 && await count(`SELECT count(*) n FROM protected_objects`) === objectsC, `${label}: nothing was sent, so no second request or stored file exists`);
      check(kept?.key === lostIntent!.key && kept.state === "unresolved", `${label}: the original idempotency key is kept`);
      check(await present(tid("button-start-new-upload")) && !(await present(tid("section-upload-success"))), `${label}: the visitor is offered an explicit new request and is not shown a success`);
    };
    await fillStatement({ business: `Statement Changed ${tag} corrected`, name: "Cy Changed", email: emailC });
    await heldBack("Changed detail after a lost answer");
    await fillStatement({ business: `Statement Changed ${tag}`, name: "Cy Changed", email: emailC });
    await chooseFile(otherPath);
    await heldBack("Different file after a lost answer");
    await b!.click(tid("button-start-new-upload"));
    await until(async () => !(await present(tid("alert-submit-error"))), "banner cleared by the explicit new request");
    check(await storedIntent("statement_upload") === null, "Start a new request clears the unconfirmed intent, and only that action does");
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("section-upload-success")), "the explicit new request is saved", 120);
    const rowsC = await requestsFor(emailC);
    check(rowsC.length === 2 && (await storedIntent("statement_upload"))?.key !== lostIntent!.key, "The explicit new request is a second request under a new key");

    // The server saved the upload and then reported a fault: the page must keep the key and finish the same request.
    const emailD = `wcb-${tag}-stmt-faulted@example.com`;
    await freshForm("/upload-statement", "form-upload-statement");
    await fault("fail-upload");
    await fillStatement({ business: `Statement Faulted ${tag}`, name: "Fay Faulted", email: emailD });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("alert-submit-error")), "banner after a failure answer");
    const faulted = await storedIntent("statement_upload");
    check((await requestsFor(emailD)).length === 1 && faulted?.state === "unresolved" && Boolean(faulted.key) && !(await present(tid("section-upload-success"))),
      "A failure answer for an upload the server saved keeps the key as unconfirmed and shows no success");
    check(!(await bannerText()).includes("check your details"), "A failure answer is not worded as a validation problem the visitor must fix");
    await fault(null);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("section-upload-success")), "the same key finishes the faulted upload", 120);
    const rowsD = await requestsFor(emailD);
    check(rowsD.length === 1 && (await text(tid("text-upload-reference"))).trim() === shortRef(rowsD[0].id), "Retrying after the failure answer finished the one request with its original reference");

    // The server answers a key conflict: an earlier request exists under this key, so the key is kept and the visitor chooses.
    const emailE = `wcb-${tag}-stmt-conflict@example.com`;
    await freshForm("/upload-statement", "form-upload-statement");
    await fault("conflict-upload");
    await fillStatement({ business: `Statement Conflict ${tag}`, name: "Cora Conflict", email: emailE });
    await chooseFile(goodPath);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("alert-submit-error")), "banner after a key conflict");
    const conflicted = await storedIntent("statement_upload");
    check(conflicted?.state === "unresolved" && Boolean(conflicted.key) && await present(tid("button-start-new-upload")) && (await bannerText()).includes("cannot say whether it was saved"),
      "A key conflict keeps the key, says it cannot tell whether the earlier request was saved, and offers an explicit new request");
    await fault(null);
    await scrollTo(tid("button-upload-submit"));
    await b!.click(tid("button-upload-submit"));
    await until(async () => await present(tid("section-upload-success")), "the same key replays after the conflict answer", 120);
    const rowsE = await requestsFor(emailE);
    check(rowsE.length === 1 && (await text(tid("text-upload-reference"))).trim() === shortRef(rowsE[0].id), "Retrying with the kept key replayed the one request instead of creating another");
  });

  // ═══ WC-PV03: a reload while an upload is in flight restores the unconfirmed request, never a blank form ═══
  // Two real interruptions: the bytes never left the browser (hold-upload), and the server saved the upload but the page never
  // saw the answer (hold-response). Either way the reload must show an unconfirmed notice with the ORIGINAL idempotency key, send
  // nothing on its own, and let the same details finish one request, one stored file and one command.
  await step("Reload during an upload", async () => {
    await view(390);
    const storedObjects = () => count(`SELECT count(*) n FROM protected_objects`);
    for (const mode of ["hold-upload", "hold-response"] as const) {
      const delivered = mode === "hold-response";
      const email = `wcb-${tag}-stmt-${mode}@example.com`;
      const business = `Statement ${mode} ${tag}`;
      await freshForm("/upload-statement", "form-upload-statement");
      const objectsBefore = await storedObjects();
      await fault(mode);
      await fillStatement({ business, name: "Rae Reload", email });
      await chooseFile(goodPath);
      await scrollTo(tid("button-upload-submit"));
      await b!.click(tid("button-upload-submit"));
      await until(async () => (await storedIntent("statement_upload"))?.state === "pending", `${mode}: the pending intent is stored before the answer`);
      const pending = await storedIntent("statement_upload");
      if (delivered) await until(async () => (await requestsFor(email)).length === 1 && await storedObjects() - objectsBefore === 1, `${mode}: the server really saved the upload whose answer the page never saw`, 120);
      else await settle(1200);
      check(Boolean(pending?.key) && !(await present(tid("section-upload-success"))), `${mode}: the interrupted request holds a key and is not shown as received`);
      check((await requestsFor(email)).length === (delivered ? 1 : 0), `${mode}: the server holds ${delivered ? "one occurrence" : "no occurrence"} while the page is still waiting`);
      await fault(null);
      await reloadPage();
      await until(async () => await present(tid("alert-submit-error")), `${mode}: the reload restores an unconfirmed notice`);
      const notice = await text(tid("text-submit-error"));
      check(/may have been saved/.test(notice) && /will not create a duplicate/.test(notice) && /786-375-9726/.test(notice) && !(await present(tid("section-upload-success"))), `${mode}: the restored notice says the request may have been saved, promises no duplicate, and gives the phone number`);
      const restored = await storedIntent("statement_upload");
      check(restored?.key === pending!.key, `${mode}: the reload kept the original idempotency key`);
      await settle(1500);
      check((await requestsFor(email)).length === (delivered ? 1 : 0) && await storedObjects() - objectsBefore === (delivered ? 1 : 0), `${mode}: loading the page again sent nothing on its own`);
      await fillStatement({ business, name: "Rae Reload", email });
      await chooseFile(goodPath);
      await scrollTo(tid("button-upload-submit"));
      await b!.click(tid("button-upload-submit"));
      await until(async () => await present(tid("section-upload-success")), `${mode}: the same details finish the request`, 120);
      const rows = await requestsFor(email);
      check(rows.length === 1 && (await text(tid("text-upload-reference"))).trim() === shortRef(rows[0].id), `${mode}: finishing it produced one request and its reference`);
      check(await storedObjects() - objectsBefore === 1 && await count(`SELECT count(*) n FROM statement_upload_commands WHERE request_id=$1`, [pending!.key]) === 1, `${mode}: exactly one stored file and one command exist after the reload and the finish`);
      check((await storedIntent("statement_upload"))?.key === pending!.key, `${mode}: the finished request is still bound to its original key`);
    }
  });

  // ═══ C0: the mobile menu returns focus to its trigger ═════════════════════════════════════════
  await step("Mobile menu focus", async () => {
    await view(390);
    const trigger = tid("button-mobile-menu");
    const triggerFocused = () => b!.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(trigger)})`) as Promise<boolean>;
    const expanded = () => b!.evaluate(`document.querySelector(${JSON.stringify(trigger)})?.getAttribute('aria-expanded')`) as Promise<string>;
    const drawer = tid("mobile-nav-drawer");
    const openMenu = async () => {
      await b!.navigate("/");
      await until(async () => await present(trigger), "menu button");
      await b!.click(trigger);
      // Wait for the dialog's autofocus and opening transition before issuing another user input.
      await until(() => b!.evaluate(`(() => {
        const panel = document.querySelector(${JSON.stringify(drawer)});
        return panel?.dataset.state === "open" && panel.contains(document.activeElement)
          && panel.getAnimations().every(animation => animation.playState !== "running" && !animation.pending);
      })()`) as Promise<boolean>, "drawer open and focused");
    };
    const closed = (action: string) => until(async () => !(await present(drawer)), `drawer unmounted after ${action}`);

    await openMenu();
    check(await expanded() === "true" && await b!.evaluate(`document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-controls')`) === await b!.evaluate(`document.querySelector('[data-testid="mobile-nav-drawer"]').id`), "Open menu: the button reports expanded and controls the drawer");
    await press("Escape", "Escape", 27);
    await closed("Escape"); await settle(400);
    check(await triggerFocused() && await expanded() === "false", "Menu then Escape: focus returns to the Menu button and it reports collapsed");

    await openMenu();
    await b!.click('[data-testid="mobile-nav-drawer"] > button');
    await closed("close button"); await settle(400);
    check(await triggerFocused() && await expanded() === "false", "Menu then the X button: focus returns to the Menu button");

    await openMenu();
    await b!.call("Input.dispatchMouseEvent", { type: "mousePressed", x: 12, y: 420, button: "left", clickCount: 1 });
    await b!.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: 12, y: 420, button: "left", clickCount: 1 });
    await closed("overlay click"); await settle(400);
    check(await triggerFocused(), "Menu then the overlay: focus returns to the Menu button");

    await openMenu();
    check(String(await b!.evaluate("location.pathname")) === "/", "The drawer opened on the home page");
    await b!.click(tid("link-mobile-talk"));
    await closed("link navigation"); await settle(500);
    check(String(await b!.evaluate("location.pathname")) === "/about-contact", "A link in the drawer navigates to its page");
    await until(async () => await b!.evaluate("document.activeElement?.tagName") === "MAIN", "focus reaches the destination's main region", 40);
    check(!(await triggerFocused()) && await b!.evaluate("document.querySelector('main')===document.activeElement && !!document.querySelector('[data-testid=\"form-general-inquiry\"]')?.closest('main')"), "After a link navigation focus lands on the destination page's own main region, not on the old Menu button");

    // Negative control: with the trigger gone there is nothing to restore to, and this check must say so.
    await openMenu();
    await b!.evaluate(`window.__detached = document.querySelector(${JSON.stringify(trigger)}); window.__detached.remove();`);
    await press("Escape", "Escape", 27);
    await closed("Escape with trigger detached"); await settle(400);
    check(await b!.evaluate("!document.body.contains(window.__detached) && document.activeElement!==window.__detached"), "Negative control: with the trigger removed focus cannot be on it, so the restoration check fails for the intended reason");
  });

  // The file-attach step belongs to the statement worker, which does not run in this fixture. Link a retained document to the
  // occurrence exactly as that step records it (command.document_id), so the staff link is exercised against real rows.
  const statementRequest = (await h.pool.query(`SELECT * FROM inbound_requests WHERE upper(substr(id::text,1,8))=$1`, [refs.statement])).rows[0];
  const statementDocumentId = Number((await h.pool.query(`INSERT INTO documents (contact_id, type, file_name, category, access_scope, status) VALUES ($1,'statement','wcb-statement.pdf','Statements','internal','active') RETURNING id`, [statementRequest.contact_id])).rows[0].id);
  await h.pool.query(`UPDATE statement_upload_commands SET document_id=$2 WHERE request_id=$1`, [refs.statementKey, statementDocumentId]);

  // ═══ Staff: request → task → file, and the statement handoff view ═════════════════════════════
  await open("admin");
  await step("Staff views", async () => {
    await view(1280);
    await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.terminal}`);
    await until(async () => await present(tid(`inbound-row-${refs.terminal}`)), "terminal request in Inbound Operations");
    const detail = await text(tid(`request-details-${refs.terminal}`));
    check(/\$5,000–\$24,999/.test(detail) && /Restaurant/.test(detail) && /Currently leasing a terminal: Yes/.test(detail) && /No phone provided/.test(detail), "Staff see the band, business type, lease answer and that no phone was given");
    check(await present(tid(`link-work-${refs.terminal}`)), "Staff can open the review task from the request");
    await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.general}`);
    await until(async () => await present(tid(`inbound-row-${refs.general}`)), "general request");
    check(/Discuss: /.test(await text(tid(`request-details-${refs.general}`))) && !/Monthly card volume/.test(await text(tid(`request-details-${refs.general}`))), "A general inquiry shows its intent and none of the equipment fields");
    await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.statement}`);
    await until(async () => await present(tid(`inbound-row-${refs.statement}`)), "statement request");
    check(/Automatic analysis held/.test(await text(tid(`statement-analysis-${refs.statement}`))) && !/completed|queued/i.test(await text(tid(`statement-analysis-${refs.statement}`))), "A deferred statement shows analysis as held, never queued or completed");
    check((await b!.evaluate(`document.querySelector(${JSON.stringify(tid(`link-statement-file-${refs.statement}`))})?.getAttribute('href')`)) === `/api/documents/download/${statementDocumentId}`, "Request to protected file with no deal: the request opens the retained file through the protected download");

    await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.terminal}`);
    await until(async () => await present(tid(`inbound-row-${refs.terminal}`)) && !(await present(tid(`inbound-row-${refs.statement}`))), "first reference only");
    await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.statement}`);
    await until(async () => await present(tid(`inbound-row-${refs.statement}`)) && !(await present(tid(`inbound-row-${refs.terminal}`))), "second reference only");
    await b!.evaluate("history.back()");
    await until(async () => await present(tid(`inbound-row-${refs.terminal}`)) && !(await present(tid(`inbound-row-${refs.statement}`))), "Back returns to the first reference");
    check((await b!.evaluate("location.search") as string).includes(`ref=${refs.terminal}`), "Back returns to the first reference and its row (the lookup is URL-backed)");
    await b!.evaluate("history.forward()");
    await until(async () => await present(tid(`inbound-row-${refs.statement}`)) && !(await present(tid(`inbound-row-${refs.terminal}`))), "Forward returns to the second reference");
    check((await b!.evaluate("location.search") as string).includes(`ref=${refs.statement}`), "Forward returns to the second reference and its row");

    for (const [width, theme] of [[1280, "light"], [768, "dark"], [390, "light"]] as const) {
      await view(width, theme);
      await b!.navigate("/dashboard/lead-ops?tab=pipeline");
      await until(async () => await present(tid("statement-chain-panel")) && await present(tid("list-statement-chain")), `statement handoff list at ${width}`);
      await noPageOverflow(`Statement handoff ${width}px ${theme}`);
      check(await b!.evaluate(`(()=>{const c=document.querySelector('[data-testid="statement-chain-panel"]');const r=c.getBoundingClientRect();return r.left>=-1&&r.right<=window.innerWidth+1})()`), `Statement handoff ${width}px ${theme}: the panel fits the viewport`);
    }
    await view(1280, "light");
    await b!.navigate("/dashboard/lead-ops?tab=pipeline");
    await until(async () => await present(tid(`row-chain-${refs.statement}`)), "the statement appears in the handoff view");
    const row = await text(tid(`row-chain-${refs.statement}`));
    check(/manual review/i.test(await text(tid(`badge-chain-status-${refs.statement}`))) && /Automatic analysis held/.test(row), "The handoff view says manual review and analysis held for a deferred statement");
    check(!/Complete/.test(await text(tid(`badge-chain-status-${refs.statement}`))), "No deferred statement is labelled complete");
    check(/held/i.test(await text(tid("text-chain-analysis-setting"))), "The panel states that automatic analysis is held");
    check(await present(tid(`link-chain-file-${refs.statement}`)) && (await b!.evaluate(`document.querySelector(${JSON.stringify(tid(`link-chain-file-${refs.statement}`))}).getAttribute('href')`)) === `/api/documents/download/${statementDocumentId}`, "The retained file link is the protected admin/manager download of that occurrence's document");
    check(/Showing \d+ of the latest \d+ requests as of /.test(await text(tid("text-chain-scope"))), "The panel states its window and as-of time");

    // A failed read is never an all-clear.
    b!.failRead("/api/operator/statement-chain");
    await b!.click(tid("button-refresh-chain"));
    await until(async () => await present(tid("chain-unavailable")), "unavailable state");
    check(!(await present(tid("chain-empty"))) && !(await present(tid("list-statement-chain"))) && /not an all-clear/i.test(await text(tid("chain-unavailable"))), "A failed read says unavailable and 'not an all-clear', never an empty or healthy list");
    check(await present(tid("button-chain-retry")), "The unavailable state offers Retry");
    b!.failRead(null);
    await b!.click(tid("button-chain-retry"));
    await until(async () => await present(tid("list-statement-chain")), "Retry recovers");
    check(true, "Retry loads the list again");
  });

  // ═══ WC-PV04: both staff views word analysis from this upload's own evidence ═════════════════
  // The statement fixture is linked to a deal whose shared analysis status says "complete". That value only records that the deal
  // BLUEPRINT finished (it is set before the structured extraction runs and a later extraction failure does not revert it), so it can
  // never complete a statement: only an analyzer result record that names this upload's document can. The upload's own recorded steps
  // are varied, and result records are added in order (the newest record per deal and document decides). Rows added to the audit log
  // name a deal that is deleted afterwards, so they cannot be read by anything else. The fixture is restored afterwards.
  await step("Analysis wording follows this upload's own evidence", async () => {
    await view(1280);
    const original = (await h.pool.query(`SELECT status, result FROM statement_upload_commands WHERE request_id=$1`, [refs.statementKey])).rows[0];
    const dealId = Number((await h.pool.query(`INSERT INTO deals (contact_id, pipeline, stage, analysis_status) VALUES ($1,'sales','New Lead','complete') RETURNING id`, [statementRequest.contact_id])).rows[0].id);
    const stepsOf = (analysis: "queued" | "held" | "failed" | null) => analysis === null ? null : { steps: [
      { step: 4, name: "File attached", state: "done" },
      { step: 5, name: analysis === "queued" ? "AI analysis queued" : analysis === "held" ? "AI analysis held" : "AI analysis could not be queued", state: analysis === "queued" ? "done" : analysis },
    ] };
    const record = (action: "statement_analysis_complete" | "statement_analysis_failed") => async () => {
      await h.pool.query(`INSERT INTO audit_logs (action, entity_type, entity_id, actor_type, details) VALUES ($1,'deal',$2,'system',$3::jsonb)`, [action, String(dealId), JSON.stringify({ documentId: statementDocumentId })]);
    };
    const { ANALYSIS_LABEL } = await import("../../shared/statement-chain-state");
    // Inbound Operations words held and not-queued with a staff action; the handoff panel uses the shared short label.
    const variants: Array<{ name: string; steps: ReturnType<typeof stepsOf>; before?: () => Promise<void>; inbound: string; handoff: string; forbidden: RegExp }> = [
      { name: "held step on a deal marked complete", steps: stepsOf("held"), inbound: "Automatic analysis held — review the statement manually", handoff: ANALYSIS_LABEL.held, forbidden: /completed|queued/i },
      { name: "failed enqueue on a deal marked complete", steps: stepsOf("failed"), inbound: "Analysis could not be queued — review the statement manually", handoff: ANALYSIS_LABEL.not_queued, forbidden: /completed|^queued/i },
      { name: "queued step on a deal whose blueprint finished (status complete, no result record for this document)", steps: stepsOf("queued"), inbound: "Analysis result not recorded for this statement", handoff: ANALYSIS_LABEL.not_recorded, forbidden: /completed|queued|failed|held/i },
      { name: "finished command with no recorded steps", steps: stepsOf(null), inbound: "Analysis result not recorded for this statement", handoff: ANALYSIS_LABEL.not_recorded, forbidden: /completed|queued/i },
      { name: "queued step with a result record that names this document", steps: stepsOf("queued"), before: record("statement_analysis_complete"), inbound: "Analysis completed", handoff: ANALYSIS_LABEL.completed, forbidden: /held|not /i },
      { name: "later structured-analysis failure for this document after the deal blueprint completed", steps: stepsOf("queued"), before: record("statement_analysis_failed"), inbound: "Analysis failed", handoff: ANALYSIS_LABEL.failed, forbidden: /completed|queued|held|not /i },
    ];
    try {
      await h.pool.query(`UPDATE inbound_requests SET deal_id=$2 WHERE id=$1`, [statementRequest.id, dealId]);
      for (const variant of variants) {
        if (variant.before) await variant.before();
        await h.pool.query(`UPDATE statement_upload_commands SET status='succeeded', result=$2::jsonb WHERE request_id=$1`, [refs.statementKey, variant.steps ? JSON.stringify(variant.steps) : null]);
        await b!.navigate(`/dashboard/lead-ops?tab=pipeline&ref=${refs.statement}`);
        await until(async () => await present(tid(`statement-analysis-${refs.statement}`)), `${variant.name}: the request row`);
        const inbound = (await text(tid(`statement-analysis-${refs.statement}`))).trim();
        await b!.navigate("/dashboard/lead-ops?tab=pipeline");
        await until(async () => await present(tid(`text-chain-analysis-${refs.statement}`)), `${variant.name}: the handoff row`);
        const handoff = (await text(tid(`text-chain-analysis-${refs.statement}`))).trim();
        check(inbound === variant.inbound && !variant.forbidden.test(inbound), `Inbound Operations, ${variant.name}: says "${variant.inbound}" (saw "${inbound}")`);
        check(handoff === variant.handoff && !variant.forbidden.test(handoff), `Statement handoff, ${variant.name}: says "${variant.handoff}" (saw "${handoff}")`);
      }
    } finally {
      await h.pool.query(`UPDATE inbound_requests SET deal_id=NULL WHERE id=$1`, [statementRequest.id]);
      await h.pool.query(`UPDATE statement_upload_commands SET status=$2, result=$3::jsonb WHERE request_id=$1`, [refs.statementKey, original.status, original.result === null ? null : JSON.stringify(original.result)]);
      // Retire the fixture without deleting its append-only movement history.
      await h.pool.query(`UPDATE deals SET archived_at=now() WHERE id=$1`, [dealId]);
    }
  });

  await open("manager");
  await step("Manager", async () => {
    await view(1280);
    await b!.navigate("/dashboard/lead-ops?tab=pipeline");
    await until(async () => await present(tid("statement-chain-panel")) && await present(tid("list-statement-chain")), "manager statement handoff");
    check(await present(tid(`link-chain-file-${refs.statement}`)), "A manager can open the request and the retained file link");
  });

  await open("agent");
  await step("Agent", async () => {
    await b!.navigate("/dashboard");
    await until(async () => (await b!.text()).length > 200, "agent dashboard");
    check(await b!.evaluate("fetch('/api/operator/statement-chain').then(r=>r.status)") === 403, "An agent's statement handoff request is refused with 403");
    await b!.navigate("/dashboard/lead-ops?tab=pipeline");
    await settle(1500);
    check(!(await present(tid("statement-chain-panel"))), "An agent never sees the statement handoff panel");
  });

  // Real persisted Chromium zoom (200%): the window is not resized or emulated, so the layout viewport is the browser's own.
  await open("anonymous", 2);
  await step("Native 200% browser zoom", async () => {
    const pages: Array<[string, string, string]> = [
      ["Free Smart Terminal", "/free-smart-terminal", ""],
      ["Terminal inquiry", "/get-started?offer=free-terminal", "form-terminal-inquiry"],
      ["General inquiry", "/about-contact", "form-general-inquiry"],
      ["Support", "/support", "form-support"],
      ["Statement review", "/upload-statement", "form-upload-statement"],
    ];
    for (const [label, route, formId] of pages) {
      await b!.navigate(route);
      await until(async () => (formId ? await present(tid(formId)) : await present("h1")), `${label} at 200% zoom`);
      await settle(400);
      const geo = await b!.evaluate(`({ ratio: devicePixelRatio, cssWidth: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth + 1, h1: document.querySelectorAll('h1').length })`) as { ratio: number; cssWidth: number; overflow: boolean; h1: number };
      check(geo.ratio === 2 && geo.cssWidth <= 800, `${label}: the browser really runs at 200% zoom (device pixel ratio ${geo.ratio}, ${geo.cssWidth} CSS px wide)`);
      check(!geo.overflow && geo.h1 === 1, `${label} at 200% zoom: no horizontal page overflow and one page heading`);
      if (formId) {
        const submit = `${tid(formId)} button[type="submit"]`;
        await b!.evaluate(`document.querySelector(${JSON.stringify(submit)})?.scrollIntoView({block:'center'})`);
        await settle(250);
        check(await b!.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(submit)});if(!el)return false;const r=el.getBoundingClientRect();if(r.width<1||r.left<-1||r.right>innerWidth+1)return false;const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!hit&&(el===hit||el.contains(hit))})()`), `${label} at 200% zoom: the submit action is reachable and not covered by the header, banner or assistant`);
      }
    }
  });

  await step("Accounting", async () => {
    exceptionsByActor[actor] = [...(exceptionsByActor[actor] ?? []), ...b!.exceptions];
    const all = Object.entries(exceptionsByActor).flatMap(([who, list]) => list.map((e) => `${who}: ${e}`));
    check(all.length === 0, `No uncaught browser exception in any role (${all.slice(0, 2).join(" ; ")})`);
    check(h.externalCalls() === 0, "No external network call was attempted");
    const evidence = await outboundEvidence();
    check(evidence.sent === 0 && evidence.receipts === 0, "No message or receipt was sent or recorded as sent");
  });

  assert.equal(failures.length, 0, `Failed sections:\n${failures.join("\n")}`);
  await writeFile(`${dir}/receipt.json`, JSON.stringify({ checks: checks.length, widths: [320, 390, 768, 1024, 1440], roles: ["anonymous", "admin", "manager", "agent"], productionData: false, providerTransport: "denied" }, null, 2));
  console.log(`\nPublic W-C intake browser acceptance: ${checks.length} checks passed; screenshots in ${dir}`);
} finally {
  if (b) await b.close().catch(() => {});
  await h.close().catch(() => {});
}
process.exit(0);
