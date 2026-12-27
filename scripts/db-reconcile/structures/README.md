# Guarded structural reconciliation

Prepared from isolated `codex/db-structures-1227`, base `d829519de5152505d7eb053397c850cfcf8483e2`, and the December 27 production catalog exports/report. This directory owns only structural repairs. No migration journal, function, trigger, historical seed, permission, or application changes are included.

## Repair contract

`repair.sql` is a PostgreSQL 16 transaction body consisting of one atomic `DO` statement. The caller owns transaction boundaries, statement timeout, target confirmation and any production authorization. It does not authorize execution against production. Use `ON_ERROR_STOP` when invoking through psql and include it inside the integration transaction. The body pins its search path to `pg_catalog, public`; creates objects in `public`; uses a five-second lock timeout and a nonblocking transaction advisory lock `(1227,483)`.

It restores:

- `meta_website_delivery`: all 8 columns, event-name check, composite primary key, first-attempt index (0481).
- `meta_crm_feedback`: all 12 columns, stage/state checks, composite primary key, unique event ID, request foreign key with delete cascade, partial due-work index (0483).
- Seven indexes: four `master_leads` indexes, two `agent_payouts` indexes, and `contact_lead_scoring_jobs_status_idx` (0089/0109 overlap counted once).
- `merchant_profiles_referral_code_unique`, including its supporting unique index (0109; still required by `shared/schema.ts` and referral assignment/readers in `server/routes/lifecycle.ts`). Multiple nulls remain allowed; duplicate nonnull values abort.
- `mi09_cohort_validation_runs_status_check` (0276), allowing `pending`, `running`, `completed`, `failed`, matching the current cohort-validation writer.

Existing named constraints and indexes must match their audited definitions and be valid/ready; conflicts abort instead of being replaced. Meta tables must match all expected column types, nullability, default expressions, and lack unexpected columns/identity/generated columns. Existing Meta row security or a nonordinary relation kind also aborts. Missing Meta constraints/indexes can be added to otherwise complete tables. Missing/wrong prerequisite tables or indexed-column types abort. No existing column is converted, loosened, rewritten, or dropped.

The JSON literals embed the audited PostgreSQL catalog definitions. Column default fingerprints are MD5 of `pg_get_expr`, not migration checksums. They intentionally fail closed on any expression drift; even a harmless differently spelled default needs review rather than automatic conversion.

## Superseded and separately owned objects

Do **not** restore `executive_goals_key_unique`: migration 0106 and the current schema/service use `(key, period_type)` identity. The old 0109 snapshot's key-only rule would prevent legitimate period variants. Do **not** add another `promotional_enrollment_jobs_source_event_id_unique` constraint: production already has a valid equivalent unique index. The deferred contacts same-source constraint belongs to the function/trigger repair owner, not this body. Same-name index/check formatting differences and stricter/differently scoped production indexes are preserved, including the production `mid_stats_deal_mid_date_idx` without the reference INCLUDE payload.

## Column difference review

The metadata contains **40** same-name column differences (some have more than one changed property): 16 type changes, 19 nullability changes and 9 default-expression fingerprints. All 20 genuinely missing columns belong to the absent Meta tables and are restored here. The 40 other differences remain unchanged:

- Fifteen timestamp columns are `timestamptz` in production versus reference `timestamp`: contact consent/contactability dates; deal booking/conversion timestamps; campaign preview lifecycle dates; contact-readiness run dates. Converting them requires explicit timezone and application-contract analysis. A blanket cast could shift instants.
- `contact_readiness_runs.run_id` is UUID in production versus reference text. Converting IDs or related consumers is outside this repair.
- Eighteen columns are stricter NOT NULL in production (prospect-list counters, campaign preview fields, consent audit type, underwriting settings, audit creation time, merchant residual commission, and readiness start time). Those protections are preserved.
- `companies.management_type` permits null in production but is NOT NULL in the reference. No automatic backfill or validation is justified by catalog metadata alone.
- Nine default fingerprints differ: executive snapshot `closed_won_revenue`, `gross_profit`, `net_profit`; `assistant_sessions.id`; underwriting `min_monthly_volume`, `max_monthly_volume`, `volume_hard_deviation_pct`; `sending_identities.counter_date`; `follow_up_sequences.status`. The exports contain hashes, not production expressions. Their semantic equivalence remains unverified; none is changed.

## Local verification

The read-only reference `127.0.0.1:55973/liberty_catalog_audit_test` was cloned with PostgreSQL `CREATE DATABASE ... TEMPLATE` into the dedicated `liberty_structures_test`. The reference was never mutated. From this checkout run:

```sh
node scripts/db-reconcile/structures/test.cjs
```

The test deliberately fixes the host, port, database and user (`matt`) instead of accepting an environment connection URL. It writes only the disposable clone and rolls every test fixture back. It requires the initial clone to contain the complete reference schema. Tests cover reference no-op acceptance; production-shaped removal/restoration with exact column/constraint/index catalog comparisons; rerun idempotency; missing dependent objects on complete Meta tables; superseded executive uniqueness exclusion; live PostgreSQL uniqueness/check/FK enforcement; and atomic rejection of duplicate referrals, invalid MI09 statuses, incorrect/unvalidated constraints, wrong same-name indexes, partial tables, prerequisite type drift and Meta default drift.

Locks on existing prerequisite and Meta tables use SHARE ROW EXCLUSIVE, and index creation is transactional/nonconcurrent. This blocks writes while executing. Production table sizes, execution duration, queued work, privileges, data quality beyond these preflights, and connected application/provider behavior remain unverified. The integration owner should choose a bounded statement timeout and suitable execution window. No external provider calls, production operations, remote Git actions or full test suite were performed.
