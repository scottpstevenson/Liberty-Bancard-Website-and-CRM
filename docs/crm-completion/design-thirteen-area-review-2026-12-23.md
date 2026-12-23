# Thirteen-area normal-work and accessibility review — December 23, 2026

Base independently verified and fast-forwarded: `6988f6398b951ec788c638d8dc47f04e80f427e7`. Implementation: `c1cfa3f`, `9f3bce7`, `dd7d16f` on `codex/crm-design`. Main findings/acceptance CSVs are unchanged. No shared dependency, schema, production data, provider or router registration changed.

The authorized review is complete for the thirteen employee area-entry surfaces, the five contextual guide articles, and the focused interactions below. This is a bounded UI review, not a new claim of production or every nested business-workflow certification. Department approval and timing new employees were neither awaited nor represented as performed.

## Confirmed issues and fixes

- **LB-UX-23 / LB-UX-54 — duplicate Resources navigation.** `ResourcesNav` now omits destinations already owned by the Liberty shell while preserving authorized extra links, including Content. It waits for the role rather than flashing a legacy fallback. The portal fallback and existing route guards remain.
- **LB-UX-23 — business state before diagnostics.** Merchant Portfolio failure previously displayed zero summary counts; four summary cards now say Unavailable with source/scope/read status. Finance read/import failures present the recovery action first and retain raw failure facts inside the management-only technical disclosure. Reports keep a visible population summary and put detailed provenance/definitions inside the existing disclosure so the business metrics appear earlier on phones.
- **LB-UX-35 — keyboard controls.** Knowledge article expansion is now a native, named button with expanded/control relationships. The Service ticket subject is a native button invoking the existing ticket detail handler; the row remains a pointer convenience. Ticket search, create/edit fields and reply content have explicit names. Directory sort/density options use readable labels with their existing serialized values.
- **LB-UX-32 — reviewed guide content.** All five guides are version 2 with December 23 content-review metadata and functional stewards. Company guidance distinguishes creator/steward from business ownership. Reply guidance explains uncertain delivery and avoids duplicate sends; call/internal-note guidance explicitly says saving does not send. Merchant guidance explains ambiguous company/location/account associations. Collapsed knowledge excerpts remove markup/link syntax and decode text entities without rendering HTML; full stored article content is unchanged.

## Visual and native keyboard evidence

Before the integration build could replace them, 41 supplied reference captures were preserved locally, including all thirteen `area-*`, thirteen 375px phone views, and the available 430/768/812px dark/tablet/landscape views. Their byte hashes are versioned in `reference-capture-hashes.json`; the provided reference provenance is `12c0ec2`. All were visually inspected, with the concrete findings above independently traced in current code.

The private registered-HTTP Chromium fixture completed **26 area-entry checks**: each area at 1440px desktop and 375px phone, one primary heading, no root horizontal overflow, a working skip target, twelve native Tab steps with reachable/uncovered focus, and no unnamed visible main controls under the bounded name check. These observations are in `area-entry-checks.json`. This is 312 native Tab steps, not an auditory screen-reader assertion.

| Area | Canonical entry / disposition | Normal-work review result |
| --- | --- | --- |
| Home | Keep `/dashboard` | Business priorities and current scope first; no new issue found. |
| Work | Keep Tasks/Appointments; Calendar compatibility redirect | Named, reachable queue/filter controls; loaded/full-population distinction retained. |
| Inbox | Keep Conversations as entry | Partial mailbox status stays explicit; no raw provider payload in the normal queue. |
| Records | Keep People/Companies and canonical record pages | Names, table/card hierarchy and search remain readable; existing canonical company editor retained. |
| Sales | Keep Pipeline | Business/contact identities distinct; tools and stages remain reachable on phones. |
| Marketing | Keep campaign areas | Manage/Audience/Delivery/Results are distinct views; no duplicate sending authority introduced. |
| Partners | Keep Referral Program | Partner/commission business fields retained; phone summaries and named controls reviewed. |
| Merchants | Keep Portfolio | Failed summary is Unavailable rather than zero; source/scope and retry retained. |
| Service | Keep Support Hub | Search named; ticket subject opens the same detail dialog by native Enter. |
| Finance | Keep Financial reporting | Recovery first, failure details permissioned, money/source facts unchanged. |
| Reports | Keep reporting groups | Population remains visible; expanded methodology moves behind disclosure. |
| Resources | Merge duplicate inner destinations into shell | Authorized extra Content destination retained; plain excerpt and keyboard article expansion proven. |
| Settings | Keep canonical Admin Hub | Bounded directory controls retained; sort/density labels made readable; explicit lifecycle/access controls retained. |

## Executed focused checks and exact limits

- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser --areas`: the area-entry phase completed all 26 checks. Initial combined attempts then stopped on an overly early interaction assertion; the area trace is preserved rather than described as a fully green combined run.
- `./node_modules/.bin/tsx scripts/run-crm-design-local.ts browser --areas --details-only`: **passed** with actual application routes, real private HTTP/session/CSRF/DB reads, actual KnowledgeBase native Enter expansion, same-ticket native detail opening, all five contextual guides, Portfolio read failure without zero, Finance error disclosure closed by default, and five compatibility paths. Browser exceptions and external calls: **zero**.
- Compatibility observations cover Calendar → Work, Cold Leads → Marketing, User Management → Settings, Contacts → Records, and Knowledge Base → Resources. `focused-interactions.json` records the actual destinations. Existing selected company/editor restoration proof remains separate; this change creates no new store or record command engine.
- `./node_modules/.bin/tsx scripts/test-crm-review-controls-browser.ts`: **passed** actual KnowledgeBase and five guide components with native Chromium Enter. This small test explicitly substitutes auth/query modules and uses lightweight styles; it is **not** authority/security or product visual evidence.
- `./node_modules/.bin/tsx scripts/test-crm-admin-directory-presentation.tsx`: **passed** Users, Agents and Tickets ready/error/empty presentation. Changed-file syntax and whitespace checks passed. The final ticket field-name additions were source/syntax checked; the native ticket-opening proof preceded those attribute-only additions.

A disposable PostgreSQL attempt failed with SQLSTATE 53100 / no space. A later broad retry also ended before completion while storage was critically low; no unsupported product diagnosis is made for that exit. The remaining checks were narrowed, and the final registered detail run passed. No full build/typecheck or full suite was run. Fixtures remove their own databases/browser profiles and compilation caches; evidence-write failure now still reaches cleanup. Old owned compilation caches were archived with verified member coverage before removal, and no other worker's files or browser sessions were touched.

## QA integration handoff

Merge the implementation commits above plus this evidence commit. The main CSV register remains the coordinator's to update. Preserve the existing bounded directory reads and the separate matching work. The findings here close the requested local visual, normal-work, guide-content and keyboard review scope for **23/32/35/54**; no staff timing, department sign-off or live provider outcome is invented.

Review artifacts are in `evidence/thirteen-area-review-2026-12-23/`. Full temporary captures and preserved references remain in this worktree's ignored `generated-artifacts/`. The review used the accessibility, naming, hierarchy and content-handling categories from the [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md).
