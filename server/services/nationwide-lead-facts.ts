/**
 * One read-only description of every lead in the country: where its business is, what it does, what is known about its
 * email address, and what keeps it from being checked or emailed. The estimate, the paid runner and the readiness
 * report all read these same facts, so they cannot disagree. It allows no send and spends nothing.
 */
import { sql, type SQL } from "drizzle-orm";
import { ACTIVE_PIPELINE_TAG } from "@shared/schema";
import { contactTargetVerticalSql } from "@shared/contact-vertical-taxonomy";
import { effectiveBusinessVerticalSql } from "@shared/effective-vertical";
import { mailboxKindSql } from "@shared/email-check-labels";
import { boundVerticalsCte } from "./canonical-enrichment-backlog";
import { businessHasDbprLineageSql } from "./dbpr";
import { NATIONWIDE_CHECK_PURPOSE } from "./provider-readiness-control";
import { region, usStates } from "./sfp-national-scope";

/** An unknown answer is not paid for again before this many days. */
export const UNKNOWN_RECHECK_DAYS = 30;
/** An address the paid step refused is left alone for this many days, so it cannot crowd out others. */
export const REFUSED_HOLD_DAYS = 7;

const address = (column: string) => sql.raw(`lower(trim(${column}))`);
const stateMap = sql.raw(`'${JSON.stringify(usStates)}'::jsonb`);

/**
 * WITH-list ending in `leads`: one row per contact that is not archived.
 * `blocked`  first plain reason that rules the lead out whatever its email check says
 * `checked`  what is already known about the address (null: nothing current, so it could be checked)
 * `grp`      best-first group, 1 is best (see EMAIL_CHECK_GROUPS)
 * `industry`          the industry outreach uses, else the saved industry label (business_industries)
 * `has_sequence`      outreach itself would match this lead to a live sequence today
 * `industry_has_sequence`  a live sequence exists for `industry`, even if outreach does not read the saved label yet
 */
