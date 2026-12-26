# Native lead outcomes

An administrator verifies a real milestone, its time and permission in the intake drawer. A durable queue records the actor and original request. No milestone is inferred from an automatic receipt, volume answer, task, form submission or generic deal stage. A worker checks eligibility again, sends one permitted event per native lead and milestone, and stores only delivery state. No historical upload or provider write on install. The website and CRM use independent controls and event names.

## Operating limits

Run the standard journal migrations first. Leave all flags unset for a dark deployment. Confirm the allowed milestones for Liberty Website 1569730127713593 in Events Manager, including the financial services restrictions. Confirm no partner already uploads that milestone. Do not enable unsupported events. A raw Instant Form submission already exists at Meta and must never be replayed as a website Lead.

Set META_CRM_REVIEW_ENABLED=true and META_CRM_APPROVED_STAGES to the exact comma-separated subset of Contacted,QualifiedLead,ApplicationSubmitted,Approved,ConvertedLead approved for this dataset. Only admins can review an eligible production submission under Review & next steps. Verify the source lead, actual milestone, permission and local time before queueing. A review records the actor and time. Only the original lead ID, approved event name, time, opaque event ID and fixed CRM source labels can leave the server. Qualification is a staff decision. Do not use volume or underwriting details as inputs.

Keep META_CRM_SEND_ENABLED off until separately authorized. Provision META_CRM_ACCESS_TOKEN through the secret manager and schedule the following bounded command each minute only after approval.

    npx tsx scripts/dispatch-meta-crm.ts

Check the drawer for pending, retry, sent, cancelled, blocked or failed. Sent means Graph acknowledged one event. Confirm that Meta matched the lead separately in CRM Diagnostics. A throttle or transient failure gets up to six total attempts with the same ID. Permanent errors require investigation. Never generate a fresh ID to replay a failure. To pause, stop scheduling and disable sending first. Keep review enabled for cancelling pending items. Eligibility is checked again at dispatch. Events older than seven days are blocked.

    SELECT stage,state,count(*),min(next_attempt) FILTER (WHERE state IN ('pending','retry'))
    FROM meta_crm_feedback GROUP BY stage,state ORDER BY stage,state;

Run npx tsx scripts/run-meta-native.ts with PostgreSQL 16 locally for disposable intake, HTTP review, concurrency, retry and revocation checks. Provider transport is substituted. This does not verify account eligibility or live delivery.
