# Imported contacts to businesses

Status: built and tested on made-up records. Off by default. Not merged, published or run on live data.

## Why
About 152,000 contacts came from four lead files (`100k-lead-file`, `43k-lead-file`, `26k-brands`, `cc-leads-june`).
They have a company website and usually an industry, but no retained original import rows, so the ordinary matcher
always ends at `LEGACY_CONTACT_FIELDS_ONLY`.

## What it does
1. Groups imported contacts by company website.
2. Finds the company's one existing business (by website, a linked colleague, or a name that is unique in the state plus the same city), or creates it.
3. Links the contacts through the existing audited writer, naming the administrator who turned it on.

No provider call, email check, enrollment or send. Do-not-contact and opt-out fields are untouched. Test, archived,
already linked and previously ruled-on contacts are skipped.

## Held for a person, never guessed
Several company names on one website; several businesses on one website; a different name or place; same name at another
street number; a colleague linked elsewhere; a personal mailbox with a name unlike the website; more than 5 office
addresses or 200 people; email and website that disagree.

## Data notes
- The files stored the person's city/state, not the company's. Business location comes only from the company address text.
- Phone was a mobile or a corporate number. It becomes the business phone only when colleagues share it.
- New businesses have `last_source_type='legacy_lead_import'`.

## Industry evidence format
`canonical_source_links` with `source_system='crm'`, `source_type='imported_company_website'`, `stable_key=<website host>`.
`raw_evidence.industryLabels` and `raw_evidence.verticalLabels` are `[{label, contacts}]`, most common first, labels as imported.
`raw_evidence.verification` is `import_derived_not_independently_verified`. No industry is written to the business.

## Controls (administrators)
- `GET /api/admin/imported-company-links/preview?afterContactId=0&limit=2000`: read-only counts, follow `nextCursor`.
- `GET|PUT /api/admin/imported-company-links/automation`: `{enabled, maxCompaniesPerDay}`; setting `contact_import_company_automation_v1`, 500 companies a day by default.
- Runs in the existing `SFP_CONTINUOUS_DISCOVERY` job, after the domain/location step.

## Database change
`0470_contact_company_lookup.sql`: two indexes on `contacts`. Without them each company takes about 0.28 s; with them about 0.013 s
(measured on 160,000 made-up contacts and 100,000 businesses on a laptop).

## Checked
`test-imported-company-links.ts` 83 checks; `test-domain-location-assignment.ts` 60; `test-source-family-business-materialization.ts` 42;
type-check clean.

## Not verified
- Real match, create and held counts: needs the read-only preview on live data after publishing.
- Production speed, and the full CI run.
- What other automatic lanes do with newly created businesses. Check their paid limits before raising the daily limit.
