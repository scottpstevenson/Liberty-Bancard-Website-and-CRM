# Development schema and Replit publication

Liberty's verified production schema is the reference for this development repair. Reconcile the reviewed differences in a bounded transaction on the identified Replit development database. Rehearse from a schema-only archive with no customer rows. Preserve both migration histories and do not copy customer data. Reject unknown drift, conflicting data, invalid indexes or changed HighLevel counters. Check the postconditions before commit and repeat read-only comparisons afterward.

Replit can propose schema changes before it builds the application. Disable its automatic migration feature in the committed configuration. Check the parsed configuration and the release commands independently in CI and at build time. Retain the existing read-only production preflight, startup check, HighLevel hold and drift monitor. A future production migration requires a separately reviewed operation and a corresponding release contract. No production schema change or application publication is part of this repair.

## Operating the safeguard

Run `python3 -I -B scripts/db-reconcile/check-publish.py --test` in the checkout and the synced workspace before republishing. This is part of the static pipeline checks and the check also runs at the start of the locked build and post-merge hook. Keep the dedicated release reader and alerting enabled. If the workspace differs, stop and reconcile the tracked configuration. Cancel any unexpected database-change prompt. The hosting platform reads the migration switch before it runs build scripts.

The one-time psql script `scripts/db-reconcile/development-1228.sql` is pinned to the reviewed workspace cluster, ledger, HighLevel state and catalog. It defaults to rollback. Only the exact apply setting commits. Run with a clean psql session using -X, never in a connection pool. It does not replace the migration runner. Future intentional changes require new review and new evidence, not editing the old pins to pass. A privileged manual override outside this repository cannot be prevented by the tracked checks.
