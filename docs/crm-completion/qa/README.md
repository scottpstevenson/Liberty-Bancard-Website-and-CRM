# Independent review of combined CRM candidate

Later targeted extension: [f075f01 AC01/02/03/07/08/14 and precommit rollback](critical/README.md). It supersedes only those scoped scenario dispositions below; the remaining entries retain their original snapshot and evidence.

Application snapshot: **afe9829b693955e2243081859a8ef8e22a03e08c**, reviewed December 23, 2026 on `codex/crm-qa`. The previous QA commit was preserved and the authorized integration commit fast-forwarded cleanly. Existing root dependencies were untouched; the approved ignored `server/mcp/node_modules` symlink resolves the isolated SDK workspace. Only QA tests and evidence changed. No live services, real email, production data, push, publication, full suite, migration deployment or repo-wide typecheck.

## Per-ID dispositions

[independent-review.csv](independent-review.csv) has exactly **68 findings + 17 ACs**, individually assessed against the tracker criteria. It separates local verdict and remaining local work from production/historical verification:

| Group | Local satisfied | Local partial | Local pending |
|---|---:|---:|---:|
| LB-UX-01–56 | 23 | 33 | 0 |
| DOC-01–12 | 10 | 2 | 0 |
| AC01–17 | 5 | 11 | 1 |
| Total | **38** | **46** | **1** |

`LOCAL_SATISFIED_EXTERNAL_PENDING` credits the supported local contract and its explicit evidence. It does not imply production completion. `LOCAL_GAPS` identifies remaining implementation or scenario work; `LOCAL_NOT_EXECUTED` is AC07. Local satisfied ACs are **AC04, AC05, AC06, AC10 and AC15**. The CSV retains the original criterion, detailed evidence, application SHA and separate historical/provider boundary so a reviewer can inspect the exact scope of each verdict. No blanket partial designation is used.

Original Build Plan Findings/Acceptance, Review 3 Findings and Interactive HTML remain reference material. Actual owners/callers/router registrations, current migrations, fixtures/assertions and supplied local captures were inspected independently. The current reference explicitly has 13 employee workspaces including distinct Partners and Service.

## Fresh independent executions

* **11/11 Q groups passed** on a new fully migrated PostgreSQL 16 Unix-socket database and owned loopback Redis namespace, with real Passport sessions, CSRF, object fence, workers off and transport-deny boundaries. Results include role/private sharing/revocation, staff-test task source, department scope, SDK session, company 7→8 concurrency (one 200, one 409, one audit), ownership request/approval/replay, native canonical receipt identities, USD/CAD exact finance replay/correction/quarantine and report execution/download revocation. Runtime SHA and fixture UUID: `runtime-results.json`.
* **Real maintained SDK client passed**: `@modelcontextprotocol/sdk@1.32.3`, negotiated `2025-11-25`; individual login sessions, record/field-scoped search/context/proposals, read-only principals, shared UI/MCP 7→8 race, lost-response durable replay, rollback when receipt persistence fails, Origin/CSRF/protocol/session fences, current grant/object/account revocation; zero external calls. The old fixed-version/non-SDK finding is resolved locally.
* **22 communications groups passed** after inspecting actual assertions. Tests execute native SQL triggers and existing canonical/Gmail/GHL/site/form writers, checkpoint transaction rollback, local projector restart/repair/task authority, field conflict, source-aware receipt replay, held future-content approval with unchanged v1, and adopted sent-list/totals/export reconciliation. These use a private reduced fixture schema with actual new migrations, not the entire deployed database.
* **Operations focused DB checks passed**: repeated imports/corrections/unknown MID, history/reopen/owner scope, stale dependency/Trash/restore/pause, merchant file/token/internal-note isolation, partner private-summary grant/revocation, user/agent impacts and atomic account handoff/deactivation rollback/replay. These use reduced current production-column fixtures and actual operations migrations; application auth/browser integration is separately covered by Q checks and inspected coordinator evidence.
* **65 mounted saved-view/intake assertions completed and exited 0**: atomic filter/presentation behavior, column/sort/order and actor scope, exact intake drawer through tab/Back/Forward. Sorting is explicitly loaded-row sorting; it does not prove global server sorting. The process drained remaining timers after printing its assertion result; no forced exit or termination was used.

All **25** rebuild migrations in 0412–0440 are registered; the independent Q and SDK runners each applied the current full registered chain on a fresh empty private database. No migration was applied to an existing production target. No production backfill/cutover/rollback is inferred from fresh installation success.

## Reviewed integrated evidence and captures

`evidence-manifest.json` records inspected source paths, assertion summaries and provenance. Coordinator evidence reviewed: `merged68-walk`, `merged71-walk`, `alerts59-log`, `share57-check`, `menus58-results`, `views68`, `sdk70` under `/tmp/liberty-rebuild-test.HtVeAL`.

