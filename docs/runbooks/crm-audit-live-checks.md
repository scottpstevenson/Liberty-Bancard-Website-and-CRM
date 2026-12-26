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

## 4. The new columns and table. Run on DEVELOPMENT before Publish and on LIVE after it: 6 each time.

```sql
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
          AND (table_name, column_name) IN (('residual_imports', 'currency'), ('residual_imports', 'file_sha256'), ('residual_imports', 'overlap_choice'),
                                            ('partners', 'partner_type_before_merge'), ('partner_organizations', 'partner_id')))
     + (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'growth_playbook_entries') AS expect_6;
```

## 5. Interrupted sends. BEFORE Publish: expect 0.

```sql
SELECT count(*) AS expect_0 FROM deal_boarding_outbox WHERE last_error = 'DISPATCH_STARTED' AND status IN ('pending', 'processing', 'failed');
```

## 6. Links between sign-ins and merchants to look at. BEFORE Publish, and once more after it.

It shows ids only. Each row is a merchant sign-in, or a link between a sign-in and a merchant, that does not look like one person with one matching merchant. `profiles` and `most_links_to_one_contact` should be 1 and the other columns false. `email_differs` alone can be fine, for example when a merchant signs in with a second address.

```sql
SELECT u.id AS login_id, u.role IS DISTINCT FROM 'merchant' AS other_role, count(p.id) AS profiles, array_agg(p.id) FILTER (WHERE p.id IS NOT NULL) AS profile_ids,
       max(p.links_to_contact) AS most_links_to_one_contact,
       coalesce(bool_or(p.id IS NOT NULL AND p.contact_id IS NULL), false) AS no_contact,
       coalesce(bool_or(d.id IS NOT NULL AND d.contact_id IS DISTINCT FROM p.contact_id), false) AS deal_has_other_contact,
       coalesce(bool_or(c.id IS NOT NULL AND lower(btrim(u.email)) IS DISTINCT FROM lower(btrim(c.email))), false) AS email_differs
  FROM users u
  LEFT JOIN (SELECT m.*, CASE WHEN m.contact_id IS NOT NULL THEN count(*) OVER (PARTITION BY m.contact_id) END AS links_to_contact FROM merchant_profiles m) p ON p.user_id = u.id
  LEFT JOIN contacts c ON c.id = p.contact_id LEFT JOIN deals d ON d.id = p.deal_id
 WHERE u.role = 'merchant' OR p.id IS NOT NULL
 GROUP BY u.id
HAVING u.role IS DISTINCT FROM 'merchant' OR count(p.id) <> 1 OR max(p.links_to_contact) > 1 OR bool_or(p.contact_id IS NULL)
    OR bool_or(d.id IS NOT NULL AND d.contact_id IS DISTINCT FROM p.contact_id)
    OR bool_or(c.id IS NOT NULL AND lower(btrim(u.email)) IS DISTINCT FROM lower(btrim(c.email)))
 ORDER BY 1;
```

## 7. Second statements with the same merchant accounts. BEFORE Publish.

Each row is a confirmed statement that shares accounts with an earlier one of its month.

```sql
SELECT later.month, later.id AS statement_id, array_agg(DISTINCT earlier.id) AS earlier_statement_ids,
       count(DISTINCT lower(trim(a.merchant_mid))) AS shared_accounts
  FROM residual_imports later
  JOIN residual_imports earlier ON earlier.month = later.month AND earlier.status = 'confirmed'
   AND (coalesce(earlier.confirmed_at, earlier.created_at), earlier.id) < (coalesce(later.confirmed_at, later.created_at), later.id)
  JOIN merchant_residuals a ON a.import_id = later.id AND nullif(trim(a.merchant_mid), '') IS NOT NULL
  JOIN merchant_residuals b ON b.import_id = earlier.id AND lower(trim(b.merchant_mid)) = lower(trim(a.merchant_mid))
 WHERE later.status = 'confirmed'
 GROUP BY later.month, later.id ORDER BY 1, 2;
```
