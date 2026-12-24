WITH sent AS MATERIALIZED (
  SELECT contact_id, lower(trim(to_address)) mailbox FROM outbound_send_log WHERE sent_at IS NOT NULL
), blocked AS (
  SELECT DISTINCT lower(trim(s.normalized_email)) mailbox FROM consent_subjects s
  LEFT JOIN consent_subject_global_suppressions g ON g.subject_id=s.id AND g.is_suppressed
  LEFT JOIN consent_subject_channel_states e ON e.subject_id=s.id AND e.channel='email'
    AND e.permission_state IN ('withdrawn','suppressed')
  WHERE g.subject_id IS NOT NULL OR e.id IS NOT NULL
), base AS MATERIALIZED (
  SELECT c.id, m.score, m.identity_score, m.saved_at, a.saved_at affiliation_at,
    m.industry_source, m.basis, m.evidence_at, m.role_points, m.ownership_points, m.site_points,
    m.email_points, m.address_points, m.phone_points, m.industry_points, m.volume_points,
    coalesce(m.region,'Unknown') region, coalesce(m.industry,'Unknown') industry,
    coalesce(d.company_id,a.branch_business_id) company_id, a.branch_location_id,
    CASE WHEN d.decision IN ('ambiguous','conflict') OR a.branch_business_id<>d.company_id THEN 'uncertain'
         WHEN a.branch_business_id IS NOT NULL THEN 'verified branch'
         WHEN d.company_id IS NOT NULL THEN 'business'
         WHEN a.scope='parent' THEN 'parent only'
         WHEN d.decision='review' THEN 'uncertain' ELSE 'unmatched' END affiliation,
    CASE WHEN c.email_status='valid' AND c.email_validation_updated_at BETWEEN now()-interval '90 days' AND now() THEN 'recent valid'
         WHEN c.email_status='valid' THEN 'valid stale or undated' ELSE coalesce(c.email_status,'unknown') END validation,
    CASE WHEN c.archived_at IS NOT NULL OR c.record_class IS DISTINCT FROM 'production'
           OR m.included=false OR lower(c.status) IN ('inactive','merged')
           OR c.id::text IN (SELECT source_id::text FROM staff_test_records WHERE source_kind IN ('contact','contacts'))
         THEN 'excluded'
         WHEN c.do_not_contact OR c.do_not_auto_contact OR c.opted_out_email OR c.suppression_reason IS NOT NULL
           OR c.bounced_at IS NOT NULL OR c.bounce_date IS NOT NULL OR c.contact_bounced_at IS NOT NULL
           OR coalesce(c.bounce_status,'none')<>'none' OR c.email_status IN ('invalid','unsafe','bounced','opted_out')
           OR c.opt_out_status='opted_out' OR c.unsubscribe_status='unsubscribed' OR c.complaint_status='reported'
           OR lower(trim(c.email)) IN (SELECT mailbox FROM blocked) OR d.reason='suppressed or bounced' THEN 'suppressed'
         WHEN c.existing_merchant_customer OR lower(c.status) IN ('customer','client','won') OR d.reason='customer or deal'
           OR c.id IN (SELECT contact_id FROM deals WHERE coalesce(lower(stage),'') NOT IN ('lost','closed lost','disqualified'))
           OR b.do_not_visit OR lower(b.status) IN ('closed','inactive','merged','customer') THEN 'relationship or restricted'
         WHEN c.last_contacted_at IS NOT NULL OR c.id IN (SELECT contact_id FROM sent)
           OR lower(trim(c.email)) IN (SELECT mailbox FROM sent) THEN 'prior contact'
         WHEN c.id IN (SELECT contact_id FROM sequence_enrollments WHERE status IN ('active','paused')) THEN 'enrolled'
         WHEN m.score IS NULL OR m.identity_score IS NULL OR d.source_id IS NULL OR a.contact_id IS NULL THEN 'missing snapshot'
         WHEN m.saved_at IS NULL OR d.scored_at IS NULL OR a.saved_at IS NULL OR least(m.saved_at,d.scored_at,a.saved_at)<now()-interval '7 days'
           OR c.updated_at>least(m.saved_at,d.scored_at,a.saved_at) OR b.updated_at>least(d.scored_at,m.saved_at)
           THEN 'refresh needed'
         WHEN d.shared_email_group IS NOT NULL OR (nullif(trim(c.email),'') IS NOT NULL AND
           count(*) FILTER(WHERE c.archived_at IS NULL AND c.record_class='production') OVER(PARTITION BY lower(trim(c.email)))>1)
           OR d.representative_id<>c.id THEN 'duplicate or shared'
         WHEN d.decision IN ('ambiguous','conflict') OR a.branch_business_id<>d.company_id
           OR a.evidence IN ('prior decision','competing business','location or review hold')
           OR c.id IN (SELECT contact_id FROM contact_business_link_dispositions WHERE outcome='awaiting_review')
           THEN 'identity review'
         WHEN m.queue IS DISTINCT FROM 'reviewable' OR m.included IS NOT TRUE OR d.reason IS DISTINCT FROM 'reviewable'
           OR d.domain_match IS NOT TRUE OR d.name_match IS NOT TRUE OR nullif(trim(c.email),'') IS NULL THEN 'evidence hold'
         WHEN b.id IS NULL OR b.record_class IS NULL OR b.record_class NOT IN ('production','canonical') THEN 'no verified location'
         WHEN c.effective_vertical_status='mapped' AND b.effective_vertical_status='mapped'
           AND c.effective_vertical_id<>b.effective_vertical_id THEN 'industry conflict'
         WHEN m.industry IN ('Other','Unknown') OR m.industry IS NULL THEN 'industry review'
         WHEN m.region IS NULL OR m.region='Unknown' THEN 'region review'
         ELSE 'candidate' END reason
  FROM contacts c
  LEFT JOIN crm_directory_v2 d ON d.kind='contact' AND d.source_id=c.id
  LEFT JOIN merchant_opportunities_v2 m ON m.kind='contact' AND m.source_id=c.id
  LEFT JOIN crm_affiliations_v1 a ON a.contact_id=c.id
  LEFT JOIN businesses b ON b.id=coalesce(d.company_id,a.branch_business_id)
), ranked AS (
  SELECT id,row_number() OVER(PARTITION BY company_id,branch_location_id ORDER BY score DESC,identity_score DESC,id) pos
  FROM base WHERE reason='candidate'
), report AS MATERIALIZED (
  SELECT base.*,CASE WHEN pos=1 AND branch_location_id IS NULL AND company_id IN (SELECT company_id FROM base WHERE reason='candidate' AND branch_location_id IS NOT NULL) THEN 'alternate' WHEN pos=1 THEN 'preferred' WHEN pos>1 THEN 'alternate' ELSE reason END bucket
  FROM base LEFT JOIN ranked USING(id)
), companies AS (
  SELECT DISTINCT coalesce(d.representative_id,b.id) business_id
  FROM businesses b LEFT JOIN crm_directory_v2 d ON d.kind='business' AND d.source_id=b.id
  WHERE b.record_class IN ('canonical','production')
), coverage AS (
  SELECT company_id,bool_or(bucket='preferred') picked FROM report WHERE company_id IS NOT NULL GROUP BY company_id
)
, summary AS (
SELECT 'totals' dimension, 'contacts / scored / preferred / distinct' label,count(*) n,count(score) scored,
       count(*) FILTER(WHERE bucket='preferred') preferred,count(DISTINCT id) unique_ids FROM report
UNION ALL SELECT 'businesses','unique / linked / preferred / no linked contact',count(*),count(company_id),
       count(*) FILTER(WHERE picked),count(*) FILTER(WHERE company_id IS NULL)
FROM companies LEFT JOIN coverage ON business_id=company_id
UNION ALL SELECT key, val, count(*),count(score),count(*) FILTER(WHERE bucket='preferred'),
       count(*) FILTER(WHERE bucket='preferred' AND validation='recent valid')
FROM report CROSS JOIN LATERAL (VALUES
 ('bucket',bucket),('affiliation',affiliation),('industry',industry),('state',region),
 ('volume',coalesce(basis,'Unknown')),('validation',validation),
 ('merchant',coalesce((CASE WHEN score IS NOT NULL THEN least(score/20,4)*20 END)::text,'unscored')),
 ('identity',coalesce((CASE WHEN identity_score IS NOT NULL THEN least(identity_score/20,4)*20 END)::text,'unscored'))
) groups(key,val) GROUP BY key,val
)
SELECT dimension,string_agg(concat_ws('|',label,n,scored,preferred,unique_ids),'; ' ORDER BY n DESC,label) AS counts
FROM summary GROUP BY dimension ORDER BY dimension;
