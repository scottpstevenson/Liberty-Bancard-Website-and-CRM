# Independent combined CRM review

Reviewed application: **f2330c73a5c59e2e1ae0158dfef5abb3340323ca**, December 23, 2026, on `codex/crm-qa`. Authorized integration merges preserve the earlier QA history. This is bounded independent local adjudication, not production rollout approval. QA changed tests/documentation only; no live services, email, production data, publication, full suite, repository build/typecheck or shared dependencies.

## All 85 dispositions

[independent-review.csv](independent-review.csv) contains each of the **68 findings and 17 acceptance scenarios**, its exact criterion, evidence, local verdict, remaining requirement, gap type and separate production/historical boundary. [adjudication.json](adjudication.json) is the explicit per-ID source; the serializer does not infer acceptance from source strings. The reviewed application SHA identifies the review snapshot, not a claim that every retained historical assertion was rerun at that SHA.

| Group | Locally satisfied | Local partial | Local pending |
|---|---:|---:|---:|
| LB-UX-01–56 | 38 | 18 | 0 |
| DOC-01–12 | 12 | 0 | 0 |
| AC01–17 | 10 | 7 | 0 |
| Total | **60** | **25** | **0** |

Local satisfied ACs: **AC02, AC03, AC04, AC05, AC06, AC10, AC11, AC14, AC15, AC16**. Partial means the row has proven local work plus its specific remaining requirement; it is not automatically a product defect. All DOC local mechanisms pass with original named/historical records and live receipts separately unverified. Scott-only external staff email, private reps with limited explicit sharing, existing staff rights, local archive/restore and disabled permanent deletion remain the authorized boundaries.

## Incremental open-finding review at f2330c7

[continued27/open27.csv](continued27/open27.csv) evaluates the exact 27 previously open findings. Fresh evidence now satisfies nine of those findings (01/08/09/24/27/30/34/48/52), plus AC03 and AC11. Counts are **60 locally satisfied, 25 partial, 0 pending**. Exact runtime/fixture boundaries remain per ID. The later sections retain the earlier de7dda3 snapshot detail where explicitly dated; obsolete gaps there are superseded by this paragraph and the current CSV.

Identity parity, reviewed hierarchy/interrupted migration/later-edit-preserving rollback, seven Company facets, all six Pipeline saved-sort keys and complete server-side processing cohorts, immutable acquisition occurrences, connector cards, local workflow replay and native scan/restart/catch-up are independently exercised. Current Q01–Q11 pass. Sales/Finance/Executive browser observations and the other two departments are recorded separately from synthetic setup.

**Current reproduced defect:** native Needs reply incorrectly treats a same-thread failed outbound attempt as a reply. Exact account/source/thread isolation passes, but that item disappears from Needs reply while still unanswered. LB-UX-12 remains partial for this concrete reason; the original missing-native-filter gap is superseded.

The main ledger is updated incrementally at the coordinator's request. Marketing release and full Operations business progression remain open. No release approval or complete AC17 claim is inferred.

## Fresh targeted checks

[final-delta/manifest.json](final-delta/manifest.json) records executions, source snapshots, file hashes, inspected assertions and supplied evidence provenance.

- **At de7dda3:** Q01–Q11 pass using the full current registered migration chain on a fresh private PostgreSQL 16/Redis fixture and real Passport sessions/CSRF/object fencing. Company concurrency has one 200, one 409 and one audit; sharing/revocation, staff-test scope, department authority, SDK capability boundaries, exact money and report account-version revocation pass. External calls are denied.
- **At de7dda3:** all six targeted actual-owner probes pass. AC01 retains native/canonical identities and one idempotent work task. AC02 combines two real HTTP draft readers, incoming unread observation before older-work resolution and the actual mounted draft hook against those handlers; saved/unsaved text and DOM focus survive a second-tab save, rerender and real 409 without an automatic mutation/send. AC03 exercises the actual Gmail poller through outage/cursor replay/expired history. AC07 tests warm suppression with an eligible positive control. AC08 uses a separate restarted Node process, holds an uncertain warm attempt, then applies actual Sent-evidence reconciliation once. AC14 persists the month/DST/reopen/correction/late-owner ledger and reads actual scoped reports. [Per-probe evidence](final-delta/critical/acceptance.csv) distinguishes probe PASS from complete AC acceptance.
- **At de7dda3:** 25 communications groups pass. Actual PostgreSQL census/transaction/writer paths prove bounded readiness observation, current holds/unknown coverage, source/work filter contract, exact-audience content binding and late withdrawal, immutable v1, local rollback, source receipt/checkpoint repair, upkeep and sent population reconciliation. Readiness positive/timeout decisions use explicit synthetic read-only probes; that does not certify every real dispatch gate. Approval remains held and sends zero.
- **At de7dda3:** actual invitation provision/expiry/reissue/activation/password login/persisted Passport/disable tests pass with fake mail, including old/new session and invitation denial after disable. No real account changes.
- **At ecd8694 (owners unchanged in final communications-only delta):** fresh real search HTTP plus mounted search tests pass for dedicated location/conversation/MID, exact off-page selections, masked IDs/snippets, authorization before limits, keyboard routing and revocation/actor/expiry fencing. Fresh operations checks pass four-role current-view/immutable-summary/frozen-export ID equality, due-slot concurrency/replay and stale grant/disabled owner denial at execution/read/download. Fresh portal/provider render and 12 Home component assertions pass. The relevant final source diff was inspected.

