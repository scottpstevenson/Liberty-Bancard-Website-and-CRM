# Independent request and master Trash verification

Initial application snapshot: `18bbfbdbe6095672afe6a64c88405e1b2ecdc95e`, clean `codex/crm-qa` fast-forward from QA baseline `ee6bf42`. Reviewed production owners: `intake-trash.ts`, `records-command.ts`, `records-master-retention.ts`, local-change commands, records/intake registered routes, and Request/Master Trash UI callers. Earlier 85-row dispositions remain unchanged pending the final integrated candidate.

Executed independently:

`node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --request-master`

Fresh full-chain PostgreSQL/Redis; original migration registry unchanged. Only the isolated database additionally applies `0443_master_record_trash.sql` and `0446_intake_trash.sql` using their exact source bodies, as authorized. Actual persisted Passport sessions, CSRF, global object guard, registered production CRM/intake handlers, and provider-deny boundary. No mocked command acceptance and no application changes. Migration and test child both exit **0**. Five groups **PASS**; external attempts **0**.

| Group | Independently executed evidence |
| --- | --- |
| RM01 | Manager moves a closed sales queue entry to Trash; admin restores exact entry. Agent/other/merchant/affiliate/partner denied mutation and inventory. Missing CSRF denied. Same manager command returns original receipt; same UUID under another actor cannot read that receipt. Stale restore refused. Original entire inbound submission, linked Task and intake link remain field-for-field identical. Trashed intake detail refuses opening; staff recovery inventory names exact ID. |
| RM02 | Open sales queue entry and closed privacy request refuse Trash. Privacy ID absent from request Trash inventory. Closed support/fulfillment requests round-trip through admin and manager. |
| RM-company | Manager Trash and admin restore from both Active and Archived states. Recovery inventory discloses saved prior state; direct Active bypass refused. Agent and unrelated agent cannot preview master deletion or list recovery. Repeated confirmation returns original receipt. Entire master/contact/membership/deal/task/document/financial source tables unchanged. Intervening Task activation invalidates preview; fresh impact names the blocking Task. |
| RM-location | Same actual HTTP checks for Location, preserving original business/contact association and all retained source/financial history. |
| RM-EGRESS | No provider or blocked external network attempts. No remote deletion path invoked. |

One earlier harness run used the same PostgreSQL placeholder for text `source_id` and UUID `request_id` in synthetic setup. PostgreSQL refused the fixture insert; `attempt1-fixture-parameter-types.log` preserves this. Separate typed parameters fixed the harness; fresh isolated re-execution passed all groups. No product failure is attributed to that setup error.

## Limits and remaining checks

This is runtime HTTP evidence, not an independently executed browser journey. UI source callers were inspected; final combined browser/build checks remain with the coordinator. Other workers' Task/Ticket/RFI and draft object implementations were not present in this snapshot and are outside these verdicts. Final migration registration is intentionally pending and must be verified on the combined candidate. No complete expanded LB38/39/41 approval, human signoff, deployment or production-data claim is made by these five passes. Current source implements the tested Request policy as removing **closed queue entries** only; it never deletes the original submitted request or closes/cancels linked work.

Current re-execution at `3e5ddd910310e7e7cff79c66547ac246b89c4839`: all five groups PASS; migration and test child exit 0. This candidate registers 0443–0446, so the runner fallback applied none. This supersedes the earlier pending-registration limit for this group. Same actual-session/CSRF/source-preservation assertions; zero external calls.

Final row fix atd56be23 independently executed: six aggregate groups PASS (five server groups plus one wrapper containing five connected CompanyDirectory DOM/HTTP checks). Actual active row Edit and Delete controls open the shared editor; a real named impact requires reason; Cancel leaves the entire Company row and absent retention overlay unchanged. The owning rep still reads its company but sees no new management controls. company-list-ui.json records the five checks and real request trace. Finalbbd81f9 changes only the shared editor Cancel testid after this execution; no behavior change.
