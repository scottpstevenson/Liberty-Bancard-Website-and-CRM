# Independent CRM QA — integrated snapshot

Audited application: `1e56e2781418d110e46a82908b8f5d7d33aa945c` on `codex/crm-qa`, merged from the authorized integration branch. Original clean baseline `7c2a16b` and intermediate `90874e8` were independently verified. Review date: December 23, 2026. No fetch, push, publication, production read/write, live provider, real email, full suite or repo-wide typecheck. Only `scripts/qa/` and this evidence directory changed.

## Finding inventory

[independent-review.csv](independent-review.csv) contains **85 unique IDs**: 56 LB-UX, 12 document findings and AC01–AC17. Columns include ID, evidence, verdict, remaining work, application SHA and evidence boundary. `PARTIAL` means bounded evidence exists and remaining work prevents complete acceptance. `FAIL` identifies a confirmed requirement gap. No source-text match or passing mock grants full acceptance. None of the 17 broad ACs is fully certified.

The original Build Plan Findings/Acceptance CSVs, Review 3 Findings CSV and Interactive HTML were references, not accepted proof. Implementation, callers, routers, migrations and actual fixture assertions were rechecked. The supplied interactive reference contains 13 employee workspaces with separate Partners and Service; current navigation follows this newer explicit map. Full desktop/mobile screenshots, final build and five actual department/role UI traces remain coordinator-owned and unverified here.

## Resolved intermediate defects

At `90874e8`, independent HTTP checks reproduced company stale overwrite (both saves 200) and ownership-review API absence (404). **Do not carry those as current candidate failures.** Re-review of `1e56e27` confirms:

* Q07: two concurrent saves from company version 7 produce one 200, one 409, version 8, the winning note and exactly one company-update audit. CompanyRecordEditor now retains draft and offers explicit conflict review/reapply.
* Q08: registered ownership review list, request, actual fenced approval, unauthorized rep denial and exact replay pass; task assignee is the intended manager.

One old run was in progress while source integration occurred; its result was superseded. The final runner now pins and checks the source SHA so such a run cannot publish evidence as a stable snapshot. Final artifacts below came from a fresh complete run at `1e56e27`.

## Confirmed current gaps

1. **Native recovery is not connected (LB-UX-13/48/50/52, AC03).** `server/services/communications/recovery-store.ts` implements ingest/project/checkpoint transactions, but the existing Gmail reader, Sales IMAP reader and GHL effects do not call this store. Only the new local communications route constructs it. `applyCommunicationUpkeep` has no existing worker caller. The new account tables are not auto-provisioned by migrations. Therefore local store fixtures cannot establish durable native ingestion/backfill or automatic upkeep. Preserve the existing source owners; connect/rehearse adapters explicitly before claiming recovery acceptance.
2. **MCP contract incomplete (LB-UX-49).** Q05 observes two read tools plus opt-in `inbox_work_edit`, which shares the UI command service. `server/routes/liberty-mcp.ts` remains handwritten fixed-version JSON-RPC; no maintained SDK, actual negotiated client connection, scoped service principal or full UI/MCP HTTP mutation parity was established. Local test flags apply to the owned fixture only.
3. **Scheduled summaries unavailable (LB-UX-55 / AC16).** `server/routes/department-report.ts` saves cadence but explicitly returns `schedulerEnabled:false` and `delivery:in_app`. Q11 verifies this response. No daily/weekly execution or digest parity is claimed.
4. **Campaign flow remains partial (LB-UX-26/51).** GuidedPackageWorkspace adds six views and an existing paired editor, but sender/timezone/stop rules are explanatory and independent future-revision approval/adoption/release is still unavailable. Results link to existing receipts rather than a fully reconciled campaign-specific result population. Publication is correctly separated from sending; retain that safeguard.

These are bounded code/contract findings, not claims about deployed state. Per-ID CSV identifies other incomplete role, visual and historical evidence. The communications worker handoff agrees with these boundaries, but the conclusions above follow current source/caller inspection and observed HTTP results.

## Independent execution

`runtime-results.json`: **11/11 assertion groups PASS**, exact source SHA and synthetic fixture UUID recorded. Fresh private PostgreSQL 16 Unix-socket cluster and loopback Redis were launched, current registered migrations applied, workers disabled and clean-environment child used. Real persisted Passport sessions, CSRF and production object fence were exercised. Provider credentials were excluded; fixture/certification fetch and HTTP(S) deny boundaries recorded zero external attempts. Only owned infrastructure was stopped/cleaned.

* Q01: unrelated rep exact-deal/share management denied; merchant/partner sharing denied.
* Q02: limited grant and delegation; accept before complete; replay; whole deal/contact snapshots unchanged; revoke removes collection/saved-grant/command access; four audit rows.
* Q03: unlinked staff test hidden; ready operation resolves exact source for admin/manager; unrelated employee/merchant/partner denied.
* Q04: five department SQL reads settle with bounded rows and restricted-role denial. Empty synthetic queues do not establish populated journey correctness.
* Q05: observed three-tool MCP capability with local-write opt-in; no full protocol/client sign-off.
* Q06: zero observed external fetch/HTTP(S) attempts.
* Q07/Q08: company concurrency and ownership review above.
* Q09: concurrent canonical receipt replay, distinct account/native-ID retention, exact cents, negative half rounding and invalid precision refusal.
* Q10: actual finance HTTP import twice with new upload UUID does not duplicate obligations; correction retains original; 35 cents reconciled, unknown MID 99 cents quarantined; rep denied.
* Q11: two reps receive different authorized report IDs; movement reconciles; saved in-app weekly request says scheduler disabled; account-version revocation denies saved execution/read and CSV download.

Focused existing checks were inspected and rerun after integration. Results are in `presentation-checks.log`: mounted React table actions/selection/sort/keyboard and role navigation; mobile continuity (102 contract assertions); unknown/stale/zero attention counts. jsdom and pure contracts do not prove layout, actual mobile input or assistive technology.

Initial QA development attempts exposed fixture mistakes (required phone, assignment-column assumptions, SQL parameter casts and POST 201 expectation); those were corrected on fresh private resources before final product verdicts. They are not product defects.

## Reproduce

Use the QA checkout and its existing locked dependencies; PostgreSQL 16 and Redis binaries must be available.

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-qa
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
python3 scripts/qa/write-crm-review.py
```

The runner creates fresh owned resources and writes QA logs/results. Assertion failures remain nonzero; do not mask them. The CSV generator verifies evidence SHA and inventory but never treats token matches as acceptance. After a new application commit, rerun first. The final QA commit changes only tests/docs; runtime evidence pins the application commit tested before those QA-only changes.

## Remaining acceptance and integration

LB-UX-35/53 and AC01–AC17 remain open at the documented boundaries. Historical named records were not read. Actual role UI, assistive technology, 200% zoom/touch/long labels, every attachment/cache/export denial surface, complete migration cutover/rollback preserving new edits, native adapter restart/backfill and provider acceptance/uncertain-send/inbox-arrival evidence remain unverified. Current authorization excludes live services. Private reps, existing staff privileges, explicit limited sharing, Scott-only staff recipient and local archive/restore policy remain intact; no permanent deletion.

Cherry-pick the QA commit for `scripts/qa/` and `docs/crm-completion/qa/` only. No dependency/package/schema/journal/App route/shared router edits are needed. Coordinator owns final builds, screenshots, migration execution and deployment decision. Re-run at any newer candidate SHA before changing verdicts.
