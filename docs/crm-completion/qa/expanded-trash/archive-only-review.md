# Final independent CRM acceptance review

Reviewed source **4c3f8900cfa3e2f19e64ca4dd65db441f5e47475**, combining the final **3b95d12 application +c912fb1 Operations evidence**. All **68 findings +17 AC scenarios** and the original27 continued findings are individually retained.

**Original criteria:84 local PASS /1 PARTIAL /0 PENDING. All17 AC scenarios PASS locally.** The single original-criterion partial is **LB-UX-38**, whose requested **Archive/Restore-only** exception is explicit in its `scope_exception` column and `continued27/acceptance-exceptions.json`. Its implemented scoped behavior passes. This does not call Archive “Trash” or claim that the unimplemented distinct eligible master Delete-to-Trash action exists. No permanent deletes were added or exercised. Human department signoff/new-staff validation for32 remains external and explicitly unperformed.

`independent-review.csv`, `adjudication.json` and `final-summary.json` are the final machine-readable outcomes. The CSV includes both `local_verdict` against the original criterion and `scoped_local_verdict`/`scope_exception` for the separately requested38 scope. No source-of-truth findings/acceptance file was edited by QA. Git retains prior dispositions and failures.

## Independent executed evidence

- Final current-source full-chain **Q01–Q11 passes** actual session/CSRF/object scope, sharing/revocation, supported SDK capability boundary, concurrent Company save/conflict/one audit, ownership review, exact cents/import lineage and report authority. Provider attempts are denied and counted.
- Final current-source **Operations browser/HTTP passes all8 checkpoints**: Home exact task/source; retained original review; Company recorded account with the validated Work task ID; exact underwriting decision/account/condition; committed local case-response loss; captured command retry to one case and fenced task link; persisted employee service action; exact Service destination. Original bytes match, original owner/deadline stay unchanged, company/private-role mismatches are denied, stale next-action409 is preserved, and browser exceptions/provider calls/effect receipts are zero. Synthetic upload/analysis/underwriting/account checkpoints are explicit. The host uses actual components and handlers with minimal CSS, so this is domain-flow evidence rather than full-shell visual signoff.
- Independent **Finance Home→unmatched source→account match→immutable import receipt→exact company period→native obligation evidence** passes role/CSRF/stale denial, original/correction lineage, duplicate replay, wrong-period exclusion and revoked actor. Native ledger amounts are related payee-period aggregates; currency, earned/payable and cash certification remain unknown where unsupported. No payout approval/payment write occurs.
- Independent **32 frozen bulk/handoff/unlink checks** pass frozen IDs, late-match exclusion, actual per-row partial failures, failed-only re-preview, preserved later edits to completed rows, one audit under concurrent retries, private result boundaries, existing contact/deal/work owner authorities and exact unlink preserving both targets. Supported all-matching selections refuse more than200 rather than truncate. Prior governed contact/deal archive/Trash/restore remains separate.
- Independent **four adopted-cold cases** pass native classification/qualification/preview/adoption/preparation/exact release/real worker/SMTP owner, accepted/replied lineage, uncertain acceptance with separate-process restart/native Sent reconciliation, expiry and late suppression. A fifth independent **same-release two-recipient suppression** case proves one late DNC has zero attempts and a recorded reason while its qualified peer is accepted once/current_step1. Only the final transport is a durable local fake; all external I/O is denied.
- **105 records completion +48 master retention** and a fresh actual source-browser analyst/retention journey pass. One truncated committed review response plus actual UI retry retains one review; notes/annual savings provenance, Reviewed/Complete and Work proposal-ready persist. Company shared impact/confirm archive/restore preserves IDs, original/history/dependency facts and does not resume work. Independent full-App source statement→exact Company→account/ticket checks also pass.
- Read-only inspection matches **all31 current rebuild migration bodies**, explicit precommit BEGIN/ROLLBACK, no error lines and byte-identical1,328,865-byte schema dumps. No COPY data sections exist. Separately executed reviewed-link tests prove interrupted transaction rollback/replay/later-edit preservation. Schema precommit rollback is not post-commit production reversal or a historical balance certificate.

## Reviewed worker evidence and retained snapshots

Marketing's actual Air Chrome Home→Campaigns→future revision→one eligible/one excluded→content-only approval→held adoption/preparation→exact release→revision Results artifacts were independently source/hash/state/visually reviewed. All hashes match; durable before/after/replay states and captures agree: no send before worker, one acceptance, no duplicate and empty Delivered filter. Independent native runtime and paired suppression complement that browser trace. Its export download is not claimed as captured; separate AC09 actual source/card/work/CSV population/content proof remains supported.

The13-area design review preserves26 desktop/phone entry checks, native keyboard/name/skip/reflow observations, five contextual guides, plain KnowledgeBase excerpt/Enter, same-ticket detail, compatibility routes and business-first unavailable/diagnostic states. Source, assertions, boundaries, representative captures and structured results were independently inspected. Component-only synthetic auth/query checks are explicitly supplemental. Existing personal Sales/Finance/Executive/analyst/editor browser and privacy/concurrency proofs retain their source snapshots. Unaffected checks are not falsely described as repeated after every edit.

All five department traces are now recorded. Final53/56/AC17 closure uses the joined Operations path alongside the completed Sales, Marketing, Finance and Executive traces, with unresolved external/historical facts distinguished from local behavior. No extra live-provider, human timing or historical gate is imposed.

## Reproduce the bounded checks

Run from this QA worktree:

```sh
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --operations-journey
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --adopted-cold --case=positive
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --adopted-cold --case=uncertain
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --adopted-cold --case=expiry
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --adopted-cold --case=suppression --paired-suppression
python3 scripts/check-crm-records-local.py --bulk-review
python3 scripts/check-crm-records-local.py --completion
python3 scripts/check-crm-records-local.py --retention
```

Additional commands and exact source/fixture results are in continued27/current-evidence-manifest.json and per-ID rows. The CSV serializer requires a passing current-source Q run and never infers acceptance from source tokens. Source-browser fixtures use temporary credentials privately; no credential is printed or copied to QA artifacts. Owned fixture resources are stopped. Three stopped synthetic databases were compressed into verified local archives with10,948 files checked before expanded copies were removed; continued27/owned-fixture-archives.json retains restoration paths. Other workers' resources were untouched.

Earlier ENOSPC, unsupported CDP-delay and immediate render assertions are preserved as failed/unestablished harness attempts. Actual server header/body tests, settled read assertions and the fresh default analyst run supply the credited proofs. One earlier manual serve-fixture SIGINT teardown logged a Redis-close error after successful assertions; final independent Operations and Q processes exited zero and closed their owned resources.

No product code, live service/customer/production database, shared dependency, external communication, publishing or live provider was changed by this QA work. Coordinator owns final combined build, full browser matrix, tsc and rollout decisions; those are not counted as this independent run. Existing production/historical data, actual mailbox arrival and provider outcomes remain unverified. Matching71414a20 remains separate and untouched.
