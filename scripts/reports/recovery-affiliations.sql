-- Offline identity review only. Run with psql -X -v ON_ERROR_STOP=1 against a local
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
