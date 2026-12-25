# Liberty CRM inventory and enrichment

## Boundaries

Work locally from eb1fe89c using existing data only. Keep the CRM independent of campaign enrollment. Preserve original records, manual decisions, opt-outs, suppressions, customer and deal protections, and provider billing history. No production writes, network enrichment, model calls, credit use, email, cap changes, deployment or automatic retries. Prior dashboard totals are baselines to reconcile, never expected test outputs.

## Directory and scoring

Show distinct contacts with any verified affiliation, separating confirmed location, parent only, uncertain and unmatched. Count a contact once, prefer verified branch evidence and retain the parent relationship. Keep historical direct links distinguishable from derived matches. Show snapshot time and failures. Run the same transaction and lock for manual and scheduled refresh. Support the existing selective enrichment profile explicitly without enabling other workers. Check all dependent snapshots for freshness and retain the previous complete set on failure.

Evaluate reviewable contacts and leadership picks as overlapping groups. Require independent corroboration for new associations. A shared corporate domain can support a parent but cannot select a branch. Name, city and state alone remain suggestions. Preserve conflicts for review. Test duplicate people, competing branches, missing evidence, stale results, repeat runs and rollback.

## Industry and domain evidence

Use stored business names, categories, descriptions, source history, website fields and corporate email domains. Normalize and deduplicate evidence, reject generic or directory hosts and preserve provenance. Respect manual labels and existing supported classifications. Distinguish substantiated classifications from suggestions, missing evidence and conflicting signals. Never invent a website or infer that it is live. Report changes by industry with counts of unresolved and excluded records. Test ambiguous names, repeated imports, conflicting categories, chains, shared hosts and unchanged reruns.

## Backlog

Produce an aggregate read-only diagnostic grouped by provider, operation and billing state, age and next action. Reconcile unique operations against the existing control query. Distinguish pending work from unknown billing and hold uncertain requests. Do not replay or release reservations. Separate discovery records by field, business and verified contact linkage, email agreement, policy and prior contact using the live national predicate as the authority. Reconcile every staged row exactly once. Preserve potentially useful evidence for review even where promotion is blocked.

## Verification and handoff

Use local synthetic fixtures and targeted checks only. Compare workers against main and PR 18 for overlap. Report measured results separately from projections. Require a separate decision for any live refresh, data application or release. Do not upload private records or include them in reports.
