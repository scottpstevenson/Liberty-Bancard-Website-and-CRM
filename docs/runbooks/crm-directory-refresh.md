# Saved CRM inventory refresh

The directory, affiliations and merchant scores are a single derived snapshot set. Source contacts, businesses, manual link decisions, consent and provider records are not changed by refresh. Canonical contact lead scoring is a separate service.

The first build remains an explicit administrator action. After activation, the `crm-directory-refresh` BullMQ capability checks every 30 minutes and refreshes when the complete set is six hours old. Both PR 18 profiles explicitly select this queue. Enrichment alone does not select it. The narrow `selective:crm-directory-refresh` profile selects only this queue; it grants no enrichment/provider/sending capability. No runtime profile or settings are activated by this code change. The former process interval is removed.

Manual and scheduled refresh share `saveDirectory`, repeatable-read isolation and advisory transaction lock `(261222,912)`. Definition version 3 replaces the installed dependent view definitions transactionally on the next authorized refresh. No `CASCADE` is used: unknown dependencies cause failure and preserve the previous set. Later refreshes use the existing concurrent refresh path. Coverage checks compare source keys as well as counts.

The `crm_directory_refresh_v3` key in the existing `system_settings` table records the successful definition version and refresh time, or a sanitized failure code and attempt time. It contains no record identities. A failed refresh rolls back all three views, then saves the failure receipt. Scheduled attempts remain held until an administrator refreshes successfully. Database unavailability can also prevent saving that receipt; the request/job still reports failure. There is no queue retry for this job.

Freshness reads inspect all dependent snapshots, including differing timestamps, missing views and empty successful builds. The age threshold for a stale warning is 24 hours, matching PR 18's health interface; regular refresh is due at six hours. This describes saved inventory age, not a guarantee that no source record has changed since the build. People and Merchant Opportunities show saved time and stale/incomplete/failed warnings.

Active contact affiliation buckets partition each saved contact once: confirmed location, parent only, uncertain or unmatched. Verified affiliation is location plus parent only, with location taking precedence. Stored direct links remain separate and may overlap. Reviewable contacts, website picks and leadership picks are nested/overlapping populations, never additive. A directory match does not write a canonical link or authorize outreach.

## PR 18 integration

Compared with `origin/pr18-enrichment-review` at `a250d06b`:

- Keep one queue constant, capability, manifest entry, config and handler for `crm-directory-refresh`. Retain this branch's `attempts:1`, failure hold and removal of the old `checkInventory` interval; do not retain PR 18's duplicate interval.
- Preserve the existing worker/health exports from `communications/directory-refresh`: `refreshSavedDirectory`, `directoryFreshness`, `DIRECTORY_STALE_MS` and `DirectoryFreshness`. Freshness additionally returns `incomplete` and `failed` states.
- PR 18's merchant paging optimization can be retained. Its totals cache and page/freshness reads must identify the same generation; this branch uses one repeatable-read transaction for response composition.
- Update PR 18's local-job test assertion that refresh changes no table: it now intentionally updates only the single refresh-receipt settings key, in addition to the derived views. No source record mutation is expected.

## Local verification

- `bash scripts/certification/run-crm-directory.sh`: disposable PostgreSQL fixture, matching/holds/consent, locks, repeat runs, affiliation partition, parent/branch distinction, rollback, installed-definition upgrade, failure hold, dependency freshness, local HTTP response composition, legacy reads and empty builds.
- `bash scripts/certification/run-crm-contact-priority.sh`: existing contact-priority regression fixture.
- `node_modules/.bin/tsx scripts/test-directory-snapshot-presentation.tsx`: actual Directory and Merchant Opportunities components with isolated query/auth fixtures; stale/incomplete/failed states and overlapping-count wording. The existing page heading emits React's server-render `useLayoutEffect` warning.
- Targeted TypeScript checks cover the directory/status services, capability groups and logical manifest. Live Redis scheduling, browser rendering, production counts, production schema and provider behavior are not established by these local checks. HTTP fixtures replace auth context and therefore do not constitute authentication acceptance tests.

Publication, live refresh and profile activation require their own authorization.
