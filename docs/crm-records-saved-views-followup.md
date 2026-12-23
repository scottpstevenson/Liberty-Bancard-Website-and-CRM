# Saved views and intake navigation — follow-up

Branch `codex/crm-records` cleanly fast-forwarded from `b3fb114` to requested integration `1e56e2781418d110e46a82908b8f5d7d33aa945c` before this work. No other checkout or branch was edited.

## Saved presentation

Contacts, Tasks, Pipeline and Tickets now consume the same principal-scoped presentation snapshot. Small call-site adapters sort the loaded data and project existing table cells; the design worker's row/action markup remains in place. Preferences published before a conditionally mounted table appears are retained. Account identity is part of the snapshot key, and late mutations from another actor cannot apply presentation to the current actor.

Column visibility/order works in the actual Contacts data table and both native/Shadcn table structures. Selection and action cells remain fixed. Identity columns stay present; Contacts also retains its action-bearing Assigned Rep column. Expanded record rows span the projected width. On narrow screens custom Contacts columns use a scrollable table so the selected order is honored and row controls remain available.

The editor offers supported human-readable column choices, earlier/later buttons and supported sort choices. Unsupported legacy fields are ignored with the existing review notice. Primary sort headers announce direction. Pipeline applies saved presentation type and sorts both the list and loaded cards within each stage. The legacy list-order buttons explain that the saved order must be edited/reset first.

**Sorting is intentionally local to currently loaded rows.** This is stated beside saved-view controls, including that other pages are excluded. Board scope is within each stage. Numeric, severity, date, null and stable-tie behavior are defined centrally. No global cross-page sorting is claimed or simulated.

Filters, columns, order, sorts and presentation type are saved in one replay-safe `POST /api/records/views` transaction. This replaces a two-request create-then-layout sequence. New views become active in the URL. Active-view edits apply immediately. Reset restores the default presentation; changing filters retains custom columns/order even when the URL no longer names an exact saved filter. Returning to an authorized saved-view URL restores its presentation. Existing principal ownership and explicit limited sharing checks remain intact.

## Intake drawer navigation

The intake route key allowlist and typed navigation preserve `reviewKind`, the full `reviewId`, `sourceKind`, the human reference and safe return context as appropriate. Explicitly choosing a different short reference closes the previous source drawer. A strict selector refuses repeated/conflicting kinds/IDs and invalid numeric/UUID namespaces. It never picks another task or source as fallback.

The actual single drawer host was mounted with duplicate list triggers in local component tests: initial deep link opened one drawer; tab navigation kept that same source; removing source context closed it; browser Back restored it and Forward closed it again. These were synthetic local responses, not live service requests.

## Focused checks

- `./node_modules/.bin/tsx scripts/test-saved-view-presentation.tsx` — **65 passed**, including actual mounted table projection/action behavior, editor save/publication, atomic creation request, reset, URL restoration, filter changes, principal isolation and mounted drawer navigation.
- `python3 scripts/check-crm-records-local.py --saved-views` — **12 passed** against a newly created socket-only disposable PostgreSQL instance. Atomic storage, replay, divergent retries, owner injection rejection, private access and stale versions were checked. The runner stopped its own database.
- Changed-file syntax transpilation — **15 TS/TSX files passed**, with no project traversal or emitted files.
- `git diff --check` passed.

Captured results: `artifacts/records/saved-view-presentation-checks.txt` and `artifacts/records/saved-view-store-checks.txt`.

No repository-wide TypeScript check, build, full suite, live provider, live data mutation, external message or publication was performed. No new migration, package change or shared router-registration change is needed. Coordinator should merge this incremental commit and reconcile the small Contacts/Pipeline call-site changes with the design branch. Full browser acceptance against the integrated app remains with QA.
