# AC17 Finance journey and LB-UX-21 delta — 2026-12-23

Runtime commit: `a4515da7d5b4a6b06956640978dc58ee7450c83c`, on `codex/crm-operations`, after fast-forwarding the inspected combined base `88cf8014cc5eb6f2fd805212c4880bebca2c2b95`. Evidence is in [the versioned receipt](finance-journey/a4515da/evidence.json). The final handoff commit adds evidence/documentation only.

## AC17 precise Finance journey

The private browser used an actual persisted manager session, CSRF, the production auth/object guards, real registered handlers and actual source components. No Vite or whole application build was used. The bounded component host mounts the actual DepartmentHome/PriorityWorkspace, FinanceReviewPanel/FinanceJourney, and existing PayoutsTab. It is a connected Finance journey certificate, not a certificate for all five departments or the full application shell/design.

1. [Finance Home to unmatched source](finance-journey/a4515da/home-to-unmatched-source.jpg): the existing FinanceExceptions card retains the source period and line ID into the actual reviewed source screen. Unknown account linkage stays an exception.
2. [Recorded account match and receipt](finance-journey/a4515da/matched-import-receipt.jpg): after an explicit synthetic account-registration checkpoint, the operator refreshes evidence, checks the account relationship and submits the existing guarded import-review command. It records the existing registered MID/account association; it changes no MID, company, owner or account. The prior unknown snapshot is denied with 409. Repeating the same observation leaves exactly one source line and one immutable review receipt.
3. [Reconciled company period](finance-journey/a4515da/reconciled-company-period.jpg): exact company ID and accounting period, one source revision, USD 1.25. This amount is a reviewed source observation, not earned/payable/cash evidence.
4. [No obligation](finance-journey/a4515da/no-obligation-evidence.jpg): the related payee has no recorded period allocation. The UI preserves “not recorded” and refuses to infer a zero balance or manufacture an obligation.
5. [Existing obligation evidence](finance-journey/a4515da/existing-period-obligation-evidence.jpg): a separately seeded synthetic native allocation record is read by the existing payee and exact period. The source amount is never converted into an inferred payable. The native allocation may aggregate other companies; no company share is inferred. Currency, earned and payable evidence remain unknown/unverified.
6. [Local paid status without cash evidence](finance-journey/a4515da/local-paid-status-without-cash-evidence.jpg): a separately seeded native ledger “paid” observation stays distinct from bank settlement/cash/native payment receipts. The application guide invokes no allocation approval or payment command.
7. [Existing ledger for the same period](finance-journey/a4515da/native-period-ledger.jpg): the actual native PayoutsTab receives the selected accounting period through `payoutMonth`. Its existing authority and controls are unchanged. Browser request evidence contains no payout mutation.
8. [Original and correction retained](finance-journey/a4515da/correction-original-retained.jpg): a real guarded correction replaces 125 cents with 102 cents. The original receipt is retained, the active company period contains only the 102-cent revision and points to the original line; the native allocation record is not duplicated, recalculated or approved.

Additional actual-session assertions deny rep/other-rep/merchant/partner reads and review writes, missing CSRF, stale staff version, stale account snapshot, wrong period and a disabled current staff principal. There were zero application exceptions and zero provider fetch calls. Background schedules were off. The initial single-process browser startup timed out; the normal private browser configuration completed the recorded final run.

Implementation reuses the existing `reviewFinanceBatch` authority. It now re-evaluates an unmatched original against current registered account evidence instead of forcing an invented correction revision. Guided calls bind that review to a match fingerprint. Source-revision uniqueness and the existing immutable finance review primary key prevent duplicate source amounts or receipts. No new obligation table, approval capability, payment route, migration, role grant or external write was added.

## LB-UX-21 reconciliation with QA

The incoming independent register (`8292999`) correctly resolved the old AC09 sent-population gap and requested a recheck of service definitions/current report-contract deltas. This pass supplies that focused evidence rather than claiming new sent work:

- Actual persisted-session HTTP read of `/api/analytics/support` and its governed ticket list: identical total, single-statement contract, UTC observation basis, inclusion/exclusion/source/object/owner definitions and explicit resolution sample. In this bounded fixture the count is observed zero, while the absent resolution denominator yields `avgResolutionHours: null`, `sampleSize: 0`, `available: false`.
- The operations regression separately exercises nonempty service populations, excluded non-production tickets, exact breakdown sums, a valid resolution sample and Pipeline source/list equality.
- Actual persisted-session finance read and reconciled company period both yield exactly USD 102 cents after the correction, with one active source line. Native obligation currency remains unknown. Finance accounting periods are labels with **unrecorded period timezone**; the metric contract now says `timezone: not_recorded`, while observation timestamps remain UTC. No event-time month boundary is inferred from a period label.
- Existing comparative UTC equal-elapsed periods, shorter-month clamp, closed_at basis, unavailable prior denominator, AC09 exact source/card/work/export population, and four-role summary/export regression remain covered by their focused fixtures. This pass does not certify every legacy growth/outreach metric or production historical provenance.

QA can use the JSON `metric` and `guards` sections plus the versioned logs to adjudicate this precise LB-UX-21 delta and the AC17 Finance subjourney. Global acceptance/findings CSV statuses remain under coordinator/QA ownership.

## Focused checks and fixture limits

Passed:

- `node_modules/.bin/tsx scripts/test-crm-operations-local.ts --finance-journey` — final actual-session guarded browser/HTTP path, eight screenshots, no Vite; [log](finance-journey/a4515da/guarded-browser-check.log).
- `node_modules/.bin/tsx scripts/test-crm-operations-local.ts` — scoped database/HTTP regressions, including preserved QA55 four-role summary/export checks; [log](finance-journey/a4515da/operations-regression.log).
- Targeted TypeScript check of `shared/finance-journey.ts`, `shared/finance-review.ts`, `shared/operational-report-contract.ts`; in-memory bundles of the changed Finance UI/server entrypoints; `git diff --check`.

The fixture uses production Drizzle column/default definitions plus scoped operations migrations, not a full migration-chain reconstruction. Account registration and native allocation/paid observations are explicit synthetic setup checkpoints, not claims of executed boarding, payout approval or payment. The source components use minimal fixture CSS; full shell geometry/design is outside this check.

The unrelated Home attention panel remains unavailable in this bounded schema: a direct production-service diagnostic confirms SQLSTATE `42P01`, missing `intake_operations`; the Home request records a 500 and its normal unavailable state. No stubbed success replaced it. FinanceExceptions and the specified Finance path execute independently. Auth startup also records the fixture's sanitized admin-seed diagnostic; the separately inserted actual session accounts log in successfully. These limits remain in the logs/receipt and do not certify unrelated Home panels.

No production changes, provider sends, publishing, dependency changes or permanent CRM deletion occurred. Release matching `71414a20` remains separate. No additional migration or App/shared route registration is required for this Finance guide; the existing finance router registers its guarded read.
