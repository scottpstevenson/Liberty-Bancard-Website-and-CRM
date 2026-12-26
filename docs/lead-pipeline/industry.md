# Nationwide industry assignment

Gives every live business (any state, any real industry) one industry label, using the cheapest source that works.
Everything is off until `system_settings` opens it. No live database, paid provider or real website was used to build or test it.

## What it does

| Step | Source | Cost | Notes |
|---|---|---|---|
| 1 | Free rules: person's choice, Google category, accepted outreach classification, imported label (from the company's source link or a verified contact), raw industry text on the business, business name | none | sweeps all `record_class='canonical'` businesses, then rests 6 hours and looks for new evidence |
| 2 | OpenAI on information already held (name, web domain, labels), 20 businesses per request | ~$0.03 per 1,000 | only businesses step 1 left open |
| 3 | The business's own website: its declared business type first (free), then OpenAI on the page text, 8 per request | ~$0.08 per 1,000 | only after step 2 has answered |

- **Industries:** the 21 existing labels. `Other` is only accepted with a named specialty (Financial Services, Nonprofit, Agriculture, ...).
- **Order for AI:** website or Google category, then a label, then linked contact only. A business with just a name is never sent.
- **Disagreement** between firm sources is stored as `held` with a reason such as
  `INDUSTRY_CONFLICT:google_category=Auto|imported_label=Retail`. Held businesses go to a person, never to AI.
- **A person's choice always wins** (`setManualIndustry`, audited) until a person changes or clears it.
- **Not re-asked:** step 2 repeats only if the name, domain or labels change; step 3 only if the domain or page changes
  (page looked at again after 90 days). At most two attempts after a failed answer.
- **An AI answer is accepted** only at confidence 0.8 or more, from the fixed list, with a quote found in that business's evidence.
- **Never paid for:** suppressed, archived or customer businesses, existing-customer or do-not-contact merchants, names starting test/demo/sample.
  They still get a free label. No contact names, emails, phones or CRM ids are sent.

**Outreach targeting is unchanged.** The label lives in its own table. `businesses.vertical`, `industry_primary` and
`industry_secondary` are part of the outreach fingerprint and of the audience query, so writing them would have changed who is
targeted. None of the existing owned files (`sfp-*`, `crm-effective-vertical-projection.ts`, `canonical-vertical-resolver.ts`,
`vertical-constants.ts`) needed an edit, and `sfp_programs` is not read or written. A test checks these columns stay identical.

## Files

- `server/services/industry/industry-taxonomy.ts` rules; `industry-decision.ts` evidence to decision; `industry-ai.ts` request, answer checks, prices;
  `industry-store.ts` reading, writing, manual choice, spending ledger; `industry-assignment.ts` the run; `industry-estimate.ts` estimate.
- `migrations/0472_business_industry.sql` + `shared/schema.ts`: `business_industries` (current label, source, confidence, evidence),
  `business_industry_history` (every change), `industry_ai_requests` (spending).
- Journal entry is `idx` 466, `when` 1800400330082. Migrations 0473 and 0474 exist on a sibling branch, so **renumber `idx` in order when merging**.

## Settings: `system_settings.industry_assignment_v1`

```json
{"freeEnabled": true, "aiHeldEnabled": false, "aiWebsiteEnabled": false, "totalLimitUsd": 0, "dailyLimitUsd": 0, "model": "gpt-6-luna"}
```

- Website text waits for step 2, so `aiWebsiteEnabled` does nothing unless `aiHeldEnabled` is (or was) on.
- `GET` / `PUT /api/admin/industry-labels` (admin): progress counts, and `{freeEnabled, reason}`. It cannot open a paid step.
- Missing or malformed = closed. Only a literal `true` opens a switch. Each AI step also needs **both** limits above zero,
  `CRO03_PROVIDER_TRANSPORT_ENABLED=true`, the `openai` row in `provider_controls` enabled with its circuit closed, and the caller approval below.
