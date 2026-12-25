# Existing-data enrichment plan

1. Test the staged eligibility predicate on synthetic contacts, including rejected links, duplicates, missing ownership, prior deliveries and policy holds. Group results using one reason per row and compare totals to the source query.
2. Test operation counts against the provider control query. Group by provider, work type, state, billing, age and conservative review action. Never retry an operation from this report.
3. Check directory changes against the separate refresh job in draft PR 18. Confirm age and branch classification independently of outreach.
4. Verify the industry and domain report against ambiguous names, shared websites and protected decisions. Review both worker commits and focused tests before combining results locally.
