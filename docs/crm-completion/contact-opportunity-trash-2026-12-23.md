# Contact and opportunity Delete to Trash — 2026-12-23

Source: clean `codex/crm-design` fast-forwarded from `866bb53` to delegated base `627cf7c18dd2b109fdd5e073bb743d136cc204d8`. Implementation commits `2addc06` and `fd70c06`; final small propagation fixes and evidence accompany this note.

## Implemented

Contacts desktop action menu and mobile cards, ContactDetail, Pipeline board menus, list identity cells, mobile cards, opportunity detail and existing selected-ID bulk controls expose Delete to Trash separately from Archive. Retained items can be restored through frozen recovery previews. Delete remains restricted to existing admin/manager authority. Agent-owned opportunity Archive/Restore rights remain unchanged. No new grants, business-row deletion, cascade, permanent purge, remote write, provider connection or migration.

The shared review dialog names exact records and IDs, retained owners and link counts, eligibility reasons and the active/Archive/Trash transition. Confirmation remains `confirm-local-change`; record restore remains `restore-{kind}-{id}`; the restore heading remains **Restore in Liberty**. Pending/error previews remain visible and keyboard reachable. A page-root review survives closing action menus. A bounded, private/no-store management read provides distinct retained-state labels. Existing recovery transactions and idempotent receipts remain the only Trash command implementation. Migration 0436 already clears markers on restore; no duplicate lifecycle implementation was added.

Pipeline actions live in the identity cell because SavedDealsTable projects configured columns and discarded an appended action column. This concrete browser finding was fixed in `fd70c06`. Mobile Contacts now has explicit retained-state actions rather than relying on a desktop-only menu.

## Executed checks

`node node_modules/tsx/dist/cli.mjs scripts/run-crm-design-local.ts trash --http-only` **passed**, using a disposable PostgreSQL 16 database, disposable Redis namespace, real Passport sessions/CSRF, registered production routes/services, full existing migrations, background profile off and fatal provider deny boundary. Saved proof: `evidence/contact-opportunity-trash-2026-12-23/http-proof.json`.

Assertions exercised exact two-contact frozen preview without lifecycle mutation; new linked-task invalidation rejecting the whole stale bulk selection; valid bulk Trash and same-command replay; retained opportunity, document and company link rows; paused enrollment and no automatic resume; active vs Archive vs Trash labels; management detail read of retained contact; agent/merchant/partner denial; malformed state IDs; opportunity Trash and same-ID restoration; and blocked opportunity restore with a retained linked contact. Observed external calls: zero.

Changed-file TypeScript syntax transpilation and `git diff --check` passed. No full suite, full build or project typecheck was run.

The first isolated headless Chrome run completed ContactDetail desktop (1440px) native-keyboard Delete preview, five Tab steps contained inside the dialog, Cancel/no state change, confirmed Trash, Restore in Liberty, confirmed same-ID restore, and root overflow assertion. Two actual captures are retained next to the HTTP proof. This was partial browser evidence, not a passing complete browser run. Other panels missing from the isolated fixture display honest unavailable states in these captures.

## Remaining verification and scope limits

The first browser run then discovered the Pipeline saved-column issue. The rerun failed with explicit Vite/esbuild **no space left on device** while writing its task-owned cache. The host subsequently reported only 129–288 MiB free. Consequently the Pipeline fix, phone flows, Contacts list menus, Pipeline board/detail and selected-ID bulk UI still require the coordinator's combined real-browser walkthrough. The targeted fixture is included: `node node_modules/tsx/dist/cli.mjs scripts/run-crm-design-local.ts trash`. Its phone/desktop assertions must not be represented as passed. Task DB/Redis and owned browser/cache cleanup run on normal exit; no unrelated files/processes were cleaned to reclaim space.

## Remaining ordinary-screen affordance audit (source inspection only)

- CompanyDirectory/CompanyDetail and MasterRetentionArchive offer local master **Archive/Restore**, with no distinct Delete to Trash path.
- DocumentVault says retention is through **Edit record → Retention status**, preserves evidence, and restores to pending review. No distinct Delete to Trash action on that screen.
- Workflows uses **Retire**, keeps history and offers disabled restoration, rather than distinct Trash terminology.
- Tasks has selected-row **Delete** and a confirmation dialog calling `/api/tasks/bulk-delete`; no discoverable restore entry point was found on Tasks itself. Other owners must review its recovery surface and terminology under the expanded scope.
- Tickets list has no direct Delete to Trash affordance found in source. This is not a runtime or service authorization conclusion.

Those screens, LocalArchive and navigation were not changed in this assignment. Existing purge-denial routes were not changed. Central findings/acceptance CSVs, root packages/dependencies, shared certification startup and production/provider configuration were not touched. Separate matching work remains outside this branch's changes.
