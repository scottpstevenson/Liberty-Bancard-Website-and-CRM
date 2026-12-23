# Bounded CRM QA follow-up — 23 December 2026

Branch: `codex/crm-records`; starting SHA `9ba8a6b591c137189ea83ec1cba41d5443068026`. The four directory/matching files from separate `71414a20` were not edited, merged or reverted.

## LB-UX-50: routine local-only upkeep caller

Added a physical `crm-local-upkeep` queue, serial 60-second configuration, queue-manager handler and separate `selective:crm-local-upkeep` capability. This capability selects no provider, ingestion, send or matching queue. Existing off/core behavior remains unchanged. Full mode may register the worker, but its per-source field policy is still closed by default. No environment or policy was enabled by this worker.

The bounded tick reads only already-applied local source outbox rows. It reuses `applyCommunicationUpkeep`, deterministic receipt/version command IDs and the existing audit/undo owner. Source state and field policy are rechecked under transaction locks. It does not rewrite opt-outs, suppressions, ownership or stages. Missing canonical identity and unaccepted outbound observations become explicit held field-conflict reviews. Older facts do not regress last-touch values or block the next batch. Undo receipts prevent automatic reapplication.

Executed disposable PostgreSQL cases passed for the routine caller, repeat/concurrent ticks, paused policy/account, missing identity, failed outbound observation, suppression retention, guarded undo and isolated profile selection. Redis/BullMQ startup and unattended deployed cadence were not run; registration was inspected at its actual queue-manager caller.

## DOC-08: submitted field coverage

Public source claims now freeze a bounded allowlist of safe submitted business/qualification fields. Existing general/equipment inquiry contracts retain their own freeze owner and additionally retain supplied phone. Replays do not overwrite frozen source context. Privacy requests are excluded from the generic source snapshot. No document content, credentials, payment details or tax identifiers are projected.

Alerts cover safe identity, role, phone, DBA/location, topic/industry/processor, stated volume/average-ticket estimates, equipment, urgency, referral source, contact preference, original message and the saved partner path questions. Saved source-specific referral/application fields are read directly. Alerts label recorded owner, Scott fallback, received UTC timestamp, recorded response/SLA target or its absence, and recorded file-link availability without claiming file usability. Typed exact drawer links are supplied for every producer kind. Inbound subjects name the known request type.

Scott remains the sole external staff-email recipient; the seven departments remain CRM queues. No alert was sent, retried against a live provider or backfilled historically.

Executed disposable cases passed for nine public source types, both partner-application paths, introductions, partner referrals, merchant referrals and merchant applications, including idempotent enqueue, safe field content and typed links. These are persisted producer/projection tests, not full browser form submissions or actual inbox receipts. GHL activity ingress and the 60-second arrival target remain unmeasured.

## LB-UX-22: overdue and priorities

Home's task reader now returns exact own-open/own-overdue totals and up to five rows from one authorized SQL snapshot. It sorts overdue first, then severity and deadline, emits UTC deadline strings, and excludes staff-test/other-owner work. The legacy array endpoint remains compatible. Home displays the own-overdue scope and matching owner/due drill-down explicitly.

Three bounded attention links use existing destination cohorts: service requests past their response SLA, website intake attention (management only), and unassigned ownership review. Urgent open intake is attention work even before its deadline. The ownership destination consumes its counted cohort URL. Attention replaces the extra department queue, leaving at most three attention queues plus own tasks and the calendar area. No arbitrary Gmail/email-age SLA is invented.

Twelve mounted local component checks passed for scope labels, exact drill-downs, private-role cache separation, failure states and ownership destination selection. The final database run passed task priority totals/order/UTC serialization and the agent service-SLA/private-intake assertions, then stopped at the late urgent-intake fixture insert with a UUID/text parameter inference error. The fixture cast was corrected; it was **not rerun**, following the coordinator's instruction to finalize without another round. Therefore the final urgent-intake destination-count parity assertion remains unverified in this pass.

## Checks and remaining limits

- `tsx scripts/test-home-priority-components.tsx`: **12 passed**, synthetic responses only.
- `python3 scripts/check-crm-records-local.py --qa-followup`: partial as described above; LB-UX-50 and DOC-08 sections passed, final fixture error retained in evidence.
- Changed-file syntax transpilation: **18 TS/TSX files passed**; no project traversal or emitted files.
- `git diff --check` passed.
- Evidence: `artifacts/records/qa-followup-database-checks.txt` and `artifacts/records/home-priority-component-checks.txt`.

No repository-wide typecheck, build, full suite, live source, live record mutation, deployment or publication was performed. Every disposable test cluster was stopped by its runner. No new migration or shared router registration is required. The combined walkthrough should verify real Home layout/access, final urgent-intake parity, every live form-to-inbox route and operational worker cadence/policy selection. Broader original LB-UX-22 design criteria and unrelated queues are not claimed complete by this bounded repair.
