# LB-UX-56 / AC17 Operations connected journey — 2026-12-23

Runtime: `15a6d724857f4c7ea1d8fd09404668eadb9532d5` (includes `32a06bb`), based on combined `b01b2a0`. Coordinator/QA retain ownership of acceptance CSV adjudication.

## Source-browser journey

The actual Home, selected Task, StatementReview, CompanyDetail/facets, Underwriting/ConditionsPanel and Tickets components run against registered production handlers and a newly migrated, task-owned PostgreSQL/Redis fixture with real persisted Passport sessions and CSRF. The bounded host uses minimal CSS rather than Vite or the whole application shell. [Structured evidence](operations-journey/15a6d72/evidence.json) records eight actual browser checkpoints and sanitized request metadata:

1. Home priority task → exact task with recorded owner/deadline and original-source actions.
2. Existing statement review opens the exact retained document and prepared synthetic analyst checkpoint.
3. Existing Company accounts link retains the validated Work return's task ID; existing account facet opens the recorded account.
4. Recorded Operations context opens the exact task opportunity's latest underwriting decision and actual native ConditionsPanel with its retained document condition.
5. Existing local service-case creation commits, then its response is deliberately truncated.
6. Retrying the captured native command recovers the one case and links it using the existing version-fenced task command.
7. The actual ServiceTicketActions UI records employee follow-up; a stale HTTP write returns 409 and leaves the recorded action intact.
8. Existing Service deep link opens that exact ticket.

[Underwriting checkpoint](operations-journey/15a6d72/exact-underwriting-and-account.jpg) · [Recorded employee follow-up](operations-journey/15a6d72/recorded-service-follow-up.jpg) · [Exact Service destination](operations-journey/15a6d72/exact-service-case-destination.jpg).

## Guarded HTTP checks

Passed exact task/deal/company/account/decision identity, original protected document SHA-256 equality, company mismatch 404, four-role context denials (rep, other rep, merchant, partner), other-rep task/ticket 404, one case after committed-response loss, unchanged task owner/deadline, stale service-action 409, zero browser application exceptions, zero provider fetches and zero stage-effect receipts. [Runtime log](operations-journey/15a6d72/runtime.log) and [migration log](operations-journey/15a6d72/migration.log) are retained. Targeted source bundling occurs within this fixture; `git diff --check` passed.

The fixture correction uses the statement command's request idempotency key, distinct from the public receipt ID. Production independently verified: `server/routes/public.ts` claims the inbound request with `idempotencyKey`, uses that key for `claimCommand` and `requestId`, and sends the receipt ID separately as `inboundRequestId`. No production identity repair was necessary.

## Authority and limits

The new read-only context rechecks current staff authority, native task scope, production active contact/opportunity, matching contact, recorded company authority and active retention state. It does not infer links from names or create an underwriting decision/account. Existing case creation and task linking are two native commands, not an atomic transaction: the retained case ID is shown if the task link needs review/retry. Neither command changes the original task owner/deadline. Existing ConditionsPanel and service commands retain their grants and fences.

All website upload, analyst result, underwriting hold/condition and account rows are explicit synthetic checkpoints. No upload/provider/AI progression or underwriting approval execution is claimed. Case creation and next-action writes are exercised locally. No new role grants, migration, journal entry, provider write, delivery, production database change or publication. No Contacts/Pipeline UI or main CSV edits.

The bounded host intentionally omits tool capabilities, company marketing-events and agent-list routes (501), and the fixture has no configured underwriting rules (404). These responses are visible in request evidence; they do not certify those unrelated panels. The authentication module emits an admin-seed diagnostic during disposable startup; persisted fixture logins, CSRF and the asserted protected routes complete successfully. This is connected domain-source evidence, not a full integrated-shell visual signoff; coordinator owns final shell captures.

Integration: merge the commits; `registerCrmOperationsExtension` mounts the new read route, so no shared router/App registration is required. Company and Underwriting context query IDs remain hints only; every server destination checks its authority. DepartmentHome change is solely the exact task test selector; preserve coordinator's movement work. Existing statement company links from the combined base are reused, with only validated `from` context forwarding added.
