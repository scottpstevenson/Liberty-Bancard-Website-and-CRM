# Targeted independent acceptance extension

Reviewed December 23, 2026. Application candidate **f075f01**, merged with preserved QA history at **4146f2fb9ed2b890e5cd44d06cd1991d2a463fc7**. Production source trees match f075f01. This addendum supersedes only the six targeted scenario dispositions in the earlier afe9829 review; it is not a fresh review of all 85 IDs or approval of the forthcoming final candidate.

Six probe groups passed on a newly migrated private PostgreSQL 16 database and owned loopback Redis, real HTTP sessions/CSRF/object fence, background workers off. Fatal provider-deny boundaries and fake transports recorded zero external fetch calls. Runtime assertions, fixture identity and source SHA are in `runtime-results.json`; complete child output is retained alongside it. `acceptance.csv` separates passing probes from acceptance gaps. No production code or external data changed.

## AC01

Actual native Gmail evidence and canonical writers retain both observations under one event. Duplicate replay retains the event; another same-subject native message remains distinct. Concurrent real HTTP escalation with one retained command yields one task. **Local partial:** automatic Gmail/CRM callback convergence through the complete rendered timeline/task journey remains unexecuted.

## AC02

Actual HTTP draft reads/save/stale-save conflict, arrival of an unread inbound observation before resolution of older work, and persisted original text pass. The actual mounted `useMessageDraft` hook uses those HTTP handlers: a second-tab save and background rerender preserve unsaved textarea text and DOM focus; its explicit stale save returns 409 without an automatic mutation or send. **Local partial:** JSDOM hook mounting plus HTTP requests does not prove the full two-browser CommsHub/SalesInbox race or native mailbox mark-read semantics.

## AC03

Actual Gmail poller with injected metadata transport holds cursor 100 during a 503 failure, rereads 100 on recovery, durably records evidence before advancing to 110, and deduplicates replay. Expired history 404 preserves cursor 110 and records `HISTORY_CURSOR_EXPIRED`/`needs_resync` in reader and mirrored account health. **Local partial:** the reader intentionally requires resync for expired history; full historical backfill/ID reconciliation, Sales/GHL restart and rendered stale-badge clearance remain open. This is a genuine acceptance gap, not evidence of completed full backfill.

## AC07

The actual request-specific warm enrollment runtime rechecks contactability after admission. A newly DNC recipient has no fake transport call or receipt and retains a recorded refusal. An eligible positive-control recipient reaches fake transport independently. **Local partial:** this is the warm owner, not the criterion's exact-recipient cold campaign preview/release claim path. That path remains unexecuted and is not approved by this result.

## AC08

The actual warm runtime records an uncertain receipt when fake transport models acceptance followed by response loss. A separate Node process against the same private database makes zero resend calls. Actual Gmail Sent-evidence application settles that receipt, creates one canonical outbound event and advances one enrollment step; evidence replay is duplicate. **Local partial:** campaign/SFP release ownership and real provider evidence remain open; no live provider acceptance is claimed.

## AC14

**Local satisfied:** persisted baseline/month-boundary win, reopen, correction, duplicate reducer input, late owner event, DST repeated hour and exact closing-boundary exclusion reconcile opening plus entries minus exits to closing. The actual scoped department-report reader includes/excludes the deal under its closing owner and reconciles. Ledger mutation is rejected. The fixture inserts historical ledger events into an isolated database; it does not prove reconstruction of unavailable production history, historical balances or pre-capture events.

## Migration precommit rollback

Read-only inspection of supplied `/tmp/liberty-rebuild-test.HtVeAL/{pre,post,revert-log,revert.sql}` found byte-identical 1,328,865-byte dumps, an explicit BEGIN/ROLLBACK with no error lines, and all 25 registered rebuild migration source bodies in the supplied SQL. There are no COPY data sections: **schema-only precommit rollback evidence passes**. It does not prove committed rollback, interrupted backfill recovery, retained IDs/balances, later-edit preservation or production cutover. Originals were never modified or applied.

## Reproduce

```sh
cd /Users/matt/.codex/visualizations/2026/12/22/01a29e62-b1d9-7333-bf20-c582dcd5677b/crm-qa
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --critical
python3 scripts/qa/inspect-crm-rollback.py
```

The runner owns and stops its disposable PostgreSQL/Redis resources and overwrites only this addendum's logs/results. It creates synthetic fixture-only secret values after environment scrubbing; no host credentials are inherited. Local existing dependencies are required. The rollback inspector also requires the supplied local evidence paths. No new integration registration, dependency install, production migration or router change is needed.
