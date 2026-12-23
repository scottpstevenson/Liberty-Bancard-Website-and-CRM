# Independent PR17 review checkpoint

Application inspected: `6e97d300`, merged into QA as `e0e61eee`. Fresh domain, history, visibility, native recovery and local-mailbox execution used `081a8693` plus task-owned QA extensions. Later contact-editor/date-filter changes are identified separately below. This is not release approval.

| Set | Passed | Partly | Unverified | Changed by decision | Total |
|---|---:|---:|---:|---:|---:|
| Findings |3|57|6|2|68|
| Acceptance |4|13|0|0|17|

Passed findings: LB-UX-04, LB-UX-49 and DOC-11. Passed local scenarios: AC01, AC04, AC14 and AC15. All85 rows have individual evidence and remaining scope in `pr17-independent-findings.json` and `pr17-independent-acceptance.json`. Specific earlier code and runtime confirmations are retained; an unrerun check is not a new failure.

Current code-confirmed gaps: Company directory lacks the requested lifecycle/communication-last-touch columns (LB-UX-07). New contact profile fields `title` and `leadSource` are omitted from field-history projection (LB-UX-11); actual HTTP/PG regression now reproduces the omission after a successful update. The earlier team-sharing, larger-bulk-job and Trash date-filter omissions have been corrected in integrated code. Team membership/revocation and201-row bulk behavior passed independently. New Trash date behavior now passes independent actual HTTP/PG exclusions, invalid/reversed date rejection, role denial, search and pagination.

Fresh connected evidence covers real-session sharing/delegation/revocation without owner or compensation changes; exact ownership cohorts/request/approval/decline and linked-private handoff refusal; concurrent Company7-to8 saves with one409 and one audit; finance replay/correction/original retention, exact currency cents and unknown-MID quarantine; month/DST/reopen/correction/delayed-owner movement reconciliation and immutable ledger; scoped saved report revocation; Restricted detail/timeline/reply/export fences; native Gmail/Sales/GHL recovery; exact future-revision held adoption and suppression; warm uncertain acceptance followed by a separate-process no-retry and one reconciliation; local Sales IMAP route with denied rep access. All transports were synthetic/local, with provider-deny controls and zero external attempts.

The communications regression originally depended on repeated ingestion overwriting human assignment and on unsupported event statuses that did not persist. The corrected fixture uses fenced ownership, current versions, supported failed/skipped events and asserts actual persistence before testing reply effects. Initial fixture/guard failures are retained outside the repository and are not labelled product regressions.

LB-UX-56 and DOC-08 remain Changed by decision: approved13 workspaces and Scott-only alerts. Historical named records, new-staff signoff, recovery period and permanent-delete protection-list approval remain separately stated. No production reads or writes, live emails, provider calls, deployment or publication occurred. Full109/build/semantic TypeScript remain coordinator-owned. Detailed disposable logs remain outside the repository; no screenshots, logs, machine paths or old ledger edits are included in this checkpoint.