- `totalLimitUsd` is a lifetime total; `dailyLimitUsd` is any rolling 24 hours. The worst case is reserved before each request; an unclear failure stays
  counted as spent; nothing is retried automatically. A refusal or failure pauses AI for 15 to 60 minutes.
- Progress, last result and pause reason: `system_settings.industry_assignment_state_v1`.
- Models allowed: `gpt-6-luna`, `gpt-5.6-luna`. Any other is refused because its price is not in the table.

## Wiring needed (files I do not own)

**1. `server/services/queue-manager.ts`**, end of `case QUEUE_NAMES.SFP_FREE_CLASSIFICATION`, just before its `break;` (runs every 10 minutes, one at a time):

```ts
// Industry labels for every business. Closed unless system_settings.industry_assignment_v1 opens it.
try {
  const { processIndustryAssignmentTick } = await import("./industry/industry-assignment");
  const industry = await processIndustryAssignmentTick({ budgetMs: 2 * 60_000 });
  if (industry.state === "ran") console.log(`[IndustryAssignment] ${JSON.stringify(industry)}`);
} catch (error) {
  console.error("[IndustryAssignment] failed:", (error as Error).message);
}
```

The result holds counts only. It can run elsewhere instead; a lease prevents two runs at once.

**2. `server/services/provider-manifest.ts`**, `openai_classification` row (free labels work without this; AI stays blocked with `INDUSTRY_AI_CALLER_NOT_APPROVED`):
add `"server/services/industry/industry-ai.ts"` to `approvedAdapters` and `"server/services/industry/industry-assignment.ts"` to `approvedCallers`.

**3. Optional:** register `test-industry-rules.ts` and `test-industry-ai.ts` (static) and `test-industry-assignment.ts` (disposable Postgres) in
`scripts/pre-deploy.ts` and `scripts/ci-suite-manifest.ts`. A screen for held businesses and manual choices is not built; it would call `setManualIndustry`.

## Evidence read

- **Google category:** `sfp_paid_candidate_evidence`, `field='listing_category'`, through `loadRetainedListingCategories` (needs `acceptedIdentityMatch=true`;
  quarantined and discredited rows left out). This is the form the nationwide Serper lookup says it writes, so no extra wiring there.
  If one cannot be decrypted, that business is skipped and its label left as it was.
- **Imported label:** `contacts.industry` of contacts with a current `verified` decision in `contact_business_link_decisions`. Without a verified link it is only a hint,
  never decides, and is not sent to AI. **The ~152,000 imported labels become usable once the contact import links them to businesses.**
- **Imported label on the business's source link:** `canonical_source_links` with `source_system='crm'`, `source_type='imported_company_website'`,
  `raw_evidence.industryLabels` (format in the imported-contacts handoff). Stored as source `imported_company_label`, confidence 0.88, just below a verified contact's
  0.90, because it is import-derived and not independently verified. `verticalLabels` are keyword guesses and stay weak.
  It is the same import as `contacts.industry` and `businesses.industry_primary`, so these agreeing with each other does not raise confidence.
  Two labels naming different industries hold the business even when one is far more common; the counts are not used to outvote.
- **Manual on a contact:** `manual_vertical_override` with a verified link.
- **Weak only:** `contacts.vertical` and `businesses.vertical`. The import tool (`classifyVerticalForImport` in `server/routes/helpers.ts`) guesses them from keywords across
  the whole row and falls back to "Other", so "auto insurance" becomes Auto. They never decide and never block.
- Hand edits made through `PUT /api/businesses/:id` leave no trace of who made them, so they cannot be recognised as a person's choice.

## How the free rules perform (made-up data)

Two samples. The first (161 rows) I wrote before the rules. The second (250 rows) was written separately by an agent told not to look at the rules,
and first run before any adjustment to it:

| Unseen sample, first run | Right | Wrong | Declined, should answer | Declined, correctly |
|---|---|---|---|---|
| 100 Google categories | 94 | 5 | 1 | 0 |
| 50 imported labels | 42 | 1 | 5 | 2 |
| 100 business names | 59 | 0 | 14 | 27 |

