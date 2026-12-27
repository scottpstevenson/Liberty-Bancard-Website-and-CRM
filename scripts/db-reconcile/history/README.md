# Migration history reconciliation — 2026-12-27

This package accounts individually for all 165 missing timestamp/file-hash pairs and all five extra production ledger rows in the supplied census. **No missing pair has been certified as historically executed or approved for ledger insertion.** The reference database is a fresh local build, not a production data copy.

Worktree: `/tmp/liberty-audit.rzz5h9/db-history`, branch `codex/db-history-1227`, starting SHA `d829519de5152505d7eb053397c850cfcf8483e2`. Only `scripts/db-reconcile/history/` is owned by this change. No production connection, application startup, provider call, push or remote ref change was performed.

## Evidence and unresolved counts

- 478 journal entries; 318 supplied production ledger rows; 313 exact timestamp/hash pairs; **165 missing pairs remain historically unproven**.
- All five extra rows have exact source-byte explanations. Preserve all five. Two match historical file versions, two match current files at other timestamps, and one is the explicitly guarded, out-of-journal SLA migration. Source provenance does not prove historical execution. The two alternate timestamp origins remain unproven.
- The manifest includes every top-level source statement for each missing entry. It identifies **20 migration-time DML statements across 13 entries**, and **31 entries with DML, anonymous blocks or explicit type conversions**. Anonymous blocks remain available in full for review; function bodies are not counted as migration-time DML.
- There are **3,220 selected final-reference catalog contracts**, including tables, columns, constraints, indexes, functions and triggers. Against the supplied production census, 3,175 match exactly, 40 are absent and 5 differ. These contracts span 155 entries with exact selected contracts and 10 with observed differences. They do not certify every effect of a migration. Final-state contracts intentionally omit objects removed by later migrations.
- Dedicated current-state aggregate queries cover 24 migration identifiers, including every migration-time DML family and the specifically requested trigger-only families. **None of these production data queries has been executed here.** Zero rows in a disposable database do not settle production backfills.
- Strict differences are review findings, not automatic repair instructions. Function fingerprints can differ because of formatting; index/constraint differences can be equivalent or stricter. The broader native-object and structure repairs belong to their respective owners.

`manifest.json` contains per-entry hashes, statements, source effects, aggregate check IDs, selected census contract counts/differences and five-row provenance. `individual-review.md` is the readable per-entry index. `contracts.json` and `catalog-contracts.sql` retain expected final-state definitions. Input census hashes are pinned by the manifest. No customer rows are embedded.

## Read-only verification

Run `verify.sql` with **psql**, using an explicitly authorized SELECT-capable connection:

```sh
psql -X --dbname="$AUTHORIZED_READONLY_URL" -f scripts/db-reconcile/history/verify.sql
```

The entry point starts a repeatable-read **READ ONLY** transaction, sets bounded statement/lock timeouts, includes the complete journal comparison, selected final-reference contracts and aggregate data checks, then rolls back. It creates no objects and invokes no application or provider code. Any missing prerequisite or query error stops the run; a successful SQL exit means the evidence was gathered, not that every reported counter or contract passed. Keep the output restricted to the assignment owner. Review the target context row before interpreting results. The aggregate queries return counts, statuses and schema metadata, not customer identities.

Read-only `verify.sql` is the entry point; its included SQL files rely on that transaction boundary. Do not treat `individual-review.md`'s historical source excerpts as an execution script.

## Data owners and interpretation

