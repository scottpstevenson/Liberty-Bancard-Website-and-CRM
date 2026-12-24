/** Errors a person sees are sentences; the machine-readable parts stay on typed properties. */
import assert from "node:assert/strict";
import {
  ApiRequestError, describeReadError, GENERIC_ERROR, humanErrorMessage, isTechnicalText, statusMessage, toReadableText,
} from "../client/src/lib/api-error";
import { readableToast } from "../client/src/hooks/use-toast";
import { apiRequest, getQueryFn, parseApiRequestError } from "../client/src/lib/queryClient";

let checks = 0;
const eq = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const ok = (value: unknown, label: string) => { assert.ok(value, label); checks++; };

const html = "<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>";
const sqlText = 'Failed query: select "id", "email" from "contacts" where "owner" = $1\nparams: avery';
const stack = "TypeError: Cannot read properties of undefined (reading 'id')\n    at handler (/app/server/routes/deals.ts:120:14)";
const zod = [{ code: "invalid_type", path: ["businessName"], message: "Required" }, { code: "too_small", path: ["contact", "phone"], message: "Enter a 10 digit number" }];

/** [status, body, what the person reads] */
const responses: Array<[number, string, string]> = [
  [400, JSON.stringify({ message: "Choose a start date before the end date." }), "Choose a start date before the end date."],
  [409, JSON.stringify({ code: "VERSION_CONFLICT", message: "Someone else saved this record. Reload it to continue." }), "Someone else saved this record. Reload it to continue."],
  [400, JSON.stringify({ error: "Provide entityIds or all=true" }), "Provide entityIds or all=true"],
  [422, JSON.stringify({ message: "Validation failed", errors: zod }), "Business name: Required. Phone: Enter a 10 digit number"],
  [422, JSON.stringify({ error: "invalid_input", issues: zod }), "Business name: Required. Phone: Enter a 10 digit number"],
  [400, JSON.stringify({ message: JSON.stringify(zod) }), "Business name: Required. Phone: Enter a 10 digit number"],
  [409, JSON.stringify({ error: "typed_confirmation_required" }), statusMessage(409)],
  [403, JSON.stringify({ message: "Forbidden" }), statusMessage(403)],
  [401, JSON.stringify({ message: "Unauthorized" }), statusMessage(401)],
  [404, "Not Found", statusMessage(404)],
  [429, "Too many requests", statusMessage(429)],
  [502, html, statusMessage(502)],
  [404, html, statusMessage(404)],
  [500, JSON.stringify({ error: 'column "ownr" does not exist' }), statusMessage(500)],
  [500, JSON.stringify({ message: sqlText }), statusMessage(500)],
  [400, JSON.stringify({ message: 'duplicate key value violates unique constraint "contacts_email_uidx"' }), statusMessage(400)],
  [500, stack, statusMessage(500)],
  [503, JSON.stringify({ code: "CAMPAIGN_STATUS_UNAVAILABLE", message: "Campaign counts are being read again. Try again in a minute." }), "Campaign counts are being read again. Try again in a minute."],
  [503, JSON.stringify({ message: "GHL_NOT_CONFIGURED" }), statusMessage(503)],
  [500, "", statusMessage(500)],
];
for (const [status, body, expected] of responses) {
  const error = new ApiRequestError(status, body);
  const label = `${status} ${body.slice(0, 60)}`;
  eq(error.userMessage, expected, `typed error: ${label}`);
  eq(humanErrorMessage(error), expected, `humanErrorMessage: ${label}`);
  eq([error.status, error.rawBody, error.message], [status, body, `${status}: ${body}`], `raw parts kept: ${label}`);
  // Hundreds of callers still pass err.message to a toast.
  if (body) {
    eq(readableToast({ variant: "destructive", description: error.message }).description, expected, `toast: ${label}`);
    const wrapped = readableToast({ variant: "destructive", description: `Not saved: ${error.message}` }).description as string;
    ok(wrapped.startsWith("Not saved: ") && !isTechnicalText(wrapped) && !/[{}<>]|\b[45]\d\d:/.test(wrapped), `prefixed toast: ${label} -> ${wrapped}`);
  }
}

