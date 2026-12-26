# Lead pipeline: how the pieces fit

Five pieces, built separately and combined on `claude/leads-contacts-1225`. Each has its own handoff in this folder.

| Order | Piece | Runs in | Setting (`system_settings`) | Handoff |
|---|---|---|---|---|
| 1 | Link imported contacts to their company's business | enrichment pass | `contact_import_company_automation_v1` | `imported-contacts.md` |
| 2 | Look up businesses without a website (Serper, paid) | enrichment pass | `serper_nationwide_lookup` | `serper-nationwide.md` |
| 3 | Read each business's own website for emails (free) | enrichment pass | `free_website_email_check` | `free-emails.md` |
| 4 | Contact-page lookup for sites where step 3 found nothing (Serper, paid) | enrichment pass | `serper_contact_page_stage`, `nationwide: true` | `free-emails.md` |
| 5 | Industry labels (free rules, then OpenAI) | classification pass, every 10 minutes | `industry_assignment_v1` | `industry.md` |
| 6 | Email checks, best first (ZeroBounce, paid) | hourly | `nationwide_email_checks` | `email-checks.md` |
| 7 | Find the state of businesses that have none (free) | enrichment pass | `free_business_state_lookup` | below |

Every setting is closed when missing or malformed, except step 7, which is free and runs unless its setting is `{"enabled": false}`. Steps 2, 4, 5 and 6 also need their provider's own switch.

## What changes as soon as this is published, with no setting

1. Registry (Sunbiz) entities stop using Serper unless `serper_registry_lookup` is on.
2. A finished contact search waits 90 days instead of 24 hours, and a website that did not answer waits 7 days.
3. Contacts with no company, or whose company is their own name, are no longer searched. A first search result is never saved as a website.
4. The website email reading that already runs keeps Gmail-type and named addresses, follows `www` redirects both ways, and
   remembers finished sites. Retries of sites that did not answer need `free_website_email_check`.
5. Catch-all addresses are not bought again for 180 days, and a shared inbox that ZeroBounce reports as "valid" is now blocked.

None of these sends an email, enrolls anyone or changes who outreach targets.

## Turning it on

1. Read the free counts first: imported-company preview, nationwide lookup count, website check overview, email estimate, readiness.
2. Imported contacts (1), the website check (3) and the free industry rules (5, `freeEnabled` only). These cost nothing.
3. Look at about 50 linked businesses and 200 industry labels by hand.
4. Serper lookup (2) at 100 requests a day; check the first 50 accepted businesses.
5. Email checks (6) at 100 a day, then the paid parts of 4 and 5.

## Which businesses a cold sequence accepts

- Any business in a known US state (`server/services/outreach-location.ts`). No county is needed. No known state, or another
  country: held. Opt-outs, bounces, customers, confirmed business matches, sender limits and releases are unchanged.
- South Florida businesses keep their county, so existing approvals still match. Elsewhere the approval records the state.
- Preparing someone outside the program's counties never buys an email check. Those wait for step 6.
- Step 7 (`server/services/business-state-lookup.ts`) fills a blank `businesses.state` from saved locations, ZIPs and addresses,
  then from an address on the business's own website where the state and ZIP agree. Facts naming several states are left alone.
  Each attempt is an `audit_logs` row, `business_state_lookup`. It writes no location, so it cannot start a paid check.
- `scripts/certification/test-nationwide-outreach.ts` covers all of this.

## Connected here, and what is not

- The email checks and the readiness report use the saved industry labels when outreach has no industry of its own.
- **Outreach does not read the saved labels.** Such a lead is never reported as ready: its reason is `label_not_in_outreach` or
  `no_sequence`. Connecting them changes who is targeted and is a separate decision.
- `scripts/certification/test-lead-pipeline-end-to-end.ts` runs the whole path twice, first with every setting off.
- There are no screens for these settings yet, only admin routes.
- Migrations 0470, 0472, 0473 and 0474 must be applied before this code runs. 0471 is unused.
