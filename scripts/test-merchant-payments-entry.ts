import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { MERCHANT_PAYMENTS_PATH, MERCHANT_PORTAL_PATH, PAYARC_MERCHANT_DASHBOARD_URL } from "@shared/merchant-access";
import { merchantPaymentsDestination, registerMerchantPaymentsRoutes } from "../server/routes/merchant-payments";

const brandedUrl = "https://payments.libertybancard.com/signin";
assert.equal(merchantPaymentsDestination(brandedUrl), brandedUrl);
assert.equal(merchantPaymentsDestination(" https://www.payments.libertybancard.com/signin "), "https://www.payments.libertybancard.com/signin");
for (const configuration of [
  undefined,
  "",
  "https://payments.libertybancard.com.example.net/signin",
  "https://payments.libertybancard.com@example.net/signin",
  "https://user:password@payments.libertybancard.com/signin",
  "http://payments.libertybancard.com/signin",
  "https://payments.libertybancard.com:8080/signin",
  "https://payments.libertybancard.com/signin?redirect=https://example.net",
  "https://payments.libertybancard.com/signin#other",
  "javascript:alert(1)",
]) {
  assert.equal(merchantPaymentsDestination(configuration), PAYARC_MERCHANT_DASHBOARD_URL);
}

async function main() {
  const app = express();
  registerMerchantPaymentsRoutes(app);
  const server = app.listen(0, "127.0.0.1");
  const original = process.env.PAYARC_CO_BRANDED_DASHBOARD_URL;
  try {
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    delete process.env.PAYARC_CO_BRANDED_DASHBOARD_URL;
    const fallback = await fetch(`${origin}${MERCHANT_PAYMENTS_PATH}?next=https://example.net`, { redirect: "manual" });
    assert.equal(fallback.status, 302);
    assert.equal(fallback.headers.get("location"), PAYARC_MERCHANT_DASHBOARD_URL);
    assert.equal(fallback.headers.get("cache-control"), "no-store");
    assert.equal(fallback.headers.get("referrer-policy"), "no-referrer");

    process.env.PAYARC_CO_BRANDED_DASHBOARD_URL = brandedUrl;
    const branded = await fetch(`${origin}${MERCHANT_PAYMENTS_PATH}`, { redirect: "manual" });
    assert.equal(branded.status, 302);
    assert.equal(branded.headers.get("location"), brandedUrl);

    const legacy = await fetch(`${origin}/merchant-portal`, { redirect: "manual" });
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.get("location"), MERCHANT_PORTAL_PATH);
  } finally {
    if (original === undefined) delete process.env.PAYARC_CO_BRANDED_DASHBOARD_URL;
    else process.env.PAYARC_CO_BRANDED_DASHBOARD_URL = original;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  console.log("Merchant Payarc sign-in redirects passed.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
