# CRM records worker handoff — 23 December 2026

Saved-view follow-up: see [current presentation and navigation evidence](crm-records-saved-views-followup.md). This follow-up merges integration `1e56e27` and closes the four destination layout consumers.

Implementation worktree: `/Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-records`.
Branch: `codex/crm-records`. Independently verified clean starting SHA: `7c2a16b261e57e81f50e4431a48b11eb933980be`.

Read the Build Plan Findings/Acceptance CSVs, prior Review 3 CSV and Interactive HTML reference. Current source already contained ready-operation task evidence, an exact-task reviewer exception, scoped company search, assigned-filter guidance, current-owner Pipeline choices and fenced task pickers. This patch extends those owners; it does not attribute all behavior to this worker.

## Integration required before running the UI

1. Coordinator applies migrations **0412–0419 in order** through the existing migration owner. No journal or shared ORM schema was edited. These migrations contain no classification/identity backfill and create no business/contact/deal rows. Do not infer classifications for old deals: `opportunity_type` intentionally remains null pending review.
2. In the shared server registration owner, import `registerRecordsWorkspaceRoutes` from `server/routes/records-workspace.ts` and call `registerRecordsWorkspaceRoutes(app)` once. This worker deliberately did not edit `server/routes.ts`, `server/index.ts`, shared router registration, App routes or package files.
3. Existing Records → Companies now mounts `CompanyDirectory` through `ContactsAndLeads.tsx`. If design adds `/dashboard/companies`, mount the same component there; detail links continue using the companies namespace. Do not substitute business IDs into these links.
4. Companies now require `expectedVersion` on PUT and management-type PATCH. The existing CompanyDetail caller is updated. Any integration outside the two in-repository callers must send the current `editVersion`. Missing/stale versions fail closed.
5. Existing intake drawers use one URL-owned host inside IntakeCenter. `reviewKind` plus the full `reviewId` restores the exact drawer independently of list paging; `ref` remains the human-facing request reference. Preserve these query keys in design's retained-route state rules. Task return URLs retain the prior Work query in `from`.
6. New ownership/accountability/company identity/handoff controls and saved-view controls require the new router. Rendering them before migration/registration intentionally shows unavailable states, never fabricated empty data.
7. Saved view layout is persisted, normalized and emitted via `crm:saved-view-layout` with `{entityType, layout}`. **Superseded by the follow-up:** Contacts, Tasks, Pipeline and Tickets now consume saved columns/order/sorts through scoped presentation adapters. Sorting is explicitly limited to loaded rows; global cross-page sorting is not claimed.
8. Opportunity typing supports a separate `partner_recruitment` pipeline/stage policy and early-stage reviewed conversion. Design/coordinator must expose the separate board/navigation/reporting entry. An advanced merchant deal cannot be silently converted by this command.

## Important behavior

- A company is a relationship workspace; a business remains the inventory identity. `crm_business_company_links` stores reviewed workspace relationships, not a replacement commercial classification authority. Existing `legacy_company_mapping_decisions` are included in the review snapshot; conflicting legal/DBA mappings are held. No name/domain/email merge occurs.
- Crosswalk proposals require a source reference and reason. An identity change invalidates the proposal. Accept/reject is versioned, concurrent business links serialize, and archive/restore affects only the specific relationship. Later company edits survive rollback. A company can have multiple explicit location business links.
- The schema includes parent/location edges, but parent-edge commands and cycle policy remain incomplete; no consumer writes those edges automatically.
- Staff-test tasks stay excluded from ordinary production lists. Management's exact recorded intake review can include linked test-class records while preserving archived-record exclusion and agent restrictions. Legacy/ready conflicts and contact/source mismatches never generate a guessed link.
- Intake accountability stores next action, one accountable reviewer, an escalation reviewer, an agreed response deadline, first response, waiting reason, pause and closure independently of task completion. Pausing retains the original deadline. There is no automatic target-policy adoption or escalation send.
- A review request grants no access. The manager can decline or mark resolved only after a separately authorized fenced assignment has happened. **A one-click approval that transfers linked contact/deal ownership is not implemented.** Existing protected ownership/assignment commands remain authoritative.
- Merchant onboarding now requires a reviewed merchant type, production company/contact, active exact owner, reviewed location and retained submitted-application or account evidence plus agent disposition. Existing Closed Won state remains visible. The durable dispatcher defers incomplete reviews **before** side-effect receipts and does not burn an attempt. A direct onboarding entry rechecks the gate. This is a deliberate rollout dependency: legacy wins remain held until reviewed.
- Partner recruitment progress does not enqueue merchant stage effects. Conversion retains person/company IDs and creates no replacement identity or provider work.
- Staff alert recipient remains **scott@libertybancard.com**. Seven CRM department queues remain views; none becomes an external recipient. New frozen payloads use an allowlist of submitted identity/qualification fields, escape user markup, distinguish estimates and omit protected keys. Marked tests are labeled. Existing frozen historical alerts are not rewritten or resent. Transport acceptance remains distinct from inbox arrival.

