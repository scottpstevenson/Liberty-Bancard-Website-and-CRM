-- Databases built from the 0109 snapshot never received three unique rules from 0101 and 0104. Confirming a statement
-- and creating payouts both name those rules, so without them both actions fail.
-- Each rule is added only when no stored rows break it. Duplicates are kept and reported, never deleted, and do not
-- stop the release. "scripts/check-statement-payout-rules.ts" lists which rules a database has and
-- counts the duplicates. After cleaning them, run this file again to add a skipped rule. Running it twice is safe.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM merchant_residuals WHERE import_id IS NOT NULL AND merchant_mid IS NOT NULL GROUP BY import_id, merchant_mid HAVING count(*) > 1) THEN
    RAISE WARNING 'merchant_residuals_import_mid_unique was not added: some statement lines are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS merchant_residuals_import_mid_unique
      ON merchant_residuals (import_id, merchant_mid) WHERE import_id IS NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM agent_payouts WHERE partner_org_id IS NULL GROUP BY agent_user_id, period_month HAVING count(*) > 1) THEN
    RAISE WARNING 'agent_payouts_agent_period_no_partner_unique was not added: some payouts are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS agent_payouts_agent_period_no_partner_unique
      ON agent_payouts (agent_user_id, period_month) WHERE partner_org_id IS NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM agent_payouts WHERE partner_org_id IS NOT NULL GROUP BY agent_user_id, period_month, partner_org_id HAVING count(*) > 1) THEN
    RAISE WARNING 'agent_payouts_agent_period_partner_unique was not added: some partner payouts are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS agent_payouts_agent_period_partner_unique
      ON agent_payouts (agent_user_id, period_month, partner_org_id) WHERE partner_org_id IS NOT NULL;
  END IF;
END $$;
