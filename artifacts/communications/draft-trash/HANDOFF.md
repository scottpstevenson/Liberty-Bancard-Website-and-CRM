# Reversible local draft Trash — coordinator handoff

Final runtime: **2e56b00**, building on **969c3ec** and **f75c53e**, branch `codex/crm-communications`, fast-forwarded from inspected combined `627cf7c`. Evidence commit is separate. No central CSV, shared schema, journal, App routes, package/dependency files, generic record-change-fields or records-local-change file was edited.

## Integrate

1. Register/apply **0445_local_draft_trash.sql** before these runtime changes. It adds the retained draft/removed-step tables and write/claim guards. The focused runner applies it manually in its own fresh fixture; this worker did not register it in the shared journal.
2. Mount `DraftTrashPanel` from `client/src/components/crm/DraftTrashPanel.tsx`. `<DraftTrashPanel/>` defaults to **In Trash**, appropriate for Settings / Trash. Draft editors can mount `<DraftTrashPanel initialState="available"/>`. No props are required. The normal app QueryClient provider is used.
3. Dedicated `/api/communications/draft-trash` GET and `/preview`, `/confirm` POST routes are registered by the existing communications route module. No new central router mount is needed if that module is already registered.
4. Generic record-trash/edit controls for campaign/sequence/step must delegate to these owners, rather than independently setting status or clearing retention/hold metadata. Existing generic archive/restore cannot override the DB guards. No edits in the two prohibited generic files were needed; this is the integration interlock to preserve.

## Implemented

Eligible unpinned local draft campaigns and paused/manual sequences can move to Trash and restore through an exact impact fingerprint and durable idempotent command. Current principal identity/version, ownership, row state and relevant dependency rows bind confirmation. Managers retain creator scope; administrators retain existing broader rights; agents cannot use this management surface. Reasons and outcomes are audited. Changed dependencies reject the entire command. Committed response-loss retries recover the same command.

Original campaign/sequence rows and relationships remain. Trash hides them from the normal storage lists and Content workspace catalog. Campaigns lose approval and increment content revision; frozen previews expire; unsent messages become cancelled; pending queue items become excluded and queue runs become cancelled. Unclaimed intake enrollment intents are cancelled. Future enrollment timestamps are removed and a retained hold prevents reactivation or stripping the hold, including after restore. Old queue runs/items and cancelled messages cannot be requeued. Stable send claims check both sequence ID and enrollment identity, including claims that omit sequence ID. Restore yields unapproved draft / paused, and resumes no work.

Parent/child DB guards serialize against normal writes/claims and prevent mutation/reactivation while trashed, step-delete bypasses, new work against trashed parents, and hard deletion of retained parent history. No global flags or provider controls change. Live/claimed/due, started, sent, native/provider-linked, immutable package and reviewed website journeys are conservatively refused. Sequences with retained scheduled call/task actions require their existing work controls. A refusal leaves everything unchanged; no remote/native delete or cascade occurs.

### Step-specific scope

The existing `DELETE /api/campaign-steps/:id` now moves an eligible editable step out of the executable list **only after its full original database row is retained in Trash in the same transaction**. The original ID, order, content and timestamps are recoverable. It is a row relocation to retained undo, not permanent purge. Step removal is refused for pinned, sent, queued, historical or otherwise referenced steps; the FK path that previously could null queue links is checked before removal. The DB rejects a raw step DELETE without the exact retained snapshot. Parent Trash also blocks step modifications.

Select **Removed campaign steps** in the panel to restore. Undo rechecks current ownership, editable parent and original position availability, restores the exact ID/content, invalidates campaign approval and resumes no work. Position collisions fail safely rather than overwriting another step. Immutable sent history is never rewritten.

## Focused executed checks

`node node_modules/tsx/dist/cli.mjs scripts/qa/run-communications-followup.ts --draft-trash` exited **0** at `2e56b00` on a fresh private PostgreSQL Unix-socket database and isolated Redis namespace, with a clean test environment and fatal provider-deny boundary. Eight backend scenario groups and six connected mounted-UI groups passed. The fixture records expected DB guard denials, a seed diagnostic, pg deprecation and React act warnings verbatim; they are not labelled production failures or suppressed.

Backend checks include current creator scope/agent refusal; stale dependency rejection; lost successful response and same-command replay; original rows/step/history retained; approval invalidation; primary and Content workspace visibility; direct SQL activation, cascade/step delete and dispatch refusal; expired frozen preview; cancelled queue/excluded items and refusal to resume after restore; cancelled intake intents; paused future enrollment with unremovable hold; claimed send with omitted sequence ID refused; live/native/history refusal; editable-step DELETE and exact undo/replay. Due enrollment work is explicitly refused.

Mounted UI uses the **actual DraftTrashPanel, DOM events, registered HTTP handlers, real fixture sessions and CSRF, and database**, with no mocked preview or mutation responses. It verifies default Trash; exact impact; disabled confirmation before acknowledgement; response-loss error and same command retry; campaign restore and null approval; sequence Trash/restore staying paused; and step discovery/undo with original content. See `mounted-ui.json` for request/status trace and visible text captures. All recorded server/provider network counters are zero.

Scoped TS/TSX syntax transforms and Git whitespace checks pass. No repository tsc, Vite production build, full suite, push, publication, live service, production data or live email was used. The temporary source browser harness used private caches only. Disposable resources were stopped and owned stale source cache cleaned.

## Exact remaining limits

The real Air browser walkthrough is **not certified**. Initial isolated module startup needed correction, then browser tab transport closed and native Chrome access timed out. The corrected optional harness and connection attempts are retained separately from the passing connected DOM/HTTP proof. Coordinator must verify the integrated Settings / Trash and editor mounts, visual/responsive behavior and actual browser navigation after merging. No screenshot is represented as proof of a completed Trash browser flow.

`component-harness-startup` retains an unsuccessful pre-browser harness attempt. One DOM run completed its assertions but waited on browser-style Node GC timers and was terminated by its launcher; the harness now explicitly exits only after all assertions and awaited cleanup succeed. The final focused run exited zero. `runtime.json`, `mounted-ui.json`, current test log and `syntax.log` are the final evidence.

This scope does not add bulk Trash, purge, live/native deletes, automatic cascade, support for deleting immutable SFP package revisions, or automatic resumption of cancelled work. Broader contact/task Trash belongs to the other owners. Preserve separate matching `71414a20` at integration/release.
