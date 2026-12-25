# Email checks and nationwide readiness: handoff

Branch `claude/leads-email-checks-1225`, cut from `3f46e2de`. Built and tested on made-up records with ZeroBounce stubbed. No paid call was made, nothing was sent, and the live CRM was not touched. Outreach, the 200 account cap and the 30 sender cap are unchanged.

## What changed

- **ZeroBounce's exact answer is kept.** Each completed check now has one label: valid, shared inbox, catch-all, unknown, invalid, spam trap, abuse, disposable, global suppression, or do not mail. Only "valid" can be emailed.
- **Catch-all addresses were being paid for repeatedly. Fixed in both existing paths.** The old code treated a catch-all as "try again", so the same address could be bought up to 5 times a day, day after day. It is now final for the policy's reuse window (180 days). An unknown answer keeps the old retry in the existing program.
- **Best-first nationwide checks**, closed by default, with a hard credit limit per run and per day.
- **A free estimate** by group, state and industry.
- **Nationwide readiness**: every state and industry, with one plain reason for each lead that is not ready. The South Florida launch inventory code was not edited, and its tests give the same results.

### Behaviour changes to know about

1. A shared inbox on an accept-all domain comes back from ZeroBounce as `valid` / `role_based_accept_all`. It used to be sendable. It is now blocked like every other shared inbox.
2. A catch-all now shows as "catch-all review" in the South Florida validation results. Before, it was recorded as "unknown" and retried.
3. In the 25-address national proof report, a catch-all no longer counts as "unresolved".
4. Results saved before this change have no exact label. They stay blocked and read "Failed an earlier email check. The exact reason was not saved at the time". Learning the reason means paying for the check again.

## Decision for Matt: shared inboxes (info@, office@)

ZeroBounce confirms the theory. It files these under "do not mail" (`role_based`, `role_based_catch_all`). It says they are real, working addresses, advises avoiding them because they draw more spam complaints, and leaves the choice to the sender.

| Choice | Effect |
| --- | --- |
| **A. Keep them blocked (how it is now; recommended to start)** | Safest for the sending domain. Spend credits on them last or not at all. |
| B. Allow only `role_based`, on a linked business whose website matches, as a small separate test | More small businesses reached, at some complaint risk. Stop if complaints or bounces rise. |
| C. Allow all shared inboxes | Not recommended. It includes catch-all ones that cannot be confirmed. |

The active outreach policy document already says `role_inbox_eligible_for_cold_b2b: true`, but the ZeroBounce answer blocks these addresses first, so that line has no effect today. B or C needs a further code change. `includeSharedInboxes` only allows *checking* them, never emailing them.

A shared inbox that has been checked is also marked `invalid` on the contact, as before. Use the `shared_inbox` label to find them if the policy changes.

## Settings

`system_settings` key `nationwide_email_checks`. Missing, malformed or too-large values mean closed.

```json
{ "enabled": false, "perRunCredits": 0, "perDayCredits": 0, "includeSharedInboxes": false }
```

- `perRunCredits`: up to 5,000. `perDayCredits`: up to 25,000.
- The day limit counts **every** ZeroBounce call since midnight UTC, the existing program's included. It stops only the nationwide runner. **It does not cap the existing program.**
- Settings are read again before every credit, so turning it off stops a run after the calls already under way.
- The existing ZeroBounce switch (`provider_controls`) must also be on.
- A run also stops at the account's credit balance, after 3 failed calls in a row, or after 10 minutes.
- One run at a time. A run that died is closed after 30 minutes.

Suggested first use: 100 per run and 100 per day, then look at the results.

## Order

| Group | Who | Paid for? |
| --- | --- | --- |
| 1, 2, 3 | Linked business, industry known: email matches website, Gmail-type, other named | Yes |
| 4, 5, 6 | Linked business, no industry yet, same order | Yes |
| 7 | Linked business, state not known | Yes |
| 8 | Linked business, shared inbox | Only with `includeSharedInboxes` |
| 9, 10 | Not linked to a business (10 = shared inbox) | No, estimate only |

