# Liberty CRM contact classification and review priority

## Scope

Use one isolated outreach branch. First deliver a read-only analysis of the entire CRM independent of SFP. Later work covers Mailforge routing, industry-specific outreach copy and a dry-run automation pipeline. Keep these stages independent. No publication, production writes, paid lookups, scraping, external models, validation, enrollment, sending, cap or configuration changes.

## Decision

Build a separate read-only report over existing directory and merchant evidence. Replacing the saved scoring model now would disrupt the redesign. A single blended score could allow high volume to outweigh a bad identity match. Preserve the existing 0–100 merchant score and 0–100 identity score separately, with visible components, evidence dates and reasons.

## Classification

Start with every contact, including archived and unscored rows. Join saved evidence by record kind and ID. Count canonical businesses separately, including those lacking contacts. Show unmatched, parent-only, verified branch and uncertain identities separately. Never infer a local branch from a parent. Keep unknown industries and conflicting evidence explicit. No name-only joins. Mark missing or stale evidence for review. Use only stored data, distinguishing recorded volume from estimates and existing validation from unknown status.

## Review order

Apply exclusions before ranking. Preserve existing customer, open deal, unsubscribe, suppression, bounce, shared mailbox, synthetic, inactive and conflict restrictions. Hold prior outreach and unresolved eligibility separately. Never treat a score as permission to email. Within reviewable contacts, show one preferred contact per verified business, hold duplicates and show alternatives. Keep separate branches distinct and avoid repeated mailboxes. Rank by merchant score, identity score and stable contact ID. Report geography separately without filtering to Florida.

## Verification and output

Run focused disposable Postgres fixtures for blocked high scorers, stale evidence, absent snapshots, shared domains, conflicting industries, parent versus branch, duplicate mailboxes and ties. Reconcile total contacts against mutually exclusive categories. Report score distributions, industry, state, evidence gaps and unique businesses. An authorized production comparison uses aggregate SELECTs only, with no contact exports. If the saved sources are incomplete, show coverage and gaps explicitly. Keep all outputs advisory.

## Later stages

Compare actual SMTP route evidence and provider responses before considering port changes. Prepare industry-specific message previews with existing links and branding. Simulate discovery through review with no provider or worker dispatch. Reconcile with the final redesign before any release.

## Reading the report

Run the single SELECT in `scripts/reports/crm-contact-priority.sql` using a read-only connection. The report reads the last saved scores. It neither refreshes the directory nor authorizes outreach. Run `bash scripts/certification/run-crm-contact-priority.sh` locally for the disposable Postgres check.

Each entry uses pipes between fields. Totals give contacts, scored contacts, preferred contacts and distinct contact IDs. Businesses give distinct business groups, groups linked to a contact, groups with a preferred contact and groups without a linked contact. Parent-only affiliations do not establish a location.

Other rows give the category, contact count, scored count, preferred count and preferred count with a valid email result dated within 90 days. Each dimension covers all contacts. Bucket is the first applicable hold or ranking outcome. Merchant and identity bands show their lower bounds, with 80 including scores through 100. Unscored is separate. Evidence older than seven days or changed since scoring needs review. A preferred contact can still lack email validation.
