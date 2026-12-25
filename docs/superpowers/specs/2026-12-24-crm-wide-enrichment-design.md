# CRM-wide enrichment pilot • December 24

## Scope and decision
Build a local, resumable pipeline for canonical businesses, independent of any campaign, enrollment or outreach schedule. Use the existing directory snapshot, historical evidence and CRM provider restrictions. No changes to production, credentials, provider switches, caps, websites or live records. No network searches, crawls, validations or purchases in this release.

## Selection and operations
1. Inventory the whole directory. Hold noncanonical, restricted, quarantined, customer, active-deal, ambiguous and conflicting records. Use known sites and retained evidence before proposing purchases. Group duplicate businesses and keep location and parent evidence separate.
2. Prioritize missing websites with strong identifiers. A place ID, usable business phone or business address gives a way to corroborate a result. Where available, distinguish exact name and geography matches to a unique registry address from operating addresses. Do not send personal registry addresses to a search service. Treat sparse records as a separate review group. Never silently relax eligibility to fill 1,000 slots.
3. Store a deterministic local queue with stable business identity, reason codes, lookup history, outcome and stage. Repeated runs must not create duplicate work. Snapshot gaps in lookup memory, complete customer protection or billing evidence must block live dispatch. Respect existing global spend controls and unresolved provider operations.
4. Support ingestion and matching of retained or simulated search evidence, rejection of directory and competing hosts, cautious classification, contact rematching and merchant scoring. Require independent corroboration and leave uncertain suggestions for review. No automatic outreach or direct production updates.
5. Provide an aggregate before/after report and a cost preflight. Test with synthetic evidence and replay the private snapshot. Keep personal data, credentials and local state out of Git.

## Pilot choice and pricing assumptions
Recommended starting quote is one Serper organic search per business, at most 250 additional organic queries and at most 250 single-result Outscraper Maps records for unresolved cases. At $1 per thousand Serper credits assuming one credit per organic query and $3 per thousand Maps records this models $2 usage for 1,000 businesses. Serper-only models $1.25 with the same retries. An Outscraper-first alternative models $3 for 1,000 records plus $0.25 for 250 organic queries. No retries for ambiguous charges. Requests, records and credits are different units. Confirm provider-specific prices, balances and billing minimums before dispatch. No Places, paid model classification, email finding or validation in this quote. Expose these separately and default them to zero. A separate release and explicit approval would be necessary to enable paid processing.

## Verification and release
Run targeted tests for selection, duplicate prevention, cached evidence, conflict holds, cost ceilings, disabled providers, receipts and safe replay. Keep the candidate local and compare changed paths with PR 18 and the integrated recovery branch. No live scheduler, paid provider calls, production migration, push or publication.