"Industry known" means outreach's own industry or, when that is empty, the saved label in `business_industries`. Within a
group, leads outreach can already use go first, then industries that have a live sequence, then the rest. Outreach itself does
not read the saved labels, so such a lead is never counted as ready: its reason is `label_not_in_outreach` or `no_sequence`.

Within a group, domains with no mail record go last. The same address on several contacts is checked once.

Never bought: opted out, do not contact, complaint, bounced, on the consent suppression list, existing customer or open deal, active sales pipeline, already sent the cold emails, test or unconfirmed record, archived contact, closed business, state licence list source, outside the US, contact and business in different states, noreply-type mailbox, dead or throwaway domain, any current result, an unknown answer in the last 30 days, or a check still in progress. One such fact on any copy of an address, archived copies included, holds every copy.

## Cost

Published pay-as-you-go prices, read on 2026-12-25 at <https://www.zerobounce.net/pricing>. The minimum purchase is 2,000. One credit per address; ZeroBounce says unknown answers are credited back. A subscription from $99 a month and 15% promotions were also shown and are not used here.

| Addresses | Buy | Cost |
| ---: | ---: | ---: |
| 1,000 | 2,000 | $39 |
| 5,000 | 5,000 | $69 |
| 10,000 | 10,000 | $129 |
| 25,000 | 25,000 | $274 |
| 50,000 | 50,000 | $499 |
| 100,000 | 100,000 | $649 |
| 157,000 | 157,000 | about $1,019 |
| 250,000 | 250,000 | $1,299 |

The number per group on live data is **not known yet**: it needs the read-only estimate to be run against the live CRM after release. Credits already in the account come off the cost; the balance was not checked.

## Labels and data read

- `email_check_results.label`: `valid`, `shared_inbox`, `catch_all`, `unknown`, `invalid`, `spam_trap`, `abuse`, `disposable`, `global_suppression`, `do_not_mail`
- `provider_observations.outcome` (`valid` / `invalid`) stays the only permission to send
- `contacts.email_status`: `invalid`, `unsafe`, `bounced` and `opted_out` block
- `contact_email_prefilter.status`: `dead_domain`, `bad_syntax` and `disposable` block; `a_only` goes last
- `contact_business_link_decisions`: a current `verified` row that matches `contacts.business_id` counts as linked. Links and industries written by the other chats are picked up on the next run
- Mailbox kind (matches website, Gmail-type, named, shared, system) is worked out from the address in `shared/email-check-labels.ts`; other chats can reuse `mailboxKind`

## Database

Migration `0474_email_check_results.sql`: tables `email_check_results` and `nationwide_email_check_runs`, plus one index on `provider_operations`. It only adds. `shared/schema.ts` matches it. There are no seed rows, functions or triggers, so Replit Publish can create all of it.

The journal entry is `idx` 466. **If another branch also adds an entry, renumber `idx` on merge and keep `when` in migration-number order.**

If the tables are missing, the existing program still works and only the labels are lost. The nationwide estimate, runner and report need them.

## Wiring needed (files I do not own)

**1. `server/services/queue-manager.ts`, schedule.** Add after the `zerobounce-auto-run` entry (about line 615):

```ts
  {
    // Nationwide best-first email checks. Closed unless system_settings.nationwide_email_checks is on.
    queueName:    QUEUE_NAMES.ZEROBOUNCE_BATCH,
    jobName:      "nationwide-email-checks",
    repeatEveryMs: 60 * 60 * 1000,
    jobId:        "nationwide-email-checks-repeatable",
  },
```

**2. Same file, `case QUEUE_NAMES.ZEROBOUNCE_BATCH`** (about line 2703). Add before the final `else`, which would otherwise throw on this job:

