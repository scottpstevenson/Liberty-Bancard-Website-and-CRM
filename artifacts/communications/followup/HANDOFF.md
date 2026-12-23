# Communications local follow-up

Runtime reviewed: `053a4b4`, on `codex/crm-communications`, fast-forwarded from `ff71a95`.

Commits after the combined base, in order: `8f61452` Gmail recovery; `246d134` native filters; `43da06f` QA failed/pending/unsent reply regression; `97e326e` durable future adoption/readiness/native capture/local provider and tests; `60a0da2` explicit full Sales history; `5a74d10` released-pin expiry fix and canonical certification evidence; `da42026` internal SMTP identity capability; `2e90bc3` bind selected sender before dispatch; `053a4b4` preview/execution separation, native Sent reconciliation and qualified cold runtime probes.

## Focused execution

- `scripts/qa/run-communications-followup.ts`: passed on a new Unix-socket PostgreSQL database and private Redis namespace, provider deny boundary active. Actual native mailbox/read/receipt/work/adoption/warm-runtime owners are exercised with fake transports. Includes the latest QA reply regression, active Sales lease refusal, idempotent full-history request, and a separate Node warm restart. See `test-communications-followup.ts.log`.
- `scripts/test-crm-communications.ts`: 25 checks passed, including exact adoption/rollback, expiry closing new admission while retaining an existing exact release pin, immutable preview members, current-principal/version fences and complete fixture rollback. See `communications-checks.log`.
- Existing `scripts/certification/test-canonical-release-authority.ts`: 49 checks passed in a separate private fixture via `run-communications-followup.ts --canonical`. Exercises real selection/capacity/exact execution/expiry/revocation/scoped holds without provider I/O. See `canonical/test-canonical-release-authority.ts.log`.
- Four qualified adopted cold cases passed via `run-communications-followup.ts --adopted-cold --case=positive|uncertain|suppression|expiry` (one invocation per case). Native ContactWriter/classification/preview, HTTP adoption/exact release, real worker/SMTP owner and final fake transport are connected. Response loss has a separate Node restart, native Sent reconciliation, explicit hold resolution and no second send. Shared report verifies exact package/content lineage, accepted/replied counts and zero delivered. Expiry returns an unsent recipient to held; late DNC prevents any provider attempt. See `adopted-cold/<case>/runtime.json` and scenario logs.
- Focused TS/TSX syntax transforms and Git whitespace checks passed. No repository tsc, Vite build, full suite, live service, live email, push or publication was run.

The logs retain fixture diagnostics (including auth admin-seed failure and pg deprecation notices); the targeted scenarios exited zero. QueueManager physical reconciliation is absent in the canonical fixture and is explicitly logged. Its logical hold checks are not a production queue certification.

## Coordinator integration

Register owned migrations **0428** and **0429** in the shared journal; this worker did not edit it. The last commit updates the unreleased 0429 function: use a fresh fixture, or explicitly reapply 0429 before reusing an earlier local fixture. It is idempotent CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE FUNCTION SQL. Apply both before mounting these runtime changes. Existing communications routes and workspace mounts already exist in the combined base; no App routes or shared router/package/dependency files were changed.

Adoption adds exact held scope without moving the current package pointer or rewriting existing campaign/sequence/enrollment rows. Existing preparation and finite exact release remain the owners. An adopted review cannot be replaced in place. Rollback refuses any release/dispatch history and does not revoke unrelated releases. Preparation can create native local validation intents, never proof of provider spending or sending permission.

Gmail recovery is metadata-only and stays unready until incremental history catches up. Provider-confirmed missing messages create retained repair/exclusion facts. Sales defaults to its existing recent window until an explicit admin request selects all metadata; full scans remain native bounded pages and preserve immutable native IDs. All source pauses/credentials/sending controls retain their separate authority.

`local-mail-provider.ts` is not registered in the app. It requires NODE_ENV=test, a runner-owned test_crm_* Unix-socket database, a marked private temporary directory and synthetic recipient domains. It has no live fallback. It enforces the real pause/epoch and current warm pending-receipt/contactability fences before recording fake acceptance.

Preserve matching commit `71414a20` separately at integration/release. The object remains present; it is not an ancestor of this worker branch and was not merged or modified here.

## Precise remaining limits

Native work/company filters require exact authorized retained links. Last reply is the latest retained thread observation, not a certification of complete provider history. Failed, pending and unsent outbound observations cannot clear Needs reply.

Qualified adopted cold positive and acceptance-loss journeys are now proven locally. Native draft audience qualification explicitly records a preview boundary and outboundAuthorized=false; default execution still requires active dependencies. The cohort enrollment fence rejects preview decisions. Immutable adoption, preparation, exact release, pause/epoch, suppression and provider gates remain separate. All fixture controls are private database state; no host token, credential or global setting was changed.

Native Sent reconciliation records acceptance only. It does not clear UNCERTAIN_DELIVERY or authorize another send. Existing explicit hold resolution owns advancement; its legacy “delivered” action vocabulary does not create delivery evidence (the shared report remains delivered=0). SMTP identity cannot be selected through HTTP or caller send parameters: the server-only async capability derives it from the claimed send log and rechecks the selected sender before I/O. Integrate both da42026 and 2e90bc3.

The archived `adopted-cold/superseded-setup` files are unsuccessful setup probes with a seeded preview; they do not establish qualified positive acceptance. Only the four named case directories are final cold evidence. Each suppression/positive case uses one recipient; a mixed-recipient single-release case remains unmeasured.

No real mailbox, OAuth/token/alias/permission/watch drift, GHL signature transport, historical provider population or real provider inbox was certified. GHL recovery proves retained receipt/effect replay, not recovery of a callback that was never observed. Sales/GHL durable recovery is re-invoked within one process; the warm uncertain case has the explicit separate-process restart. Coordinator owns combined builds, screenshots, migration runs and independent walkthrough. Source-of-truth findings/acceptance rows remain Partial with these limits.
