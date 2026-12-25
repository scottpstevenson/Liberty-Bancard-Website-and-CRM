/**
 * How many leads could be emailed, in every state and industry, and the one plain reason each other lead is not ready.
 * Read only. The South Florida launch inventory keeps its own rules and numbers; this report never feeds it.
 */
import { sql } from "drizzle-orm";
import { db } from "../db";
import { getActiveSfpOutreachPolicy } from "./cro03/sfp-outreach-policy";
import { nationwideLeadsCte } from "./nationwide-lead-facts";

const rows = (result: any): any[] => result?.rows ?? result ?? [];

export const NATIONWIDE_REASONS: Record<string, string> = {
  not_a_real_record: "Test or unconfirmed record",
  no_email: "No email address",
  email_malformed: "The email address is not written correctly",
  opted_out: "Asked not to be contacted, or marked do not contact",
  bounced: "An earlier email to this address bounced",
  existing_customer: "Already a customer, or has an open deal",
  in_sales_pipeline: "Already being worked in the sales pipeline",
  already_emailed: "Already received the cold emails",
  contact_inactive: "Contact is marked inactive or merged",
  business_closed: "The business is closed, merged or marked do not visit",
  licence_list_source: "Came from the state licence list, which is not used for email",
  outside_us: "The business is outside the United States",
  states_disagree: "The contact and the business are in different states",
  system_mailbox: "Automatic mailbox such as noreply@",
  email_domain_unusable: "The email's domain does not accept mail",
  duplicate_address: "Another contact already uses this email address",
  invalid: "The email check says the address does not exist",
  spam_trap: "The email check found a spam trap",
  abuse: "The email check found someone who reports emails as spam",
  disposable: "The email check found a throwaway address",
  global_suppression: "The address is on ZeroBounce's global do-not-mail list",
  do_not_mail: "The email check says not to email this address",
  failed_reason_not_saved: "Failed an earlier email check. The exact reason was not saved at the time",
  not_linked: "Not linked to a business yet",
  state_unknown: "The state is not known",
  industry_missing: "The industry is not known",
  label_not_in_outreach: "The industry has a live email sequence, but outreach does not use the new industry labels yet",
  no_sequence: "No email sequence is live for this industry",
  shared_inbox: "Shared inbox such as info@. Held until a shared inbox rule is chosen",
  catch_all: "The company accepts all mail, so the address cannot be confirmed",
  unknown: "The email check could not get an answer. It can be tried again later",
  in_progress: "An email check is in progress or waiting to be settled",
  refused: "The email check was held by a safety rule. It is looked at again after a week",
  not_checked: "The email has not been checked yet",
};

export interface NationwideReadinessCell { state: string | null; industry: string | null; leads: number; emails: number; businesses: number; ready: number }

export async function nationwideReadiness() {
  const policy = await getActiveSfpOutreachPolicy();
  const found = rows(await db.execute(sql`WITH ${nationwideLeadsCte({ ttlDays: policy.validationTtlDays })},
    judged AS MATERIALIZED (
      SELECT region,industry,address,linked_business,first_for_address,CASE
        WHEN blocked IS NOT NULL THEN blocked
        WHEN NOT first_for_address THEN 'duplicate_address'
        WHEN checked<>'valid' THEN checked
        WHEN NOT linked THEN 'not_linked'
        WHEN region IS NULL THEN 'state_unknown'
        WHEN industry IS NULL THEN 'industry_missing'
        WHEN checked IS NULL THEN 'not_checked'
        WHEN NOT has_sequence AND industry_has_sequence THEN 'label_not_in_outreach'
        WHEN NOT has_sequence THEN 'no_sequence'
      END AS reason FROM leads)
    SELECT GROUPING(region,industry)::int AS level,GROUPING(reason)::int AS all_reasons,region,industry,reason,count(*)::int AS leads,
      count(*) FILTER(WHERE address IS NOT NULL AND first_for_address)::int AS emails,count(DISTINCT linked_business)::int AS businesses,
      count(*) FILTER(WHERE reason IS NULL)::int AS ready
    FROM judged GROUP BY GROUPING SETS ((),(reason),(region,industry),(region,industry,reason))`));
  const numbers = (r: any) => ({ leads: Number(r.leads), emails: Number(r.emails), businesses: Number(r.businesses), ready: Number(r.ready) });
  const reason = (r: any) => ({ key: String(r.reason), label: NATIONWIDE_REASONS[r.reason] ?? "Held by a safety rule", leads: Number(r.leads) });
  const total = found.find(r => r.level === 3 && r.all_reasons === 1);
  const byCell = found.filter(r => r.level === 0);
  const cells = byCell.filter(r => r.all_reasons === 1)
    .map((r): NationwideReadinessCell => ({ state: r.region, industry: r.industry, ...numbers(r) }))
    .sort((a, b) => b.leads - a.leads);
  const most = (list: ReturnType<typeof reason>[]) => list.sort((a, b) => b.leads - a.leads);
  return {
    generatedAt: new Date().toISOString(),
    note: "Counts use recorded facts. Every person still goes through the full contact rules before any email is sent.",
    totals: total ? numbers(total) : { leads: 0, emails: 0, businesses: 0, ready: 0 },
    reasons: most(found.filter(r => r.level === 3 && r.all_reasons === 0 && r.reason !== null).map(reason)),
    cells,
    cellReasons: byCell.filter(r => r.all_reasons === 0 && r.reason !== null).map(r => ({ state: r.region as string | null, industry: r.industry as string | null, ...reason(r) })),
  };
}
