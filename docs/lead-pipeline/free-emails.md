# Free website email finding: handoff

Branch `claude/leads-free-emails-1225`, cut from main `3f46e2de`. Local only: not pushed, merged or published.
No real website, paid provider or live database was used. Finding an address never marks it valid or ready to send.

## What changed

| Need | Now |
|---|---|
| Business inboxes | `info@`, `sales@`, `office@` and similar on the business's own site are kept, labelled `business_inbox` |
| Gmail-type and named addresses | Kept when the business's own site publishes them, labelled, with the source page |
| Rejected | Placeholders, no-reply and technical addresses, platform addresses, web-designer credits, unrelated domains, malformed values |
| Redirects | `www.x.com` and `x.com` redirect to each other in both directions. Private addresses, unrelated hosts, loops and redirect limits stay blocked. A host is now refused if any one of its addresses is private (it used to need only one public address) |
| Rechecks | A finished check is final for that website. A changed website or a newer rule version reopens it. Time does not |
| Temporary failures | 3 attempts in total: retry after 1 day, then 3 days, then stop |
| Where | Any US state, any industry |
| Paid contact-page lookup | Uses the same acceptance rules and labels. A finished lookup is not bought again for the same website. Temporary failures: 3 attempts in total |
| Admin | Read-only count, plus an audited on/off setting |

Main files: `server/services/sdr/published-email-policy.ts` (rules and labels),
`server/services/free-discovery/website-email-check.ts` (selection, memory, retries, tick, counts),
`sdr/contactpage-enrichment.ts`, `sdr/jsonld-enrichment.ts`, `sdr/safe-fetch.ts`, `serper-contact-page-stage.ts`,
`canonical-enrichment-backlog.ts` (nationwide selection), `free-discovery/evidence-service.ts`, `server/routes/admin.ts`.

## Labels on `free_discovery_candidates`

| Column | Values |
|---|---|
| `email_kind` | `business_inbox`, `named_person`, `provider_mailbox` (Gmail-type) |
| `evidence_kind` | `mailto`, `visible_text`, `jsonld` |
| `source_url` | The page that published it |

- Older rows stay NULL (unlabelled); none is rewritten.
- All three kinds are stored with `attribution_scope='role'` and `subject_type='business'`, because the database allows a
  business-level row only in that form. **Use `email_kind`, not `attribution_scope`, to tell them apart.**
- An own-domain address whose first part is not a known inbox word is labelled `named_person`. That is the cautious choice; a
  few unusual shared inboxes will carry it.
- At most 5 addresses per free check and 3 per paid lookup.
- Addresses a site hides on purpose (Cloudflare protection, "name [at] domain") are left alone.

## Exclusions

Not read: non-canonical, quarantined, state-registry lineage, do-not-visit, customers and closed businesses, outside the US,
listing/social/government hosts, a website shared by several businesses, and businesses that already hold a usable or staged
address. `main_email` on its own does not exclude a business. Do-not-contact, unsubscribe, bounce and test-record rules are
unchanged: found addresses still go through the existing staged-email linker, suppression and validation.

## Settings (both closed by default)

| Key in `system_settings` | Value | Route |
|---|---|---|
| `free_website_email_check` | `{enabled:true, perRun:1-200}` | `PUT /api/admin/free-website-email-check` (`reason` required) |
| `serper_contact_page_stage` | adds `nationwide:true`; without it, selection is the program territory as before | `PUT /api/admin/serper/contact-page-stage` |

`GET /api/admin/free-website-email-check` returns sites due, retries waiting, finished results, why others are excluded, due
sites by state, addresses by label and expected pages. It shows no addresses and changes nothing.

A run reads 4 sites at a time, at most 8 pages each, for at most 10 minutes. It stops early after 10 unreachable sites in a row
or 5 internal errors.

**Order matters.** Nationwide paid lookups pick only sites the free check finished with and found nothing on. Run the free check
first: the earlier rules discarded addresses that it will now find at no cost.

## Database

Migration `0473_website_email_checks` with matching `shared/schema.ts`: three nullable columns with checks, and the table
`website_email_checks`. Its journal entry uses idx 466; other branches may have taken the same idx, so renumber when integrating.
Apply it before this code runs, because staged-email writes now name the new columns.

