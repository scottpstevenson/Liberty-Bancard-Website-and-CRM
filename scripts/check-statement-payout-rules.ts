/**
 * Checks the database in DATABASE_URL. In Replit's Shell that is DEVELOPMENT, never the live one. For the live database
 * use docs/runbooks/crm-audit-live-checks.sql. Read-only: it changes nothing and prints record numbers only.
 * Steps for each result: docs/runbooks/crm-audit-release.md. Usage: npx tsx scripts/check-statement-payout-rules.ts
 */
import { pool } from "../server/db";

const RULES = [
  { name: "merchant_residuals_import_mid_unique", table: "merchant_residuals", keys: "import_id, merchant_mid", where: "import_id IS NOT NULL AND merchant_mid IS NOT NULL" },
  { name: "agent_payouts_agent_period_no_partner_unique", table: "agent_payouts", keys: "agent_user_id, period_month", where: "partner_org_id IS NULL" },
  { name: "agent_payouts_agent_period_partner_unique", table: "agent_payouts", keys: "agent_user_id, period_month, partner_org_id", where: "partner_org_id IS NOT NULL" },
];
const client = await pool.connect();
let blocked = false, missing = 0;
try {
  await client.query("BEGIN READ ONLY");
  const { rows: found } = await client.query("SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ANY($1)", [RULES.map((rule) => rule.name)]);
  for (const rule of RULES) {
    const present = found.some((row) => row.indexname === rule.name);
    if (!present) missing++;
    const { rows: groups } = await client.query(`SELECT array_agg(id ORDER BY id) AS ids FROM ${rule.table} WHERE ${rule.where} GROUP BY ${rule.keys} HAVING count(*) > 1 ORDER BY min(id)`);
    if (groups.length) blocked = true;
    console.log(`${present ? "present" : "missing"}  ${rule.name}: ${groups.length} set(s) of duplicates`);
    for (const group of groups.slice(0, 50)) console.log(`         ${rule.table} ids ${group.ids.join(", ")}`);
    if (groups.length > 50) console.log(`         and ${groups.length - 50} more`);
  }

  const list = async (title: string, query: string) => {
    const { rows } = await client.query(query);
    console.log(`\n${title}: ${rows.length}`);
    for (const row of rows) console.log(`         deal ${row.deal_id}, application ${row.application_id ?? "none"} (${row.status ?? "no application"})`);
  };
  await list("Waiting to go to the processor without Liberty's approval (these will stop and need attention)", `
    SELECT DISTINCT o.deal_id, o.application_id, a.status FROM deal_boarding_outbox o LEFT JOIN merchant_applications a ON a.id = o.application_id
    WHERE o.status IN ('pending', 'processing', 'failed') AND a.status IS DISTINCT FROM 'approved' ORDER BY o.deal_id`);
  await list("Approved, not sent yet, and on hold or rejected in the statement check (no longer blocked; look at each)", `
    SELECT a.deal_id, a.id AS application_id, a.status FROM merchant_applications a JOIN deals d ON d.id = a.deal_id
    JOIN LATERAL (SELECT coalesce(u.override_action, u.decision) AS decision FROM underwriting_decisions u WHERE u.deal_id IN (d.id, d.sales_deal_id) ORDER BY u.id DESC LIMIT 1) c ON true
    WHERE a.status = 'approved' AND c.decision IN ('hold', 'reject', 'rejected')
      AND coalesce(d.boarding_status, 'not_submitted') IN ('not_submitted', 'queued', 'dead_letter', 'declined') ORDER BY a.deal_id`);
  await client.query("ROLLBACK");
} finally { client.release(); await pool.end(); }
console.log(blocked ? "\nSTOP: clean the duplicates before publishing." : `\nNo duplicates.${missing ? " Publishing can add the missing rules." : ""}`);
process.exitCode = blocked ? 1 : 0;
