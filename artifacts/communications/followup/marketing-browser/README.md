# AC17 Marketing browser acceptance

Base: `415b18c`. UI/fixture change: `4bd6e0b`. Actual Air Chrome browser controls were exercised on December 23, 2026, around 14:22–14:25 EST. This bounded Marketing evidence does not alter independent verdicts or any verdict CSV.

The browser followed Marketing Home → Campaigns → Open content workspace → Automotive package → Content → Save as future revision → Results → Refresh this revision’s audience → content-only approval → adopt exact audience held → prepare → preview exact release → release exact recipients. These are the real application controls, sessions, CSRF and backend owners, not API substitutes for browser approval.

Two independently classified, native-source synthetic contacts were created in a private Unix-socket database. One was marked DNC through the fixture input control before the native audience preview. The preview displayed one eligible and one excluded; the frozen/adopted population contained only the eligible contact. Preparation displayed ready-held/outbound-not-authorized. Exact release selected one recipient. The revision’s dated Results still showed zero attempts before the manual worker tick.

A fixture-only tick called the real canonical sequence worker and SMTP owner, replacing only the final nodemailer transport with the guarded durable local provider. One message was accepted. A second tick processed zero and the fake provider retained exactly one attempt. The excluded recipient had no enrollment or attempt. Reopening the product Results controls displayed campaign #2 / sequence #2, one accepted attempt and zero delivered. Selecting delivered produced an empty population; selecting accepted restored the one correct recipient. Captured runtime state retains the exact adopted package identity.

The UI fix adds an on-demand revision-specific receipt report (avoiding eager queries for every revision), and confirms successful exact release. It removes the contradictory blanket “Independent release required” disabled button from the Results footer. No release, provider, suppression or approval gate was bypassed.

## Evidence

- `mixed-preview.txt/.jpg`: actual one eligible/one excluded browser state.
- `prepared-held.txt/.jpg`: preparation hold remains explicit.
- `release-recorded.txt/.jpg`: exact release success through real control.
- `before-worker-results.txt` and `before-worker-state.json`: release alone sends nothing.
- `first-worker-state.json`, `replayed-worker-state.json`, `final-state.json`: one eligible recipient accepted once, blocked recipient absent, exact package pin, no duplicate.
- `accepted-results.txt/.jpg`, `accepted-filter.txt/.jpg`, `delivered-filter.txt/.jpg`: actual dated revision-scoped browser results and filters.
- `evidence.json`: hashes and assertions comparing browser captures to durable runtime state.
- `syntax.log`: five targeted TS/TSX syntax transforms passed. `git diff --check` passed.
- `serve-marketing-browser-fixture.ts.log`: final fixture exited zero. `setup-only` and `enospc-before-browser` retain unsuccessful pre-browser setup attempts; they are not acceptance evidence.

## Boundary and limits

The runner owns fresh disposable PostgreSQL/Redis state, clean environment, background workers off, and the fatal provider-deny boundary. Only manual ticks run the actual worker. Native reply freshness uses a read-only fake IMAP adapter. SMTP strings are inert fixture-only values; no live credentials are inherited and there is no live transport fallback. Server-side network counters remain zero. Browser static font requests are not covered by those server counters; no live business/provider mutation was authorized or performed.

Temporary server, source cache, database and Redis namespace were closed after capture. No shared flags, tokens, dependencies, routes, schema/journal, production data, publishing or external email changed. The fixture source serves development modules with a private cache; no repository Vite build, tsc or full suite ran.

Peripheral Home APIs are intentionally unregistered and visibly unavailable; this proves only the prescribed Marketing path. Responsive/mobile/accessibility matrices, actual live providers and historical populations remain unverified. Earlier focused cold cases cover response loss/replies; this browser run proves first acceptance and exact Results only. The export control was clicked, but a downloaded file was not available to capture, so exported content is not certified by this journey. Audience adoption state remains the retained adoption record; current sends are shown through dated receipts, not inferred from that state label.

For another bounded run: `node node_modules/tsx/dist/cli.mjs scripts/qa/run-communications-followup.ts --marketing-browser`. Its private manifest location is written to `fixture-location.txt`; credentials are synthetic and kept only in the temporary mode-0600 manifest. Use the actual browser controls, then terminate the exact owned child with SIGTERM to retain final state and clean up. Never point this fixture at a shared/live database.
