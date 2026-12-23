# Local company/location archive and browser handoff

This follow-up supersedes the company/location master archive gap in `crm-records-completion-followup.md`. It uses a local retention overlay; companies/businesses retain their original fields, classifications, ownership and IDs. Relationships, documents, financial rows, MIDs, recorded messages and child lifecycle states are never cascaded.

## Integration

Register **0442_master_record_retention.sql** in the coordinator's journal and apply it before these readers. The earlier uncommitted 0441 filename was renamed because 0441 belongs to attribution occurrences. No shared schema, journal, App route, package file or shared router registration was edited.

The new overlay is `crm_master_record_retention`, with active/archived state, version, reason, actor and timestamp. Each confirmed command also retains its replay receipt and audit. No automatic expiry or purge exists. Archive and restore use the existing shared local-change dialog and actor-bound endpoints, including multiple explicitly selected masters.

Companies has active/archived/all scopes. Exact authorized company reads retain the archived entry, with its state visible; versioned company editing and new links require restore first. Reviewed location cards show the separate local master state. The Companies page also has a manager-only company/location archive with selection and restore through the same preview. New business relationship search omits archived local locations. The separate inventory/matching directory remains a retained discovery surface; none of the four files belonging to matching commit 71414a20 was changed.

## Dependency and authority semantics

Before preview and again at confirmation, lock and fingerprint the exact master, retention version, memberships, hierarchy, workspace links, identity reviews/commercial mappings, linked contacts/opportunities, tasks, tickets, documents, applications, MIDs, merchant financial history, sequence enrollments, outbound messages, workflow runs, boarding outbox and stage-effect intents. More than 1,000 rows in any dependency family refuses the review instead of silently truncating it. Existing dependency rows are locked; linked contact/deal parent rows are update locked while confirmation checks their FK-dependent graph.

The shared preview names each retained relationship or scheduled target, its ID, current state and whether it blocks archive. Open opportunities/tasks/tickets, pending identity review, unsettled applications/accounts, running/unknown enrollment/workflow states, queued/uncertain deliveries and pending/failed boarding/stage effects require their current authorities first. Archive changes only the local master visibility state. It does not cancel provider automation, suppress a contact, complete work, unassign staff or rewrite a financial state. Future activity on retained linked contacts remains independently governed. Restore never resumes outreach or grants access; current authorization is checked again. This is organizational retention, not account closure or a delivery kill switch.

Protected edits/reassignment are explicitly described in the shared dialog: company fields use the versioned company editor; contact roles/unlink use existing contact/company authority; business identity and hierarchy use reviewed relationship controls; work assignment uses protected linked-owner commands; opportunity owner/stage changes use their existing authorities; document archive restores to pending; campaign approval/activation and sequence pause/retire remain separately governed. Generic owner/identity rewrites are not introduced here.

## Executed checks

- `python3 scripts/check-crm-records-local.py --retention`: **48** private PostgreSQL checks. Includes manager archive/restore, unrelated/private rep denial, exact retained source rows and balances, named scheduled-message/task/enrollment/workflow/boarding blockers, stale graph refusal, versioned replay, archived directory/picker state, and restore after intervening master/financial edits.
- `tsx scripts/test-record-change-components.tsx`: **27** mounted checks, including mandatory archive reason, named blocked targets, retained original file disclosure and disabled blocked confirmation.
- `python3 scripts/check-crm-records-local.py --completion`: **105** existing connected records checks passed with the retention migration present.
- `tsx scripts/qa/run-records-browser-fixture.ts`: real persisted local login/session/CSRF, actual records/intake/task/statement routes, exact source and retained-file reads, unrelated rep denial, blocked send route, real archive/restore route cycle, and application HTML/source transforms passed. No browser visual walkthrough is claimed by this HTTP/source smoke.

Logs: `artifacts/records/master-retention.txt`, `master-components.txt`, `master-completion-regression.txt`, `browser-fixture-smoke.txt`, `master-syntax.txt`. A later attempt exhausted scratch space before fixture schema creation; its results were discarded. Six exact stopped synthetic clusters from this chat were compressed into `data.tar.gz` in their original /tmp directories, preserving fixtures/evidence, and only this chat's Vite compiled caches were cleared. The failed private cluster was stopped; the final 48-check run then passed. No other worker's resources were touched.

