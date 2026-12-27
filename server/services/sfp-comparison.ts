import type { PoolClient } from "pg";
import { directMessage } from "./sfp-direct";
import { renderSfpLaunchBodyHtml, withSfpFirstEmailLinks, SFP_FIRST_EMAIL_CTA_REVISION, sfpLaunchRenderContext } from "./sfp-launch-render";

export const comparisons = ["staff.mailforge.1227a","staff.mailforge.1227b","staff.mailforge.1227c","staff.mailforge.1227d"];
export const openComparison = () => Date.now() < Date.parse("2026-12-28T05:00:00Z");
export function comparisonCopy(key:string, original:{subject:string;html:string}, nonce:string,
    recipient:Parameters<typeof sfpLaunchRenderContext>[0], campaign:string) {
  const variant = comparisons.indexOf(key);
  if (variant < 0) throw Error("UNKNOWN_COMPARISON");
  if (variant === 0) return {subject:"Maintenance check log - 23 of December",
    html:"<p>Hello, would like to inform that the routine maintenance check has been logged at 23 December 2026 04:02. Services will continue to be fully operational as we approach the holidays.</p>"};
  const short = variant === 2;
  const body = short ? renderSfpLaunchBodyHtml(withSfpFirstEmailLinks(
    "Hi Seed,\n\nWhen you take a deposit or collect the final payment, how much goes to processing fees? Liberty Bancard can break down one statement for free and show you where you could save.",
    1,SFP_FIRST_EMAIL_CTA_REVISION),sfpLaunchRenderContext(recipient)) : original.html;
  const direct = directMessage(body,campaign,nonce,true);
  if (!direct.refs.book || !direct.refs["upload-statement"]) throw Error("MISSING_COMPARISON_LINKS");
  const html = variant === 1 ? direct.html.replace(/(?:Book a call|Request a free statement review):\s*https:\/\/libertybancard\.com\/[^\s<]+/g,"") : direct.html;
  if (variant===1 && /https?:|#sfp=|utm_source/i.test(html)) throw Error("COMPARISON_BODY_HAS_LINK");
  return {subject:short ? "A quick statement review for your business" : original.subject, html};
}

// Called under the seed authorization row lock. Each unique mailbox/variant also
// requires the permanent staff_placement_v1 reservation in the same transaction.
export async function admitComparison(db:PoolClient, sender:string) {
  const clock=await db.query(`SELECT 1 FROM system_settings WHERE key='sfp_delivery_clock:'||$1
    AND NOT (value ? 'hold') AND (value->>'nextAt')::timestamptz<=now() FOR UPDATE`,[sender]);
  if(clock.rowCount!==1) return false;
  const result=await db.query(`WITH seeds AS (
    SELECT value FROM system_settings WHERE starts_with(key,'sfp_seed_test_receipt:')
    AND (value->>'claimedAt')::timestamptz >= now()-interval '24 hours'
  ), logs AS (SELECT lower(from_address) AS sender FROM outbound_send_log
    WHERE channel='email_smtp' AND sent_at>=now()-interval '24 hours')
  SELECT now()<timestamptz '2026-12-28 05:00:00+00'
    AND (SELECT count(*) FROM seeds)+(SELECT count(*) FROM logs WHERE sender=$1)<30
    AND (SELECT count(*) FROM seeds)+(SELECT count(*) FROM logs)<200
    AND NOT EXISTS (SELECT 1 FROM seeds WHERE starts_with(value->>'packageKey','staff.mailforge.1227')
      AND (value->>'state' IS DISTINCT FROM 'sent' OR (value->>'finishedAt') IS NULL
        OR (value->>'finishedAt')::timestamptz > now()-interval '55 seconds')) AS ok`,[sender]);
  return result.rows[0]?.ok===true;
}
