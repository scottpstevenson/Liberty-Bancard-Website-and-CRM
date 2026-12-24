# Liberty CRM MCP adapter — LB-UX-49

This isolated private package uses the maintained official [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk) package, pinned to the registry's stable `1.32.3` release. The SDK owns Streamable HTTP, initialization, supported protocol negotiation, tool schemas and protocol errors. The application retains authentication, CSRF, Origin checks and current CRM domain authorization.

The worker merged integration/QA at `9d7bed3` before implementing this follow-up. The old handwritten JSON-RPC endpoint was replaced at the existing `/api/liberty/mcp` route. No root package/lock or shared `node_modules` changes are needed for this source patch. Root packaging/build integration remains with the coordinator.

## Installation and opt-in boundary

From the repository root:

```sh
npm ci --ignore-scripts
npm --prefix server/mcp test
```

The root workspace lock includes this package. Use an isolated checkout for installation if dependencies are shared with other worktrees. The isolated test runner uses the existing root `tsx`, PostgreSQL and Redis test helpers; those application dependencies are not reinstalled here.

The route remains absent unless `LIBERTY_MCP_READ_ENABLED=true` and `APP_URL` are explicitly configured. Its SDK import is lazy; an opted-in request with missing package dependencies gets a redacted 503. Local writes additionally require the existing `LIBERTY_MCP_LOCAL_WRITE_ENABLED=true`. Neither flag is enabled by this implementation outside disposable tests.

Deployment/`APP_URL` is the existing application's tenant boundary. This adapter does not invent a multi-tenant data model, accept client-selected tenants, or implement a service-token/production-connector flow. Each MCP session is bound to an individual authenticated dashboard login, user ID, auth epoch and account version. Even another login by the same user cannot borrow that MCP session ID.

## Explicit record and field scope

`LIBERTY_MCP_COMPANY_SCOPES` is deployment-owned JSON, keyed by actual user ID. Example shape, using fictional IDs only:

```json
{
  "synthetic-fixture-user": {
    "companyIds": [123],
    "fields": ["dba", "website", "notes"],
    "write": true,
    "inboxWork": false
  }
}
```

The only allowed company edit fields are `dba`, `website` and `notes`, using the CRM's shared company field schema. Legal identity, ownership, account role, record class, pipeline/stage, consent and provider controls are not tools or editable inputs. A grant narrows current CRM authorization; it never grants access to an otherwise hidden company. Scoped IDs filter the existing company reader in SQL **before** its count, ordering and pagination.

Without an explicit grant, searches return no companies and context, membership and inbox changes are denied, even with the global write flag enabled. A missing user grants nothing. Invalid configurations deny access.

Before enabling the adapter, approve the deployment boundary, named users, permitted record IDs and fields, expiry and revocation process, audit retention, and an operator for incident response. Review read access first. Any local write needs separate approval for the exact field or inbox operation. Keep both global flags off pending approval.

## Connected tools and edit lifecycle

- `companies_search`: existing authorized reader, optionally narrowed by the deployment's company IDs; no hidden-record counts.
- `company_members`: existing authorized member reader; fixed minimal projection of ID, name and relationship role.
- `company_context`: authorized identity/version and only granted descriptive fields. Optional `commandId` recovers that user's durable receipt for the same currently authorized company, including after reconnect. Receipt fields are checked against current field grants.
- `company_change_propose`: preview exact fields at `expectedVersion`, without mutation. Only registered for an explicit write grant and the local-write flag.
- `company_edit`: takes a session-owned `proposalId` and stable UUID `commandId`; no replacement patch or arbitrary execution input. Rechecks current company/field access and uses the very same `updateOwnedCompany` service as the CRM.
- `inbox_work_edit`: retained existing opt-in local internal-work command, with existing actor/source/version guards and no send/book action.

Company edit, the canonical `company_updated` audit event and `crm_records_commands` receipt commit in one PostgreSQL transaction. `updateOwnedCompany` gained an optional transaction parameter; existing CRM callers still use its original owned transaction. Replays reauthorize the actor and record before returning a saved receipt. A reused command ID with different intent conflicts. A stale version conflicts; the company trigger advances the version exactly once.

SDK sessions and previews are process-local, bounded and expire after 15 idle minutes; previews expire 15 minutes after creation and are capped at 100 per session. Session creation is capped at 100. No unsolicited SSE or background tasks are started. The previously integrated migrations 0412 (company versions) and 0419 (durable command receipts) are required; no additional schema migration is introduced. After reconnect or an uncertain response, read `company_context` with the original command ID to recover the outcome before proposing more work. An expired/foreign-session preview cannot be applied.

No arbitrary SQL, provider execution, outbound dispatch, account grants or external connector is exposed. Company edits use the existing local company service and audit; this adapter does not run the CRM route's optional relationship-extraction follow-up or any provider transport.

## Executed evidence

`npm --prefix server/mcp test` launches a socket-only disposable PostgreSQL cluster, private Redis namespace and existing real Passport/CSRF HTTP fixture. Credentials are scrubbed; provider deny boundaries stay on. Tests use the **real official SDK Client and StreamableHTTPClientTransport** against the registered HTTP route, not a simulated protocol client.

Verified:

- Default route absence; actual SDK initialize/list/call; distinct login-bound MCP sessions; current supported protocol `2025-11-25`, SDK-supported fallback negotiation and unsupported request-header rejection.
- Existing opt-in inbox-tool registration, read-only principal, unrelated-rep denial, exact scoped search counts and redacted context fields.
- UI/MCP invalid-field and stale-version rejection; actual concurrent UI PUT versus MCP apply at version 7 has exactly one winner, version 8 and one canonical audit mutation.
- A client-side loss after the HTTP edit commits can be retried with the same command ID: one edit, one audit, one durable receipt. A new SDK session can recover that receipt.
- Injected receipt-insert failure rolls the company edit and audit back together; changed-intent reuse conflicts.
- A proposal cannot move between SDK sessions. Field-grant revocation, write kill switch, revoked company access (including receipt replay) and account-version revocation prevent access/apply.
- CSRF, strict Origin and cross-login session boundaries remain enforced. Observed external calls: **0**; blocked provider attempts: **0**.

The test intentionally raises a local PostgreSQL receipt-insert error to prove rollback. The fixture also emits an `auth_admin_seed_failed` startup diagnostic; actual fixture logins and all assertions pass. The package test is the acceptance evidence, not a production connection claim.

The existing independent QA `Q05-mcp-capability-boundary` now performs SDK-compatible initialization/session negotiation before asserting the read and legacy opt-in tool boundary. Historical review artifacts are retained. No full suite, root build, wider typecheck, live service, publication or push was performed.

Optional per-user `records` grants contain separate positive ID lists for
`contact`, `deal`, `task` and `ticket` (500 maximum each). Omitted lists grant
nothing. Each read-only context tool returns only an ID and display label,
unless that user's grant also sets `"summary": true`. It is off by default and
adds, for the same permitted records, the stage or status, the owner's name,
the due time and the next step (a contact's next step is its earliest open task
that the user can already read). It never adds an email address, phone number,
description or note.
The current grant and CRM row visibility are checked again on every call.
Provider access and edits are outside these grants.
