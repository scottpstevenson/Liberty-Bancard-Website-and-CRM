---
name: Staff-test separation, review fallback owner, Google Voice capture
description: Durable decisions for hiding staff-test applications/tasks/contacts, the Scott fallback review owner, Google Voice capture, and GHL call follow-up capture
---
- Staff tests are separated by a marker table (`staff_test_records`) plus `tasks.source='staff_test'`, never by reclassifying contacts or by mailbox domain. Only explicit label phrases match ("DO NOT APPROVE/BOARD", "Liberty ... QA"); `@libertybancard.com` is a real mailbox, not a test domain.
  **Why:** hiding must be reversible and must never hide a real business; history has to stay reachable through the tests view.
  **How to apply:** production lists/counts/task reads exclude markers by default; add `tests=include|only` for history.
- The Scott fallback owner (2 business days) applies to the partner application class only. Privacy requests keep `not_configured` on purpose. A deactivated Scott is never assigned work.
  **Why:** the user asked for a fallback owner on applications, not on every request class.
- Google Voice has no webhook or API; the only supported signal is the notification email from voice-noreply@google.com read through the connected Gmail mailbox. Missed calls and voicemail only; answered calls are not reported. Status is "working" only after a real notification was recorded and the mailbox was read in the last 15 minutes. The GHL number 786-375-9726 is a separate line.
  **Why:** the user said not to pretend the GHL number captures Voice calls and not to label it working without provider access.
- Booking confirmation/reminder EMAILS come from native GHL calendar notifications; the CRM reports them as "managed in GHL, not verified here". Never add a second booking email sender.
- Repeat-application refusals: `PARTNER_EXISTS` is returned before `OPEN_APPLICATION` (a pending applicant already owns a partner row). The applicant answer stays uniform; staff get one notice per occurrence with no email address.
- `partner_applications_decision_chk` requires decided_by and decided_at for any non-pending status (fixtures must set both).
- Background certs: `nohup cmd &` inside a ShellExec call is killed when the call returns; use run_in_background.
- Staff-test contacts: a staff member's own contact stays `record_class='production'` and is excluded through `syntheticQaIdentitySql` (shared by cold-lead, revenue, task, terminal reads, executive KPI) via a `staff_test_records` kind `contacts` marker. The reconcile marks only contacts on the company mailbox domain that are linked to a marked or owner-identified request. A booking made by staff carries no label text, so it is marked by request id (`OWNER_IDENTIFIED_STAFF_TEST_FORMS`).
  **Why:** contact classification belongs to the governed preview/approve/execute workflow; the marker is reversible and never reclassifies. **How to apply:** new staff test reads must reuse the shared predicate, not a new regex.
- Calls to the public GHL number are captured by polling GHL's call-message export (GET only, 72h first window, watermark with overlap), not by webhook: production has never received a call webhook. The signed webhook only triggers an immediate read; a task always comes from the provider message record, keyed by provider message id.
  **Why:** the webhook was never delivered in production while real calls existed. **How to apply:** do not build tasks from webhook bodies; report the poll as the working connection and the webhook as optional setup.
- `inboundCallService` is Voice AI: an answered ("completed") call still needs human follow-up.
- Native GHL workflow "Liberty — Incoming Calls — Scott Follow-Up" (published) creates its own GHL task titled "Review incoming Liberty call". The CRM keeps its separate call task and never copies either way: call tasks (producer ghl_call/google_voice) are refused by `syncTaskToGhl` (a quiet skip), and that title is not mirrored by `syncTaskFromGhl`.
  **Why:** the user said not to create duplicate native tasks; the sync loops would otherwise push the CRM task to GHL and mirror the native one back. **How to apply:** any new task producer that duplicates a native workflow needs the same two-way exclusion.
- Call follow-up due time: 5:00 PM same ET day for weekday calls 9:00–3:59 PM, otherwise 9:00 AM the next weekday (shared/voice-call-task.ts). Review ownership converges automatically every 10 minutes from the recovery heartbeat (request owner/deadline and review task), skipping the notification reconcile; a request row with no deadline falls back to its review task's due date.
  **Why:** repair existed only behind an admin route, so published rows stayed "Waiting for owner / No deadline".