export function nationwideLeadsCte(input: { ttlDays: number; contactId?: number }): SQL {
  const mine = input.contactId === undefined ? null
    : sql`(SELECT lower(trim(only_c.email)) FROM contacts only_c WHERE only_c.id=${input.contactId})`;
  const only = (column: string) => mine ? sql`AND ${address(column)}=${mine}` : sql``;
  const onlyToken = (column: string) => mine
    ? sql`AND ${sql.raw(column)}=encode(sha256(convert_to(${mine},'UTF8')),'hex')` : sql``;
  const ttl = sql`(${input.ttlDays}::text||' days')::interval`;
  return sql`${boundVerticalsCte()},
  scope AS MATERIALIZED (
    SELECT c.id,c.business_id,NULLIF(${address("c.email")},'') AS address,
      encode(sha256(convert_to(${address("c.email")},'UTF8')),'hex') AS token,
      c.record_class,c.email_mutation_generation AS generation,c.website,
      (${stateMap}->>upper(trim(c.state))) AS contact_region,
      ${sql.raw(contactTargetVerticalSql("c.vertical"))} AS contact_industry,
      COALESCE(${ACTIVE_PIPELINE_TAG}=ANY(c.tags),FALSE) AS in_pipeline,
      (COALESCE(c.existing_merchant_customer,FALSE) OR lower(COALESCE(c.status,'')) IN ('customer','client','won')) AS customer,
      lower(COALESCE(c.status,'')) IN ('inactive','merged') AS inactive,
      (SELECT d.business_id FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.superseded_at IS NULL
        AND d.decision='verified' AND d.business_id=c.business_id) AS linked_business
    FROM contacts c WHERE c.archived_at IS NULL ${only("c.email")}
  ),
  held_addresses AS MATERIALIZED (
    -- One bad fact on any contact, archived ones included, holds the address everywhere.
    SELECT address,bool_or(opted_out) opted_out,bool_or(bounced) bounced,bool_or(failed) failed FROM (
      SELECT ${address("h.email")} AS address,
        (COALESCE(h.do_not_contact,FALSE) OR COALESCE(h.do_not_auto_contact,FALSE) OR COALESCE(h.opted_out_email,FALSE)
          OR h.suppression_reason IS NOT NULL OR COALESCE(h.opt_out_status,'')='opted_out'
          OR COALESCE(h.unsubscribe_status,'')='unsubscribed' OR COALESCE(h.complaint_status,'')='reported'
          OR h.email_status='opted_out') AS opted_out,
        (COALESCE(h.bounce_status,'none')<>'none' OR h.bounced_at IS NOT NULL OR h.contact_bounced_at IS NOT NULL
          OR h.bounce_date IS NOT NULL OR h.email_status='bounced') AS bounced,
        h.email_status IN ('invalid','unsafe') AS failed
      FROM contacts h WHERE h.email IS NOT NULL ${only("h.email")}
      UNION ALL
      SELECT ${address("cs.normalized_email")},TRUE,FALSE,FALSE FROM consent_subjects cs
       WHERE cs.normalized_email IS NOT NULL ${only("cs.normalized_email")} AND (
         EXISTS(SELECT 1 FROM consent_subject_global_suppressions gs WHERE gs.subject_id=cs.id AND gs.is_suppressed)
         OR EXISTS(SELECT 1 FROM consent_subject_channel_states es WHERE es.subject_id=cs.id AND es.channel='email'
           AND es.permission_state IN ('withdrawn','suppressed')))
      UNION ALL
      SELECT ${address("l.to_address")},FALSE,TRUE,FALSE FROM outbound_send_log l
       WHERE l.channel LIKE 'email%' AND l.status='bounced' ${only("l.to_address")}
    ) facts WHERE opted_out OR bounced OR failed GROUP BY address
  ),
  emailed AS MATERIALIZED (
    SELECT DISTINCT ${address("l.to_address")} AS address FROM outbound_send_log l
      JOIN follow_up_sequences q ON q.id=l.sequence_id
     WHERE q.sequence_family LIKE 'sfp-v2-cold-%' AND l.sent_at IS NOT NULL ${only("l.to_address")}
  ),
  receipts AS MATERIALIZED (
    SELECT DISTINCT ON (po.email_token_hash) po.email_token_hash AS token,COALESCE(saved.label,
        CASE WHEN po.outcome='valid' THEN 'valid' ELSE 'failed_reason_not_saved' END) AS result
      FROM provider_observations po
      JOIN provider_operations op ON op.id=po.operation_id AND op.state='completed' AND op.provider='zerobounce'
      LEFT JOIN email_check_results saved ON saved.operation_id=po.operation_id
     WHERE po.provider='zerobounce' AND po.retryable=FALSE AND po.outcome IN ('valid','invalid')
       AND po.subject_type IN ('business','contact') AND po.observed_at<=now()
       AND LEAST(COALESCE(po.expires_at,po.observed_at+${ttl}),po.observed_at+${ttl})>now() ${onlyToken("po.email_token_hash")}
     ORDER BY po.email_token_hash,po.observed_at DESC
  ),
  saved_labels AS MATERIALIZED (
    SELECT DISTINCT ON (r.email_token_hash) r.email_token_hash AS token,r.label,r.checked_at FROM email_check_results r
     WHERE r.checked_at>now()-${ttl} ${onlyToken("r.email_token_hash")} ORDER BY r.email_token_hash,r.checked_at DESC
  ),
  open_checks AS MATERIALIZED (
    SELECT a.email_token_hash AS token FROM canonical_address_validation_claims a
     WHERE a.claim_token IS NOT NULL ${onlyToken("a.email_token_hash")}
       AND (a.lease_expires_at>clock_timestamp() OR a.dispatched_at IS NOT NULL)
  ),
  refused AS MATERIALIZED (
    SELECT DISTINCT i.normalized_email_token_hash AS token FROM validation_intents i
     WHERE i.purpose=${NATIONWIDE_CHECK_PURPOSE} AND i.state='blocked'
       AND i.updated_at>now()-make_interval(days=>${REFUSED_HOLD_DAYS}) ${onlyToken("i.normalized_email_token_hash")}
  ),
  linked_businesses AS MATERIALIZED (
    SELECT b.id,${region} AS region,NULLIF(trim(b.state),'') IS NULL AS state_missing,
      COALESCE(NULLIF(upper(trim(b.country)),''),'US') NOT IN ('US','USA','UNITED STATES','UNITED STATES OF AMERICA') AS foreign_country,
      (b.record_class<>'canonical' OR lower(COALESCE(b.status,'')) IN ('closed','inactive','merged')
        OR COALESCE(b.do_not_visit,FALSE)) AS closed,
      (lower(COALESCE(b.status,''))='customer'
        OR EXISTS(SELECT 1 FROM sdr_merchants m WHERE m.business_id=b.id AND m.existing_customer_flag)
        OR EXISTS(SELECT 1 FROM deals deal JOIN contacts deal_contact ON deal_contact.id=deal.contact_id
          WHERE deal_contact.business_id=b.id AND lower(deal.stage) NOT IN ('lost','closed lost','disqualified'))) AS customer,
      EXISTS(SELECT 1 FROM sdr_merchants m WHERE m.business_id=b.id AND m.do_not_contact_flag) AS opted_out,
      ${businessHasDbprLineageSql(sql`b.id`)} AS licence_source,b.website_domain,
      ${sql.raw(effectiveBusinessVerticalSql("b"))} AS outreach_industry,
      COALESCE(${sql.raw(contactTargetVerticalSql("label.industry"))},CASE WHEN label.industry='Other' THEN label.specialty ELSE label.industry END) AS saved_industry
    FROM businesses b LEFT JOIN business_industries label ON label.business_id=b.id AND label.status='assigned'
    WHERE b.id IN (SELECT linked_business FROM scope WHERE linked_business IS NOT NULL)
  ),
  described AS (
    SELECT s.id,s.business_id,s.linked_business,s.address,s.token,s.generation,b.id IS NOT NULL AS linked,
      COALESCE(b.region,CASE WHEN b.id IS NULL OR b.state_missing THEN s.contact_region END) AS region,
      CASE WHEN b.id IS NULL THEN s.contact_industry ELSE b.outreach_industry END AS outreach_industry,
      CASE WHEN b.id IS NULL THEN s.contact_industry ELSE COALESCE(b.outreach_industry,b.saved_industry) END AS industry,
      ${sql.raw(mailboxKindSql("s.address", "COALESCE(b.website_domain,s.website)"))} AS kind,
      COALESCE(pf.status='a_only',FALSE) AS weak_domain,
      CASE
        WHEN s.record_class<>'production' THEN 'not_a_real_record'
        WHEN s.address IS NULL THEN 'no_email'
        WHEN s.address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR pf.status='bad_syntax' THEN 'email_malformed'
        WHEN COALESCE(held.opted_out,FALSE) OR COALESCE(b.opted_out,FALSE) THEN 'opted_out'
        WHEN COALESCE(held.bounced,FALSE) THEN 'bounced'
        WHEN bool_or(s.customer OR COALESCE(b.customer,FALSE)) OVER (PARTITION BY s.address) THEN 'existing_customer'
        WHEN bool_or(s.in_pipeline) OVER (PARTITION BY s.address) THEN 'in_sales_pipeline'
        WHEN emailed.address IS NOT NULL THEN 'already_emailed'
        WHEN s.inactive THEN 'contact_inactive'
        WHEN COALESCE(b.closed,FALSE) THEN 'business_closed'
        WHEN COALESCE(b.licence_source,FALSE) THEN 'licence_list_source'
        WHEN COALESCE(b.foreign_country,FALSE) THEN 'outside_us'
        WHEN b.region IS NOT NULL AND s.contact_region IS NOT NULL AND b.region<>s.contact_region THEN 'states_disagree'
        WHEN ${sql.raw(mailboxKindSql("s.address", "''"))}='system' THEN 'system_mailbox'
        WHEN pf.status IN ('dead_domain','disposable') THEN 'email_domain_unusable'
      END AS blocked,
      CASE
        WHEN r.result IS NOT NULL THEN r.result
        WHEN lab.label NOT IN ('valid','unknown') THEN lab.label
        WHEN COALESCE(held.failed,FALSE) THEN 'failed_reason_not_saved'
        WHEN lab.label='unknown' AND lab.checked_at>now()-make_interval(days=>${UNKNOWN_RECHECK_DAYS}) THEN 'unknown'
        WHEN busy.token IS NOT NULL THEN 'in_progress'
        WHEN refused.token IS NOT NULL THEN 'refused'
      END AS checked
    FROM scope s
    LEFT JOIN linked_businesses b ON b.id=s.linked_business
    LEFT JOIN held_addresses held ON held.address=s.address
    LEFT JOIN emailed ON emailed.address=s.address
    LEFT JOIN receipts r ON r.token=s.token
    LEFT JOIN saved_labels lab ON lab.token=s.token
    LEFT JOIN open_checks busy ON busy.token=s.token
    LEFT JOIN refused ON refused.token=s.token
    LEFT JOIN contact_email_prefilter pf ON pf.contact_id=s.id AND pf.email_token_hash=s.token
  ),
  grouped AS (
    SELECT d.*,CASE
        WHEN NOT linked THEN CASE WHEN kind='shared' THEN 10 ELSE 9 END
        WHEN kind='shared' THEN 8
        WHEN region IS NULL THEN 7
        ELSE CASE kind WHEN 'website_match' THEN 1 WHEN 'personal' THEN 2 ELSE 3 END
          + CASE WHEN industry IS NULL THEN 3 ELSE 0 END
      END AS grp FROM described d
  ),
  leads AS (
    SELECT g.*,COALESCE(outreach_industry IN (SELECT vertical FROM bound_verticals),FALSE) AS has_sequence,
      COALESCE(industry IN (SELECT vertical FROM bound_verticals),FALSE) AS industry_has_sequence,
      -- The same address on several contacts is one check and one lead: the best-placed contact keeps it.
      address IS NULL OR row_number() OVER (PARTITION BY address ORDER BY blocked IS NOT NULL,grp,id)=1 AS first_for_address
    FROM grouped g
  )`;
}

/** Leads whose address could be bought now. `leads` must be in scope. */
export const checkableLead = sql`blocked IS NULL AND checked IS NULL AND first_for_address`;
