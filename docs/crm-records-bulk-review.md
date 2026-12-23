# Frozen bulk changes and shared relationship handoff

This batch closes the concrete LB-UX-39/41 runtime gaps recorded in ledger 8292999. It supplements the reversible company/location retention batch in commit 1ae0d62; it does not replace other object lifecycle authorities or claim full production acceptance.

## Connected behavior

Contacts and Pipeline expose **Review bulk changes**. Existing selected contact/opportunity/task/ticket shared editors expose **Frozen bulk, ownership and unlink** for authorized managers. The original atomic field editor remains available. The advanced pane is inside the same shared impact dialog and explicitly reports independent row commits and failures.

Select exact IDs, or freeze a new explicit contact/opportunity search and exact current-owner filter. Opportunity filtering also requires a pipeline. Contact search uses the canonical production name/company/email/phone predicate; opportunity search covers name/stage/ID. These are the filters displayed in this pane, not an implied copy of unrelated table filters. The server resolves the full authorized population once, retains exact IDs for 30 minutes, refuses more than 200 matches, and never silently operates on a loaded-page subset. Tasks/tickets use explicit selection only.

The preview identifies names/IDs, current and proposed values, retained owner, dependency counts, named linked work/documents/enrollments, source systems, blocked reasons and mandatory review reason. Each row rechecks its graph, actor/account version, recipient and authority at commit. Stale rows fail individually; successful rows retain durable receipts and audit. Failed-only review excludes completed IDs and re-previews only the original unfinished IDs without rerunning a filter. It preserves each original row command across nested retries and concurrent attempts. A changed completed row is never overwritten by retry. Reload restores private results through an account-bound opaque run UUID; browser session storage retains no record body.

Ownership goes through the current contact Assign writer, sales opportunity owner authority, or fenced work-item command. The legacy contact Assign route now composes that same transactional contact writer. Recipient must remain active/eligible. Work handoff refuses native-linked items and requires proposed staff to own every linked contact/opportunity first; contact ownership does not cascade linked opportunity/work ownership. Raw PostgreSQL timestamp snapshots are normalized to UTC before matching existing Drizzle ownership CAS contracts, including an America/New_York test process.

Contact/company unlink resolves one exact recorded association per contact and names its company/role/primary state. Confirmation delegates to existing company membership authorization/audit and removes only that association. Both contact and company rows, other associations, financial history and provider references remain unchanged. No permanent target deletion, implicit external sync, scheduled sends, or provider operations are introduced. Archived-company relationships can be reviewed by exact company ID under existing access.

## Focused evidence

- `python3 scripts/check-crm-records-local.py --bulk-review`: **32** real private PostgreSQL checks. Exact frozen population/replay; late-match exclusion; stale and injected authority failures; nested failed-only retry; preserving newer successful-row edits; single audit under concurrent confirmations; private manager/rep/account fences; contact/deal/work ownership; exact association unlink retaining both target rows; zero provider calls.
- `tsx scripts/test-bulk-impact-components.tsx`: **25** mounted shared-dialog checks with synthetic HTTP. Explicit filter contract, actor binding, lost-response UUID retention, partial results and reasons, failed-only request shape, durable reopen, opaque storage, named staff handoff, exact company/role unlink, and account-switch clearing.
- `tsx scripts/test-record-change-components.tsx`: **27** existing atomic/retention mounted checks passed.
- Existing connected completion **105** and workspace **113** checks passed after transaction composition changes. Syntax results are recorded in accompanying `artifacts/records/bulk-*` logs. These checks do not constitute visual browser acceptance or a semantic repository-wide TypeScript build. The atomic mounted test was awaited through a module wrapper that exits after all top-level assertions/cleanup, avoiding its retained UI timer handles; the original test source was unchanged.
- `tsx scripts/qa/run-records-browser-fixture.ts`: real persisted local session/CSRF and actual HTTP routes passed, including frozen metadata confirmation/replay/result recovery, unauthorized-result denial, original retention/source reads, underwriting approval and condition reads; zero provider dispatch receipts/calls. Actual App/main source transforms passed. A previous attempt exhausted scratch space while generating disposable dependency source maps; fixture-only maps are now disabled and the rerun passed. Product Vite configuration is unchanged.

## QA handoff: LB-UX-03/18 and AC17

Run the existing launcher from this isolated worktree:

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-records
node_modules/.bin/tsx scripts/qa/run-records-browser-fixture.ts --serve
```

Use the printed loopback base and private manifest's generated synthetic credentials in an existing QA Air Chrome tab. All fixture resources are task-owned, workers are off, external traffic is denied, and the parent stops its resources after 45 minutes or Ctrl-C. No running fixture is promised by this handoff. Peripheral unmounted APIs return 503 visibly. Migration 0442 still requires coordinator journal registration; this launcher explicitly applies it only to its disposable DB.

The exact Work/Intake/document IDs and analyst steps are documented in `crm-records-master-retention.md`: inquiry task 1; new statement task 2/document 1; prepared synthetic analysis task 3/document 2/review 1; missing-source task 4. Request UUIDs are retained in the private manifest and fixture landing page `/__fixture`. Arm the landing page's one-shot committed-review-response loss before creating document 1's analyst review, then retry/recover exactly one saved review. Advance document 2's explicitly synthetic analysis checkpoint through the existing analyst statuses, save notes and annual savings 1200.00, complete, and return to its exact intake drawer to check server-derived Proposal-ready.

The same instance now registers actual underwriting routes and seeds **deal 1, decision 1, pending condition 1, retained document 2**. Open `/dashboard/underwriting`; identify Synthetic merchant opportunity / decision 1. Expand **Conditions and merchant chase** to inspect condition 1's retained statement context and record a local evidence disposition through the existing controls. Chase is blocked in this fixture. Open the current revision's manual Approve review, provide a synthetic human-review reason, confirm, and inspect the resulting Proposal Sent stage and retained decision history. A separate **deal 2 / decision 2** is already approved by the HTTP smoke and must not be mistaken for the pending browser checkpoint. `/__fixture/state` exposes exact IDs, conditions/stages and provider counts. Any follow-on intent remains held with workers off; provider effect receipts must remain zero. Neither the seeded analyst evidence nor decision is represented as real AI analysis.

QA/coordinator should execute and retain that visual trace on combined source before crediting browser-complete AC17. No cross-chat messages, publication, real account edits or production database operations were performed by this batch.

## Remaining boundaries

Full AC10/38/39/41 remains a combined acceptance decision: object-specific Trash/archive controls, permission distinctions and scheduled-target protections retain their current authorities. This batch adds frozen bulk metadata/handoff and shared exact contact/company association unlink; it does not introduce arbitrary graph unlink, company/location Trash, purge, bulk ownership for non-sales pipelines, task/ticket all-matching filters, or cancellation of queued provider work. Master archive stays organizational visibility and never promises to suppress future contact activity. Production volume/account churn and the live dependency graph remain unverified. Matching work 71414a20 is untouched. No shared schema/journal/App route/router-registration/package changes are required for this batch beyond the separately documented 0442 registration.
