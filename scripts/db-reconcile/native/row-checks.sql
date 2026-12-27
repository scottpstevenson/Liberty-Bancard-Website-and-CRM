-- These checks never mutate historical data. Any failure requires a separately
-- reviewed data repair. Transition guards cannot reconstruct past OLD tuples.
DO $native_rows$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.contacts c WHERE c.primary_source_event_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.contact_source_events e
        WHERE e.id=c.primary_source_event_id AND e.contact_id=c.id)
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_PRIMARY_SOURCE_CONTACT_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.contact_business_link_decisions WHERE superseded_at < created_at
    UNION ALL SELECT 1 FROM public.legacy_company_mapping_decisions WHERE superseded_at < created_at
    UNION ALL SELECT 1 FROM public.commercial_relationship_reviews WHERE superseded_at < created_at
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_SUPERSESSION_TIME_INVALID'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cr06_delivery_intents i
      LEFT JOIN public.cr06_prepared_enrollments e ON e.id=i.prepared_enrollment_id
     WHERE e.contact_id IS NULL OR i.recipient_contact_id IS DISTINCT FROM e.contact_id
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_DELIVERY_RECIPIENT_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cr06_manual_task_intents i
      LEFT JOIN public.cr06_preparation_runs r ON r.id=i.preparation_run_id
     WHERE r.dependency_snapshot IS NULL OR i.dependency_snapshot IS DISTINCT FROM r.dependency_snapshot
       OR i.dependency_version IS DISTINCT FROM r.dependency_version
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_MANUAL_TASK_DEPENDENCY_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cr06_artifacts a LEFT JOIN public.cr06_artifacts p ON p.id=a.parent_artifact_id
     WHERE a.governance_state='approved_inactive' AND (
       (a.artifact_kind='program' AND a.parent_artifact_id IS NOT NULL)
       OR (a.artifact_kind<>'program' AND (p.artifact_kind IS NULL
         OR (a.artifact_kind IN ('sequence_version','manual_task_definition') AND p.artifact_kind<>'program')
         OR (a.artifact_kind='content_version' AND p.artifact_kind<>'sequence_version'))))
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_APPROVED_ARTIFACT_TOPOLOGY_INVALID'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cr06_campaign_gates g
      LEFT JOIN public.cr06_campaign_gate_revisions r ON r.campaign_gate_id=g.id AND r.revision=g.revision
     WHERE r.id IS NULL OR (r.state,r.actor_id,r.dependency_snapshot,r.opened_at,r.closed_at)
       IS DISTINCT FROM (g.state,g.actor_id,g.dependency_snapshot,g.opened_at,g.closed_at)
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_GATE_REVISION_MISSING_OR_MISMATCH'; END IF;

  IF EXISTS (SELECT 1 FROM public.cr06_preparation_runs WHERE state<>'building' AND receipt IS NULL)
    THEN RAISE EXCEPTION 'NATIVE_EXISTING_PREPARATION_RECEIPT_MISSING'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cr06_rollout_manifests WHERE status='verified' AND (
      manifest_hash IS NULL OR document IS NULL OR receipt IS NULL
      OR program_count<0 OR sequence_count<0 OR content_count<0 OR manual_task_count<0)
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_VERIFIED_MANIFEST_INCOMPLETE'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cro03_receipts receipt WHERE NOT EXISTS (
      SELECT 1 FROM public.cro03_provider_runs run
        JOIN public.provider_operations operation ON operation.id=receipt.provider_operation_id
       WHERE run.id=receipt.provider_run_id AND run.operation_id=receipt.provider_operation_id
         AND run.provider=receipt.provider AND operation.provider=receipt.provider
    ) OR NOT EXISTS (
      SELECT 1 FROM public.cro03_provider_ledger ledger
       WHERE ledger.provider_run_id=receipt.provider_run_id
         AND ledger.provider_operation_id=receipt.provider_operation_id AND ledger.provider=receipt.provider
         AND ledger.units=receipt.units AND ledger.amount_micros=receipt.amount_micros
         AND ((receipt.billing_disposition='outstanding' AND ledger.event_type='reservation' AND ledger.disposition='outstanding')
           OR (receipt.billing_disposition<>'outstanding' AND ledger.event_type='terminal' AND ledger.disposition=receipt.billing_disposition))
    )
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_RECEIPT_LINEAGE_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cro03c_stage_input_references r
      LEFT JOIN public.cro03_source_observations o ON o.id=r.source_observation_id
      LEFT JOIN public.cro03c_generations g ON g.id=r.generation_id
      LEFT JOIN public.cro03c_commands c ON c.id=g.command_id
     WHERE o.payload_hash IS NULL OR o.payload_hash IS DISTINCT FROM r.source_payload_hash
       OR g.stage_plan_hash IS NULL OR g.stage_plan_hash IS DISTINCT FROM c.stage_plan_hash
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_STAGE_INPUT_INTEGRITY_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cro03c_stage_dispositions d
      LEFT JOIN public.cro03c_stage_input_references r ON r.id=d.stage_input_reference_id
     WHERE d.stage_input_reference_id IS NOT NULL AND (r.id IS NULL
       OR (r.generation_id,r.stage_key,r.evidence_hash) IS DISTINCT FROM (d.generation_id,d.stage_key,d.evidence_hash))
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_STAGE_INPUT_REFERENCE_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.provider_operations
     WHERE (sfp_dispatch_receipt IS NULL) <> (sfp_dispatch_receipt_fingerprint IS NULL)
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_DISPATCH_RECEIPT_PAIR_MISMATCH'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.cro03_enrichment_batches b JOIN (
      SELECT batch_id,
        count(*) FILTER (WHERE state='blocked')::int blocked_count,
        count(*) FILTER (WHERE state='completed')::int completed_count,
        count(*) FILTER (WHERE state='failed')::int failed_count,
        count(*) FILTER (WHERE state='cancelled')::int cancelled_count,
        count(*) FILTER (WHERE state='superseded')::int superseded_count,
        count(*) FILTER (WHERE state IN ('queued','running','waiting'))::int outstanding_count
      FROM public.cro03_enrichment_items GROUP BY batch_id
    ) s ON s.batch_id=b.id
    WHERE (b.blocked_count,b.completed_count,b.failed_count,b.cancelled_count,b.superseded_count,b.outstanding_count)
      IS DISTINCT FROM (s.blocked_count,s.completed_count,s.failed_count,s.cancelled_count,s.superseded_count,s.outstanding_count)
      OR b.state IS DISTINCT FROM CASE
        WHEN b.cancel_requested_at IS NOT NULL AND s.outstanding_count=0 THEN 'cancelled'
        WHEN s.outstanding_count>0 AND (s.completed_count+s.failed_count+s.cancelled_count+s.superseded_count)>0 THEN 'running'
        WHEN s.outstanding_count>0 THEN b.state
        WHEN s.completed_count=0 AND (s.failed_count+s.superseded_count)>0 THEN 'failed'
        WHEN s.completed_count>0 AND (s.failed_count+s.cancelled_count+s.superseded_count)>0 THEN 'partially_completed'
        ELSE 'completed' END
      OR (s.outstanding_count=0 AND b.completed_at IS NULL)
      OR (s.outstanding_count>0 AND b.completed_at IS NOT NULL)
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_BATCH_ACCOUNTING_MISMATCH'; END IF;

  -- Restoring membership increment triggers cannot reconstruct missed historical
  -- increments. At minimum require the revision rows each writer depends on.
  IF EXISTS (
    WITH edges(edge,lt,li,rt,ri) AS (
      SELECT 'contact_business','contact',contact_id,'business',business_id FROM public.contact_business_link_decisions
      UNION ALL SELECT 'legacy_company_business','company',company_id,'business',business_id FROM public.legacy_company_mapping_decisions
      UNION ALL SELECT 'relationship','contact',contact_id,'business',business_id FROM public.commercial_relationship_reviews
      UNION ALL SELECT 'identity','contact',contact_id,'contact',contact_id FROM public.contact_identity_observations
      UNION ALL SELECT 'contact_redirect','contact',deprecated_contact_id,'contact',survivor_contact_id FROM public.contact_merge_redirects
    )
    SELECT 1 FROM edges e WHERE NOT EXISTS (
      SELECT 1 FROM public.commercial_membership_revisions m WHERE m.edge_type=e.edge
        AND m.left_subject_type=e.lt AND m.left_subject_id=e.li
        AND m.right_subject_type=CASE WHEN e.ri IS NULL THEN e.lt ELSE e.rt END
        AND m.right_subject_id=coalesce(e.ri,e.li)
    ) OR NOT EXISTS (
      SELECT 1 FROM public.commercial_subject_revisions s WHERE s.subject_type=e.lt AND s.subject_id=e.li
    ) OR NOT EXISTS (
      SELECT 1 FROM public.commercial_subject_revisions s
       WHERE s.subject_type=CASE WHEN e.ri IS NULL THEN e.lt ELSE e.rt END AND s.subject_id=coalesce(e.ri,e.li)
    )
  ) THEN RAISE EXCEPTION 'NATIVE_EXISTING_GRAPH_REVISION_COVERAGE_MISSING'; END IF;
END
$native_rows$;