Prior independent maintained SDK, 65 saved-view/intake and unaffected domain assertions remain in the earlier logs/manifest. They are retained evidence, not relabeled as fresh final executions. The coordinator's `sdk84` also contains a real maintained SDK Client PASS for protocol 2025-11-25, UI/MCP race, replay/rollback and revocation with zero external calls. No extra SDK run was required for a source-unchanged delta.

## Reviewed supplied evidence

Independently read `/tmp/liberty-rebuild-test.HtVeAL/{flows85-walk,review86-walk,sdk84,record89,alert88-log,search87}` and the associated current implementations/assertions. `record89` passes 102 actual DB cases, including the corrected urgent-intake destination-count assertion, field-safe producer-to-alert coverage and routine upkeep. `alert88-log` has 43 intercepted SMTP checks, including unknown-outcome hold and sole authorized recipient. These are coordinator executions, clearly separated from our own runs.

`flows85` includes five browser roles, editor cancel/single-save/same ID, 12 keyboard containment checks/focus return, 640×400 reflow, filtered Companies list return/reopen, phone dock/tools, narrow layout and a native touch-open merchant support conversation. The merchant support-thread capture was visually inspected: the local reply dialog and controls fit the phone width. Source and assertions were traced; timestamps/names are not immutable build manifests. The coordinator owns the new combined91 build/walkthrough; it is not counted before its result arrives.

## Material remaining product requirements

1. **Campaign release (LB-UX-26/51):** exact audience content approval is stronger, but still `content_approved_held` and `releaseEligible:false`. The complete guided future-recipient adoption/release path is not delivered. Warm AC07/08 safety proofs do not certify cold-campaign release claims.
2. **Large Pipeline sorting (LB-UX-34):** Contacts saved sorting now runs on the server before paging and has exact page assertions. Pipeline still calls `sortSavedRows` over loaded results; full large-population saved-sort parity remains absent.
3. **Mailbox context (LB-UX-12):** the new CRM controls cover source/owner/team/unassigned/company/unread/needs-reply. Native Gmail/Sales retain separate rights/searches; equivalent native assignment/company and complete record/last-reply context are not supplied by those controls.
4. **Recovery/readiness (LB-UX-16/48/52):** Gmail incremental history expires into durable `needs_resync`; full native historical backfill is not implemented by that reader. Canonical exact-recipient and website-lane readiness can remain explicitly unknown. Missing-source observations are not converted to successful zero.
5. Other retained implementation gaps are individually identified in the CSV, including company facets/hierarchy, workflow per-record replay/health, occurrence funnel reconstruction, and object-wide Edit/Actions/bulk/dependency coverage. Existing scoped implementations are credited separately.

Remaining scenario evidence is also explicit: AC01 full callback-to-timeline/task convergence; AC03 full backfill; cold AC07/08 release safety; AC09 all requested source/card/work/export populations; AC11 interrupted identity migration with later-edit preservation; AC12 long-label validation/announced status; AC13 remaining dirty-editor entry paths; AC17 complete requested role journeys. Touch, filtered list return, actual draft/focus, month-boundary ledger and four-role report population portions are credited. No new eight-row requirement, full assistive-technology matrix or live-provider gate is imposed on local acceptance.

## Migration and historical boundary

The fresh local chain has **27 registered rebuild migrations**, including 0427 and 0439. Supplied pre/post/revert evidence remains **25-migration f075f01 schema-only precommit rollback**: byte-identical 1,328,865-byte dumps after explicit BEGIN/ROLLBACK and no error lines. The read-only inspector pins that historical source revision. It does not cover the two later migrations, committed rollback, IDs/balances, interrupted backfill, later edits or production cutover. No supplied original was modified or applied.

Actual historical tasks/deals, Liberty QA Geo provenance, MIN CHEN/Eleve relationships, provider mailboxes/cursors, live financial/MID balances, external inbox arrival and deployment parity remain unverified. This does not downgrade supported local mechanisms. No production completeness or release authorization is inferred.

## Reproduce this bounded review

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-qa
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --critical --delta
node node_modules/tsx/dist/cli.mjs scripts/test-crm-communications.ts
node node_modules/tsx/dist/cli.mjs scripts/test-crm-operations-local.ts
node node_modules/tsx/dist/cli.mjs scripts/test-crm-operations-local.ts --invitations
node node_modules/tsx/dist/cli.mjs scripts/run-workspace-search-local.ts
node node_modules/tsx/dist/cli.mjs scripts/test-workspace-search-ui.tsx
python3 scripts/qa/write-crm-review.py
```

Existing isolated dependencies are required; do not alter shared dependencies. The serializer requires current-SHA passing independent runtime results. Regeneration retains individually authored adjudications and does not approve a newer candidate automatically. Merge/cherry-pick only the QA artifact commit; no production integration or registration is required.
