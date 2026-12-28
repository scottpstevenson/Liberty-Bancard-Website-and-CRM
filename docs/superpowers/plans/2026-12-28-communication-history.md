# Communication History Implementation Plan

> For agentic workers, use subagent-driven development or executing plans with independent review.

**Goal** Recover the Gmail monitor and contact history and repair inbox identity presentation.

**Architecture** Separate read-only provider imports and owner-only display from the outbound automation ledger. Use saved progress and idempotent writes.
**Tech stack** TypeScript, PostgreSQL, Gmail API, HighLevel, React.

### 1. Monitor
- [x] Exercise server/services/communications/gmail-metadata-recovery.ts with expired history, interruption and new mail. Use the versioned lease and verify the connected mailbox. Never reset to today.
- [x] Run scripts/qa/test-communications-followup.ts in a private PostgreSQL/Redis fixture with provider transports denied. Require correct replay, account isolation and no external sends.

### 2. History
- [x] Test email metadata ownership, duplicate recipient and idempotence in scripts/qa/test-contact-mail-history.ts. Reject ambiguous or conflicting identities and skip drafts.
- [x] Bind the full scan, cursor and incremental changes to Scott. Merge on authorized contact timeline reads only. Compare imported IDs with existing provider aliases. Recheck after partial failure and replay.
- [x] Check missing and actual sent timestamps, Gmail-only access, message alias deduplication and delivery-log precedence on a disposable database.

### 3. Inbox
- [x] Repair matching messages by location and ID in server/services/communications, preserve existing labels and work flags and handle unavailable subject and sender distinctly in client/src.
- [x] Verify scripts/test-inbox-unknown-senders.ts and rendering tests. Confirm no body inference, no other-account access and no opt-out bypass.

### 4. Verification
- [x] Independently review the combined change. Preview counts and confirm safeguards before any live writes. Report actual backfill and continuous worker state separately. Keep these commits local.

## Verification and operation

The independent review covered matching, monitor recovery, account isolation, repeated delivery observations, queue selection and the read-only delivery snapshot. The reviewer ran the isolated HighLevel and Inbox checks. Database and connected provider checks ran separately under operator control.

On December 28, the mailbox backfill finished its initial scan and reached the incremental cursor. The native monitor also scanned Spam and Trash for suppression, completed catch-up and returned to active status. The HighLevel contact and address passes reached the ends of their cursors. An Inbox retry had no remaining rows. Private history reads returned every imported record to the authorized owner. Private contact history created no outbox entries. The separate reply monitor generated local website-evidence jobs. The evidence worker matched each job to its exact unlinked native observation and recorded its existing classification in the audit log. No original evidence or review was changed. The operator required Gmail last-contact upkeep to be off in each transaction. No jobs remained in that Gmail queue on readback. Native observations without a matching admission or receipt retain their original unapplied state. They do not establish a reply. The protected export queue matched its previous fingerprint and counter total.

Run `node_modules/.bin/tsx scripts/contact-history.ts` for a one-page preview per reader. Choose one reader with `--source=gmail`, `--source=ghl`, `--source=ghl-address`, `--source=inbox` `--source=gmail-evidence` or `--source=monitor`. Monitor preview only reads status. Explicit `--apply` enables database changes. Use `--pages=N` with apply for a bounded run. A nonempty remaining list or a failure requires another check. Re-read the saved checkpoint before resuming. Do not reset to today. The metadata recovery row can remain at `catchup` after completion. Verify the active native reader, current cursor, completed history flag, cleared error and matching account checkpoint.

The new production queue is selected by the deployment profile only after release. Local tests verified selection, provider isolation, failed reads, restarts, access controls and no external sends. The separate sales launch certification stopped at its first-email link assertion on both the candidate and unchanged base 88be0e2f. Its later assertions did not run.
