# Meta website measurement

## Scope

One browser event and one direct server event may share a name and ID. Meta-hosted CAPI is a separate provider. An Instant Form never becomes a website Lead. Review holds, staff tests, unreadable eligibility, failed submissions, replays and native requests cannot authorize a website quote Lead. Eligibility is checked at fresh save. The Pixel and direct sender exclude statement uploads and merchant application flows. The browser also withholds measurement after sensitive referring documents, including CRM records. Statement activity and abandoned forms stay out of Meta diagnostics.

Use the shared exact route list. The five existing routes keep their current consent requirement. About/contact, get started, estimate and free analysis require the updated choice version as well as Marketing and Meta server measurement. Retain the privacy signals and domain-only source URL. No click or browser identifier is invented, and no form values are sent through the server.

## Delivery and limits

Apply migration 0481 before deploying server code. A cross-instance PostgreSQL lease prevents concurrent delivery. Acknowledgment requires Graph to report exactly one received event. A 15-second lease recovers from a crashed sender. Only the event ID, name and delivery metadata remain in the ledger. The next distinct claim cleans up rows older than seven days.

A per-tab queue stores up to 20 opaque proofs and event IDs with their approved paths, for retry on transient failure or delayed cookies. Retry eligibility expires after four minutes. Each attempt requires current permission and a live cookie. No background retry runs after the tab closes. Closing the tab, blocked storage or cookies, changing to a private route and withdrawing consent can reduce coverage. This is deliberate. A missing production token disables the direct sender.

Inspect the ledger without exposing event IDs.

```sql
SELECT event_name,last_result,count(*),sum(attempts)
FROM meta_website_delivery
WHERE first_attempt > now() - interval '24 hours'
GROUP BY 1,2;
```

## Verification before activation

Run scripts/test-meta-web-delivery.ts via tsx with META_WEB_TEST_DATABASE_URL set to a disposable loopback PostgreSQL database ending in _test and optional META_WEB_TEST_SOCKET under /tmp. It uses an isolated schema and intercepts Graph requests. Run scripts/test-restaurant-meta.cjs with Node and the search-offer, public-measurement-boundary, cookie-consent-tracking, launch-readiness-contracts and cro05a-static tests with tsx.

Before enabling any new provider, compare the direct and hosted integrations in Events Manager for the same test visit. Use an authorized test environment and test event code. Inspect event name, ID, source and deduplication. Each consented visit and accepted quote should have one browser/server pair counted once. A second hosted copy with a different ID requires removing that overlap at the provider after approval. Check denied and withdrawn consent, staff tests, retries and manual review separately. Do not send live merchant data or relax domain restrictions. Keep test and real traffic separate and remove the test code before release. To stop server delivery, disable META_CAPI_ENABLED and the builds' VITE_META_CAPI_ENABLED switch.