## Focused verification

Run from this worktree:

```sh
python3 scripts/check-crm-records-local.py
```

The runner creates and stops its own socket-only PostgreSQL cluster under `/tmp/lb-records-*`, creates only `test_crm_records`, removes provider configuration from the child environment, and installs a fatal fetch boundary in the checks. It never uses the shell's database target. It constructs a fresh ORM-export fixture, applies the dispatcher retry-column portion of 0163, and applies 0412–0419 twice. Migration-owned secondary indexes/functions and full historical migration replay are outside this fixture.

The focused checks exercise real SQL transactions for scope, version conflicts and concurrent edits, >500 company candidates, crosswalk replay/conflicts/snapshot drift/archive/restore, view ownership/sharing/revocation/duplication/archive/restore, exact staff-test review, ready/legacy provenance agreement/conflict/mismatch, independent response clocks, alert idempotency/content, merchant review invalidation, deferred dispatcher bookkeeping, separate partner effects, ownership cohort counts/rows and concurrent review decisions. Existing phase-6 link expectations were updated for the new source-specific destination.

A scoped TypeScript project includes changed production TS/TSX entrypoints and their dependencies. Full builds, screenshots, browser interaction, live providers, live record reads, full suites and historical migration replay are reserved for the coordinator. The PostgreSQL test run emitted a `pg` concurrent-query deprecation warning; the checks completed. Its origin has not been attributed or repaired by this patch.

## Per-ID evidence and remaining acceptance

