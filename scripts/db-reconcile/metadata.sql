-- Materialize only missing revision baselines (0169/0173, production-seed-convergence).
-- Never change a CRM relationship, claim, enrichment item, or prior revision.
LOCK TABLE public.cro03_enrichment_items,public.cro03_enrichment_batches,
  public.contact_business_link_decisions,public.legacy_company_mapping_decisions,
  public.commercial_relationship_reviews,public.contact_identity_observations,public.contact_merge_redirects,
  public.commercial_subject_revisions,public.commercial_membership_revisions IN SHARE ROW EXCLUSIVE MODE;
DO $backfill$
DECLARE subject_fp text; n int; fp text; members int; subjects int; counter int;
BEGIN
  WITH edges(edge,lt,li,rt,ri) AS (
      SELECT 'contact_business','contact',contact_id,'business',business_id FROM public.contact_business_link_decisions
      UNION ALL SELECT 'legacy_company_business','company',company_id,'business',business_id FROM public.legacy_company_mapping_decisions
      UNION ALL SELECT 'relationship','contact',contact_id,'business',business_id FROM public.commercial_relationship_reviews
      UNION ALL SELECT 'identity','contact',contact_id,'contact',contact_id FROM public.contact_identity_observations
      UNION ALL SELECT 'contact_redirect','contact',deprecated_contact_id,'contact',survivor_contact_id FROM public.contact_merge_redirects
    ), normalized AS (select distinct edge,lt,li,case when ri is null then lt else rt end as rt,coalesce(ri,li) as ri from edges),
