Historical baseline only. Expanded current scope and final outcomes are in the parent QA README and CSV.

# Expanded reversible Trash scope

The prior independent 85-row adjudication is preserved at QA commit `c9d0ca1`; application baseline for this new review is `627cf7c`. Prior LB-UX-38 Archive/Restore-only exception does **not** satisfy the newly expanded request for reversible local Delete to Trash. No permanent purge, cascade, provider deletion, live action, or production data change is authorized. This directory keeps the new acceptance separate until actual integrated implementations are tested.

## Baseline code inspection

- `server/routes/operations-recovery.ts` accepts only Contact and Deal for Archive/Trash/Restore. `operations-recovery.ts` freezes exact selections, revalidates graph and principal, records separate recovery states and replay receipts, pauses local enrollment and never resumes it on restore. Existing protections should be retained.
- `client/src/pages/dashboard/LocalArchive.tsx` and `server/routes/local-archive.ts` list only Contact and Deal. The new request requires discoverable recovery of other eligible objects, not just hidden deleted rows.
- `server/services/records-master-retention.ts` provides only Company/Location Archive/Restore. These need genuinely distinct Trash state, impact review, retained relationships/history, restore and current-right checks under the expanded scope.
- `server/routes/crm-operations.ts` registered Task DELETE/bulk-delete use `soft_delete`. `work-item-command.ts` rejects native-linked Tasks for that operation. Its legacy internal `task-deletion-command.ts` has a remote propagation authority, but the inspected registered Task DELETE does **not** invoke it. New local Trash must never route through the remote-delete authority.
- Task `deleted_at` alone is insufficient for the new acceptance: a recoverable Trash listing, guarded restore, stale/retry protection and a distinct Archive policy must be reviewed. Recovery's current accepted-kind enum excludes Task and Ticket.
- Other delete controls (Campaigns/Workflows/comments/documents and setup resources) require explicit eligibility/protection decisions from their owners. “Everything” must not silently grant provider deletion, cascades or erasure of financial/source/attribution/audit history. This is an inventory question until actual current owner contracts are inspected, not a claim that every named object lacks lifecycle support.
- Additional confirmed high-priority surface: `server/routes/campaigns.ts` `DELETE /api/campaign-steps/:id` physically deletes an owned editable draft step using `tx.delete(campaignSteps)`, after pinned-content checks. Reversible-only deletion requires retention/recovery here if this object is eligible. The sequence-step DELETE explicitly refuses deletion pending a retained-history contract. Workflow DELETE instead retires with history retained and a versioned restore route (`server/routes/workflows.ts`); these are different behaviors, not a blanket claim of physical deletion.

## Targeted executable baseline

Run `node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --trash-baseline` in the QA worktree. It creates a private full-chain database/Redis and registers the actual CRM/recovery handlers behind actual persisted sessions and CSRF, with provider transports denied. It checks role and CSRF denial, distinct Contact Archive/Trash listing, retained linked rows, identity-preserving restore and replay, native-linked Task rejection with zero native dispatch, unsupported-kind observations, and zero external attempts. A PASS for an unsupported-kind observation documents a baseline gap; it is **not** new-scope product acceptance.

Expanded LB38/39/41 acceptance remains pending integrated worker deltas and independent runtime adjudication. Prior verdict files have not been rewritten.

Baseline execution at `627cf7c`: **TR01–TR06 PASS**, migration/child process exit 0, zero provider or native-delete attempts. See `baseline/runtime-results.json` and the actual child log. Two harness attempts are retained separately: the first incorrectly included nonexistent Task `record_class`; the second omitted the real client's required Operations actor/version headers. Both were corrected in the fixture and a fresh private full-chain run passed. They are not product failure reports. This run proves baseline protections and specific unsupported contracts only; expanded-scope acceptance remains pending.
