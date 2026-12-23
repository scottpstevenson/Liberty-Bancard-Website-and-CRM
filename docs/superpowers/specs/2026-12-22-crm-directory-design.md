# Permanent CRM directory and saved scores
December 22, 2026 • All industries and regions

## Scope
Build a durable directory inside Liberty's PostgreSQL database. Reconcile all business and contact rows, retaining archived, unknown and test counts separately. No campaign membership, sender configuration, geography or industry gate affects identity or scoring. Reuse the reviewed CRM-wide evidence tiers. No validation, enrichment, enrollment, messages or cap changes.

## Identity
Use saved groups with a representative and preserved membership. Existing verified relationships remain authoritative. Shared websites are brand clues only. Keep locations distinct, hold conflicting evidence and store unconfirmed organizations as provisional. Use name, site, state and location evidence where available. Record potential duplicates by normalized address and company identity. Only collapse defensible duplicates in the directory, preserving original IDs, history and opt-outs. Destructive merges could move consent and deal history. A transient report would lose decisions on refresh.

## Scores and access
Save contact and company scores, evidence, review reason, source ID, rule version and timestamp. Separate a score from permission to contact. Derive one ranked contact per company and a separate one-per-site comparison. Expose a restricted CRM inventory summary and drill-down. Support repeatable refreshes for imports and updates, with a single consistent snapshot, no overlapping jobs and no partial published generation.

## Rollout
Test synthetic duplicates, ambiguous locations, conflicts, suppressed aliases, coverage, repeat runs and recovery locally. Apply only the additive directory objects and run the backfill in production after confirming target and safeguards. Verify saved counts in a separate read and compare provider dispatches, active enrollments and caps. Rollback disables the directory reader and leaves original records intact. Keep app release separate unless requested. No silent promotion of unverified links or auto-merge of raw contacts.
