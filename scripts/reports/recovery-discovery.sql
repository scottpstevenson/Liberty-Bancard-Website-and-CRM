-- Local snapshot only. Run with psql -X -v ON_ERROR_STOP=1 -f scripts/reports/recovery-discovery.sql.
-- A review proposal cannot authorize a contact, link, validation, billable operation or send.
-- Recheck the existing staged-email-materialization.ts writer's crawl attribution, DBPR,
-- encrypted envelope, current suppression and outcome gates before any future action.
-- This snapshot has neither envelope nor full provenance. No output contains identity data.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='120s';
SET LOCAL lock_timeout='2s';
WITH
-- Mirrors sfp-national-scope.ts domestic. The fixture checks the region list against the source.
regions AS (
 SELECT unnest(string_to_array('AL|ALABAMA|AK|ALASKA|AZ|ARIZONA|AR|ARKANSAS|CA|CALIFORNIA|CO|COLORADO|CT|CONNECTICUT|DE|DELAWARE|DC|DISTRICT OF COLUMBIA|FL|FLORIDA|GA|GEORGIA|HI|HAWAII|ID|IDAHO|IL|ILLINOIS|IN|INDIANA|IA|IOWA|KS|KANSAS|KY|KENTUCKY|LA|LOUISIANA|ME|MAINE|MD|MARYLAND|MA|MASSACHUSETTS|MI|MICHIGAN|MN|MINNESOTA|MS|MISSISSIPPI|MO|MISSOURI|MT|MONTANA|NE|NEBRASKA|NV|NEVADA|NH|NEW HAMPSHIRE|NJ|NEW JERSEY|NM|NEW MEXICO|NY|NEW YORK|NC|NORTH CAROLINA|ND|NORTH DAKOTA|OH|OHIO|OK|OKLAHOMA|OR|OREGON|PA|PENNSYLVANIA|RI|RHODE ISLAND|SC|SOUTH CAROLINA|SD|SOUTH DAKOTA|TN|TENNESSEE|TX|TEXAS|UT|UTAH|VT|VERMONT|VA|VIRGINIA|WA|WASHINGTON|WV|WEST VIRGINIA|WI|WISCONSIN|WY|WYOMING','|')) AS code
), staged AS MATERIALIZED (
 SELECT business_id,contact_id,normalized_value_hash AS token
 FROM free_discovery_candidates WHERE disposition='staged' AND field='email'
), addresses AS MATERIALIZED (
 -- Exact byte order and normalization from stagedScope. Archived rows still block reuse.
 SELECT c.id,c.business_id,
   encode(sha256(convert_to('email','UTF8')||decode('00','hex')||
     convert_to(lower(trim(c.email)),'UTF8')),'hex') token
 FROM contacts c
), gaps AS MATERIALIZED (
 -- Both gap classes necessarily fail stagedScope: it requires an exact mailbox at that business.
 SELECT s.business_id,s.token,count(*) AS observations,
   count(DISTINCT s.contact_id) AS explicit_ids,min(s.contact_id) AS explicit_id,
   CASE WHEN linked.business_id IS NULL THEN 'no linked contact' ELSE 'address absent' END AS gap
 FROM staged s JOIN businesses b ON b.id=s.business_id
 LEFT JOIN (SELECT DISTINCT business_id FROM addresses) linked ON linked.business_id=s.business_id
 WHERE upper(trim(b.state)) IN (SELECT code FROM regions)
   AND upper(trim(b.country)) IN ('US','USA','UNITED STATES','UNITED STATES OF AMERICA')
   AND b.record_class='canonical' AND lower(b.status) NOT IN ('customer','closed','inactive','merged')
   AND EXISTS (SELECT 1 FROM sfp_programs WHERE is_active AND taxonomy_version=2)
   AND NOT EXISTS (SELECT 1 FROM addresses a WHERE a.business_id=s.business_id AND a.token=s.token)
 GROUP BY s.business_id,s.token,linked.business_id
), shared AS (
 -- Count competing claims even outside the review geography and pool.
 SELECT token FROM staged GROUP BY token HAVING count(DISTINCT business_id)>1 OR bool_or(business_id IS NULL)
), aliases AS (
 SELECT token,count(*) copies,min(id) AS contact FROM addresses WHERE token IS NOT NULL GROUP BY token
), company_emails AS (
 SELECT id,encode(sha256(convert_to('email','UTF8')||decode('00','hex')||
   convert_to(lower(trim(main_email)),'UTF8')),'hex') token
 FROM businesses WHERE nullif(trim(main_email),'') IS NOT NULL
), owners AS (
 SELECT token,count(*) company_count,min(id) owner_id FROM company_emails GROUP BY token
), suppressed AS (
 SELECT DISTINCT encode(sha256(convert_to('email','UTF8')||decode('00','hex')||
   convert_to(lower(trim(cs.normalized_email)),'UTF8')),'hex') token
 FROM consent_subjects cs
 LEFT JOIN consent_subject_global_suppressions gs ON gs.subject_id=cs.id AND gs.is_suppressed
 LEFT JOIN consent_subject_channel_states es ON es.subject_id=cs.id AND es.channel='email'
   AND es.permission_state IN ('withdrawn','suppressed')
 WHERE gs.subject_id IS NOT NULL OR es.subject_id IS NOT NULL
), prior AS MATERIALIZED (
 SELECT contact_id,encode(sha256(convert_to('email','UTF8')||decode('00','hex')||
   convert_to(lower(trim(to_address)),'UTF8')),'hex') token
 FROM outbound_send_log WHERE sent_at IS NOT NULL
), protected AS (
 SELECT DISTINCT c.business_id FROM contacts c LEFT JOIN deals d ON d.contact_id=c.id
 WHERE c.business_id IS NOT NULL AND (c.existing_merchant_customer
   OR lower(c.status) IN ('customer','client','won')
   OR (d.contact_id IS NOT NULL AND coalesce(lower(d.stage),'') NOT IN ('lost','closed lost','disqualified')))
), proposals AS (
 SELECT g.*,c.id candidate_contact_id,
 CASE
  WHEN g.token IS NULL OR g.token !~ '^[a-f0-9]{64}$' THEN 'hold: invalid evidence'
  WHEN b.do_not_visit OR EXISTS (SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=b.id AND q.cleared_at IS NULL)
    OR EXISTS (SELECT 1 FROM protected p WHERE p.business_id=b.id)
    THEN 'hold: restricted business or active deal'
  WHEN EXISTS (SELECT 1 FROM suppressed s WHERE s.token=g.token)
    OR EXISTS (SELECT 1 FROM prior p WHERE p.token=g.token)
    THEN 'hold: mailbox suppression or prior send'
  WHEN sh.token IS NOT NULL OR o.company_count>1 OR o.owner_id<>b.id THEN 'hold: competing business'
  WHEN a.copies>1 THEN 'hold: duplicate CRM address'
  WHEN g.explicit_ids>1 OR (g.explicit_id IS NOT NULL AND g.explicit_id IS DISTINCT FROM c.id)
    THEN 'hold: candidate contact mismatch'
  WHEN c.business_id IS NOT NULL THEN 'hold: already linked elsewhere'
  WHEN (c.id IS NOT NULL OR o.owner_id=b.id) AND
    (lower(trim(coalesce(c.email,b.main_email))) ~ '^(no-?reply|donotreply|abuse|postmaster|mailer-daemon|privacy|support|webmaster)@'
     OR length(trim(coalesce(c.email,b.main_email)))>254
     OR trim(coalesce(c.email,b.main_email)) !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')
    THEN 'hold: restricted or malformed mailbox'
  WHEN c.id IS NULL AND o.owner_id=b.id THEN 'review: exact business mailbox without CRM contact'
  WHEN c.id IS NULL THEN 'hold: no stored mailbox corroboration'
  WHEN c.archived_at IS NOT NULL OR c.record_class IS DISTINCT FROM 'production'
    OR c.do_not_contact OR c.do_not_auto_contact OR c.opted_out_email OR c.suppression_reason IS NOT NULL
    OR c.bounced_at IS NOT NULL OR c.bounce_date IS NOT NULL OR c.contact_bounced_at IS NOT NULL
    OR coalesce(c.bounce_status,'none')<>'none' OR c.email_status IN ('invalid','unsafe','bounced','opted_out')
    OR c.opt_out_status='opted_out' OR c.unsubscribe_status='unsubscribed' OR c.complaint_status='reported'
    OR c.existing_merchant_customer OR lower(c.status) IN ('customer','client','won','inactive','merged')
    OR c.last_contacted_at IS NOT NULL OR EXISTS (SELECT 1 FROM prior p WHERE p.contact_id=c.id)
    OR EXISTS (SELECT 1 FROM staff_test_records t WHERE t.source_kind='contact' AND t.source_id=c.id::text)
    OR EXISTS (SELECT 1 FROM deals d WHERE d.contact_id=c.id AND coalesce(lower(d.stage),'') NOT IN ('lost','closed lost','disqualified'))
    THEN 'hold: protected contact'
  WHEN EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.superseded_at IS NULL)
    OR EXISTS (SELECT 1 FROM contact_business_link_dispositions d WHERE d.contact_id=c.id)
    OR EXISTS (SELECT 1 FROM contact_business_link_candidates k WHERE k.contact_id=c.id AND k.business_id<>b.id)
    THEN 'hold: existing decision or competing match'
  WHEN o.owner_id=b.id THEN 'review: unlinked CRM contact and business mailbox agree'
  ELSE 'review: unlinked CRM contact only'
 END tier
 FROM gaps g JOIN businesses b ON b.id=g.business_id
 LEFT JOIN shared sh ON sh.token=g.token LEFT JOIN owners o ON o.token=g.token
 LEFT JOIN aliases a ON a.token=g.token LEFT JOIN contacts c ON c.id=a.contact
)
SELECT gap,tier,sum(observations) staged_rows,
 count(*) FILTER (WHERE token ~ '^[a-f0-9]{64}$') distinct_business_mailboxes,
 count(DISTINCT business_id) businesses,
 sum(sum(observations)) OVER () total_gap_rows
FROM proposals GROUP BY gap,tier ORDER BY 1,2;
ROLLBACK;
