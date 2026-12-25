import {pathToFileURL} from 'node:url';
export const reports = {
  "business-snapshot": String.raw`-- Internal input for the local classifier only. Never print the rows to logs.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '120s';
SET LOCAL lock_timeout = '2s';
SELECT json_build_object('type','inventory','schemaVersion',1,
 'snapshotAt',to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'expectedBusinesses',count(*)) FROM businesses;
WITH merchants AS (
 SELECT business_id, count(DISTINCT lower(trim(vertical))) FILTER
   (WHERE manual_vertical_override AND nullif(trim(vertical),'') IS NOT NULL) AS overrides,
   min(trim(vertical)) FILTER (WHERE manual_vertical_override AND nullif(trim(vertical),'') IS NOT NULL) AS manual
 FROM sdr_merchants WHERE business_id IS NOT NULL GROUP BY business_id
), retained AS (
 SELECT m.*,
   length(trim(b.canonical_name))>=5 AND lower(trim(m.business_name))=lower(trim(b.canonical_name))
   AND lower(trim(m.city))=nullif(lower(trim(b.city)),'')
   AND upper(trim(m.state))=nullif(upper(trim(b.state)),'')
   AND regexp_replace(m.main_phone,'[^0-9]','','g')=regexp_replace(b.main_phone,'[^0-9]','','g')
   AND regexp_replace(b.main_phone,'[^0-9]','','g') ~ '^1?[2-9][0-9]{2}[2-9][0-9]{6}$'
   AND nullif(trim(m.source_ref),'') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=b.id AND q.cleared_at IS NULL)
   AS corroborated
 FROM sdr_merchants m JOIN businesses b ON b.id=m.business_id
), registry AS (
 -- Same identity criteria as the directory, evaluated on this snapshot rather than a stale view.
 -- These registry labels are inferred and can never independently establish an industry.
 SELECT a.business_id,lower(trim(s.vertical)) AS label,min(s.id) AS entity_id
 FROM sunbiz_bootstrap_claims a JOIN sunbiz_entities s ON s.id=a.sunbiz_entity_id
 JOIN businesses b ON b.id=a.business_id
 WHERE a.status IN ('created','matched_existing') AND b.record_class='canonical'
 AND NOT coalesce(b.do_not_visit,false)
 AND lower(trim(s.entity_name))=nullif(lower(trim(b.canonical_name)),'')
 AND lower(trim(s.principal_city))=nullif(lower(trim(b.city)),'')
 AND upper(trim(s.principal_state))=nullif(upper(trim(b.state)),'')
 AND nullif(trim(s.vertical),'') IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=b.id AND q.cleared_at IS NULL)
 GROUP BY a.business_id,lower(trim(s.vertical))
), linked AS MATERIALIZED (
 SELECT c.business_id,c.email,c.website
 FROM contacts c JOIN businesses b ON b.id=c.business_id
 WHERE c.archived_at IS NULL AND c.record_class='production' AND NOT coalesce(b.do_not_visit,false)
 AND NOT EXISTS (SELECT 1 FROM sfp_identity_quarantines q WHERE q.business_id=c.business_id AND q.cleared_at IS NULL)
 AND NOT EXISTS (SELECT 1 FROM staff_test_records t WHERE t.source_kind IN ('contacts','contact') AND t.source_id=c.id::text)
 AND NOT EXISTS (SELECT 1 FROM contact_business_link_dispositions p WHERE p.contact_id=c.id AND p.outcome='awaiting_review')
 AND NOT (lower(btrim(concat_ws(' ',c.first_name,c.last_name)))='liberty qatest'
     AND lower(coalesce(c.email,'')) ~ '^no-email-[0-9a-f-]+@no-email[.]libertybancard[.]internal$'
     AND right(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'),7) ~ '^55501[0-9]{2}$')
 AND EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.business_id=c.business_id
  AND d.decision='verified' AND d.superseded_at IS NULL)
 AND NOT EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.superseded_at IS NULL
  AND (d.business_id IS DISTINCT FROM c.business_id OR d.decision IS DISTINCT FROM 'verified'))
), facts AS (
 SELECT m.business_id,t.kind,t.value,'source_history' AS source,'merchant-'||m.id||'-'||t.field AS ref,m.corroborated
 FROM retained m CROSS JOIN LATERAL (VALUES
  ('category','vertical',m.vertical),('category','subvertical',m.subvertical),
  ('website','website',regexp_replace(trim(m.website), '[?#].*$', '')),('website','domain',regexp_replace(trim(m.domain), '[?#].*$', ''))
 ) t(kind,field,value) WHERE business_id IS NOT NULL
 UNION ALL
 SELECT b.id,'category',v.value,'business_record','business-'||b.id||'-'||v.field,false
 FROM businesses b CROSS JOIN LATERAL (VALUES ('vertical',b.vertical),('sub_vertical',b.sub_vertical)) v(field,value)
 UNION ALL
 SELECT c.business_id,'corporate_email_domain',lower(split_part(trim(c.email),'@',2)),'corporate_email','linked-contact-domain',false
 FROM linked c WHERE c.email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
 UNION ALL
 SELECT c.business_id,'website',lower(substring(trim(c.website) from '(?i)^(?:https?://)?([^/?#[:space:]]+)')),
  'linked_website','linked-contact-website',false
 FROM linked c
 WHERE c.website IS NOT NULL AND trim(c.website) !~* '^(?!https?://)[a-z][a-z0-9+.-]*://'
 UNION ALL
 SELECT business_id,'category',CASE label WHEN 'auto' THEN 'automotive' WHEN 'legal' THEN 'legal services' ELSE label END,
  'sunbiz','registry-'||entity_id,false
 FROM registry
 UNION ALL
 SELECT b.id,'corporate_email_domain',lower(split_part(trim(b.main_email),'@',2)),'corporate_email','business-domain',false
 FROM businesses b WHERE b.main_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
), grouped AS (
 SELECT f.business_id,jsonb_agg(DISTINCT jsonb_build_object('kind',kind,'value',trim(value),
   'source',source,'sourceRef',ref,'proofRefs',CASE WHEN corroborated
     THEN jsonb_build_array(ref||'-name-city-state',ref||'-phone') ELSE '[]'::jsonb END,
   'binding',CASE WHEN m.overrides>1 AND kind='category' THEN 'conflicting' WHEN corroborated THEN 'verified' ELSE 'unverified' END)) AS evidence
 FROM facts f LEFT JOIN merchants m USING(business_id)
 WHERE nullif(trim(value),'') IS NOT NULL AND value NOT LIKE '%@%'
 GROUP BY f.business_id
)
SELECT json_build_object('type','business','businessId',b.id::text,'recordClass',b.record_class,
 'storedVerticalStatus',CASE WHEN b.effective_vertical_status IN ('missing','unresolved','conflicting','mapped','excluded')
  THEN b.effective_vertical_status WHEN b.effective_vertical_status IS NULL THEN 'unset' ELSE 'other' END,
 'name',b.canonical_name,'industryPrimary',b.industry_primary,'industrySecondary',b.industry_secondary,
 'website',regexp_replace(trim(b.website_domain), '[?#].*$', ''),'evidence',coalesce(g.evidence,'[]'::jsonb),
 'existingIndustry',CASE WHEN m.overrides=1 THEN json_build_object('label',m.manual,'authority','manual','sourceRef','merchant-override')
 WHEN b.effective_vertical_status='mapped' AND nullif(trim(b.effective_vertical_id),'') IS NOT NULL
 THEN json_build_object('label',b.effective_vertical_id,'authority','supported','sourceRef','saved-effective-vertical') END)
FROM businesses b LEFT JOIN grouped g ON g.business_id=b.id LEFT JOIN merchants m ON m.business_id=b.id ORDER BY b.id;
ROLLBACK;
`,
  "recovery-affiliations": String.raw`-- Offline identity review only. Run with psql -X -v ON_ERROR_STOP=1 against a local
-- snapshot containing both the saved live_* baseline and the rebuilt v3 directory.
-- No grants, sending decisions, or branch links. All local proposals roll back.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL search_path = pg_catalog, pg_temp, public;
SET LOCAL statement_timeout = '120s';
SET LOCAL lock_timeout = '2s';
SET LOCAL TIME ZONE 'UTC';
DO $$
BEGIN
  IF inet_server_addr() IS NOT NULL OR current_setting('listen_addresses') <> '' THEN
    RAISE EXCEPTION 'Use an isolated local socket-only PostgreSQL snapshot';
  END IF;
END $$;

-- Use the v3 decision and the existing affiliation hold, never rerank a contact.
-- Both cohorts are computed from evidence rather than hardcoded counts.
CREATE TEMP TABLE recovery_affiliations ON COMMIT DROP AS
WITH targets AS MATERIALIZED (
  SELECT d.source_id id, d.reason, d.decision, d.domain_match, d.name_match,
    d.shared_email_group, d.representative_id, d.scored_at, d.suggested_id,
    d.company_id, d.direct_business_id, d.location_verified,
    a.scope, a.evidence, a.saved_at, a.branch_business_id,
    m.queue, m.included, m.saved_at merchant_at, m.score,
    old.company_id former_id, prior.scope former_scope,
    CASE WHEN old.decision='corroborated' AND d.decision='review' THEN 'downgraded'
      WHEN d.reason='reviewable' AND d.site_pick AND d.leadership AND d.name_match
       AND d.decision NOT IN ('conflict','ambiguous')
       AND coalesce(a.evidence,'') NOT IN ('prior decision','competing business','location or review hold')
       AND coalesce(a.scope,'held')='held' AND d.location_verified IS NOT TRUE
       AND d.company_id IS NULL AND d.suggested_id IS NULL AND d.direct_business_id IS NULL
      THEN 'unmatched leaders' END cohort
  FROM public.crm_directory_v2 d
  LEFT JOIN public.live_directory old USING(kind,source_id)
  LEFT JOIN public.live_affiliations prior ON prior.contact_id=d.source_id
  LEFT JOIN public.crm_affiliations_v1 a ON a.contact_id=d.source_id
  LEFT JOIN public.merchant_opportunities_v2 m ON m.kind=d.kind AND m.source_id=d.source_id
  WHERE d.kind='contact' AND d.live AND
    ((old.decision='corroborated' AND d.decision='review') OR (d.site_pick AND d.leadership AND d.name_match))
), subjects AS MATERIALIZED (
  SELECT t.*, lower(trim(c.email)) email, lower(split_part(trim(c.email),'@',2)) host,
    regexp_replace(regexp_replace(lower(trim(c.website)),'^(https?://)?(www[.])?',''),'[/:?#].*$','') site,
    nullif(regexp_replace(lower(c.company_name),'[^a-z0-9]','','g'),'') nm,
    regexp_replace(regexp_replace(c.phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1') phone,
    c.updated_at, c.last_contacted_at, c.effective_vertical_status, c.effective_vertical_id,
    c.business_id, c.record_class, c.archived_at, c.status
  FROM targets t LEFT JOIN public.contacts c ON c.id=t.id WHERE cohort IS NOT NULL
), orgs AS MATERIALIZED (
  SELECT b.id,
    nullif(regexp_replace(regexp_replace(lower(trim(b.website_domain)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') host,
    nullif(regexp_replace(lower(b.canonical_name),'[^a-z0-9]','','g'),'') nm,
    regexp_replace(regexp_replace(b.main_phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1') phone,
    b.updated_at, b.effective_vertical_status, b.effective_vertical_id,
    coalesce(b.do_not_visit,false) OR lower(coalesce(b.status,'')) IN ('closed','inactive','customer','merged','client','won')
      OR q.business_id IS NOT NULL OR deal.business_id IS NOT NULL restricted
  FROM public.businesses b
  LEFT JOIN (SELECT DISTINCT business_id FROM public.sfp_identity_quarantines WHERE cleared_at IS NULL) q ON q.business_id=b.id
  LEFT JOIN (SELECT DISTINCT c.business_id FROM public.contacts c JOIN public.deals d ON d.contact_id=c.id
             WHERE coalesce(lower(d.stage),'') NOT IN ('lost','closed lost','disqualified')) deal ON deal.business_id=b.id
  WHERE b.record_class IN ('production','canonical')
), hosts AS MATERIALIZED (
  SELECT host, min(nm) nm, count(DISTINCT nm)=1 AND count(nm)=count(*) unique_name,
    bool_or(restricted) restricted, max(updated_at) updated_at,
    count(DISTINCT effective_vertical_id) FILTER (WHERE effective_vertical_status='mapped') industries,
    min(effective_vertical_id) FILTER (WHERE effective_vertical_status='mapped') industry
  FROM orgs WHERE host IS NOT NULL GROUP BY host
), phones AS (
  -- A central number repeated across branches of the SAME parent can support its
  -- identity, but any other owner, including a business without a host, disqualifies it.
  SELECT phone, min(host) host FROM (
    SELECT phone,host FROM orgs
    UNION ALL
    SELECT regexp_replace(regexp_replace(l.phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1'), o.host
    FROM public.business_locations l LEFT JOIN orgs o ON o.id=l.business_id
  ) p
  WHERE phone ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' AND phone !~ '^([0-9])\1{9}$'
    AND phone !~ '^[0-9]{3}55501[0-9]{2}$'
  GROUP BY phone HAVING count(DISTINCT host)=1 AND count(host)=count(*)
), rivals AS (
  SELECT DISTINCT s.id FROM subjects s JOIN public.contact_business_link_candidates k ON k.contact_id=s.id
  LEFT JOIN orgs o ON o.id=k.business_id
  WHERE (o.nm,o.host) IS DISTINCT FROM (s.nm,s.host)
), decisions AS (
  SELECT s.*,
    CASE
    WHEN s.saved_at IS NULL OR s.merchant_at IS NULL OR s.scored_at IS NULL
      OR s.saved_at<>s.scored_at OR s.merchant_at<>s.scored_at
      OR s.updated_at>s.scored_at OR h.updated_at>s.scored_at THEN 'snapshot hold'
    WHEN s.scope IN ('branch','parent') OR s.location_verified OR s.branch_business_id IS NOT NULL
      THEN 'already affiliated'
    WHEN s.former_scope IN ('branch','parent') OR s.company_id IS NOT NULL OR s.direct_business_id IS NOT NULL
      OR s.business_id IS NOT NULL OR s.evidence IN ('prior decision','competing business','location or review hold')
      OR s.id IN (SELECT contact_id FROM public.contact_business_link_dispositions WHERE outcome='awaiting_review')
      OR s.id IN (SELECT contact_id FROM public.contact_business_link_decisions WHERE superseded_at IS NULL)
      OR r.id IS NOT NULL THEN 'identity hold'
    WHEN s.reason IS DISTINCT FROM 'reviewable' OR s.queue IS DISTINCT FROM 'reviewable'
      OR s.included IS NOT TRUE OR s.record_class IS DISTINCT FROM 'production' OR s.archived_at IS NOT NULL
      OR lower(s.status) IN ('inactive','merged','customer','client','won') OR s.last_contacted_at IS NOT NULL
      OR s.id IN (SELECT contact_id FROM public.outbound_send_log WHERE sent_at IS NOT NULL)
      OR s.email IN (SELECT lower(trim(to_address)) FROM public.outbound_send_log WHERE sent_at IS NOT NULL)
      OR s.id IN (SELECT contact_id FROM public.deals WHERE coalesce(lower(stage),'') NOT IN ('lost','closed lost','disqualified'))
      OR s.id::text IN (SELECT source_id::text FROM public.staff_test_records WHERE source_kind IN ('contact','contacts'))
      THEN 'relationship or policy hold'
    WHEN s.shared_email_group IS NOT NULL OR s.representative_id IS DISTINCT FROM s.id
      OR s.domain_match IS NOT TRUE OR s.name_match IS NOT TRUE OR s.host IS DISTINCT FROM s.site
      OR s.evidence NOT IN ('shared or unknown company','additional evidence needed')
      OR s.evidence IS NULL OR s.nm IS NULL OR length(s.nm)<4 THEN 'mailbox or name hold'
    WHEN h.host IS NULL THEN 'no business on domain'
    WHEN h.restricted OR h.industries>1 OR (s.effective_vertical_status='mapped' AND h.industry<>s.effective_vertical_id)
      THEN 'business or industry hold'
    WHEN NOT h.unique_name OR h.nm IS DISTINCT FROM s.nm THEN 'shared domain or name conflict'
    WHEN s.cohort='downgraded' AND (s.former_id IS NULL OR s.former_id IS DISTINCT FROM s.suggested_id
      OR (o.nm,o.host) IS DISTINCT FROM (s.nm,s.host)) THEN 'changed candidate'
    WHEN p.phone IS NULL THEN 'needs independent evidence'
    ELSE 'parent proposal' END outcome
  FROM subjects s LEFT JOIN hosts h ON h.host=s.host
  LEFT JOIN orgs o ON o.id=s.former_id
  LEFT JOIN phones p ON (p.phone,p.host)=(s.phone,s.host)
  LEFT JOIN rivals r ON r.id=s.id
)
SELECT id contact_id, cohort, outcome, score,
  CASE WHEN outcome='parent proposal' THEN nm||'@'||host END proposed_parent_key,
  CASE WHEN outcome='parent proposal' THEN 'named corporate mailbox, website, company name, independently matched business phone' END proof
FROM decisions;
ALTER TABLE pg_temp.recovery_affiliations ADD PRIMARY KEY (contact_id);

SELECT cohort, outcome, count(*) contacts, count(*) FILTER (WHERE score>=40) scoring_40_plus,
       count(DISTINCT proposed_parent_key) proposed_parents,
       sum(count(*)) OVER (PARTITION BY cohort) cohort_total
FROM pg_temp.recovery_affiliations GROUP BY cohort,outcome ORDER BY cohort,outcome;
ROLLBACK;
`,
  "recovery-billing": String.raw`-- Offline review of existing evidence only. Missing markers cannot establish no charge.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '2s';
WITH attempts AS (
  SELECT operation_id, count(*) attempts, count(dispatch_marked_at) dispatches
  FROM provider_attempts GROUP BY operation_id
), evidence AS (
  SELECT o.provider, o.operation_type, o.billing_state, o.state,
    CASE WHEN a.dispatches > 1 THEN 'multiple dispatch markers'
         WHEN a.dispatches = 1 THEN 'dispatch marked'
         WHEN o.provider_request_id IS NOT NULL OR o.sfp_dispatch_receipt IS NOT NULL THEN 'request or receipt only'
         WHEN a.attempts > 0 THEN 'attempt without marker'
         ELSE 'no attempt record' END AS dispatch_evidence,
    CASE WHEN o.provider_request_id IS NOT NULL THEN 'request id recorded'
         WHEN o.sfp_dispatch_receipt IS NOT NULL THEN 'internal receipt only'
         ELSE 'no reference' END AS reference_type,
    CASE WHEN o.billing_state='ambiguous' THEN 'hold for charge evidence'
         WHEN o.billing_state='reserved' THEN 'hold for lease and charge evidence'
         ELSE 'inspect work state' END AS review_action
  FROM provider_operations o LEFT JOIN attempts a ON a.operation_id=o.id
  WHERE o.provider IN ('serper','outscraper','openai','apollo','zerobounce')
    AND (o.state IN ('pending','deferred','running') OR o.billing_state IN ('reserved','ambiguous'))
)
SELECT provider,operation_type,billing_state,state,dispatch_evidence,reference_type,review_action,
       count(*) operations, sum(count(*)) OVER () total_operations
FROM evidence GROUP BY 1,2,3,4,5,6,7 ORDER BY 1,2,3,4,5,6,7;
ROLLBACK;
`,
  "recovery-discovery": String.raw`-- Local snapshot only. Run with psql -X -v ON_ERROR_STOP=1 -f scripts/reports/recovery-discovery.sql.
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
`,
};
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const name=process.argv[2];
  if(!Object.hasOwn(reports,name)) throw Error("Unknown report");
  process.stdout.write(reports[name]);
}