subject_pairs as (select lt as typ,li as id from normalized union select rt,ri from normalized),
missing AS (select 'membership' k,concat_ws('/',edge,lt,li,rt,ri) val from normalized e where not exists(select 1 from public.commercial_membership_revisions m where (m.edge_type,m.left_subject_type,m.left_subject_id,m.right_subject_type,m.right_subject_id)=(e.edge,e.lt,e.li,e.rt,e.ri))
union all select 'subject',concat_ws('/',typ,id) from subject_pairs e where not exists(select 1 from public.commercial_subject_revisions s where (s.subject_type,s.subject_id)=(e.typ,e.id)))

  SELECT count(*) FILTER(WHERE k='membership'),count(*) FILTER(WHERE k='subject'),
    md5(string_agg(val,',' ORDER BY val COLLATE "C") FILTER(WHERE k='membership')),
    md5(string_agg(val,',' ORDER BY val COLLATE "C") FILTER(WHERE k='subject'))
  INTO members,subjects,fp,subject_fp FROM missing;
  IF members<>0 OR subjects<>0 THEN
    IF members<>55 OR subjects<>26 OR fp IS DISTINCT FROM 'af56e48ac00cc2cb4d5b9bae14b66783'
      OR subject_fp IS DISTINCT FROM '3e6c28108c70c360352bfb8812febac1' THEN RAISE EXCEPTION 'Changed graph revision population'; END IF;
    WITH edges(edge,lt,li,rt,ri) AS (
      SELECT 'contact_business','contact',contact_id,'business',business_id FROM public.contact_business_link_decisions
      UNION ALL SELECT 'legacy_company_business','company',company_id,'business',business_id FROM public.legacy_company_mapping_decisions
      UNION ALL SELECT 'relationship','contact',contact_id,'business',business_id FROM public.commercial_relationship_reviews
      UNION ALL SELECT 'identity','contact',contact_id,'contact',contact_id FROM public.contact_identity_observations
      UNION ALL SELECT 'contact_redirect','contact',deprecated_contact_id,'contact',survivor_contact_id FROM public.contact_merge_redirects
    ), normalized AS (select distinct edge,lt,li,case when ri is null then lt else rt end as rt,coalesce(ri,li) as ri from edges)
    INSERT INTO public.commercial_subject_revisions(subject_type,subject_id,revision,authority_version,updated_at)
      SELECT lt,li,1,1,now() FROM normalized UNION SELECT rt,ri,1,1,now() FROM normalized
      ON CONFLICT(subject_type,subject_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n<>subjects THEN RAISE EXCEPTION 'Graph subject count changed'; END IF;
    WITH edges(edge,lt,li,rt,ri) AS (
      SELECT 'contact_business','contact',contact_id,'business',business_id FROM public.contact_business_link_decisions
      UNION ALL SELECT 'legacy_company_business','company',company_id,'business',business_id FROM public.legacy_company_mapping_decisions
      UNION ALL SELECT 'relationship','contact',contact_id,'business',business_id FROM public.commercial_relationship_reviews
      UNION ALL SELECT 'identity','contact',contact_id,'contact',contact_id FROM public.contact_identity_observations
      UNION ALL SELECT 'contact_redirect','contact',deprecated_contact_id,'contact',survivor_contact_id FROM public.contact_merge_redirects
    ), normalized AS (select distinct edge,lt,li,case when ri is null then lt else rt end as rt,coalesce(ri,li) as ri from edges)
    INSERT INTO public.commercial_membership_revisions(edge_type,left_subject_type,left_subject_id,right_subject_type,right_subject_id,revision,authority_version,updated_at)
      SELECT edge,lt,li,rt,ri,1,1,now() FROM normalized
      ON CONFLICT(edge_type,left_subject_type,left_subject_id,right_subject_type,right_subject_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n<>members THEN RAISE EXCEPTION 'Graph membership count changed'; END IF;
  END IF;
  -- Align stale singleton counters with 0175. The local import worker can
  -- hold one temporary lease between blocked and settled states.
  WITH singleton AS (SELECT batch_id FROM public.cro03_enrichment_items GROUP BY batch_id
    HAVING count(*)=1 AND bool_and(state='completed'))
  SELECT count(*),md5(string_agg(b.id::text,',' ORDER BY b.id)) INTO n,fp
    FROM public.cro03_enrichment_batches b JOIN singleton s ON b.id=s.batch_id
    WHERE b.state='completed' AND b.completed_at IS NOT NULL AND b.cancel_requested_at IS NULL AND
      (b.blocked_count,b.completed_count,b.failed_count,b.cancelled_count,b.superseded_count,b.outstanding_count)=(1,0,0,0,0,0);
  IF n<>0 THEN
    IF n<>8005 OR fp IS DISTINCT FROM '4675de40cbf77f633d9b488edc127655' THEN RAISE EXCEPTION 'Changed completed batch cohort'; END IF;
    WITH singleton AS (SELECT batch_id FROM public.cro03_enrichment_items GROUP BY batch_id
      HAVING count(*)=1 AND bool_and(state='completed'))
    UPDATE public.cro03_enrichment_batches b SET blocked_count=0, completed_count=1, updated_at=now()
      FROM singleton s WHERE b.id=s.batch_id AND b.state='completed' AND b.completed_at IS NOT NULL AND b.cancel_requested_at IS NULL AND
      (b.blocked_count,b.completed_count,b.failed_count,b.cancelled_count,b.superseded_count,b.outstanding_count)=(1,0,0,0,0,0);
    GET DIAGNOSTICS counter = ROW_COUNT;
    IF counter<>n THEN RAISE EXCEPTION 'Changed completed batch count'; END IF;
  END IF;
  WITH leased AS (SELECT batch_id FROM public.cro03_enrichment_items GROUP BY batch_id
    HAVING count(*)=1 AND bool_and(state='running' AND current_provider='canonical_local_import'
      AND claim_token IS NOT NULL AND lease_expires_at IS NOT NULL AND terminal_code='CANONICAL_IMPORT_CONTACT_AFFILIATION_HELD'))
  UPDATE public.cro03_enrichment_batches b SET blocked_count=0,outstanding_count=1,completed_at=NULL,updated_at=now()
    FROM leased s WHERE b.id=s.batch_id AND b.state='completed' AND b.cancel_requested_at IS NULL AND b.completed_at IS NOT NULL
      AND (b.blocked_count,b.completed_count,b.failed_count,b.cancelled_count,b.superseded_count,b.outstanding_count)=(1,0,0,0,0,0);
  GET DIAGNOSTICS counter = ROW_COUNT;
  IF counter>1 THEN RAISE EXCEPTION 'Unexpected concurrent recovery leases'; END IF;
END $backfill$;
