# Operations QA closeout: 55, DOC-12 and 30

Source: `codex/crm-operations`, based on `b306b9b`. The separate release commit `71414a20` was inspected for identity only; it was not merged, reverted or rewritten. Keep it separately at release.

## QA 55 — four-role scheduled summary/export populations

A saved report can now execute through `executeScheduledReportRequest(requestId, scheduledFor, caller?)`. Existing schedulers can invoke this executor without a browser actor; it resolves the saved owner against current account state/version and role. The authenticated Run endpoint invokes the same executor. No timer or delivery worker starts during registration.

Migration **0439_report_summary_runs.sql** stores an immutable in-app snapshot per request/due slot. Concurrent or repeated claims of that slot return the same run. Summary counts and CSV record IDs come from the same frozen result, not independently queried aggregates. Reads/downloads reauthorize all source IDs; losing ownership or account access denies the whole stored snapshot rather than showing inconsistent counts or an old export. Provider delivery remains off.

`test-crm-operations-local.ts` passed the actual registered handlers and commands for:

- Admin, manager and agent: exact ID equality across current view, executed summary and frozen CSV; repeated and concurrent due-slot idempotency.
- Merchant: report creation, summary and export denied.
- Another dashboard account: private run denied, including a manager attempting another user's private run.
- Rep ownership revoked after execution: saved summary, frozen export and execution replay denied.
- Manager disabled after saving: scheduler-side execution and summary/export denied.

The UI renders the executed summary with counts, exact population, as-of time and the same-population download. Automatic timed delivery remains disabled and clearly labeled. This closes the requested population/authority QA, not browser visual review or enabling delivery.

## DOC-12 — real activation and disabled access

`test-crm-operations-local.ts --invitations` launches fresh disposable PostgreSQL and Redis and runs `test-crm-invitation-acceptance.ts`. It uses the existing Passport/CSRF/session fixture and production provision, invitation, password login, binding and lifecycle handlers. Only mail transport is fake.

Passed: invitation pending login denial; duplicate provisioning denied with one user/agent identity; actual expiry; reissue invalidates the old invitation; activation creates a persisted Passport session; the chosen password signs in; a consumed invitation is denied; deactivation denies both existing sessions, a new password login, a newly issued invitation continuation and resend; retained agent binding reports its separate login conflict. Zero external calls. Disabled resend returns the source-defined 404, rather than exposing a disabled account as an activated-login 409.

No authentication protections or activation semantics were changed to obtain these results.

## LB-UX-30 — provider card metadata

Processor registry status now includes adapter ID and explicit purpose, owner, read/write direction, freshness basis, recovery instructions and unused-ID guidance. Payarc and mock metadata are distinct. Timestamps describe this server process, not a claim of historical disconnection. Missing credentials have a distinct state, and no observed calls are not rendered as a 0% failure sample. Card load failure is explicit.

Provider errors are projected as a safe actionable summary rather than raw provider text. No ping or provider request was run. The actual registry's disconnected configuration and metadata were checked in the disposable harness. Render checks cover the metadata and unknown/mock cases. Broader non-processor connector normalization is outside this focused pass.

## Checks and integration

- `node_modules/.bin/tsx scripts/test-crm-operations-local.ts`: passed, including four-role scheduled runs, concurrent slot claims and provider status metadata.
- `node_modules/.bin/tsx scripts/test-crm-operations-local.ts --invitations`: passed with actual persisted authentication and fake mail.
- `node_modules/.bin/tsx scripts/test-crm-portal-presentation.tsx`: targeted render/period/provider metadata assertions.
- Targeted transpilation and in-memory bundling; no Vite build or whole-repository tsc.

Integration must journal/apply migration **0439** after 0430–0438. Existing extension registration is reused. No App routes, shared schema, package files or migration journal were edited. No live writes, real sends or publication.

Fixture output includes the deliberate audit rollback failure, a pg deprecation warning and the omitted admin-seed diagnostic; the assertions use fixture-created administrators and all complete successfully.
