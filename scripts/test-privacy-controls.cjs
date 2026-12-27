const req = require("module").createRequire(process.cwd() + "/package.json"),
  { JSDOM } = req("jsdom"),
  assert = require("node:assert/strict");
const code = req("esbuild").buildSync({
  stdin: {
    contents: `import {CookieConsent} from "./client/src/components/CookieConsent"; import {createRoot} from 'react-dom/client'; import {trackConversion,optOutOfTracking} from './client/src/lib/tracking'; window.reject=optOutOfTracking;window.lead=id=>trackConversion("general_inquiry_submission",undefined,id);createRoot(document.querySelector('#app')).render(<CookieConsent/>);`,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  jsx: "automatic",
  bundle: true,
  write: false,
  tsconfig: "tsconfig.json",
  define: {
    "import.meta.env": JSON.stringify({
      VITE_GA4_MEASUREMENT_ID: "G-FIXTURE",
      VITE_FB_PIXEL_ID: "123456789",
      VITE_GOOGLE_ADS_LEAD_CONVERSION: "AW-123456/fixture_label",
    }),
  },
}).outputFiles[0].text;
(async () => {
  for (const [query, mode, expected] of [
    ["utm_source=ig&utm_medium=paid_social&fbclid=example", "opt-out", true],
    ["utm_source=fb&utm_medium=paid_social&fbclid=example", "blocked", false],
    ["utm_source=fb&utm_medium=paid_social&token=secret", "opt-out", false],
    ["igsh=private&igsh=second&utm_source=ig&fbclid=example", "opt-out", true],
    ["igshid=private&utm_source=ig", "opt-out", true],
    ["mibextid=private&utm_source=fb", "opt-out", true],
    ["igsh=private&token=secret", "opt-out", false],
    ["igsh=private&extra=unknown", "opt-out", false],
    ["igsh=private&utm_source=me%40example.org", "opt-out", false],
    ["igsh=private", "blocked", false],
    ["igsh=private", "opt-in", false],
  ]) {
    const { window: w } = new JSDOM('<script></script><div id="app"></div>', {
      url: "https://libertybancard.com/payment-processing?" + query,
      runScripts: "outside-only",
    });
    w.Date.now = () => Date.parse("2026-12-19T20:00:00Z");
    w.history.replaceState({ keep: 1 }, "", w.location.href);
    const views = [];
    w.fbq = (method, event, singleEvent) => { if ((method === "trackSingle" ? singleEvent : event) === "PageView") views.push(w.location.href); };
    const diagnostics = [];
    w.fetch = async (url, opts) => {
      if (url === "/landing-check") diagnostics.push(opts);
      return { ok: true, json: async () => ({ mode }) };
    };
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.eval(code);
    await new Promise(r => setTimeout(r, 150));
    if (query.includes("paid_social") || query.includes("fbclid=")) {
      assert.deepEqual(diagnostics.map(d=>d.headers["X-Landing-Stage"]).sort(),
        expected ? ["allowed","boot","queued"] : ["boot", mode === "blocked" ? "restricted" : "unsafeUrl"]);
      for (const d of diagnostics) {
        assert.equal(d.referrerPolicy,"no-referrer");
        assert.equal(d.credentials,"omit");
        assert.doesNotMatch(JSON.stringify(d),/example|secret/);
      }
    } else assert.equal(diagnostics.length, 0);
    assert.equal(views.length, expected ? 1 : 0, query);
    assert.equal(w.history.state.keep, 1);
    if (expected) {
      assert.doesNotMatch(views[0], /private|igsh|mibextid|second/);
      assert.match(views[0], /utm_source=/);
      if (query.includes("fbclid")) assert.match(views[0], /fbclid=example/);
    } else assert.equal(w.location.search, "?" + query);
    w.close();
  }
  for (const mode of ["opt-out", "opt-in", "blocked", "error"]) {
    const { window: w } = new JSDOM(
      '<html><head><meta name="liberty-chat" content="available"><script></script></head><body><div id="app"></div></body></html>',
      {
        url: "https://libertybancard.com/payment-processing",
        runScripts: "outside-only",
      },
    );
    const calls = [];
    w.gtag = w.fbq = (...a) => calls.push(a[1]);
    w.fetch = async () => ({
      ok: mode !== "error",
      json: async () => ({ mode }),
    });
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.eval(code);
    await new Promise((r) => setTimeout(r, 140));
    const buttons = () => [...w.document.querySelectorAll("button")];
    console.log(
      mode,
      buttons().map((x) => x.textContent),
    );
    w.lead("first");
    for (const e of ["generate_lead", "conversion", "Lead"])
      assert.equal(calls.includes(e), mode === "opt-out", e);
    if (mode === "opt-out") {
      buttons()
        .find((x) => x.textContent === "Opt out")
        .click();
      w.lead("next");
      assert.equal(w.localStorage.lb_cookie_consent, "essential");
      for (const e of ["generate_lead", "conversion", "Lead"])
        assert.equal(calls.filter((x) => x === e).length, 1);
    }
    const wait = () => new Promise((r) => setTimeout(r, 100));
    const chat = () => w.document.querySelector("#lb-highlevel-chat");
    assert(!chat());
    if (mode === "opt-in") {
      buttons()
        .find((x) => x.textContent === "Accept All")
        .click();
      await wait();
      assert(chat());
      w.lead("approved");
      for (const e of ["generate_lead", "conversion", "Lead"])
        assert(calls.includes(e));
      w.reject();
      await wait();
      assert.equal(w.localStorage.lb_cookie_consent, "essential");
      assert.equal(JSON.parse(w.localStorage.lb_privacy_history).length, 2);
      w.lead("withdrawn");
      for (const e of ["generate_lead", "conversion", "Lead"])
        assert.equal(calls.filter((x) => x === e).length, 1);
    }
    if (mode === "error") {
      buttons()
        .find((x) => x.textContent === "Reject Non-Essential")
        .click();
      await wait();
      w.lead("refused");
      assert(!calls.includes("Lead"));
      assert(!chat());
    }
    await wait();
    w.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
