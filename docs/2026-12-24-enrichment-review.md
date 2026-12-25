# Liberty enrichment review

The reports are diagnostics. They do not authorize validation, change links, start workers, or enroll recipients.

## Provider and discovery backlog

Run `node_modules/.bin/tsx scripts/reports/enrichment-backlog.ts` to generate SQL. The generator does not connect to a database. Run the generated SQL only against an authorized local CRM snapshot, in a new session with errors set to stop. It uses one read-only repeatable-read transaction and rolls back. It returns aggregate results only.

- Compare the control completion time to the latest ledger completion and dispatch for each provider. A stale control row by itself cannot prove a provider stopped. Multiple attempts for one operation count once in the seven-day total.
- Compare the operation count to Program Health at the same snapshot. Pending, deferred, running, reserved or ambiguous operations overlap. Never sum billing and work counts independently. Do not replay billed or uncertain requests. Resolve against an exact request receipt first. Review lease and cancellation state before any manual recovery.
- Compare the staged total to discovery dispositions. Each row gets one reason. The actual national scope is evaluated first. Its result is eligibility for further checks only. Missing links, wrong contact IDs, missing addresses and non-email fields require different follow-up. A new domain alone cannot reconcile an email mismatch.

## Business evidence

After combining the business classification branch, run `bash scripts/reports/local-business-snapshot.sh SOCKET_DIRECTORY PORT DATABASE` only against an authorized local PostgreSQL copy. The adapter uses the current OS user and a local Unix socket. The private temporary inventory is removed on exit. Keep it off shared storage. The classifier emits totals only.

The adapter covers business records, linked merchant history, and domains from unambiguous verified production contacts. It preserves recorded manual and mapped classifications. Treat saved classifications as snapshot evidence. A historic merchant row requires the same linked business, matching name, city, state, phone, a source reference and no open identity quarantine to corroborate its category or recorded website. This is still a proposal. Corporate email hosts alone cannot establish a live site. The separate import adapter accepts already-authorized retained evidence. This SQL does not decrypt paid provider data or retrieve external pages. Missing historical inputs can reduce coverage.

## Verification

Run `bash scripts/test-enrichment-backlog.sh` and `bash scripts/test-business-snapshot.sh` in the combined local checkout. They start isolated socket-only PostgreSQL instances and remove their own synthetic data. No production snapshot was used. Do not extrapolate fixture results to the live database.

## Contact coverage

After a successful version 3 directory build in an isolated local database, generate the aggregate report with `node_modules/.bin/tsx scripts/reports/contact-coverage.ts`. The generated SQL reads a single snapshot and rolls back. Leadership picks and other reviewable contacts together make up the review pool. Everyone else is shown separately. Each group splits into location, parent only, uncertain and unmatched. Compare with the directory at the same saved time. Do not treat reviewable as sendable.

## Local integration

The combined branch uses main at 2835fd79. The directory changes overlap nine paths in draft PR 18 at a250d06b. Follow [the refresh runbook](runbooks/crm-directory-refresh.md) before release. The [industry inventory guide](business-industry-domain-dry-run.md) covers the evidence contract and rejection rules. No real database was supplied for local evaluation.