| ID | Current code/evidence | Remaining acceptance or gap |
|---|---|---|
| LB-UX-01 | Exact management task review handles linked test classes; production queues/agent reads remain segregated. Existing classification authority and provenance are preserved. | No live reclassification or cross-system export/report reconciliation. Synthetic/unreviewed classification UI remains with the existing authority. |
| LB-UX-03 | `task-evidence.ts`, `task-evidence.ts` shared contract: legacy plus ready provenance; explicit conflict/mismatch; typed source-specific return; full source ID separate from task/request ID. Focused SQL/client checks. | Complete contact/company timeline traversal and all browser entry paths need coordinator acceptance. |
| LB-UX-04 | `records-ownership-review.ts`, OwnershipQueue and OwnershipReviewRequest: one-snapshot totals/rows for unassigned, claimable and awaiting-manager; named staff/reviewer pickers; replay-safe requests; one concurrent decision. | Protected linked-record ownership transfer/approval is not implemented here; review cannot bypass it. |
| LB-UX-05 | `crm_intake_accountability`, service and IntakeAccountability UI persist next action, owner, escalation owner and response clock independently of task due date. Stale updates rejected. | Business-day targets by request type need agreement; automated escalation and accepted-owner handoff policy are not implemented. |
| LB-UX-07 | CompanyDirectory reuses companies-table IDs; server search, scoped counts, open opportunities, latest deal update, next task and workspace steward. Crosswalk never creates inventory. | True accountable company owner/lifecycle/last-touch semantics must be agreed; creator is explicitly labeled steward rather than invented owner. |
| LB-UX-08 | 0413/0414 plus `records-company-workspace.ts`: staged reviewed links, evidence snapshot, replay/conflict checks, local rollback/restore and preserved edits. Existing canonical mapping conflict is held. | Batch migration dry-run totals/checksums, interrupted-run rehearsal, full parent hierarchy and review of real duplicate DBAs/MIDs remain. |
| LB-UX-09 | Existing company work/members projections plus company editor and reviewed identity panel are mounted. Each child query retains its authority. | Complete activity/marketing/documents/account tabs and shared association drawer/context restoration remain incomplete. |
| LB-UX-10 | `records-saved-views.ts`, SavedFilterBar, SavedViewSharing: principal-bound private views, named read-only grants, duplicate, rename, pin, URL identity, obsolete-layout normalization, archive/restore and versions. | Four destination consumers are connected in the follow-up. Sort scope is loaded rows only and disclosed; no organization-wide sharing grant is introduced. |
| LB-UX-11 | CompanyRecordEditor has labels, Save/Cancel, dirty warning, current-version comparison and explicit draft reapply. SQL race produces one winner and one 409. Existing task/contact commands retained. | All-object standardized editors and full association-history UI are not completed by this company-specific change. |
| LB-UX-17 | One URL-owned Intake drawer, safe submitted answers, receipt/alert distinctions, exact tasks, response plan and retained statement handoff. Request IDs and source IDs stay distinct. | Existing-company match candidates and classification-review routing need fuller drawer integration and browser QA. |
| LB-UX-18 | IntakeStatementReview exposes retained file/analyst/status; creates or opens the exact existing governed review. Server creation verifies retained bytes; unusable/ambiguous evidence offers no analysis action. | Real upload/retention/review replay, role-denied file checks and proposal-ready evidence need coordinator runtime acceptance. |
| LB-UX-19 | `records-merchant-handoff.ts`, Pipeline panel and dispatcher gate hold incomplete wins. Reviewed source replay is stable; owner changes invalidate it; review holds do not claim receipt/burn attempts. | Real Eleve #2611/#2619 history/location/MID review and full account-callback/portfolio replay are unperformed. |
| LB-UX-20 | Nullable explicit type, reviewed early conversion, separate recruitment stage order and no merchant effects; person/company IDs remain stable in SQL checks. | Separate recruitment board/navigation/reporting and referred-opportunity relationship UI remain to integrate. |
| LB-UX-33 | Company exact ID/name/DBA search remains bounded, actor-scoped and paged; >500 fixture checked. Global preview includes scoped latest opportunity/steward context. | Conversation/location unified results and keyboard/browser acceptance remain with integration. |
| DOC-01 | Source-specific booking link and ready-operation task evidence; no duplicate task creation on a read. | 693AFF94/7141 not read or changed; live round trip remains unverified. |
| DOC-02 | Reviewer-only exact task exception now also handles linked test contact/deal classification; ordinary rep is denied. | Existence/state of 5ABFF2E6/7147 remains unverified without authorized live read. |
| DOC-03 | Synthetic incomplete Closed Won fixture held; complete reviewed evidence clears; changed owner invalidates; no automatic boarding on review. | MIN CHEN legal entity/owner/agent disposition not repaired or verified live. |
| DOC-04 | Current Contacts source already explains rep-only personal queues. No name-based reclassification was added. | Liberty QA Geo origin and bound/unbound role browser scenarios remain unverified. |
| DOC-06 | Saved requester/business and allowlisted submitted answers enter new alert payloads; escaped markup/protected omissions/idempotency checked. | EABECB47 historical payload untouched; actual inbox arrival not measured. |
| DOC-07 | Same exact staff-test/source protections tested against fresh inquiry fixtures. | EABECB47/7161 not read or repaired live; production role round trip remains. |
| DOC-08 | Scott-only recipient; seven in-CRM departments; rich safe frozen content, explicit test label, existing delivery state machine retained. No send occurred. | Every-form actual inbox receipt, 60-second target, provider IDs/failover and unattended retries remain unverified. |
| DOC-09 | Independently inspected existing `/api/pipeline-owner-options`: distinct authorized sales-deal owner emails, not active-agent-only options; unassigned remains separate. | Scott's real two deals/board-list parity were not read or exercised in a browser. |
| DOC-10 | Existing protected name pickers retained; new durable ownership-review request and exact task link; direct claim is not broadened. | Actual linked-record handoff approval/transfer and new/old role access proof remain incomplete. |

This is a locally tested implementation handoff, not a claim that every acceptance row is complete. No production data, provider target, SMTP recipient authority, shared dependency, App route, live service, or publication state was changed by execution in this worker.
