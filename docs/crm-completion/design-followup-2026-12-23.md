# Design follow-up — December 23, 2026

Worktree: `codex/crm-design`, fast-forwarded from clean `9333265` to combined base `ff71a95`. Implementation commits: `c9d4720`, `d021fc0`, `d87989c`, `3bb34fa`, `be592f0`, `fb668fb`. No root dependencies, schema, App/router registration, shared certification script or separate matching work (`71414a20`) changed.

## Executed focused checks

- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts services` — passed. Real registered HTTP/session fixture proves seven facet projections, exact admin/rep contact/opportunity counts, hidden sibling isolation, restricted counts without disclosure, unrelated-company 404, merchant/partner denial and no-store.
- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser` — passed in private Chromium with native pointer/keyboard input, actual application shell for the five company journeys, private PostgreSQL/Redis, and provider denial. No application exceptions or external calls. Five company PUTs were the only writes; the existing POST confirmation-status batch is independently confirmed as a read.
- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser --layout` — focused layout follow-up. Tests readable/nonoverlapping phone tabs, offscreen facet selection, exact 430×900 shared drawer bounds, twelve native Tab containment events and Escape focus return. See the JSON evidence for the final recorded outcome.
- Changed-file TS/TSX syntax checks and `git diff --check` passed. No full build, typecheck or suite was run.

- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser --cold-audience` — passed against actual `OutboundCenter → ColdLeads → GET /api/contacts/cold-leads`.
- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser --delivery` — passed against actual `OutboundCenter → OutreachCommand → GET /api/outreach/status`.

Both landing checks first obtain a real successful registered response, then delay headers, then deliver HTTP 200 plus the first JSON byte and stall the remainder. Each actual browser request records `net::ERR_ABORTED` and the UI enters unavailable; the partial-body case proves the native `res.json()` path was still pending. Retry recovers the registered response. ColdLeads retry restores exactly one fixture row. These are not watchdog-only checks. Cancellation of all server computation is not asserted. The fixture owns an ephemeral loopback Vite socket, avoiding another worker's default 24678 port.

QA handoff: ColdLeads' custom query function was independently confirmed to ignore the signal at the combined base and on the current integration ref. It now forwards query cancellation combined with a ten-second deadline into native fetch; that same signal governs the response-body read. Delivery already used the shared cancellable reader and now also has explicit pending/read/error metadata and permissioned technical details. Preserve both paths during final integration.

The requested final independent content/accessibility review across **Home, Work, Inbox, Records, Sales, Marketing, Partners, Merchants, Service, Finance, Reports, Resources and Settings** remains pending on the combined candidate. This worker's focused evidence is ready for that review; it is not a completed thirteen-area certification.

## Per-finding outcome

| Finding | Local implementation and evidence | Remaining limit |
| --- | --- | --- |
| LB-UX-06 | Business inventory, Enrichment, Audience, Delivery and Operations all pass injected 503, explicit source/scope/last successful read, Retry recovery, failed refresh with a labeled cached snapshot, and a delayed read. Final full-run navigation-to-timeout measurements: 10,630 / 10,499 / 10,584 / 10,513 / 10,795 ms respectively. Operations now waits for authentication instead of briefly reporting failure before its read starts. | The actual ColdLeads/Audience and Delivery landing fetch/body paths additionally pass the two-phase transport checks below. Actual provider freshness/availability is unmeasured; read observations are not provider execution timestamps. |
| LB-UX-09 | Eight company facets; seven nonempty related-record contexts opened in actual drawers. Scope/steward semantics explicit; relationships/unlinked-review drawer retained. The HTTP test proves independent authorization and hidden counts. Documents/accounts expose metadata, never a manufactured file URL or MID. | Historical relationship completeness and real document/MID populations remain unverified. |
| LB-UX-23 | Shared technical disclosure is collapsed for management and absent for a real agent fixture session. Business inventory repair controls now sit in an admin-only closed disclosure. Finance provenance sits behind Details; business failures stay plain, with data restrictions preserved. | This follow-up does not claim an exhaustive review of every legacy screen or operational usability validation. |
| LB-UX-32 | All five guides remain contextual and role-filtered, with draft version/update date and functional content steward. DOM and settled visual captures cover the guide list/company article. | Approved review is explicitly pending. Department approval and new employee walkthrough/completion timing were not performed. No approval date is invented. |
| LB-UX-35 / AC12 | Long business identity at 430px, required-field alert and aria-invalid, semantic save status, twenty native company-editor Tabs, phone/640×400 reflow, plus drawer focus containment/return. Staff dirty drawer discard rejection retained the draft. | Existing five-role evidence remains bounded; the complete departmental journey matrix in AC17 and combined-candidate review belong to the coordinator. Live-region semantics were checked; no auditory screen-reader assertion is made or added as a gate. |
| LB-UX-46 | Users/Agents share search, active/test/inactive views, Add, visible Edit/right-column Actions, labeled guarded drawers, profile/login distinctions and separate login lifecycle controls. Test and deactivated/inactive fixtures are explicitly selectable; default excludes them. Empty Agent state explains profile vs login and provides Add. Shared phone drawers now fill the viewport. | Operations is replacing directory reads with bounded server reads. Preserve this presentation and retest that integration. No real account lifecycle or invitation was executed. |
| LB-UX-54 / AC13 | Five actual entry contexts reach the same company ID and editor. Each declines discard (draft retained), accepts discard (version/audit unchanged), saves once (exactly +1 version/+1 audit), changes facet without losing origin, and restores the exact source URL. Pipeline view is now URL-owned. | These are five company entry paths, not certification of every object's editor or all historical legacy links. |

## Five canonical company entry paths

1. Companies directory with `companyQuery=Design`.
2. Global search from Work with `taskState=open&taskOwner=mine`.
3. Global search from the Sales list with the New Lead stage pin.
4. Contact's explicit company association from its Overview section.
5. Opportunity handoff's exact-company link from the Sales list.

The editor still uses the existing versioned `PUT /api/companies/:id` authority. No parallel record store or command engine was introduced. Facet navigation preserves the history origin object.

## Fixture boundaries and integration

The five negative read-state screens mount their actual production components. Business/Enrichment/Delivery/Operations use actual registered read handlers against the disposable database. Audience package metadata and audience GET are explicitly authenticated, read-only synthetic responses in the fixture; no real audience computation, enrollment, publishing or send is claimed. The fixture-only refresh button invalidates actual query caches to test failed refreshes. Unregistered unrelated shell APIs return explicit 501 rather than fabricated successes.

Operations should preserve `CrmDetailDrawer`, `UserOperationsActions`, right-column account lifecycle disclosure, `profileView`/`directoryView` presentation and accessible search/filter labels while adopting bounded reads. The private browser test currently uses the registered handlers at this revision; update its fixture route registration if those handlers move. No further Users/Agents page edits are planned in this worker.

The server facet endpoint is registered through the existing records-workspace registration. No extra router mount or migration is needed. It uses existing company/principal authority and existing tables. Rows are capped at 25, while counts cover the full authorized facet population. Restricted roles receive a restricted state with null counts.

The broad full-workspace run was followed by focused phone, actual ColdLeads and actual Delivery checks after their respective changes; no claim is made that the full thirteen-area candidate was replayed after every commit.

Versioned evidence is under `evidence/design-followup-2026-12-23/`. Full request traces, captures and isolated Vite caches remain in ignored `generated-artifacts/`; they contain synthetic fixture paths, not credentials. Earlier intermediate captures are archived locally rather than deleted.
