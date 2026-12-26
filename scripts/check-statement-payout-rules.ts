/** Read-only: says which statement and payout unique rules this database has (migration 0475). Usage: npx tsx scripts/check-statement-payout-rules.ts */
import { pool } from "../server/db";

const RULES = ["merchant_residuals_import_mid_unique", "agent_payouts_agent_period_no_partner_unique", "agent_payouts_agent_period_partner_unique"];
const { rows } = await pool.query("SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ANY($1)", [RULES]);
const found = new Set(rows.map((r: { indexname: string }) => r.indexname));
for (const rule of RULES) console.log(`${found.has(rule) ? "present" : "MISSING"}  ${rule}`);
await pool.end();
process.exitCode = found.size === RULES.length ? 0 : 1;
