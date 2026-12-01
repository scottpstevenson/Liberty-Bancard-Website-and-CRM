import type { Express } from "express";
import { MERCHANT_PAYMENTS_PATH, MERCHANT_PORTAL_PATH, PAYARC_MERCHANT_DASHBOARD_URL } from "@shared/merchant-access";

const LIBERTY_PAYMENTS_HOSTS = new Set([
  "payments.libertybancard.com",
  "www.payments.libertybancard.com",
]);

export function merchantPaymentsDestination(configuredUrl: string | undefined): string {
  if (!configuredUrl?.trim()) return PAYARC_MERCHANT_DASHBOARD_URL;

  try {
    const destination = new URL(configuredUrl.trim());
    if (
      destination.protocol === "https:" &&
      LIBERTY_PAYMENTS_HOSTS.has(destination.hostname) &&
      !destination.port &&
      !destination.username &&
      !destination.password &&
      !destination.search &&
      !destination.hash
    ) {
      return destination.href;
    }
  } catch {
    // An incomplete configuration falls back to Payarc's published sign-in.
  }

  return PAYARC_MERCHANT_DASHBOARD_URL;
}

export function registerMerchantPaymentsRoutes(app: Express) {
  // Older merchant welcome emails used this address.
  app.get("/merchant-portal", (_req, res) => res.redirect(302, MERCHANT_PORTAL_PATH));

  app.get(MERCHANT_PAYMENTS_PATH, (_req, res) => {
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    });
    res.redirect(302, merchantPaymentsDestination(process.env.PAYARC_CO_BRANDED_DASHBOARD_URL));
  });
}
