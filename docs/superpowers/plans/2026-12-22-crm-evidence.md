# CRM evidence correction
1. Reconcile production CRM columns, prior decisions, retained Sunbiz evidence, safety counters and baseline using aggregate reads.
2. Extend scripts/certification/test-crm-directory.ts and its SQL fixture with registry, industry, conflict, ambiguity and exclusion cases. Run isolated PostgreSQL checks.
3. Add reversible v2 snapshots in server/services/crm-directory.ts and merchant-opportunities.ts, switch admin routes and label the evidence in the dashboard. Preserve source data and v1. Test reload, integrity and uniqueness.
4. Publish through GitHub and Replit. Activate once, compare totals by industry and match type against v1, verify no provider dispatches or active enrollment changes.
