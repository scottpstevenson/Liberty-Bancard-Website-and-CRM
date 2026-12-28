# Communication History Implementation Plan

> For agentic workers, use subagent-driven development or executing plans with independent review.
 
**Goal** Recover the Gmail monitor and contact history and repair inbox identity presentation.
 
**Architecture** Separate read-only provider imports and owner-only display from the outbound automation ledger. Use saved progress and idempotent writes.  
**Tech stack** TypeScript, PostgreSQL, Gmail API, HighLevel, React.

### 1. Monitor
- [ ] Exercise server/services/communications/gmail-metadata-recovery.ts with expired history, interruption and new mail. Use the versioned lease and verify the connected mailbox. Never reset to today.
- [ ] Run scripts/qa/test-communications-followup.ts in a private PostgreSQL/Redis fixture with provider transports denied. Require correct replay, account isolation and no external sends.

### 2. History
- [ ] Test email metadata ownership, duplicate recipient and idempotence in scripts/qa/test-contact-mail-history.ts. Reject ambiguous or conflicting identities and skip drafts.
- [ ] Bind the full scan, cursor and incremental changes to Scott. Merge on authorized contact timeline reads only. Compare imported IDs with existing provider aliases. Recheck after partial failure and replay.
- [ ] Check missing and actual sent timestamps, Gmail-only access and thread deduplication on a disposable database.

### 3. Inbox
- [ ] Repair matching messages by location and ID in server/services/communications, preserve existing labels and work flags and handle unavailable subject and sender distinctly in client/src.
- [ ] Verify scripts/test-inbox-unknown-senders.ts and rendering tests. Confirm no body inference, no other-account access and no opt-out bypass.

### 4. Verification
- [ ] Independently review the combined change. Preview counts and confirm safeguards before any live writes. Report actual backfill and continuous worker state separately. Keep these commits local.
