# Local Work Trash and Restore — 2026-12-23

Runtime `fe8726e26a351b82a4cd1bb985f0547db942c9cd` includes implementation `e1e778d`, fast-forwarded from inspected combined `627cf7c` on `codex/crm-operations`. This implements the newly authorized Delete to Trash scope, separately from the earlier archive-only baseline. No central CSV changes.

## Integration

1. Coordinator registers **0444_work_local_trash.sql** in the migration journal. It must run before the new code: default ticket/RFI readers use `crm_work_is_active`. No shared schema or journal edited here. Migration adds retained state/receipts plus guards; it never deletes a work record or calls a provider.
2. Import `WorkTrashPanel` from `@/components/crm/WorkTrashPanel` and mount `<WorkTrashPanel />` in coordinator-owned LocalArchive. It takes no props and authorizes its own query. LocalArchive/App routes were left untouched.
3. The existing `registerCrmOperationsExtension` mounts `/api/work-trash`, `/preview` and `/confirm`; no shared router change is needed. Actual Tasks, selected Task, Tickets list/detail/bulk and RFIs list/selected-detail have local Trash actions.

## Behavior

Tasks use their actual `deletedAt` column. Ticket/RFI state lives in `crm_work_trash`; status, owner, SLA/due date, response, comments, source IDs and relationships remain retained. Restore does not reopen a closed case or a responded RFI. Remote/GHL IDs remain unchanged. No delivery, remote deletion, provider dispatch, permanent purge or cascade exists in this flow.

The strict preview captures kind, operation, reason, selected IDs/fences and actor/account version. Confirmation fingerprints the locked current records and linked effects, records an immutable command receipt and increments authority fences. A lost response retains the original UUID and can be explicitly reconciled. Existing task DELETE and bulk-delete endpoints now call this local-only service, including GHL-linked tasks. They retain their existing versioned contract and transaction guards. Bulk Trash is management-only; reps may act on their individually authorized work. New bulk UI uses captured selection fences; RFIs had no bulk selection surface, so have individual actions.

An active linked task blocks moving its case to Trash. Review/trash the task separately; nothing cascades. Restoring the case first then its task preserves that relationship. Pending/uncertain native task deletions block competing local actions. Current contact/deal ownership and production scope are checked on every preview, confirmation, replay and Trash read. Lost-response replay never bypasses current access.

Default lists, exact reads, service queues, company facets, search, Home, notifications, review queues, exports and relevant current metrics exclude trashed ticket/RFI work. Existing task readers already exclude `deletedAt`. Retained audit/history and identity/deduplication queries intentionally retain these rows. Database triggers reject stale direct work updates/purge and child comments, next actions, portal replies, RFI review updates and task-to-trashed-case links. Existing issue uniqueness stays in force; conflicting restoration rolls back with 409.

## Focused checks

Command: `node_modules/.bin/tsx scripts/run-crm-operations-journey.ts --work-trash` — **passed**, final recorded runtime SHA above. It creates and tears down only its own PostgreSQL/Redis infrastructure, scrubs ambient targets/credentials, migrates the private DB and applies the owned 0444 SQL explicitly. Actual registered handlers, persisted Passport sessions, CSRF and the existing object guard run behind a provider-deny boundary.

Guarded HTTP/DB assertions passed: linked-task case blocker, stale mixed selection rollback, legacy bulk-delete on a GHL-linked task, retained command replay, default queue/list and exact-read exclusion, trashed ticket/RFI edit denial, raw update/purge/child-write rejection, private-other-owner hiding, changed-owner hiding, owned rep Trash/Restore, merchant/partner denial, missing CSRF denial, preserved GHL task ID/owner/deadline/status, unchanged closed-case status/comments and retained RFI response. Zero provider fetch calls and zero browser application exceptions.

Six actual source-browser checkpoints: [Task preview](work-trash/fe8726e/task-local-trash-preview.jpg), [lost-response replay and task removal](work-trash/fe8726e/task-retained-command-replay.jpg), [authorized Trash](work-trash/fe8726e/authorized-local-trash.jpg), [case restore without reopen](work-trash/fe8726e/case-restored-without-reopening.jpg), [native case detail with retained comment](work-trash/fe8726e/restored-case-native-detail.jpg), [RFI deletion distinct from Close](work-trash/fe8726e/rfi-delete-separate-from-close.jpg). [JSON evidence](work-trash/fe8726e/evidence.json), [runtime log](work-trash/fe8726e/runtime.log), [migration log](work-trash/fe8726e/migration.log).

Targeted browser/server bundles and `git diff --check` passed. No full build, Vite, whole-repo TypeScript check or full suite ran.

## Limits and retained boundaries

This is an isolated source-component host with minimal fixture CSS, not integrated-shell visual signoff. Coordinator owns the LocalArchive placement and final styled capture. Capabilities, saved-view, linked-record and assignment-choice calls outside this bounded host return 501 and are visible in evidence; source-browser assertions certify the actual Trash controls, not those unrelated panels. The fixture auth bootstrap emits its existing admin-seed diagnostic; actual persisted sessions and protected assertions complete. SQLSTATE 55000 diagnostics in the log are the expected direct-writer/purge guard assertions.

Trash lists only records moved through this local retention service. Historical task `deletedAt` records without local Trash provenance are not silently adopted or restored: an earlier native deletion may have removed a remote record. Work whose parent is archived/unavailable or reassigned is not restored through a bypass; restore the authorized linked context first. Cross-owner integration must preserve these linked-record guards when adding contact/deal Trash. No production state or live provider behavior is claimed.
