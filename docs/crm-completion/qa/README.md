# Independent CRM acceptance review

Reviewed application: **5e2c27d3709eac9bcc83c7c40a099ed3456996dd**. All **68 findings and 17 scenarios** are individually adjudicated in `independent-review.csv` and `adjudication.json`: **71 locally satisfied, 14 partial, zero pending**. External production/historical verification is a separate column and does not downgrade a supported local mechanism. Earlier snapshots and reproduced failures remain in Git history.

The independent full-chain Q01–Q11 run, five department HTTP journeys, Sales source browser, native mailbox work/restart probes, 26 communications groups and durable warm-send restart/reconciliation passed on this candidate. The 105 records and 21 mounted component checks ran at 2863afc; their relevant source files remain unchanged through this review. These use temporary Unix-socket PostgreSQL, loopback Redis, real synthetic staff sessions and denied provider boundaries. No live effects, production access, broad suite, build or publication occurred.

The worker design browser independently passed five canonical Company entry paths, seven related drawers, long-label/validation/status/keyboard behavior and all five named panel failure/retry/stale/timeout matrices. It then failed an immediate assertion after a server-backed staff filter change. Independent `--design-tail` waits for the actual directory result and passes User/Agent status filters and dirty phone drawers with zero writes. This passing follow-up resolves the timing ambiguity without suppressing the original failure. The partial worker run is credited only for completed assertions.

Locally closed in this batch: LB-UX-03,12,16,18,35,46,54 and AC08,09,12,13. AC08 meets the stated acceptance-loss/restart/reconciliation contract in the real warm owner with a durable fake provider; this does not certify a cold campaign positive release. AC13 now exercises all five dirty entry paths, one save/audit each, same ID/editor and exact nondefault return query.

Remaining local partials: **06,21,23,26,32,38,39,41,51,53,56; AC01,07,17**. Each CSV row describes its actual gap. Specific limitations include Company/location master Trash; explicit-ID metadata editing rather than frozen all-matching field changes; association unlink/handoff absent from the shared metadata drawer; qualified campaign positive release and complete department business actions. Training needs content-owner/new-staff validation, without an invented timing target.

The ColdLeads custom fetch in this snapshot bypasses the common read budget. Its first delayed browser observation completed before sampling, so that observation is not a timeout proof. The strengthened follow-up holds the read for sixty seconds. Enrichment errors are sanitized; direct error.message interpolation there is not itself a raw diagnostic leak. OutreachCommand's direct error text requires the actual fault follow-up. Incoming 12c0ec2 fixes/read deltas remain unreviewed in this snapshot.

Read-only rollback inspection verifies **all 30 current migration bodies** in the supplied precommit script, explicit BEGIN/ROLLBACK, no error lines and byte-identical 1,328,865-byte schema dumps. Those dumps contain no COPY data sections. This proves schema precommit rollback, not committed deployment reversal or production balances. Separately executed records tests prove reviewed-link interrupted-transaction rollback, replay and later-edit preservation.

Reproduction commands (run from this QA worktree):

```sh
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --journeys --sales-browser
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --recovery
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --design-tail
node node_modules/tsx/dist/cli.mjs scripts/test-crm-communications.ts
node node_modules/tsx/dist/cli.mjs scripts/run-crm-design-local.ts browser
python3 scripts/qa/inspect-crm-rollback.py --revision 5e2c27d --output docs/crm-completion/qa/continued27/rollback-current.json
```

`continued27/current-evidence-manifest.json` hashes the reviewed artifacts. `continued27/open27.csv` retains all original 27 rows, including those now satisfied. `continued27/runs` preserves own per-run journey source/fixture traces. The CSV serializer requires a passing current-source Q run before writing; it never infers acceptance from source tokens.