## Wiring needed in `queue-manager.ts` (not done here)

Exact change: [free-emails-queue-manager.patch](free-emails-queue-manager.patch). Apply with
`git apply docs/lead-pipeline/free-emails-queue-manager.patch`.

1. Adds the closed-by-default tick before the paid contact-page stage and the staged-email linker.
2. In `runFreeBusinessEnrichmentForBusiness`, replaces the separate JSON-LD, contact-page and storing steps with one
   `checkBusinessWebsiteForEmails(businessId)` call. This part is not behind the new setting: that lane already runs.

Until it is applied, the existing lane does find and label the wider set of addresses, but without a source page or the new
memory, and the new tick never runs.

After it is applied, a site that did not answer is retried by the tick, so retries need the setting on. The lane itself marks a
business enriched when only the domain-registration lookup worked. The lane's 90-day recheck no longer rereads a finished site
for email.

I tried the patch in a separate copy: type check clean; kill-line (12), backlog-lane (31) and enrichment-correction (25) tests pass.

Also needed when integrating:
- Register `scripts/certification/test-website-email-check.ts`, `scripts/test-published-email-policy.ts` and
  `scripts/test-safe-fetch-redirects.ts` in `scripts/ci-suite-manifest.ts`, `scripts/pre-deploy.ts` and
  `scripts/ci-suite-timings.json`. All three need `DATABASE_URL` and a disposable migrated database.
- Review `website-email-check.ts` for the allowlist in `scripts/scan-contactability-authority-bypass.ts`. It calls the shared
  state-registry exclusion directly, which adds one finding to a scan that already fails on main.

## Google previews and Facebook: not used

- Retained lookups keep result links, not preview text, so there is nothing to reread without paying again.
- Existing code rules forbid collecting emails from previews (`serper-business-identity.ts`, `sdr/serper-enrichment.ts`).
- I found no retained Facebook email evidence for canonical businesses, and automatic linking needs the business's own site.

Instead, own-site pages that a past paid lookup already returned are read again for free.

## Test results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors (0 before) |
| Published email policy (new) | 86 pass |
| Safe redirects (new) | 37 pass |
| Website email check, linker and admin routes (new) | 74 pass |
| Paid contact-page stage | 42 pass (33 before; expectations changed on purpose, see below) |
| Staged-email linking | 75 pass, same as before |
| Backlog lanes / queue indexes / kill lines / enrichment correction | 31 / 22 / 12 / 25 pass |
| Contact backlog enrichment | 128 pass before and after, with the setup below |
| Migration integrity | Pass, 2 older warnings |
| 120,000 made-up businesses | Count 2.5 s, selection 1.1 s, one check 52 ms |

- **Changed expectations in the paid-stage test:** a named own-site address is now kept, and an expired finished lookup no longer
  reopens. Both follow the brief.
- **Contact backlog enrichment** fails 60 of 128 on a plain local database, with or without this work. It needs
  `SERPER_API_KEY` set to any fake value and `serper_control` enabled. I ran it that way with outside network access blocked. One
  search attempt in that test was stopped by the block, on main as well.
- **Failing before and after:** `scan-contactability-authority-bypass` (one new finding, above),
  `scan-zerobounce-contact-validation-paths` (identical findings), `scan-tracked-files`
  (`scripts/reports/crm-contact-priority.sql`), and `test-sfp-national.ts`, which needs its own private database socket.
- The full CI suite was not run.

## Not verified

- Real websites: how many addresses this finds, and how often sites block or time out.
- The production counts. Use the admin count after release.
- The tick and the patched lane inside the running worker.
- Speed on the production database.
- The admin routes through a real sign-in. The handlers were called directly and their admin-only guard was checked.

## Known limits

- For a website on a subdomain (`shop.acme.test`), an address at the parent domain (`info@acme.test`) is found and labelled, but
  the existing linker holds it as a third-party domain.
- A website shared by several businesses is skipped, because the page cannot say which one owns the address.
- Pages that show their address only through JavaScript are not read.
