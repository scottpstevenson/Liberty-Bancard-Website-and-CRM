type Call = any[];

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail = "") {
  if (condition) {
    console.log(`PASS: ${label}`);
    passed++;
  } else {
    console.error(`FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

function createBrowserMocks(path = "/") {
  const gtagCalls: Call[] = [];
  const fbqCalls: Call[] = [];
  const gtag = (...args: any[]) => gtagCalls.push(args);
  const firstScript: any = {
    parentNode: {
      insertBefore: (script: any) => { scripts.push(script); },
    },
  };
  const scripts: any[] = [];
  (globalThis as any).window = {
    gtag,
    fbq: (...args: any[]) => fbqCalls.push(args),
    dataLayer: [],
    location: new URL(path, "https://libertybancard.com"),
  };
  (globalThis as any).document = {
    head: { appendChild: (script: any) => { scripts.push(script); } },
    createElement: () => ({ async: false, src: "", parentNode: null }),
    getElementsByTagName: () => [firstScript],
  };
  const values = new Map<string,string>();
  (globalThis as any).localStorage = {
    getItem: (key:string) => values.get(key) ?? null,
    setItem: (key:string,value:string) => values.set(key,value),
    removeItem: (key:string) => values.delete(key),
  };
  return { gtagCalls, fbqCalls, scripts };
}

async function loadTracking(scenario: string, path?: string) {
  const mocks = createBrowserMocks(path);
  process.env.VITE_GA4_MEASUREMENT_ID = "G-FIXTURE";
  process.env.VITE_FB_PIXEL_ID = "123456789";
  process.env.VITE_GOOGLE_ADS_LEAD_CONVERSION = "AW-123456/fixture_label";
  const tracking = await import(`../client/src/lib/tracking.ts?scenario=${scenario}`);
  return { ...mocks, tracking };
}

function consentUpdate(calls: Call[]) {
  return calls.find((args) => args[0] === "consent" && args[1] === "update")?.[2];
}

function eventLocation(calls: Call[], event: string) {
  const payload = calls.findLast((args) => args[0] === "event" && args[1] === event)?.[2];
  return payload ? new URL(payload.page_location).searchParams : undefined;
}

async function runTests() {
  {
    const { gtagCalls, fbqCalls, tracking } = await loadTracking("reject");
    tracking.applyConsentPreferences({ analytics: false, marketing: false });
    const update = consentUpdate(gtagCalls);
    assert(
      update?.analytics_storage === "denied" &&
        update?.ad_storage === "denied" &&
        update?.ad_user_data === "denied" &&
        update?.ad_personalization === "denied",
      "Reject sends denied updates for analytics and all ad consent keys",
    );
    assert(!fbqCalls.some((args) => args[0] === "init"), "Reject does not initialize Meta Pixel");
  }

  {
    const { gtagCalls, fbqCalls, tracking } = await loadTracking("accept");
    tracking.applyConsentPreferences({ analytics: true, marketing: true, adsWebsiteMeasurement: true });
    const update = consentUpdate(gtagCalls);
    assert(
      update?.analytics_storage === "granted" &&
        update?.ad_storage === "granted" &&
        update?.ad_user_data === "granted" &&
        update?.ad_personalization === "denied",
      "Explicit website ad measurement grants Google measurement consent and denies personalization",
    );
    assert(fbqCalls.filter((args) => args[0] === "init").length === 1, "Accept initializes Meta Pixel exactly once");
  }

  {
    const { gtagCalls, fbqCalls, tracking } = await loadTracking("custom");
    tracking.applyConsentPreferences({ analytics: true, marketing: false });
    const update = consentUpdate(gtagCalls);
    assert(
      update?.analytics_storage === "granted" &&
        update?.ad_storage === "denied" &&
        update?.ad_user_data === "denied" &&
        update?.ad_personalization === "denied",
      "Custom consent grants analytics while denying all ad consent keys",
    );
    assert(!fbqCalls.some((args) => args[0] === "init"), "Custom analytics-only consent does not initialize Meta Pixel");
  }

  {
    const { fbqCalls, tracking } = await loadTracking("preference-change");
    tracking.applyConsentPreferences({ analytics: false, marketing: true });
    tracking.applyConsentPreferences({ analytics: true, marketing: true });
    assert(fbqCalls.filter((args) => args[0] === "init").length === 1, "Repeated marketing grants initialize Meta Pixel only once");
    assert(fbqCalls.filter((args) => args[0] === "trackSingle" && args[1] === "123456789" && args[2] === "PageView").length === 1, "Repeated marketing grants fire one Meta PageView");
  }

  {
    const mocks = createBrowserMocks("/payment-processing?utm_source=google&utm_medium=cpc");
    (globalThis as any).localStorage.getItem = (key: string) =>
      key === "lb_cookie_consent" ? "custom" : key === "lb_cookie_prefs" ? '{"analytics":true}' : null;
    const restored = await import("../client/src/lib/tracking.ts?scenario=restore" + "-analytics");
    assert(!mocks.scripts.length, "Saved choices wait for server privacy signals");
    restored.applyVisitorMode("opt-in");
    assert(mocks.scripts.length === 1 && eventLocation(mocks.gtagCalls, "page_view")?.get("utm_medium") === "cpc", "Returning consent records paid landing after resolution");
    mocks.scripts[0].onerror();
    restored.trackPageView();
    assert(mocks.scripts.length === 2 && mocks.gtagCalls.filter(x => x[1] === "page_view").length === 1, "Recover from failed tag load without duplicate views");
    restored.applyConsentPreferences({analytics:false, marketing:false});
    mocks.scripts[1].onerror();
    restored.trackPageView();
    assert(mocks.scripts.length === 2, "No retry after rejection");
  }
  const paidSearch = "?utm_source=google&utm_medium=cpc&utm_campaign=1234567890&utm_content=9876543210&gclid=TesTER-123&token=private-fixture";
  for (const path of ["/payment-processing", "/upload-statement", "/pricing-and-programs", "/free-analysis"]) {
    const analyticsOnly = await loadTracking(`analytics-only-${path}`, path + paidSearch);
    analyticsOnly.tracking.applyConsentPreferences({ analytics: true, marketing: true });
    const landing = eventLocation(analyticsOnly.gtagCalls, "page_view");
    assert(
      landing?.get("utm_campaign") === "1234567890" && landing.get("utm_id") === "1234567890" && landing.get("utm_content") === "9876543210",
      `${path} preserves the Google Ads campaign and creative IDs`,
    );
    assert(landing && !landing.has("gclid") && !landing.has("token"), `${path} excludes click IDs without website ad consent and excludes private parameters`);
    analyticsOnly.tracking.applyConsentPreferences({ analytics: true, marketing: true, adsWebsiteMeasurement: true });
    analyticsOnly.tracking.trackConversion("general_inquiry_submission", undefined, "fixture-late-consent");
    assert(eventLocation(analyticsOnly.gtagCalls, "generate_lead")?.get("gclid") === "TesTER-123", `${path} includes the click ID in GA events after consent is granted`);
    assert(analyticsOnly.gtagCalls.filter((args) => args[0] === "event" && args[1] === "page_view").length === 1, `${path} updates consent without duplicating the page view`);

    const consented = await loadTracking(`with-ads-consent-${path}`, path + paidSearch);
    consented.tracking.applyConsentPreferences({ analytics: true, marketing: true, adsWebsiteMeasurement: true });
    const consentedLanding = eventLocation(consented.gtagCalls, "page_view");
    assert(consentedLanding?.get("gclid") === "TesTER-123" && !consentedLanding.has("token"), `${path} sends the valid click ID on the consented GA4 page view`);
    assert(!consented.gtagCalls.some((args) => ["set", "config"].includes(args[0]) && JSON.stringify(args).includes("TesTER-123")), `${path} keeps click IDs out of persistent tag configuration`);
    consented.tracking.applyConsentPreferences({ analytics: true, marketing: false });
    consented.tracking.trackConversion("general_inquiry_submission", undefined, "fixture-revocation");
    assert(eventLocation(consented.gtagCalls, "generate_lead")?.has("gclid") === false, `${path} drops the click ID after consent is revoked`);
  }

  for (const key of ["gclid", "gbraid", "wbraid"]) {
    const {tracking, gtagCalls} = await loadTracking(key, "/payment-processing?"+key+"=Valid_123&private=secret");
    tracking.applyConsentPreferences({analytics:true, marketing:false});
    assert(!eventLocation(gtagCalls, "page_view")?.has(key), key+" requires ads consent");
    tracking.applyConsentPreferences({analytics:true, marketing:true, adsWebsiteMeasurement:true});
    tracking.trackConversion("general_inquiry_submission");
    assert(!eventLocation(gtagCalls, "generate_lead"), "No receiptless lead for "+key);
    for (let i=0; i<2; i++) tracking.trackConversion("general_inquiry_submission", undefined, "private-receipt");
    for (const name of ["generate_lead","conversion"]) {
      const query = eventLocation(gtagCalls,name);
      assert(query?.get(key)==="Valid_123" && !query.has("private") && gtagCalls.filter(x=>x[1]===name).length===1, key+" single consented "+name);
    }
    assert(!JSON.stringify(gtagCalls).includes("private-receipt"), "Receipt stays local");
  }
  const invalid = await loadTracking("invalid-attribution", "/payment-processing?utm_source=other&utm_medium=cpc&utm_campaign=1234567890&utm_content=9876543210&gclid=invalid%40example.com");
  invalid.tracking.applyConsentPreferences({ analytics: true, marketing: true, adsWebsiteMeasurement: true });
  const invalidLanding = eventLocation(invalid.gtagCalls, "page_view");
  assert(invalidLanding && !invalidLanding.has("utm_campaign") && !invalidLanding.has("utm_content") && !invalidLanding.has("gclid"), "The Google Ads exception excludes other numeric UTMs and malformed click IDs");

  // Normal ad links must not stop Meta. Links that could carry a person's details, and private pages, still must.
  const metaViews = async (name: string, path: string) => {
    const run = await loadTracking("meta-" + name, path);
    run.tracking.applyConsentPreferences({ analytics: true, marketing: true });
    return run.fbqCalls.filter((args) => args[2] === "PageView").length;
  };
  for (const [name, path] of [
    ["inquiry-anchor", "/about-contact#inquiry"],
    ["meta-ids", "/get-started?utm_source=facebook&utm_medium=paid_social&utm_campaign=120210000000000123&utm_content=120210000000000456&utm_id=120210000000000123&fbclid=Abc_123"],
    ["google-ids", "/get-started?utm_source=google&utm_medium=cpc&utm_campaign=1234567890&gad_source=1&gad_campaignid=1234567890&gbraid=Abc_123&wbraid=Abc_123"],
  ]) assert(await metaViews(name, path) === 1, `Meta counts the page on ${name}`);
  for (const [name, path] of [
    ["token-hash", "/about-contact#token=abc"],
    ["digits-hash", "/about-contact#a1b2c3"],
    ["phone-as-campaign", "/get-started?utm_source=facebook&utm_campaign=13055550142"],
    ["unknown-parameter", "/get-started?utm_source=facebook&note=hello"],
    ["statement-page", "/upload-statement"],
    ["application-page", "/merchant-application"],
    ["application-documents", "/application-documents"],
  ]) assert(await metaViews(name, path) === 0, `Meta stays off on ${name}`);

  const count = await loadTracking("countable", "/about-contact#inquiry");
  count.tracking.applyConsentPreferences({ analytics: true, marketing: true, adsWebsiteMeasurement: true });
  const fired = () => [count.gtagCalls.filter(x=>x[1]==="generate_lead").length, count.gtagCalls.filter(x=>x[1]==="conversion").length, count.fbqCalls.filter(x=>x[1]==="Lead").length].join();
  for (const type of ["general_inquiry_submission", "callback_request", "statement_upload"]) count.tracking.trackConversion(type, undefined, "held-" + type, undefined, "none");
  assert(fired() === "0,0,0", "A staff test counts nowhere");
  count.tracking.trackConversion("estimate_request", undefined, "new-lead-1", undefined, "google");
  assert(fired() === "1,1,0", "A new lead waiting for review counts for Google and not yet for Meta");
  count.tracking.trackConversion("callback_request", undefined, "callback-1");
  assert(fired() === "2,2,1", "A callback request counts once in GA4, Google Ads and Meta");
  count.tracking.trackConversion("statement_upload", undefined, "statement-1");
  assert(fired() === "3,3,1", "A statement counts for Google and never for Meta");

  const fl = await loadTracking("florida", "/payment-processing?gclid=Fixture_123");
  const mode = fl.tracking.applyVisitorMode("opt-out");
  assert(mode.automatic && !mode.level && !mode.preferences.adsMeasurement, "Florida default leaves offline sharing off and saves no grant");
  const lead = (id:string) => fl.tracking.trackConversion("general_inquiry_submission", undefined, id);
  lead("first"); lead("first");
  const counts = () => [fl.gtagCalls.filter(x=>x[1]==="generate_lead").length,fl.gtagCalls.filter(x=>x[1]==="conversion").length,fl.fbqCalls.filter(x=>x[1]==="Lead").length].join();
  assert(counts()==="1,1,1", "One GA4, Ads and Meta event per receipt");
  fl.tracking.saveCookieConsent("essential",{necessary:true,analytics:false,marketing:false,functional:false});
  lead("second");
  assert(!fl.tracking.applyVisitorMode("opt-out").automatic, "Saved refusal overrides Florida default");
  lead("third");
  assert(counts()==="1,1,1", "Refusal stops all three");
  fl.tracking.saveCookieConsent("all",{necessary:true,analytics:true,marketing:true,functional:true,adsWebsiteMeasurement:true,adsMeasurement:true});
  fl.tracking.applyVisitorMode("blocked");
  lead("fourth");
  assert(counts()==="1,1,1", "Privacy signal overrides saved grant");
  console.log(`\nCookie consent tracking tests: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((error) => {
  console.error("FAIL: Cookie consent tracking test runner", error);
  process.exit(1);
});
