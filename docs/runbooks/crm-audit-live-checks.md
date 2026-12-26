# CRM audit release: read-only database checks

These go with `crm-audit-release.md`. They print counts and record numbers only, and change nothing.

- Live: in Replit open Database, choose **Production**, then the SQL console.
- Development: the same place with **Development** chosen.
- Replit's Shell always uses the development database, so do not use it for a live check.

Run one query at a time.

## 0. Am I on the live database? Compare these counts with the live CRM before trusting anything below.

```sql
SELECT current_database() AS database, (SELECT count(*) FROM contacts) AS contacts, (SELECT count(*) FROM deals) AS deals, (SELECT max(created_at) FROM contacts) AS newest_contact;
```

## 1. Duplicates. BEFORE Publish this must return no rows. Any row means stop.

```sql
SELECT 'merchant_residuals' AS table_name, array_agg(id ORDER BY id) AS duplicate_ids FROM merchant_residuals
 WHERE import_id IS NOT NULL AND merchant_mid IS NOT NULL GROUP BY import_id, merchant_mid HAVING count(*) > 1
UNION ALL
SELECT 'agent_payouts, no partner', array_agg(id ORDER BY id) FROM agent_payouts
 WHERE partner_org_id IS NULL GROUP BY agent_user_id, period_month HAVING count(*) > 1
UNION ALL
SELECT 'agent_payouts, partner', array_agg(id ORDER BY id) FROM agent_payouts
 WHERE partner_org_id IS NOT NULL GROUP BY agent_user_id, period_month, partner_org_id HAVING count(*) > 1;
```

## 2. Merchants to look at BEFORE Publish.

```sql
SELECT DISTINCT 'waiting without approval' AS list, o.deal_id, o.application_id, a.status
  FROM deal_boarding_outbox o LEFT JOIN merchant_applications a ON a.id = o.application_id
 WHERE o.status IN ('pending', 'processing', 'failed') AND a.status IS DISTINCT FROM 'approved'
UNION ALL
SELECT 'approved, but on hold or rejected in the statement check', a.deal_id, a.id, a.status
  FROM merchant_applications a JOIN deals d ON d.id = a.deal_id
  JOIN LATERAL (SELECT coalesce(u.override_action, u.decision) AS decision FROM underwriting_decisions u
                 WHERE u.deal_id IN (d.id, d.sales_deal_id) ORDER BY u.id DESC LIMIT 1) c ON true
 WHERE a.status = 'approved' AND c.decision IN ('hold', 'reject', 'rejected')
   AND coalesce(d.boarding_status, 'not_submitted') IN ('not_submitted', 'queued', 'dead_letter', 'declined')
 ORDER BY 1, 2;
```

## 3. The three rules. Run on DEVELOPMENT before Publish and on LIVE after it: 3 rows each time.

```sql
SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN
 ('merchant_residuals_import_mid_unique', 'agent_payouts_agent_period_no_partner_unique', 'agent_payouts_agent_period_partner_unique') ORDER BY 1;
```

## 4. The new columns and table. Run on DEVELOPMENT before Publish and on LIVE after it: 5 each time.

```sql
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
          AND (table_name, column_name) IN (('residual_imports', 'currency'), ('residual_imports', 'file_sha256'),
                                            ('partners', 'partner_type_before_merge'), ('partner_organizations', 'partner_id')))
     + (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'growth_playbook_entries') AS expect_5;
```