```ts
          } else if (_job.name === "nationwide-email-checks") {
            const { runNationwideEmailChecks } = await import("./nationwide-email-checks");
            const result = await runNationwideEmailChecks({ startedBy: "schedule" });
            console.log(`[Queue:zerobounce-batch-validate] nationwide checks: ${result.outcome} ${result.stopReason ?? ""} credits=${result.creditsUsed}`);
```

The queue runs one job at a time, so the existing program can wait up to about 10 minutes behind a run. `logical-job-manifest.ts` already covers every job on this queue (`"*"`).

**3. `server/routes.ts`:**

```ts
import { registerNationwideEmailCheckRoutes } from "./routes/nationwide-email-checks";
// next to registerLeadOpsRoutes(app);
registerNationwideEmailCheckRoutes(app);
```

| Route | Who |
| --- | --- |
| `GET /api/admin/nationwide-readiness` (kept 10 minutes) | admin, manager |
| `GET /api/admin/nationwide-email-checks/estimate` | admin, manager |
| `GET /api/admin/nationwide-email-checks/settings` | admin, manager |
| `PUT /api/admin/nationwide-email-checks/settings` (audited) | admin |
| `POST /api/admin/nationwide-email-checks/run` (audited, refused while closed) | admin |

There is no screen for these yet.

## Tests

Postgres 16, a throwaway database per test, network denied.

New, all passing:

- `scripts/test-email-check-labels.ts`
- `scripts/certification/test-email-check-result-labels.ts`: the existing payment path. The "never bought twice" check failed on the old code.
- `scripts/certification/test-sfp-catch-all-reuse.ts`: the South Florida path. Fails with the fix removed.
- `scripts/certification/test-nationwide-email-checks.ts`: order, limits under parallel calls, two runs at once, closed by default, stop switch, outage, exclusions, no repeat payment, readiness totals.

`npx tsc --noEmit`: no errors (needs `NODE_OPTIONS=--max-old-space-size=10240` on this Mac).

Existing tests: 17 of the 25 on the ZeroBounce, readiness and migration list pass, the same 17 as before the change. The other 8 also fail there on the original code:

- `test-canonical-flow-progression`, `scan-zerobounce-contact-validation-paths`, `test-zerobounce-batch-filter`, `test-zerobounce-campaign`, `test-zerobounce-dbpr-capability-rehoming`, `test-email-status-unvalidated`
- `test-launch-readiness-http` and `test-sfp-national` need a special database setup I did not build

**So "all existing `test-zerobounce-*` tests pass" is not true, and was not true before this work.** For the first seven, I ran a clean copy of the original code and mine side by side: same result, same first error.

Eight more South Florida tests were compared the same way. `test-sfp2001` (153 checks), `test-sfp2000` and `test-stage4b-staging-worker` pass on both. `test-sfp2056`, `test-sfp-full-drain`, `test-sfp-recipient-selection-repair`, `test-sfp2060` and `test-sfp-optional-provider-readiness` fail on both with the same error.

Speed on 260,000 made-up contacts and 120,000 businesses: estimate 3.8 s, readiness 3.6 s, one recheck 0.05 s.

## Not verified

- Live numbers of any kind: leads per state, emails per group, credits left, how many past failures were shared inboxes.
- A real ZeroBounce call. Answers are stubbed from its documentation.
- The routes over HTTP, and the job inside the real queue. Neither is wired in yet.
- Speed with a large industry-evidence table. The speed test had none, so live reads may be slower.
- ZeroBounce's rules on using its API inside another product. Its docs mention needing approval for that. This CRM is internal, but it is worth a look.

## Limits of the readiness report

"Ready" uses recorded facts: linked, state and industry known, a live email sequence for the industry, a current pass, and no exclusion. The full per-person contact rules still run before any email. A blank country with a US state counts as US; the older national proof requires the country to be filled in, so its count will be lower.
