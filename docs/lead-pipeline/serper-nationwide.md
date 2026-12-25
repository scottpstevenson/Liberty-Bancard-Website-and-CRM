# Nationwide Serper lookup: handoff

Branch `claude/leads-serper-nationwide-1225`, cut from `3f46e2de`. Committed locally only: not pushed, merged or
published. No migration (0471 is unused). Nothing was run against the live CRM, and no paid request was made.

## What it does now

1. **Looks up existing businesses in any state.** `server/services/serper-nationwide-lookup.ts` picks canonical
   businesses with no website, with or without an industry. Street address or phone goes first, then ZIP or city and
   state. Name-only businesses are never searched. It creates no business, contact, link, industry or send.
2. **Accepts only proven listings.** `serper-nationwide-matcher.ts` needs the name to agree and the listing itself to
   show the same phone, street, ZIP or city and state. Result order never matters. A different state is always refused.
   Two equally good, different businesses are recorded as ambiguous, never guessed between.
3. **Searches at most twice per business:** name plus place, then phone if the first did not settle it.
4. **Stops buying the same answers.** See "Waiting times".
5. **Assumes no state.** All Florida defaults are gone from `serper.ts`, `enrichment.ts` and
   `serper-business-identity.ts`. Registry lookups now name Florida themselves.
6. **Never saves a first search result as a website.** `searchBusiness` and `searchBusinessContacts` return a website
   only from a business panel that passes the check in point 2.
7. **Searches no people.** A contact with no company, or whose company is just their own name, is skipped.
8. **Keeps registry (Sunbiz) entities off Serper** unless `serper_registry_lookup` is on. When off, the Serper steps are
   skipped, not replaced by Google scraping.
9. **Stores review counts.** The code read `reviewsCount`; it now reads `ratingCount` first and accepts either.

`SERPER_MATCHER_RULE_VERSION` is still 4, so no past lookup is reopened by a version change. The nationwide lookup has
its own rule version (101) and its own memory rows (`purpose='nationwide_business_lookup'`).

## Settings (all closed until set)

| `system_settings` key | Value | Effect |
|---|---|---|
| `serper_nationwide_lookup` | `{"enabled":true,"perRunRequests":100,"dailyRequests":100}` | Opens the lookup. Both limits are required, whole numbers, at least 2. |
| | optional `maxCreditsPerRequest` (default 1) | If a request reports a higher charge, the lookup closes until this is raised. |
| | optional `dailyCredits` | Extra ceiling on credits; at least twice `maxCreditsPerRequest`. |
| `serper_registry_lookup` | `{"enabled":true}` | Lets registry entities use Serper. |

Anything missing or malformed is closed. "Daily" means any rolling 24 hours, counted in `sfp_serper_credit_ledger` under
the key `serper_nationwide_lookup`. The global Serper switch and circuit breaker still apply to every request.

Admin only; every change needs a `reason` and is audited:

- `GET` / `PUT /api/admin/serper/nationwide-lookup`: setting and last-24-hour use
- `GET /api/admin/serper/nationwide-lookup/count`: per state, who is eligible, why others are not, and expected searches.
  Reads the database only. The `null` state means the business has none.
- `GET` / `PUT /api/admin/serper/registry-lookup`

## Wiring needed in `server/services/queue-manager.ts` (not done; coordinator owns it)

Until this is added the nationwide lookup never runs by itself, even with the setting open. Add it directly before the
`runSerperContactPageStage` block, so newly found websites are available to that stage in the same pass:

```ts
          try {
            // Nationwide Serper lookup of existing businesses without a website. Closed unless the operator enables
            // serper_nationwide_lookup with per-run and per-day limits; creates no contact, link, industry or send.
            const {runNationwideSerperLookup}=await import("./serper-nationwide-lookup");
            const nationwide=await runNationwideSerperLookup({actorId:"system:serper-nationwide-lookup"});
            if (nationwide.ran) console.log(`[SerperNationwide] ${JSON.stringify(nationwide)}`);
          } catch(error:any) {
            console.error("[SerperNationwide] held",safeCanonicalEnrichmentFailureDiagnostics(error));
          }
```

Requests are sent one at a time, so choose `perRunRequests` to fit the tick: allow about a second each (an estimate).
The returned summary holds counts only, no names or contact details.

## What other parts can read

- **Contact matching:** `loadNationwideListingEvidence(businessIds)` returns the website, phone, address (whole and in
  parts) and category for each business, with evidence ids. Quarantined and discredited evidence is left out.
- **Industry assignment:** the category is saved as `listing_category` evidence, the form
  `loadRetainedListingCategories` already reads (covered by a test). No industry is written here.
- **Website email finding:** `businesses.website_domain` is filled when it was empty.

Values are encrypted in `sfp_paid_candidate_evidence` with how they matched, a confidence and the run id. Only **empty**
business fields are filled, each with a `businesses_enrichment_provenance` row and one audit entry naming the fields but
not the values. An address is filled only when it does not contradict the city or ZIP already stored.