// Text around an embedded body survives; the body does not.
eq(readableToast({ variant: "destructive", description: `409: ${JSON.stringify({ message: "The signature changed." })} The form is still open with your edits.` }).description,
  "The signature changed. The form is still open with your edits.", "advice after the body is kept");

// Bare text reaching the toast layer.
for (const text of [html, sqlText, stack, "relation \"sunbiz_entities\" does not exist", "canceling statement due to statement timeout", "connect ECONNREFUSED 127.0.0.1:5432",
  "GHL_NOT_CONFIGURED", "typed_confirmation_required", "Blocked: PIPELINE_READ_BLOCKED:OFF", "[object Object]", '{"error":"no_active_preview_token"}'])
  eq(readableToast({ variant: "destructive", description: text }).description, GENERIC_ERROR, `not shown: ${text.slice(0, 50)}`);
eq(readableToast({ variant: "destructive", title: stack }).title, GENERIC_ERROR, "titles are cleaned too");
eq(readableToast({ description: html }).description, GENERIC_ERROR, "markup never appears, whatever the variant");

// Ordinary copy is untouched.
for (const text of ["Deal 412: moved to Underwriting", "3 contacts updated.", "Saved as merchant_list_2026.csv", "Select a date from the list where the merchant signed", "Update the deal, then set a follow-up"])
  eq(readableToast({ description: text }).description, text, `kept: ${text}`);
for (const text of ["Select a date from the list", "This merchant already has an open application.", "Enter an amount of $500 or more."])
  eq(readableToast({ variant: "destructive", description: text }).description, text, `error copy kept: ${text}`);
eq(readableToast({ title: "Done" }), { title: "Done" }, "absent fields stay absent");

// Why a screen has nothing to show.
const kind = (error: unknown) => { const d = describeReadError(error, "The campaign"); return [d.kind, d.canRetry]; };
eq(kind(new DOMException("signal timed out", "TimeoutError")), ["timeout", true], "deadline");
eq(kind(new ApiRequestError(504, html)), ["timeout", true], "gateway timeout");
eq(kind(new ApiRequestError(403, "{}")), ["no_access", false], "no access has no Retry");
eq(kind(new ApiRequestError(401, "{}")), ["signed_out", false], "signed out has no Retry");
eq(kind(new ApiRequestError(410, "{}")), ["ended", false], "sharing ended has no Retry");
eq(kind(new ApiRequestError(403, JSON.stringify({ code: "PACKAGE_SHARE_REVOKED" }))), ["ended", false], "revoked share is ended, not a role problem");
eq(kind(new ApiRequestError(404, "{}")), ["not_found", false], "gone");
eq(kind(new ApiRequestError(500, stack)), ["unavailable", true], "server failure");
eq(kind(new TypeError("Failed to fetch")), ["offline", true], "offline");
eq(kind(new Error("403: {\"message\":\"Forbidden\"}")), ["no_access", false], "untyped errors in the established form");
eq(new Set(["TimeoutError"].map((name) => humanErrorMessage(new DOMException("x", name)))).size, 1, "deadline text");

// The real request helpers throw the typed error, and the existing parser reads all three forms.
const realFetch = globalThis.fetch;
(globalThis as any).document ??= { cookie: "" };
globalThis.fetch = async () => new Response(JSON.stringify({ error: "typed_confirmation_required", reason: "Type the phrase shown." }), { status: 409 });
try {
  for (const call of [() => apiRequest("POST", "/api/x", {}), () => getQueryFn({ on401: "throw" })({ queryKey: ["/api/x"], signal: new AbortController().signal } as any)]) {
    const error = await call().then(() => assert.fail("must reject"), (e: unknown) => e);
    ok(error instanceof ApiRequestError, "typed error thrown");
    const e = error as ApiRequestError;
    eq([e.status, e.code, e.userMessage], [409, "typed_confirmation_required", "Type the phrase shown."], "typed parts");
    const parsed = { code: "typed_confirmation_required", reason: "Type the phrase shown." };
    eq(parseApiRequestError(e.message), parsed, "message form");
    eq(parseApiRequestError(e), parsed, "error form");
    ok(/^409:/.test(e.message), "status prefix kept for existing callers");
  }
} finally { globalThis.fetch = realFetch; }
eq(parseApiRequestError(`502: ${html}`), {}, "no code in an HTML page");
console.log(`API error copy: ${checks} checks passed`);
