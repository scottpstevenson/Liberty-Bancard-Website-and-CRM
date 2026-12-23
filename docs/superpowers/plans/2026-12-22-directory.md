# CRM directory implementation
1. Exercise the migration on disposable PostgreSQL using synthetic CRM, business and consent rows. Assert full coverage, location boundaries, reversible identity groups, held aliases and reproducible ranks.
2. Persist the directory with an additive materialized view and unique source index. Never update operational tables. Reconcile counts in a separate transaction.
3. Add admin-only summary, paginated inspection and explicit refresh to People. Serialize refreshes with a transaction-scoped lock. Check authorization and failure recovery.
4. Sync the verified main revision, publish and compare the live view with source and provider totals.
