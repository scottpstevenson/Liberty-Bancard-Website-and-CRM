-- Internal input for the local classifier only. Never print the rows to logs.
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
