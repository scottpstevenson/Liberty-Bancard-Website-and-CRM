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