Two businesses cannot hold the same website in this database. If another one already has it, the website is kept as
evidence only, counted as `websitesHeldElsewhere`, and the audit entry gives the holder's id. Those are chains or possible
duplicates. Pages on shared hosts (ordering, booking and free site builders) are likewise kept as a note, never as the
website, because their domain belongs to the host.

## Who is left out

Reasons, as the count reports them: `has_website`, `closed_or_suppressed`, `test_or_demo`, `existing_customer`,
`do_not_contact` (any linked contact), `quarantined`, `state_license_import` (the existing DBPR boundary),
`outside_us_states`, `person_name`, `name_only`, `recently_looked_up`. Unsubscribed and bounced addresses do not stop a
business lookup; the send-time checks still apply and are unchanged. Eligibility is checked again just before each lookup.

## Waiting times

| Outcome | Wait | Reopens early when |
|---|---|---|
| Business: nothing found, or wrong business | 180 days | name, address or phone changes |
| Business: ambiguous, or accepted without a usable website | 90 days | same |
| Business: provider failure | 1 hour | same |
| Business: paid answer could not be saved | 1 hour, then 90 days if it happens twice in a row | same |
| Contact: completed search | 90 days (was 24 hours) | company, address, city, state or phone changes |
| Contact: own website did not answer | 7 days (was none) | not early |

- A phone or address the lookup itself filled in does not count as a change.
- Contact searches made before this change have no stored inputs, so they simply wait out 90 days from their date.
- Batches an administrator starts with explicit contact ids skip the contact wait, as before.
- The last row changes behaviour that `test-contact-backlog-enrichment` (Tests 19 and 19b) describes as "immediately
  eligible". Those tests still pass, because the wait is on the batch row, but their wording is now out of date. Without
  it, a contact with a dead website was bought again on every pass.

## Cost per 1,000 businesses

1,000 to 2,000 requests: one each, plus a second for businesses that have both a phone and a place and are not settled by
the first. At one credit per request and $1 per 1,000 credits (the planning assumption in
`docs/superpowers/specs/2026-12-24-crm-wide-enrichment-design.md`, which priced ordinary searches, not the Places
searches used here), that is **about $1 to $2 per 1,000 businesses**. The
price and the one-credit charge are both unconfirmed; check them against the account before opening the setting. The
count uses the higher figure, because no real hit rate exists yet.

Suggested start: read the count, then `{"enabled":true,"perRunRequests":100,"dailyRequests":100}`, and check the first 50
or so accepted businesses by hand before raising the limits.

## Test results

Run on disposable Postgres 16 databases with every provider stubbed.

| Test | Result |
|---|---|
| `scripts/test-serper-nationwide-matcher.ts` (new) | 44 checks pass |
| `scripts/certification/test-serper-nationwide-lookup.ts` (new) | 97 checks pass |
| `scripts/certification/test-serper-spend-guards.ts` (new) | 35 checks pass |
| `scripts/certification/test-serper-nationwide-routes.ts` (new) | 25 checks pass |
| Existing `scripts/certification/test-serper-*.ts` (lookup memory, contact-page stage) | pass |
| 12 other related Serper, registry and enrichment tests and scans | pass |
| `npx tsc --noEmit` | no errors, also with the wiring above applied in a scratch copy |

Six existing tests fail. All six also failed on the untouched starting code, in the same places wherever they report
individual checks:

- `test-contact-backlog-enrichment`: 125 pass, 3 fail (all in Test 4, budget exhaustion)
- `test-sunbiz-missing-field-projection`: 3 checks
- `test-sunbiz-identity-guard`: 3 checks
- `test-serper-admin-1609`: needs a running server and a table its own setup lacks
- `test-corrective-build-2026-09-13`: 1 check (business creation refused for insufficient evidence)
- `test-outbound-pause-authority`: refused to start without a Redis test prefix

Speed on 103,000 made-up businesses: choosing the next batch took about 1.4 seconds and the per-state count about 1
second. Choosing contacts from 200,000 took about 0.3 seconds.

## Not verified

- Production numbers. The audit's counts (78,000 without a website, 62,000 name-only and so on) were not checked.
- Real Serper behaviour: how well name-plus-place and phone searches work, whether location text like
  "Oklahoma, United States" is accepted, the `ratingCount` field name, and credits per request.
- The accept rate and accuracy on real businesses. The matching rules were only tried on made-up listings.
- The queue wiring above, and the admin pages in a browser. There is no screen for the new settings, only the routes.

## Follow-ups outside these files

- `server/services/sdr/lead-finder.ts:296` has the same review-count mistake.
- The contact enrichment pass still saves an email or phone found in ordinary search-result text without proving it
  belongs to the business. Only the website is now checked.
- That pass has no daily limit of its own (25 contacts per pass, up to two searches each). It also still searches
  contacts that have only a company name; an existing test requires that.
- New tests need registering in `scripts/ci-suite-manifest.ts` and `scripts/pre-deploy.ts`, or CI will not run them.
- `contacts.business_id` has no index, so the re-check before each lookup scans contacts. It is small beside a request,
  but an index would help.
