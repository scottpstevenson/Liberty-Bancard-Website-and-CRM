# Guarded native protection repair

`repair.sql` restores exactly the 49 missing public trigger functions and 97
missing public triggers identified in the December 27, 2026 production catalog
comparison, using canonical fresh-catalog definitions at
`d829519de5152505d7eb053397c850cfcf8483e2`. The shared
`cro03_immutable_row_guard()` must already exist and match its canonical body.
The frozen manifest includes audit-input SHA-256 checksums and the exact
function definitions and trigger definitions used to build the repair.

The SQL is a **transaction body**, intended for the assignment owner's combined
reconciliation transaction. It contains no transaction boundary, ledger edits,
backfills, trigger drops, or replacements of existing functions. A caller must
begin a transaction, stop on the first error, and commit or roll back explicitly.
For isolated review, `psql -X -v ON_ERROR_STOP=1 -1 -f repair.sql` supplies that
transaction. No production execution is authorized by these files.

## Guards and behavior

- Locks 91 affected/referenced public tables in stable order with `SHARE ROW
  EXCLUSIVE` locks and a 10-second acquisition timeout. Locks last until the
  caller ends the transaction. A transaction advisory lock coordinates reruns.
- Requires ordinary, nonpartitioned tables without RLS, origin replication
  mode, and no temporary relation shadowing. Exact column-layout fingerprints
  include names, types, nullability, and default-expression fingerprints. Each
  table accepts its frozen canonical layout or the independently observed
  production layout; no new layout is accepted. No table layout is changed.
- Verifies the unique index prerequisites for the three `ON CONFLICT` targets
  used by membership/subject revision writers and campaign gate history.
- Preflights all target function/trigger definitions, trigger enabled status,
  and unexpected public overloads before creating anything. Creates only absent
  objects, using `CREATE FUNCTION` rather than `CREATE OR REPLACE FUNCTION`.
  Preserves the same-contact constraint trigger's deferred behavior, every
  `UPDATE OF` column list, statement-level serialization trigger, and unrelated
  audit hooks. Rechecks the catalog and verifies all 146 targets at the end.
- Reads historical rows before attachment: primary-source ownership;
  supersession chronology; campaign delivery recipient and manual-task binding;
  approved artifact topology; current campaign gate revision evidence; completed
  preparation receipts and verified manifest completeness; provider receipt
  lineage; stage-input integrity and bindings; dispatch receipt pairing; batch
  counters/state/completion timestamps; and graph revision-row coverage. Any mismatch raises a named
  `NATIVE_EXISTING_*` exception. These checks perform no DML.

The graph check proves revision-row coverage, not accurate historical revision
counts. An immutable-row trigger cannot establish whether a row was changed or
deleted before installation. Transition guards likewise cannot reconstruct past
states, historical receipts, or missed accounting transitions. Those limitations
require separate evidence and, if necessary, a separately reviewed data repair.
This repair does not validate previously `NOT VALID` constraints or expand their
historical semantics. It checks non-null stage-input references as the canonical
guard does; it preserves legacy nullable references allowed by existing DDL.

Functions retain their exact canonical bodies and caller-dependent name
resolution. Runtime callers must continue to use the application's trusted
search path. Roles, grants, historical seeds, permission correctness, arbitrary
extra triggers, and a complete live-data audit are outside this repair. Run in a
coordinated maintenance transaction: table locks prevent concurrent writes and
table DDL during validation, while unrelated sessions can still attempt function
DDL. The final catalog check is an additional guard, not a replacement for
coordinating deployment ownership.

## Rebuild and focused checks

`python3 scripts/db-reconcile/native/build.py` deterministically rebuilds the
self-contained SQL from `manifest.json` and `row-checks.sql`; it opens no database.

`python3 scripts/db-reconcile/native/test.py` is hard-pinned to
`127.0.0.1:55973/liberty_native_test`. That disposable database was cloned from
`liberty_catalog_audit_test`; the reference was only read. The test harness does
not create/drop databases or accept an arbitrary connection URL. Every test
mutation occurs inside a rollback-only transaction, with catalog fingerprints
checked after disconnection. The initial clone is the fresh-schema reference,
not a production data copy.

The 30 focused checks cover:

- Full 49-function/97-trigger gap recreation, partial repair, exact canonical
  fingerprints/status, deferred constraint metadata, repeated execution,
  preserved OIDs and row digests, and an unrelated audit hook.
- Rejection of changed functions, unexpected overloads, disabled or changed
  triggers, column/RLS drift, replica mode, missing dependencies and conflict
  keys, and temporary relation shadowing.
- Two real public-table historical-data rejection paths, thirteen additional
  populated predicate fixtures, and coherent populated historical rows.
- All 97 canonical triggers attached to nullable temporary mirrors of their
  real table layouts: 109 append-only update/delete rejection probes and focused
  positive/negative paths for tombstone/reactivation, deferred same-contact
  ownership, graph revisions, recipient/dependency derivation, approved artifact
  state changes, one-time processing, frozen member removal, reservation
  reconciliation, gate history, provider receipt/stage-input lineage, accounting
  refresh, inactive mutation authority, and all three advisory lock keys.

Temporary mirrors intentionally omit unrelated FK/check constraints to isolate
trigger contracts; they do not prove production data compatibility or a connected
application workflow. Full gap repair and catalog assertions use the real public
tables in the disposable clone. No application-wide suite, remote operation,
production action, push, or external service call is part of these checks.