| Migration | Evidence to inspect | Current owner or interpretation |
| --- | --- | --- |
| 0309 | Both typed contact-source shapes; exact join/backfill candidate count | Current linkage and immutable lineage matter. A null source may deliberately retain legacy uncertainty. Never infer verified identity from schema presence. |
| 0360 | Valid email status with no validation timestamp | One-time legacy downgrade; not configuration convergence. Current candidates require validation-owner review. |
| 0374–0375 | Export policy shape, unclassified/open legacy rows, duplicate open identities, current-intake evidence | `server/services/ghl-projection-convergence.ts`, called by `server/services/ghl-sync.ts`, owns ongoing adoption. Existing policy is operator state: do not overwrite with historical seed JSON. |
| 0376 | Booked appointments missing retained booked-effect receipt | `server/services/ghl-appointment-events.ts` owns new events. Backfill count alone does not authorize manufacturing a receipt. |
| 0380 | Actor-column types and retained values; standard-condition keys and duplicates | **Never rerun `TYPE varchar USING NULL`**. Real actor strings can now exist. Current schema cannot reveal the cleared historical values; original backups/audit evidence would be needed. Unmatched current user IDs are informational, not an instruction to erase actors. |
| 0381 | Sent chases missing recipient/obligation version labels | Current version mismatches can reflect later changes; do not blindly stamp current versions onto historical sends. |
| 0385–0386 | Contact/completion checkpoint candidate counts and validated constraints | Historical checkpoint update assumes earlier ordered side effects. Current candidates need retained completion evidence; do not infer completed referral/count/notification actions from a contact alone. |
| 0387 | Eight checkpoint identities, coverage statuses and nonempty reasons | Six `partial`, two `unavailable` are the fresh-build seed, not certified historical coverage. Live coverage can legitimately advance. |
| 0411 | Collaboration/delegation invariants | UPDATEs are inside trigger functions only. No migration-time collaboration backfill exists. Current-state checks do not reconstruct earlier revocations. |
| 0431 | Singleton coverage/checkpoint, completion, cursor bounds, missing/duplicate baseline rows | `server/services/crm-publication.ts` and `movement-baseline.ts` own the guarded bounded baseline. Preserve the first real history boundary. Do not reset `started_at`, capture a second baseline or fabricate history. |
| 0436 | Recovery markers on currently restored contacts/deals | DELETE is trigger-only. A marker count requires lifecycle-owner review; no migration-time cleanup occurred. |
| 0441 | Attribution coverage singleton, occurrence revision/time/replacement signals | Seed initializes a coverage boundary, not historical occurrences. Do not infer pre-install dates. Source timestamp gaps are informational pending source review. |
| 0449 | Null steward with a retained creator | CRM publication performs the initial copy while its checkpoint is incomplete. Later nulls can be intentional unassignments. Replaying the historical UPDATE would reverse those choices. |
| 0454 | Three inbox cursor seeds; pending canonical/audit history counts | CRM publication initializes missing cursor identities without resetting existing progress. Historical source processing belongs to the bounded stored-inbox worker. Pending counts are source candidates, not exact replay obligations. |
| 0464 | Consumed approval evidence, independent approvers and time ordering | UPDATE is inside the commission-approval trigger only. No migration-time approval consumption exists; no approvals are granted or consumed by verification. |
| 0466 | Historical inbound voicemail lacking either exact retained inbox identity | Function/trigger-only delivery. Existing bounded inbox worker owns old rows; do not invoke the routine on historical rows here. |
| 0476 | Three duplicate group counts plus index catalog contracts | Guarded DDL may intentionally skip uniqueness when duplicates exist. Count and report; never delete business rows to force an index. |
| 0479 | Partner-type copy marker and unsettled count | `production-seed-convergence.ts:convergePartnerTypeFromCategory` owns the one-time copy; registered in `SEED_TARGETS` and called from `server/index.ts`. Later partners and operator choices need interpretation. |

The remaining anonymous blocks are shape repairs/validation, including dynamic function replacements, generated-key parity, old uniqueness removal, constraint validation and function/trigger creation. They are inventoried in full; final reference contracts provide current-state evidence. They are not permission to replay the blocks. Function bodies that contain INSERT/UPDATE/DELETE are prospective runtime behavior, not evidence of historical backfill execution.

## Repair boundary

`repair.sql` is a **transaction body that intentionally raises `HISTORY_RECONCILIATION_UNRESOLVED` without writing anything**. Do not mistake it for a successful ledger repair or silently omit its refusal while calling the aggregate reconciliation complete. Current evidence supports preserving history and gathering data, not adding 165 completion hashes. The migration phase runner skips by the largest ledger timestamp; fabricated rows can suppress genuine pending work.

Production startup intentionally skips journal migration execution (`server/startup-migration-policy.ts`). Publication schema sync, native-object convergence, seed convergence and CRM publication have distinct ownership. A future repair needs current authorized read-only output, explicit per-item disposition, and owner-specific remediation. This task changed none of those owners.

## Targeted disposable checks

The supplied reference was cloned with `CREATE DATABASE liberty_history_test TEMPLATE liberty_catalog_audit_test` on `127.0.0.1:55973`. The reference was not written. `local-results.json` records the executed read-only query results; `local-probe-results.json` records positive synthetic detection and rollback checks.

- `verify.sql`: completed with transaction read-only `on`; all **3,220 selected contracts** matched the local reference shape.
- The local fresh-build ledger has 477 exact pairs, not 478: `0023_multi_location_fk` shares a hash with an earlier file, and baseline hash deduplication omits its second pair. The verifier exposes this; it does not alter the reference or infer a production defect. The supplied production snapshot does contain the current exact pair.
- Positive probes detected one synthetic undated valid contact, a removed `qualified_reply` checkpoint and a removed `site` inbox cursor. All aggregate outputs returned to their original values after rollback. Database sequences can advance despite rollback.
- `repair.sql`: expected refusal verified, psql exit 3. No ledger mutation.
- Local operational tables are mostly empty. The local partner-type marker is absent. These are recorded observations about the disposable fresh build, not production findings or endorsement of runtime behavior.

Reproduce aggregate detection only on the fixed disposable target with `python3 scripts/db-reconcile/history/rehearse.py`. The harness checks host, port and exact database name and rolls its synthetic row changes back. It never invokes application startup, external transport or historical migrations. No full suite was run.

Regenerate offline evidence from this checkout with `python3 scripts/db-reconcile/history/build_evidence.py --evidence-dir ..`. The scanner is an inventory helper, not a general PostgreSQL parser or proof of execution; dynamic effects are retained for explicit review. Exact historical file-hash proofs use locally available Git versions. An all-history timestamp search encountered unavailable promisor objects and Git's automatic fetch failed; no manual fetch, remote-ref modification or repository repair was performed. The two alternate timestamp origins remain unresolved.