`merged68` contains actual five-role browser traces, company editor cancel/single save/same ID, 12 Tab focus-containment checks, focus return, 640×400 reflow, eight viewport navigation samples, mobile filters and local restore. `merged71` covers current actual registered API paths, pipeline owner normalization/blank unassigned filtering, company concurrency, onboarding reopening and in-app weekly period generation/DST/replay/scope/pause. `alerts59` contains 43 intercepted SMTP tests including saved identity, producer/outbox rollback, exactly-once envelopes, known-unsent retries and unknown-outcome holds. `share57` includes a phone recipient accepting/completing delegated work and open-session/saved-link removal after revocation.

Full images visually inspected in the integration checkout's `.local/liberty-walkthrough`: company editor reflow, 375px Inbox, merchant phone and partner phone. These support the visible local state. Existing capture timestamps/names are not immutable build manifests and are not presented as fresh independent browser execution at afe9829. Touch input remains pending in the coordinator's evidence at the time of review; actual assistive-technology coverage is not established. `sdk70` was a failed private-PostgreSQL startup, not a passing SDK result; the fresh independent SDK execution supersedes it for this checkout.

## Concrete remaining local limits

1. **Automatic upkeep (LB-UX-50):** native SQL capture is now connected and the reader checkpoint mirrors commit with their original transaction. The bounded optional projector/upkeep path is implemented and tested via `processLocal`; current server callers expose an admin action. No background worker caller invokes `projectOne`/routine `processLocal`. Do not describe optional upkeep as running automatically.
2. **Large-list saved sorting (LB-UX-34):** `shared/saved-view-presentation.ts` explicitly sorts only loaded rows; Contacts/Pipeline consumers call that local sorter. This is honest presentation, but it does not meet full server-side saved-sort population parity.
3. **Global search coverage (LB-UX-33):** quick search returns company/contact/deal/ticket/task/prospect/shared-record types. Dedicated location/conversation/MID result types and keyboard previews are not established. Scoped search/count successes do not complete those missing types.
4. **Campaign future release (LB-UX-26/51):** the actual future revision is immutable and content approval binds setup/content/current preview. It deliberately returns `releaseEligible:false` and stays unapproved for launch. A complete guided future adoption/exact-recipient release flow remains unfinished. Saving/content approval correctly sends zero; retain this boundary.
5. **Remaining acceptance scenarios:** AC02 two-tab/incoming-reply focus/draft race; AC03 real reader missed event/expired cursor/full backfill; AC07 suppression immediately before dispatch claim; AC08 campaign accepted-response-loss/reconciliation; AC11 interrupted identity migration; full AC12/13 accessibility and five entry paths; AC14 complete historical boundary matrix; AC16 four-role scheduled population parity; AC17 full department journeys/touch remain open as individually described. Pending scenario evidence is distinct from a reproduced product failure.

The old findings that MCP lacks an SDK, native receipt capture is unwired, and in-app schedules do not exist are **superseded**. The SDK is now maintained and exercised; SQL triggers wire native receipts; `department-periods.ts` and `server/index.ts` wire in-app daily/weekly generation/startup under the existing worker profile. Q11's `schedulerEnabled:false` is expected in its explicitly workers-off fixture and is not a candidate defect.

## Historical/provider-only boundary

The named original tasks/receipts, Liberty QA Geo provenance, MIN CHEN and Eleve deal history, actual provider mailboxes/cursors, inbox-arrival timing, production financial balances/MIDs and real account grants were not read or changed. Those remain explicitly separate from local satisfied verdicts. Production rollout, provider acceptance, deployment/build identity, migration cutover/rollback and final screenshot approval remain with the coordinator. Private reps, limited explicit sharing, existing staff rights, Scott-only staff alerts, local archive/restore and disabled permanent deletion remain intact.

## Reproduce and integrate

From this QA checkout:

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-qa
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs server/mcp/test/run.ts
node node_modules/tsx/dist/cli.mjs scripts/test-crm-communications.ts
node node_modules/tsx/dist/cli.mjs scripts/test-crm-operations-local.ts
node node_modules/tsx/dist/cli.mjs scripts/test-saved-view-presentation.tsx
python3 scripts/qa/write-crm-review.py
```

The SDK workspace must resolve the existing isolated dependency installation; do not modify root shared dependencies to run QA. Scripts create only owned private resources. `adjudication.json` contains explicit human-reviewed per-ID decisions; the CSV generator serializes them only after matching the runtime evidence SHA. It does not infer acceptance from source strings or assert source-only behavior as runtime proof. Re-run at any newer application candidate before changing the evidence SHA.

Cherry-pick only this QA artifact commit. No production code, package, schema, journal, App route or router registration changes are needed from QA. The QA commit itself will have a different SHA from the application snapshot solely because it contains these test/doc updates.