## QA browser reproduction: LB-UX-03 and LB-UX-18

From an isolated checkout containing this commit and installed project dependencies, run:

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-records
node_modules/.bin/tsx scripts/qa/run-records-browser-fixture.ts --serve
```

The launcher ignores ambient database/provider credentials and creates its own socket-only test PostgreSQL, Redis namespace and Vite cache. It runs migrations only there, explicitly applies 0442, and prints READY with the chosen loopback base and a private `/tmp/crm-records-browser-*/browser-fixture.json`. The manifest contains the generated **synthetic** login password, exact URLs and IDs. Login is `records-browser-admin@example.test`; agent login is `records-browser-agent@example.test`, with that same local fixture password. No credentials are committed. Use an existing QA Chrome tab on the Air. The instance stops on Ctrl-C/SIGTERM or after 45 minutes; the parent stops only its own resources. The no-argument command runs smoke and stops immediately. Peripheral unmounted APIs explicitly return unavailable (503), not invented empty results.

The fresh fixture is reproducible:

| Subject | IDs | Destination, relative to printed base |
| --- | --- | --- |
| Known inquiry | Task **1**, contact **1**, company **1**, deal **1**; request `3a000003-1111-4111-8111-111111111111` | `/dashboard/tasks-appointments?taskId=1` |
| New retained statement | Task **2**, document **1**; request `3a000018-1111-4111-8111-111111111111` | `/dashboard/intake?tab=forms&reviewKind=forms&reviewId=3a000018-1111-4111-8111-111111111111` |
| Prepared synthetic analysis | Task **3**, document **2**, existing analyst review **1**; request `3a000019-1111-4111-8111-111111111111` | `/dashboard/statement-review?documentId=2` |
| Missing source | Task **4**, same explicitly linked contact | Work task **1** → Source relationship review queue |
| Quiet local archive | Company **2** | `/dashboard/companies/2` |
| Fixture controls/state | Exact links, one-shot committed-response loss, saved review IDs/counts | `/__fixture` and authenticated `/__fixture/state` |

1. Log in, open Work task 1, and record its inquiry link plus contact/deal/company destinations. The source uses the complete request UUID and carries Back to Work filters. Open the source queue and task 4; no source is guessed. Log in as the unrelated synthetic `records-browser-other@example.test` account to confirm task 1 remains unavailable.
2. As admin, open `/__fixture` and arm **one committed-response loss**. Open the new statement's exact intake drawer, verify retained PDF/name/size and the Ready for analysis state, then choose Create analyst review. The real handler commits the review before dropping its response socket. Retry the same control before periodic refresh, or refresh when the existing review appears. `/__fixture/state` must show exactly one review for document 1 (ID 2 on a fresh untouched instance); open it through the existing-review link. No AI/provider analysis runs.
3. Open document 2's prepared analyst review. It contains explicitly synthetic durable analysis evidence, not an AI result. Advance received → in review → ai analyzed. Enter analyst notes and `1200.00` annual savings, Save Notes, then advance reviewed → complete. Return to the exact intake drawer for request `3a000019-...` or Work task 3. It must show the saved analyst and Proposal-ready from the matching retained document and server-derived savings evidence. No follow-up email is sent; sending/analysis execution endpoints are blocked in this fixture.
4. For the new master controls, open company 2 → Edit record → Local CRM master state → archived; supply a reason, inspect named impact and confirm. Active Companies omits it; Archived scope and Local company/location archive retain it. Restore active through the same preview. Company 1 deliberately has open work and should show named blockers instead of silently archiving.

This supplies the records/analyst portion of AC17 for QA. The fixture does not register underwriting mutation routes or claim underwriting browser completion; QA's underwriting fixture/owner must provide that continuation on the same combined source. LB-UX-03/18's passed-local HTTP evidence in ledger 8292999 remains distinct from the still-open AC17 full browser trace.

## Next assigned work

Ledger 8292999 still leaves frozen-filter metadata/reassignment and failed-only retry (39), and association unlink/handoff from the shared impact UI (41). Those are the next authorized implementation batch; they are not claimed solved by this archive work.
