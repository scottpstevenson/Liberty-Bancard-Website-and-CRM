# Independent CRM acceptance review

Reviewed application: **b704800268eee910b7ae3c9240034c2a44dae59c**, integrating combined candidate **5030ecd**. All **68 findings +17 acceptance scenarios** are individually adjudicated: **81 locally satisfied /4 partial /0 pending**. Production and historical verification is recorded separately. All original27 rows remain in continued27/open27.csv/json. Prior results, defects and intermediate failures remain in Git history and archived QA artifacts.

## Independently executed evidence

- Current fresh full-chain Q01–Q11 passes real sessions, CSRF, scoped reads/writes, revocation, SDK capability boundary, concurrent edit conflict/audit, ownership review, exact cents/import lineage and report authority.31 registered rebuild migration bodies match supplied explicit precommit rollback and byte-identical schema dumps.
- Current105 records completion and48 master-retention checks pass. Master archive keeps IDs, fields, financial/MID history and linked work; stale/mixed/active scheduled dependencies are blocked; replay, restore and private-role constraints hold.
- Fresh default actual source-browser run passes Work/retained file -> one truncated committed response -> actual UI retry/one review -> exact analyst/request link; retained synthetic analysis -> analyst claim/status/notes/annual savings -> Reviewed/Complete -> Work proposal-ready. It also uses the real shared impact/confirm drawer for company archive and restore. Zero browser exceptions/provider effects. Captures and exact fixture identity are retained.
- Earlier independently executed timed header/partial-body ColdLeads/Delivery tests, five named panel fault matrices, canonical editor five-path restoration, Sales/Finance/Executive browser traces,26 communications groups,49 canonical release-authority checks, native/full Sales recovery and durable uncertain-send restart proofs remain explicitly bounded to their source snapshots. Their unaffected contracts are credited without pretending they were all repeated after every edit.
- AC01 current actual timeline/work HTTP proves duplicate observations -> one event, second same-subject event retained and concurrent review commands -> one task. Corrected coordinator browser source/captures at ea881a3 were inspected; the exact selected task is now visible without the earlier tour overlay.

## Remaining local criteria

**LB-UX-38,53,56; AC17** remain partial, each with its own evidence and remaining requirement in the CSV.

Company/location Archive/Restore passes its implemented contract. A distinct eligible Delete-to-Trash control remains absent under the original38 criterion; the requested Archive/Restore-only exception is separately recorded in continued27/acceptance-exceptions.json. No permanent deletion is introduced or requested by QA.

39 now passes32 independent frozen-selection/failed-only/handoff/unlink checks. The exact ID population is retained, late matches are excluded, committed rows keep later edits, retries do not duplicate audits and current authority blocks invalid handoffs.41 remains satisfied through shared impact plus existing fenced authorities.

26/51 now pass independent native accepted/uncertain/restart/expiry/suppression owners plus independently reviewed versioned actual Marketing browser evidence: one eligible/one excluded, held content/adoption, exact release, one worker acceptance, no replay duplicate and scoped Results. AC07 also passes our own two-recipient same-release case: one late DNC has zero attempts and a recorded reason while its qualified peer is accepted once.32 local guide implementation passes; human department approval/new-staff validation stays external, not an added local implementation gate.

The independently rerun Finance source journey now covers Home→unmatched line→registered account match→immutable receipt→company period→native obligation evidence, original/correction/replay and actual authorization checks. Its ledger amounts are related payee-period totals, with currency/cash/earned/payable evidence explicitly unknown where unsupported. Actual source statement→Company→exact account/ticket browser also passes. Only the final joined Operations path and affected combined check remain for53/56/AC17; optional live-provider, human signoff or historical scope does not postpone those local decisions.

## Reproduce targeted checks

Run from this QA worktree:

```sh
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --timeline
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --recovery
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --canonical-release
python3 scripts/check-crm-records-local.py --completion
python3 scripts/check-crm-records-local.py --retention
```

For the source browser, start `node node_modules/tsx/dist/cli.mjs scripts/qa/run-records-browser-fixture.ts --serve`. Read its READY manifest path, then run `node node_modules/tsx/dist/cli.mjs scripts/qa/test-records-browser-independent.ts <manifest-path>`. The controller reads temporary synthetic credentials privately and uses the actual authenticated UI. No credential is printed or written to QA artifacts. Stop only that owned fixture afterward. SIGINT teardown logged a Redis connection-close error after successful browser assertions; all fixture processes stopped. This is retained as a fixture teardown limitation, not a passing parent-process exit or a product failure.

Current-evidence-manifest.json hashes artifacts and captures. Main CSV serialization requires a passing current-source Q result. No source-token-only test produces a verdict. The coarse CDP-delay probe failed to establish a held read and was removed; actual server-side header/body faults supply timeout acceptance. The Delivery QA lower bound was corrected for its existing8s route budget, with the original failed assertion preserved.

No product code, live service, customer/production database, shared dependency, publishing or external communication was changed. The fixture uses loopback PostgreSQL/Redis, background workers off and denied provider effects. Schema precommit rollback does not prove post-commit reversal or historical balances; actual production cutover, callbacks, inbox arrival and historical source completeness remain externally unverified.
