# Meta form intake and HighLevel reconciliation

## Boundaries

Use the authenticated Liberty webhook, one page, one HighLevel location, and a stable receipt derived from page and lead. Keep the submitted note, form, lead, ad and campaign references on the original request. Never use an old contact's saved volume as the answer to a different form. Three existing legacy IDs accept no volume and three volume IDs require a recognized answer.

Additional volume forms require a verified mapping in LIBERTY_META_EXTRA_FORMS. The value is a JSON array of objects with a numeric string id and a family of PROCESSING, RESTAURANT, AUTO_REPAIR or FREE_TERMINAL. Each must supply the same mapped form fields as a volume form, including quote_interest and monthly_card_volume. Verify each active ID, field and location against Meta and HighLevel before rollout. No new live form IDs have been assumed. Reject duplicate or malformed mappings and alert on authenticated webhook errors without retaining submitter details. Unexpected forms fail closed.

## Operations

1. Review the Submissions attention queue for incomplete Meta intake and missing HighLevel links. Rejected webhook requests that have no CRM record appear only in server logs. Compare counts and IDs with the provider export to detect forms that never reached Liberty.
2. With the intended database and read-only Liberty provider access configured, run `npx tsx scripts/reconcile-meta-leads.ts`. No arguments previews proposed links and eligible outbound history without writes. Use `--local-only` to avoid provider reads. Counts describe matched history, which may include evidence already retained. Review conflicts and skipped records before any write. Never infer an outreach outcome from a missing message or pending thread.
3. Only after separate approval, `--apply` updates local fields and history. Adding `--link-contacts` explicitly permits storing verified links. Review existing HighLevel export settings before enabling links because separate projection jobs can use linked identities. The scheduled importer requires META_LEAD_HISTORY_ENABLED=true and separately META_LEAD_LINKING_ENABLED=true to persist links. Leave these off during rollout review.
4. Run the preview again. Confirm links are existing, records are unique, owner and manual edits are preserved, and review tasks stay open. Disable linking or history independently to stop future updates. Inspect contact audit records before any manual correction.

Require one exact location, email, phone, contact and conversation identity, reject conflicting local links, and lock the target before committing. The existing unique index from migration 0066 rejects concurrent attempts to link the same identity twice. Skip staff, archived and deleted records. Retain only corroborated outbound email, call attempt and SMS metadata. Completed calls can reach voicemail and do not advance last-contact time. Unknown outbound types and missing destinations require review. No consent, approvals, replies or Meta conversion events are inferred.

## Local verification

Run `npx tsx scripts/run-meta-native.ts` against its disposable PostgreSQL 16 cluster. The suite invokes the Express intake handler, migrations, real row locks, review tasks and submission queues with synthetic inputs and fail-fast external transports. Provider reads use fixture responses. Confirm live payload fields and channel availability separately before enabling scheduling.