After small fixes, now a regression test and no longer an unseen result: 96/4, 42/0, 67/0 (right/wrong). The four remaining differences are filing choices:
pawn shop, notary, plumbing supply store, building materials supplier. **Real data will be messier; check about 200 real labels before relying on them.**

## Tokens and cost

**Not measured against OpenAI.** Estimated from real request sizes at about 4 characters per token and 35 answer tokens per business. The ledger records true usage from the first request.

| | Per request | Expected per 1,000 | Reserved worst case per 1,000 |
|---|---|---|---|
| Held information (20 businesses) | ~1,210 in, ~710 out | $0.025 | $0.07 |
| Website text (8 businesses, 1,600 characters each) | ~4,100 in, ~290 out | $0.08 | $0.30 |

Prices from OpenAI's pricing page, 2026-12-25: `gpt-6-luna` $0.10 in ($0.125 when written to cache, used here), $0.01 cached, $0.50 out per 1M tokens.
The Batch API is half price, but Replit's OpenAI connection does not say it supports it, so several businesses share one normal request instead.

**Rough size:** the audit counted ~103,000 businesses, ~62,000 with only a name. If all ~41,000 others needed both AI steps, expect about $1 + $3.40.
A $10 total and $3 daily limit would be a sensible first setting. For real counts, against a read-only copy:

```bash
npx tsx scripts/reports/industry-estimate.ts
```

It runs in a read-only transaction and prints counts only. "Name only" is businesses the free rules could not read from the name, so it can be below 62,000.
`aiWebsiteText.maximumBusinesses` assumes step 2 solves nothing. 100,000 made-up businesses took about 44 seconds here.

## Tests (2026-12-25, own Postgres 16, OpenAI and websites stubbed, network blocked)

- `test-industry-rules.ts` 22/22, `test-industry-ai.ts` 10/10, `test-industry-assignment.ts` 17/17.
- Full sweep of 100,000 made-up businesses with 150,000 contacts: 5.5 s first pass, 3.4 s when nothing changed.
- `npx tsc --noEmit`: 0 errors before and after (needs `NODE_OPTIONS=--max-old-space-size=12000`).
- Migration ran on a fresh database; `check-migration-integrity.ts` passes; columns match `shared/schema.ts`.
- `certification/test-vertical-acceptance-policy.ts`: 116 checks pass (needs a throwaway `MERCHANT_DATA_ENCRYPTION_KEY`).
- Also pass: vertical-resolution, canonical-vertical-resolver, sfp-vertical-classifier-v2, sfp-classification-bridge, sfp-website-evidence, sfp-provider-contracts,
  sfp-provider-manifest-killline, cro03c-provider-manifest-coverage, scan-paid-provider-adapters, business-industry-recovery, effective-vertical-projection-slicing,
  sfp-five-vertical-fairness-pure, sfp-freeonly-nullvertical-certification, vertical-packet-drift, commercial-classification-static, contact-merge-manifest, migration-phase-locks.
- **Fail with and without this change:** `test-vertical-semantics.ts` (2 cases) and `test-discovery-vertical-mapping.ts` (23 checks). Not caused here and not fixed.

## Not verified

- Anything on live data: real counts, real accuracy, how many businesses end up held once many contacts are linked.
- A real OpenAI answer: quality, token use, and whether Replit's connection accepts `gpt-6-luna` with `reasoning_effort: "none"`. Start with a $0.10 limit.
- Reading real websites. The page reader is the existing one, used through a stub here.
- The queue wiring above, which is not applied. The full pre-deploy suite was not run.
- A business merge does not carry a manual industry to the surviving business.

## Fast model change

Replit's OpenAI service began refusing `gpt-4o-mini` (HTTP 400 `UNSUPPORTED_MODEL`) in December 2026, ahead of OpenAI's own shutdown on January 14, 2027.
`AI_MODELS.fast` in `server/config/ai-models.ts` is now `gpt-6-luna`, and quick requests spread `FAST_CHAT` from the same file.
`scripts/test-fast-ai-model.ts` fails if a request names the old model or sends a setting the new one refuses.
