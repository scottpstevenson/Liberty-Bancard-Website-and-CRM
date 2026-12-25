/** ZeroBounce result labels, mailbox kinds and published prices. No network or credits; the adapter reads the ZeroBounce switch from the database. */
import assert from "node:assert/strict";
import {
  EMAIL_CHECK_LABELS, emailCheckAllowsSending, estimateCreditCost, labelZeroBounceResult, mailboxKind,
} from "../shared/email-check-labels";
import { verifyEmail } from "../server/services/sdr/zerobounce";

const expected: Array<[string, string | null, string]> = [
  ["valid", null, "valid"], ["valid", "alias_address", "valid"], ["valid", "accept_all", "valid"],
  ["valid", "role_based_accept_all", "shared_inbox"],
  ["invalid", "mailbox_not_found", "invalid"], ["invalid", null, "invalid"],
  ["spamtrap", null, "spam_trap"], ["do_not_mail", "possible_trap", "spam_trap"],
  ["abuse", null, "abuse"], ["do_not_mail", "toxic", "abuse"],
  ["do_not_mail", "disposable", "disposable"], ["do_not_mail", "mx_forward", "disposable"],
  ["do_not_mail", "global_suppression", "global_suppression"],
  ["do_not_mail", "role_based", "shared_inbox"], ["do_not_mail", "role_based_catch_all", "shared_inbox"],
  ["do_not_mail", "something_new", "do_not_mail"], ["do_not_mail", null, "do_not_mail"],
  ["catch-all", null, "catch_all"], ["catch-all", "ai_agent_mailbox", "catch_all"],
  ["unknown", "timeout_exceeded", "unknown"], ["brand_new_status", null, "unknown"],
];
for (const [status, sub, label] of expected) {
  assert.equal(labelZeroBounceResult(status, sub), label, `${status}/${sub}`);
}
assert.equal(labelZeroBounceResult(" DO_NOT_MAIL ", "Role_Based"), "shared_inbox", "case and spacing do not matter");
assert.deepEqual(EMAIL_CHECK_LABELS.filter(emailCheckAllowsSending), ["valid"], "only a passed check may ever send");

// The adapter keeps the exact ZeroBounce answer; the coarse status stays blocked for every unsafe kind.
process.env.ZEROBOUNCE_API_KEY = "stub";
const check = (body: unknown) => verifyEmail("person@shop.test", { fetchImpl: async () => new Response(JSON.stringify(body)) });
const role = await check({ status: "do_not_mail", sub_status: "role_based" });
assert.deepEqual([role.status, role.label, role.providerStatus, role.subStatus], ["unsafe", "shared_inbox", "do_not_mail", "role_based"]);
const risky = await check({ status: "valid", sub_status: "role_based_accept_all" });
assert.deepEqual([risky.status, risky.label], ["unsafe", "shared_inbox"], "a shared inbox reported as valid stays blocked");
const all = await check({ status: "catch-all", sub_status: "" });
assert.deepEqual([all.status, all.label, all.providerStatus], ["unverified", "catch_all", "catch-all"]);
const good = await check({ status: "valid", sub_status: "" });
assert.deepEqual([good.status, good.label], ["valid", "valid"]);
const noCredit = await check({ error: "Invalid API key or your account ran out of credits" });
assert.equal(noCredit.label, undefined, "a failed call is not a result");

for (const [email, site, kind] of [
  ["info@shop.test", "shop.test", "shared"], ["Sales.Team@shop.test", null, "shared"], ["office2@gmail.com", null, "shared"],
  ["jane@shop.test", "https://www.shop.test/about", "website_match"], ["jane@mail.shop.test", "shop.test", "website_match"],
  ["jane@notshop.test", "shop.test", "named"], ["jane@gmail.com", "gmail.com", "personal"], ["JANE@Yahoo.com", null, "personal"],
  ["informed@shop.test", null, "named"], ["no-reply@shop.test", "shop.test", "system"], ["postmaster@shop.test", null, "system"],
] as const) assert.equal(mailboxKind(email, site), kind, email);

// Published pay-as-you-go prices read on 2026-12-25.
assert.deepEqual(estimateCreditCost(0), { credits: 0, buyCredits: 0, usd: 0 });
assert.deepEqual(estimateCreditCost(500), { credits: 500, buyCredits: 2000, usd: 39 }, "2,000 is the smallest purchase");
assert.deepEqual(estimateCreditCost(10_000), { credits: 10_000, buyCredits: 10_000, usd: 129 });
assert.deepEqual(estimateCreditCost(150_000), { credits: 150_000, buyCredits: 150_000, usd: 973.5 });
assert.deepEqual(estimateCreditCost(90_000), { credits: 90_000, buyCredits: 100_000, usd: 649 }, "rounding up to a cheaper pack");
assert.deepEqual(estimateCreditCost(240_000), { credits: 240_000, buyCredits: 250_000, usd: 1299 });
console.log("Email check labels, mailbox kinds and prices passed");
