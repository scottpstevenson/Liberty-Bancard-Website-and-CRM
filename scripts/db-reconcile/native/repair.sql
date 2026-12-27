-- Native reconciliation, source d829519de5152505d7eb053397c850cfcf8483e2.
-- TRANSACTION BODY ONLY: caller must BEGIN, stop on errors, and COMMIT/ROLLBACK.
-- No history, data backfills, function replacements, or trigger drops.
-- Catalog fingerprints are intentional exact comparisons, not whitespace normalization.
SET LOCAL search_path = pg_catalog, public;
SET LOCAL check_function_bodies = on;
SET LOCAL lock_timeout = '10s';
SELECT pg_catalog.pg_advisory_xact_lock(1279415124, 12274997);

LOCK TABLE public.call_assist_feedback, public.call_assist_sessions, public.canonical_source_links, public.commercial_classification_commands, public.commercial_evidence_references, public.commercial_membership_revisions, public.commercial_purpose_policies, public.commercial_relationship_candidates, public.commercial_relationship_reviews, public.commercial_resolution_dependencies, public.commercial_resolution_snapshots, public.commercial_subject_revisions, public.contact_business_link_candidates, public.contact_business_link_decisions, public.contact_identity_observations, public.contact_merge_redirects, public.contact_source_events, public.contacts, public.cr04_channel_decisions, public.cr04_cohort_members, public.cr06_approval_snapshots, public.cr06_artifacts, public.cr06_attribution_events, public.cr06_campaign_gate_revisions, public.cr06_campaign_gates, public.cr06_delivery_intents, public.cr06_feedback_receipts, public.cr06_manual_task_intents, public.cr06_preparation_reservations, public.cr06_preparation_runs, public.cr06_prepared_enrollments, public.cr06_rollout_manifests, public.cro03_batch_memberships, public.cro03_candidate_dispositions, public.cro03_candidates, public.cro03_enrichment_batches, public.cro03_enrichment_items, public.cro03_mutation_commands, public.cro03_normalized_candidates, public.cro03_provider_ledger, public.cro03_provider_runs, public.cro03_receipts, public.cro03_source_observations, public.cro03_source_occurrences, public.cro03_source_subjects, public.cro03_staging_recipes, public.cro03a_consumption_receipts, public.cro03a_handoffs, public.cro03a_policy_documents, public.cro03a_qualification_decisions, public.cro03b_evidence_observations, public.cro03b_field_candidates, public.cro03b_field_decisions, public.cro03b_legacy_writer_fences, public.cro03b_projection_receipts, public.cro03b_recipe_definitions, public.cro03b_recipe_receipts, public.cro03b_stage_attempts, public.cro03b_stage_operations, public.cro03b_stage_receipts, public.cro03c_activation_policies, public.cro03c_approval_receipt_revocations, public.cro03c_approval_receipts, public.cro03c_business_validation_authorizations, public.cro03c_commands, public.cro03c_deployment_inventories, public.cro03c_deployment_inventory_revocations, public.cro03c_dispatch_checkpoints, public.cro03c_forbidden_effects, public.cro03c_generations, public.cro03c_initial_memberships, public.cro03c_initial_subjects, public.cro03c_projection_receipts, public.cro03c_receipts, public.cro03c_request_hop_receipts, public.cro03c_runtime_attestations, public.cro03c_stage_dispositions, public.cro03c_stage_input_references, public.cro03c_validation_authorizations, public.cro03c_validation_revocations, public.cro07_attempts, public.cro07_releases, public.field_visits, public.knowledge_source_revisions, public.knowledge_sources, public.legacy_company_mapping_decisions, public.provider_budget_period_ledger, public.provider_operations, public.sdr_merchants, public.sfp_named_email_eligibility_reviews, public.sfp_outreach_eligibility IN SHARE ROW EXCLUSIVE MODE;

DO $native_catalog$
DECLARE expected record; actual text; object_oid oid;
BEGIN
  IF current_setting('session_replication_role') <> 'origin' THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_REQUIRES_ORIGIN_REPLICATION_ROLE';
  END IF;
  FOR expected IN SELECT * FROM (VALUES
('call_assist_feedback','465a3d23f621d065dc88f3d3bbfa1de1','465a3d23f621d065dc88f3d3bbfa1de1'),
('call_assist_sessions','8191053183aa2675dd0408d9fd7ad08b','8191053183aa2675dd0408d9fd7ad08b'),
('canonical_source_links','bda12b0cca504be1f44e5a0227280cab','bda12b0cca504be1f44e5a0227280cab'),
('commercial_classification_commands','3fbac3caaa63ea48c19b10c1f5095aeb','3fbac3caaa63ea48c19b10c1f5095aeb'),
('commercial_evidence_references','cd5c51eec7a6778ff43a21c3310fdbe4','cd5c51eec7a6778ff43a21c3310fdbe4'),
('commercial_membership_revisions','08a0266bdf3e27f16e8536fe0d5a9daa','08a0266bdf3e27f16e8536fe0d5a9daa'),
('commercial_purpose_policies','d060c18f04554753245156a92565ca0e','d060c18f04554753245156a92565ca0e'),
('commercial_relationship_candidates','e7de965e7f1559e49ca0489c3b1e994f','e7de965e7f1559e49ca0489c3b1e994f'),
('commercial_relationship_reviews','5c1356cc3a216271655906124262dbdc','5c1356cc3a216271655906124262dbdc'),
('commercial_resolution_dependencies','c4aa155d1221bf6101e3c24daafa76d1','c4aa155d1221bf6101e3c24daafa76d1'),
('commercial_resolution_snapshots','fe452d0302d984a6e9846aa0fa73aa62','fe452d0302d984a6e9846aa0fa73aa62'),
('commercial_subject_revisions','c2cf4c0132679c93a236ff0efe73ba77','c2cf4c0132679c93a236ff0efe73ba77'),
('contact_business_link_candidates','c9afeeb75714d9965a61ae7f14f0aadf','c9afeeb75714d9965a61ae7f14f0aadf'),
('contact_business_link_decisions','86b185ad699e4a53ef2d5f525eb25666','86b185ad699e4a53ef2d5f525eb25666'),
('contact_identity_observations','fb78b025ab1775662361dbc49f5ba1da','fb78b025ab1775662361dbc49f5ba1da'),
('contact_merge_redirects','07231881fa7ce865c8253d5701f1ea44','07231881fa7ce865c8253d5701f1ea44'),
('contact_source_events','0420e637b8cd6286665a0ab41e893f9d','0420e637b8cd6286665a0ab41e893f9d'),
('contacts','337f28f2e4a1c4d03a790fb9e6d95f85','c1618ad9ce0a9ee7bf96355601996c79'),
('cr04_channel_decisions','c53fa4c9ae4a86bdf9590ce2796ce18b','c53fa4c9ae4a86bdf9590ce2796ce18b'),
('cr04_cohort_members','127a8314325284dafc85434b5b0e1d70','127a8314325284dafc85434b5b0e1d70'),
('cr06_approval_snapshots','6f6060d385b65dcf615b4762d0f17c1b','6f6060d385b65dcf615b4762d0f17c1b'),
('cr06_artifacts','2c565e26cc0e59a0cdd82d00db4f50aa','2c565e26cc0e59a0cdd82d00db4f50aa'),
('cr06_attribution_events','506ff2e945434ffd371ce64356f486e0','506ff2e945434ffd371ce64356f486e0'),
('cr06_campaign_gate_revisions','d72aeef081d293ef08637f4d0b2f023c','d72aeef081d293ef08637f4d0b2f023c'),
('cr06_campaign_gates','b377e178d3443b671eee06cb47f2ba21','b377e178d3443b671eee06cb47f2ba21'),
('cr06_delivery_intents','8c2de04652f1a146395b5277072f96f0','8c2de04652f1a146395b5277072f96f0'),
('cr06_feedback_receipts','17a8fdf4a0f64606a55720bca0fe5bfc','17a8fdf4a0f64606a55720bca0fe5bfc'),
('cr06_manual_task_intents','9b437c9a7638fe3dfff81abb23e8161f','9b437c9a7638fe3dfff81abb23e8161f'),
('cr06_preparation_reservations','4b550014657c5335dbd40f26570db695','4b550014657c5335dbd40f26570db695'),
('cr06_preparation_runs','4116e540d2116b070a0756b86db3dea6','4116e540d2116b070a0756b86db3dea6'),
('cr06_prepared_enrollments','eef89bc9a67573f4df6f25072b248bc8','eef89bc9a67573f4df6f25072b248bc8'),
('cr06_rollout_manifests','f73173273f1452c7f3c33c7438c9b209','f73173273f1452c7f3c33c7438c9b209'),
('cro03_batch_memberships','29c52ea2ee089bb7d0fbee2e9c626229','29c52ea2ee089bb7d0fbee2e9c626229'),
('cro03_candidate_dispositions','646141d95aadfbcc1aebe23c82105e9e','646141d95aadfbcc1aebe23c82105e9e'),
('cro03_candidates','ce8fe511ad7862fad6c7bf7b3e30c02f','ce8fe511ad7862fad6c7bf7b3e30c02f'),
('cro03_enrichment_batches','5b1436beb60a89a6d5ae28aeba901ebf','5b1436beb60a89a6d5ae28aeba901ebf'),
('cro03_enrichment_items','3ab25134ea2cf5a2daee3bb44870aca7','3ab25134ea2cf5a2daee3bb44870aca7'),
('cro03_mutation_commands','38daa0466064fccc40feddea169fa377','38daa0466064fccc40feddea169fa377'),
('cro03_normalized_candidates','e1e0847e48867bee6a9420e81565895e','e1e0847e48867bee6a9420e81565895e'),
('cro03_provider_ledger','8e76044959accf1b24f18246568dade9','8e76044959accf1b24f18246568dade9'),
('cro03_provider_runs','5504af4b46de9deace5d7582b944ec0d','5504af4b46de9deace5d7582b944ec0d'),
('cro03_receipts','8dc306ccef47b4d05ec2c7dafb841f91','8dc306ccef47b4d05ec2c7dafb841f91'),
('cro03_source_observations','e7518191c3961f9abe0b46e053f64468','e7518191c3961f9abe0b46e053f64468'),
('cro03_source_occurrences','a9d299f257605969915f95a78af4a3cc','a9d299f257605969915f95a78af4a3cc'),
('cro03_source_subjects','0bfdd1719d590f7405810a75fd30019b','0bfdd1719d590f7405810a75fd30019b'),
('cro03_staging_recipes','4c4d5bad34e41602158059a33be6f6bb','4c4d5bad34e41602158059a33be6f6bb'),
('cro03a_consumption_receipts','556da3be6a4e4862e60329610e428719','556da3be6a4e4862e60329610e428719'),
('cro03a_handoffs','540e4abd97029191abebd700d81be3a8','540e4abd97029191abebd700d81be3a8'),
('cro03a_policy_documents','34c611935723c42e03ee39d4047d4239','34c611935723c42e03ee39d4047d4239'),
('cro03a_qualification_decisions','b3ca0d14813aacac8090d0e2440133c0','b3ca0d14813aacac8090d0e2440133c0'),
('cro03b_evidence_observations','046b2ce2e5d9060afd9a0763775e3bb3','046b2ce2e5d9060afd9a0763775e3bb3'),
('cro03b_field_candidates','5094c54ae78a933cb852774ca2733da5','5094c54ae78a933cb852774ca2733da5'),
('cro03b_field_decisions','4e5492714baef6782360383dde94ad48','4e5492714baef6782360383dde94ad48'),
('cro03b_legacy_writer_fences','0fb0f53f3ebb176bc9d1378992e989d9','0fb0f53f3ebb176bc9d1378992e989d9'),
('cro03b_projection_receipts','221a41033f04b5ed56425f3d12253f24','221a41033f04b5ed56425f3d12253f24'),
('cro03b_recipe_definitions','ff8bddced1ed8e2a09f4bbfdf7325515','ff8bddced1ed8e2a09f4bbfdf7325515'),
('cro03b_recipe_receipts','bf6689066061b215c4cf3ee0b3f11db3','bf6689066061b215c4cf3ee0b3f11db3'),
('cro03b_stage_attempts','cf69dc90c961201ddd90fe65a424bebf','cf69dc90c961201ddd90fe65a424bebf'),
('cro03b_stage_operations','27e246fd38854f6b8bb2fff6c09678a3','27e246fd38854f6b8bb2fff6c09678a3'),
('cro03b_stage_receipts','b8e768df1fa4d2c8a74a17ffd91f2230','b8e768df1fa4d2c8a74a17ffd91f2230'),
('cro03c_activation_policies','8646e3c3016887397994129e3639bd41','8646e3c3016887397994129e3639bd41'),
('cro03c_approval_receipt_revocations','9bb7da2ca5449e5c3e1660e30a6ebc00','9bb7da2ca5449e5c3e1660e30a6ebc00'),
('cro03c_approval_receipts','4d2b9b5f90f23480059aef1b2b89c32d','4d2b9b5f90f23480059aef1b2b89c32d'),
('cro03c_business_validation_authorizations','c07e34044d7fd83ceb44a817203a71cd','c07e34044d7fd83ceb44a817203a71cd'),
('cro03c_commands','881d34c7587f86d54a0f7c7792c9d66a','881d34c7587f86d54a0f7c7792c9d66a'),
('cro03c_deployment_inventories','a291dc31050e07f91eb9c064c45f3037','a291dc31050e07f91eb9c064c45f3037'),
('cro03c_deployment_inventory_revocations','aba7d6e6c8ee62c97a738cbb1d181341','aba7d6e6c8ee62c97a738cbb1d181341'),
('cro03c_dispatch_checkpoints','8d24e1694a0bf154e2f559a6346b5a0d','8d24e1694a0bf154e2f559a6346b5a0d'),
('cro03c_forbidden_effects','22045809d3d89895d8e958e6b0cbbb91','22045809d3d89895d8e958e6b0cbbb91'),
('cro03c_generations','861239b65841e923533510c6f2776925','861239b65841e923533510c6f2776925'),
('cro03c_initial_memberships','15ec1ee1e4ad00f10c4172ebdc94c784','15ec1ee1e4ad00f10c4172ebdc94c784'),
('cro03c_initial_subjects','518051609d55e9a30626a610faf3ec16','518051609d55e9a30626a610faf3ec16'),
('cro03c_projection_receipts','be27563b1c5754d7a11f653edb56e705','be27563b1c5754d7a11f653edb56e705'),
('cro03c_receipts','dfa3e0db543c00e84f4985998e25d04c','dfa3e0db543c00e84f4985998e25d04c'),
('cro03c_request_hop_receipts','3874640a07d262ba33c3758d83356b60','3874640a07d262ba33c3758d83356b60'),
('cro03c_runtime_attestations','5193c839224b43ad43c63cd863eb3f4f','5193c839224b43ad43c63cd863eb3f4f'),
('cro03c_stage_dispositions','4535d3f40325f1735aa75cd6b6c9fe60','4535d3f40325f1735aa75cd6b6c9fe60'),
('cro03c_stage_input_references','671cfeab675d7d17ed4759704771a8c7','671cfeab675d7d17ed4759704771a8c7'),
('cro03c_validation_authorizations','19b0f377e3ae7d44ea5ebde4a7a8b9bd','19b0f377e3ae7d44ea5ebde4a7a8b9bd'),
('cro03c_validation_revocations','7bc28dcdef56c988a147004e1d97caad','7bc28dcdef56c988a147004e1d97caad'),
('cro07_attempts','13319021678af36c705cf3ce4f94788d','13319021678af36c705cf3ce4f94788d'),
('cro07_releases','c0631e21668468f7450f491970ddc613','c0631e21668468f7450f491970ddc613'),
('field_visits','3cf01764606190528316b3f1e2cc9374','3cf01764606190528316b3f1e2cc9374'),
('knowledge_source_revisions','3fff6fc6afd37bf715adf262d23fdea9','3fff6fc6afd37bf715adf262d23fdea9'),
('knowledge_sources','1e8410f43f49f6b1f99c57d07033de32','1e8410f43f49f6b1f99c57d07033de32'),
('legacy_company_mapping_decisions','8ef91d0bd7821f2d280461fe81ade01a','8ef91d0bd7821f2d280461fe81ade01a'),
('provider_budget_period_ledger','cb7253bcedbec772b574b4bd98cb8d72','cb7253bcedbec772b574b4bd98cb8d72'),
('provider_operations','a97cb3d4ab1a87263c3413501946f21e','a97cb3d4ab1a87263c3413501946f21e'),
('sdr_merchants','156eadd373df5047b86932c1d5fd9f08','156eadd373df5047b86932c1d5fd9f08'),
('sfp_named_email_eligibility_reviews','e8444772cbdfa7044fd20c509a930524','e8444772cbdfa7044fd20c509a930524'),
('sfp_outreach_eligibility','d9f174483b8c681c2f5d02fb8a85d884','d9f174483b8c681c2f5d02fb8a85d884')
  ) AS contracts(name, reference_hash, production_hash) LOOP
    object_oid := to_regclass('public.' || quote_ident(expected.name));
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=object_oid AND relkind='r' AND NOT relispartition AND NOT relrowsecurity) THEN
      RAISE EXCEPTION 'NATIVE_RELATION_DRIFT: % (missing, partitioned, or RLS)', expected.name;
    END IF;
    SELECT md5(string_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,
      md5(coalesce(pg_get_expr(d.adbin,d.adrelid),'')))::text,E'\n' ORDER BY a.attname))
      INTO actual FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
     WHERE a.attrelid=object_oid AND a.attnum>0 AND NOT a.attisdropped;
    IF actual IS DISTINCT FROM expected.reference_hash AND actual IS DISTINCT FROM expected.production_hash THEN
      RAISE EXCEPTION 'NATIVE_COLUMN_DRIFT: %', expected.name;
    END IF;
    -- Canonical bodies use unqualified relations. Refuse shadowing in this session.
    IF to_regclass(quote_ident(expected.name)) IS DISTINCT FROM object_oid THEN
      RAISE EXCEPTION 'NATIVE_RELATION_SHADOWED: %', expected.name;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('cr04_forbid_decision_mutation()','e838f7d2640980b01aba720446a13d37',false),
('cr04_forbid_member_delete()','31805d3087c0fde10c9ebcbc2128eec4',false),
('cr04_guard_frozen_member()','22a2425523cb1c525e1c2911a50ee82b',false),
('cr06_append_gate_revision()','3f46275951e1dad69ec8298f2c592d5b',false),
('cr06_bind_delivery_intent_recipient()','7886f64a8656da378c64e324f399875f',false),
('cr06_bind_manual_task_dependencies()','3d982bde2d9efa39a820d7ca440a780f',false),
('cr06_forbid_approved_mutation()','036cca6bedd969d8a8e3a9ca8d1a647c',false),
('cr06_forbid_history_delete()','bc36f0843fb9863a28b2d1f6c887ff47',false),
('cr06_forbid_immutable_history_mutation()','3349ae3d622bfc01ccf53afe8cb015f1',false),
('cr06_forbid_preverified_manifest_insert()','a9233129c916412d675d1bcffc499bd2',false),
('cr06_guard_artifact_history()','874250ffb449ca3cc776fa946eb18cc2',false),
('cr06_guard_delivery_intent()','31bf5da5d8e559980b03a4997dc2bb6e',false),
('cr06_guard_feedback_receipt()','797d1e5fa1b318cc983598baf5ff4591',false),
('cr06_guard_gate_history()','d96ba3761e954abbb30413b78fa37e5f',false),
('cr06_guard_held_intent_mutation()','2c7e9d3eab3ba3bbecedd410ef397481',false),
('cr06_guard_manifest_receipt()','c477b52062255b7f3188d3a85a3ee9f6',false),
('cr06_guard_manual_task_intent()','b35d5f6d11076c28f778beb1d756847d',false),
('cr06_guard_preparation_run()','7cf60adf1aadb0b27471866d7154639f',false),
('cr06_guard_prepared_enrollment()','296a1cbf70586251e5bc9cf69e8107c2',false),
('cr06_guard_scoped_reservation()','c80904bd124c16c7311ed709142353af',false),
('cr06_guard_verified_manifest()','9a48b0b48f74b7bf0ec1eb04d1cca41b',false),
('cr06_validate_approved_artifact_insert()','9c60c448300d63b24ea67a44a5130bfa',false),
('cro02_append_only_guard()','4fcfada8d003d86981d745725cd791e8',false),
('cro02_bump_graph_membership()','9d7e8b88dd99cd2408aa4bf1a24ab3c0',false),
('cro02_command_immutable_fields_guard()','a2162c2854852bc1dc1feb3df23d6962',false),
('cro02_contact_business_candidate_append_only()','66426e78cb52d41223ff008df70f1168',false),
('cro02_primary_source_same_contact_guard()','dbb922ee7db81cb218af7294909ebf44',false),
('cro02_purpose_policy_immutable_guard()','33b31e723a8fc3fd38d65aa12aaf3afd',false),
('cro02_source_event_immutable_guard()','d631a60230a37fdccea6ef6caefd7e9e',false),
('cro02_supersedable_decision_guard()','4ffbdbea28620b56e6bcb398c13b1774',false),
('cro03_refresh_batch_accounting()','edcb4b02135041db78f2f788af6a8214',false),
('cro03_reject_cancelled_mutation_command()','82339631560a3810deefede0ac21febc',false),
('cro03_sfp_business_safety_fact_serialization()','27b34b9cba2808fdef97df74a0bfe01d',false),
('cro03_sfp_eligibility_projection_serialization()','86571440618b277642cfc00d88393a61',false),
('cro03_source_subject_guard()','b8eae6693bffed4c678a45bdc5df1436',false),
('cro03_validate_receipt_lineage()','992c1640fbc284ca879cea8c29d12af2',false),
('cro03a_append_only_guard()','360971f23369c01987a995505340ab05',false),
('cro03b_append_only_guard()','7ef36960fe4464561bde0c04d7fa22c6',false),
('cro03c_stage_input_integrity_guard()','19bbfe78a4185c17c79398cdf96a43e6',false),
('cro03c_stage_input_reference_guard()','44dd1a75dffeaa73430eedf1cd1d44e1',false),
('cro07_attempts_correlation_immutable()','8ae9aca3cd7b4adcb7fdcf07fddc288d',false),
('cro07_releases_correlation_immutable()','7c1caf4ced5a4fda4669814b7b956c73',false),
('field_visits_append_only()','9cf2cb471d741aaf0390eb6a7f9a9fc2',false),
('guard_sfp_dispatch_receipt_immutable()','df81bbe80dde30113d715bd89e900934',false),
('prevent_call_assist_feedback_mutation()','4853ef1d7d54dc7a0bf35e4fbbbe55a1',false),
('prevent_call_assist_session_mutation()','7a93ae88afa8848501989b4949e151d2',false),
('prevent_source_delete_with_revisions()','dc532a979f6e3ebd79648be2cd6793ff',false),
('provider_budget_period_ledger_immutable()','501222be7cd3568a2efd7cf01df93a75',false),
('sfp_named_email_reviews_append_only()','6f7d452fc0d6852e9f1db722a624a980',false),
('cro03_immutable_row_guard()','9f10f346276f2d0408b1bf16fd4e9eca',true)
  ) AS functions(signature, fingerprint, required) LOOP
    object_oid := to_regprocedure('public.' || expected.signature);
    IF object_oid IS NULL THEN
      IF expected.required THEN RAISE EXCEPTION 'NATIVE_DEPENDENCY_MISSING: %', expected.signature; END IF;
    ELSIF md5(pg_get_functiondef(object_oid)) IS DISTINCT FROM expected.fingerprint THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_DRIFT: %', expected.signature;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
      AND proname=split_part(expected.signature,'(',1) AND oid IS DISTINCT FROM object_oid) THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_OVERLOAD_DRIFT: %', expected.signature;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('call_assist_feedback','call_assist_feedback_immutable','CREATE TRIGGER call_assist_feedback_immutable BEFORE DELETE OR UPDATE ON public.call_assist_feedback FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_feedback_mutation()','O'),
('call_assist_sessions','call_assist_sessions_immutable','CREATE TRIGGER call_assist_sessions_immutable BEFORE DELETE OR UPDATE ON public.call_assist_sessions FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_session_mutation()','O'),
('canonical_source_links','sfp_canonical_source_links_business_safety_serialization_trg','CREATE TRIGGER sfp_canonical_source_links_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.canonical_source_links FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()','O'),
('commercial_classification_commands','cro02_command_immutable_fields','CREATE TRIGGER cro02_command_immutable_fields BEFORE UPDATE ON public.commercial_classification_commands FOR EACH ROW EXECUTE FUNCTION cro02_command_immutable_fields_guard()','O'),
('commercial_evidence_references','cro02_evidence_reference_immutable','CREATE TRIGGER cro02_evidence_reference_immutable BEFORE DELETE OR UPDATE ON public.commercial_evidence_references FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_purpose_policies','cro02_purpose_policy_immutable','CREATE TRIGGER cro02_purpose_policy_immutable BEFORE DELETE OR UPDATE ON public.commercial_purpose_policies FOR EACH ROW EXECUTE FUNCTION cro02_purpose_policy_immutable_guard()','O'),
('commercial_relationship_candidates','cro02_relationship_candidate_guard','CREATE TRIGGER cro02_relationship_candidate_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_candidates FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_relationship_reviews','cro02_relationship_review_guard','CREATE TRIGGER cro02_relationship_review_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('commercial_relationship_reviews','cro02_review_membership_bump','CREATE TRIGGER cro02_review_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('commercial_resolution_dependencies','cro02_dependency_immutable','CREATE TRIGGER cro02_dependency_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_dependencies FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_resolution_snapshots','cro02_snapshot_immutable','CREATE TRIGGER cro02_snapshot_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_snapshots FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('contact_business_link_candidates','contact_business_link_candidate_append_only','CREATE TRIGGER contact_business_link_candidate_append_only BEFORE DELETE OR UPDATE ON public.contact_business_link_candidates FOR EACH ROW EXECUTE FUNCTION cro02_contact_business_candidate_append_only()','O'),
('contact_business_link_decisions','cro02_link_decision_guard','CREATE TRIGGER cro02_link_decision_guard BEFORE DELETE OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('contact_business_link_decisions','cro02_link_membership_bump','CREATE TRIGGER cro02_link_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_identity_observations','cro02_identity_membership_bump','CREATE TRIGGER cro02_identity_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_identity_observations FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_merge_redirects','cro02_redirect_membership_bump','CREATE TRIGGER cro02_redirect_membership_bump AFTER INSERT OR UPDATE OF active, retired_at ON public.contact_merge_redirects FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_source_events','cro02_source_event_immutable','CREATE TRIGGER cro02_source_event_immutable BEFORE UPDATE ON public.contact_source_events FOR EACH ROW EXECUTE FUNCTION cro02_source_event_immutable_guard()','O'),
('contacts','cro02_primary_source_same_contact','CREATE CONSTRAINT TRIGGER cro02_primary_source_same_contact AFTER INSERT OR UPDATE OF primary_source_event_id ON public.contacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cro02_primary_source_same_contact_guard()','O'),
('cr04_channel_decisions','cr04_decision_delete_guard','CREATE TRIGGER cr04_decision_delete_guard BEFORE DELETE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()','O'),
('cr04_channel_decisions','cr04_decision_update_guard','CREATE TRIGGER cr04_decision_update_guard BEFORE UPDATE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()','O'),
('cr04_cohort_members','cr04_frozen_member_delete_guard','CREATE TRIGGER cr04_frozen_member_delete_guard BEFORE DELETE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_forbid_member_delete()','O'),
('cr04_cohort_members','cr04_frozen_member_guard','CREATE TRIGGER cr04_frozen_member_guard BEFORE UPDATE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_guard_frozen_member()','O'),
('cr06_approval_snapshots','cr06_approval_snapshot_immutable','CREATE TRIGGER cr06_approval_snapshot_immutable BEFORE DELETE OR UPDATE ON public.cr06_approval_snapshots FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_artifacts','cr06_approved_artifact_guard','CREATE TRIGGER cr06_approved_artifact_guard BEFORE UPDATE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_guard_artifact_history()','O'),
('cr06_artifacts','cr06_approved_artifact_insert_guard','CREATE TRIGGER cr06_approved_artifact_insert_guard BEFORE INSERT ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_validate_approved_artifact_insert()','O'),
('cr06_artifacts','cr06_artifact_delete_guard','CREATE TRIGGER cr06_artifact_delete_guard BEFORE DELETE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_forbid_history_delete()','O'),
('cr06_attribution_events','cr06_attribution_immutable','CREATE TRIGGER cr06_attribution_immutable BEFORE DELETE OR UPDATE ON public.cr06_attribution_events FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revision_immutable','CREATE TRIGGER cr06_campaign_gate_revision_immutable BEFORE DELETE OR UPDATE ON public.cr06_campaign_gate_revisions FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_campaign_gates','cr06_campaign_gate_guard','CREATE TRIGGER cr06_campaign_gate_guard BEFORE DELETE OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_guard_gate_history()','O'),
('cr06_campaign_gates','cr06_campaign_gate_revision_append','CREATE TRIGGER cr06_campaign_gate_revision_append AFTER INSERT OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_append_gate_revision()','O'),
('cr06_delivery_intents','cr06_delivery_intent_guard','CREATE TRIGGER cr06_delivery_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_delivery_intent()','O'),
('cr06_delivery_intents','cr06_delivery_intent_recipient_bind','CREATE TRIGGER cr06_delivery_intent_recipient_bind BEFORE INSERT ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_delivery_intent_recipient()','O'),
('cr06_feedback_receipts','cr06_feedback_receipt_immutable','CREATE TRIGGER cr06_feedback_receipt_immutable BEFORE DELETE OR UPDATE ON public.cr06_feedback_receipts FOR EACH ROW EXECUTE FUNCTION cr06_guard_feedback_receipt()','O'),
('cr06_manual_task_intents','cr06_manual_task_dependency_bind','CREATE TRIGGER cr06_manual_task_dependency_bind BEFORE INSERT ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_manual_task_dependencies()','O'),
('cr06_manual_task_intents','cr06_manual_task_intent_guard','CREATE TRIGGER cr06_manual_task_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_manual_task_intent()','O'),
('cr06_preparation_reservations','cr06_scoped_reservation_guard','CREATE TRIGGER cr06_scoped_reservation_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_reservations FOR EACH ROW EXECUTE FUNCTION cr06_guard_scoped_reservation()','O'),
('cr06_preparation_runs','cr06_preparation_run_guard','CREATE TRIGGER cr06_preparation_run_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_runs FOR EACH ROW EXECUTE FUNCTION cr06_guard_preparation_run()','O'),
('cr06_prepared_enrollments','cr06_prepared_enrollment_guard','CREATE TRIGGER cr06_prepared_enrollment_guard BEFORE DELETE OR UPDATE ON public.cr06_prepared_enrollments FOR EACH ROW EXECUTE FUNCTION cr06_guard_prepared_enrollment()','O'),
('cr06_rollout_manifests','cr06_preverified_manifest_insert_guard','CREATE TRIGGER cr06_preverified_manifest_insert_guard BEFORE INSERT ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_forbid_preverified_manifest_insert()','O'),
('cr06_rollout_manifests','cr06_verified_manifest_guard','CREATE TRIGGER cr06_verified_manifest_guard BEFORE DELETE OR UPDATE ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_guard_verified_manifest()','O'),
('cro03_batch_memberships','cro03_membership_immutable','CREATE TRIGGER cro03_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03_batch_memberships FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_candidate_dispositions','cro03_candidate_disposition_immutable','CREATE TRIGGER cro03_candidate_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidate_dispositions FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_candidates','cro03_candidate_immutable','CREATE TRIGGER cro03_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_enrichment_items','cro03_item_accounting_refresh','CREATE TRIGGER cro03_item_accounting_refresh AFTER INSERT OR DELETE OR UPDATE ON public.cro03_enrichment_items FOR EACH ROW EXECUTE FUNCTION cro03_refresh_batch_accounting()','O'),
('cro03_mutation_commands','cro03_mutation_authority_guard','CREATE TRIGGER cro03_mutation_authority_guard BEFORE INSERT ON public.cro03_mutation_commands FOR EACH ROW EXECUTE FUNCTION cro03_reject_cancelled_mutation_command()','O'),
('cro03_normalized_candidates','cro03_normalized_candidate_immutable','CREATE TRIGGER cro03_normalized_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_normalized_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_receipts','cro03_receipt_immutable','CREATE TRIGGER cro03_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_receipts','cro03_receipt_lineage_guard','CREATE TRIGGER cro03_receipt_lineage_guard BEFORE INSERT OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_validate_receipt_lineage()','O'),
('cro03_source_occurrences','cro03a_occurrences_immutable','CREATE TRIGGER cro03a_occurrences_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_occurrences FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03_source_subjects','cro03_source_subject_immutable','CREATE TRIGGER cro03_source_subject_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_subjects FOR EACH ROW EXECUTE FUNCTION cro03_source_subject_guard()','O'),
('cro03_staging_recipes','cro03_staging_recipe_immutable','CREATE TRIGGER cro03_staging_recipe_immutable BEFORE DELETE OR UPDATE ON public.cro03_staging_recipes FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03a_consumption_receipts','cro03a_consumption_receipts_immutable','CREATE TRIGGER cro03a_consumption_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03a_consumption_receipts FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_handoffs','cro03a_handoffs_immutable','CREATE TRIGGER cro03a_handoffs_immutable BEFORE DELETE OR UPDATE ON public.cro03a_handoffs FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_policy_documents','cro03a_policy_documents_immutable','CREATE TRIGGER cro03a_policy_documents_immutable BEFORE DELETE OR UPDATE ON public.cro03a_policy_documents FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_qualification_decisions','cro03a_decisions_immutable','CREATE TRIGGER cro03a_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03a_qualification_decisions FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03b_evidence_observations','cro03b_evidence_observations_immutable','CREATE TRIGGER cro03b_evidence_observations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_evidence_observations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_field_candidates','cro03b_field_candidates_immutable','CREATE TRIGGER cro03b_field_candidates_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_candidates FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_field_decisions','cro03b_field_decisions_immutable','CREATE TRIGGER cro03b_field_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_decisions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_legacy_writer_fences','cro03b_legacy_writer_fences_immutable','CREATE TRIGGER cro03b_legacy_writer_fences_immutable BEFORE DELETE OR UPDATE ON public.cro03b_legacy_writer_fences FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_projection_receipts','cro03b_projection_receipts_immutable','CREATE TRIGGER cro03b_projection_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_recipe_definitions','cro03b_recipe_definitions_immutable','CREATE TRIGGER cro03b_recipe_definitions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_definitions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_recipe_receipts','cro03b_recipe_receipts_immutable','CREATE TRIGGER cro03b_recipe_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_attempts','cro03b_stage_attempts_immutable','CREATE TRIGGER cro03b_stage_attempts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_attempts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_operations','cro03b_stage_operations_immutable','CREATE TRIGGER cro03b_stage_operations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_operations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_receipts','cro03b_stage_receipts_immutable','CREATE TRIGGER cro03b_stage_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_activation_policies','cro03c_activation_policy_immutable','CREATE TRIGGER cro03c_activation_policy_immutable BEFORE DELETE OR UPDATE ON public.cro03c_activation_policies FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_approval_receipt_revocations','cro03c_approval_receipt_revocation_immutable','CREATE TRIGGER cro03c_approval_receipt_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipt_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_approval_receipts','cro03c_approval_receipt_immutable','CREATE TRIGGER cro03c_approval_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_business_validation_authorizations','cro03c_biz_val_auth_immutable','CREATE TRIGGER cro03c_biz_val_auth_immutable BEFORE DELETE OR UPDATE ON public.cro03c_business_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_deployment_inventories','cro03c_deployment_inventory_immutable','CREATE TRIGGER cro03c_deployment_inventory_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventories FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_deployment_inventory_revocations','cro03c_deployment_inventory_revocation_immutable','CREATE TRIGGER cro03c_deployment_inventory_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventory_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_dispatch_checkpoints','cro03c_dispatch_checkpoint_immutable','CREATE TRIGGER cro03c_dispatch_checkpoint_immutable BEFORE DELETE OR UPDATE ON public.cro03c_dispatch_checkpoints FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_forbidden_effects','cro03c_effect_immutable','CREATE TRIGGER cro03c_effect_immutable BEFORE DELETE OR UPDATE ON public.cro03c_forbidden_effects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_initial_memberships','cro03c_initial_membership_immutable','CREATE TRIGGER cro03c_initial_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03c_initial_memberships FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_initial_subjects','cro03c_initial_subject_lineage_immutable','CREATE TRIGGER cro03c_initial_subject_lineage_immutable BEFORE DELETE OR UPDATE OF command_id, run_id, handoff_id, frozen_handoff_hash, source_type, source_system, source_key_hash, source_payload_hash, lineage_state ON public.cro03c_initial_subjects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_projection_receipts','cro03c_projection_receipt_immutable','CREATE TRIGGER cro03c_projection_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_receipts','cro03c_receipt_immutable','CREATE TRIGGER cro03c_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_request_hop_receipts','cro03c_hop_receipt_immutable','CREATE TRIGGER cro03c_hop_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_request_hop_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_runtime_attestations','cro03c_runtime_attestation_immutable','CREATE TRIGGER cro03c_runtime_attestation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_runtime_attestations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_stage_dispositions','cro03c_stage_disposition_immutable','CREATE TRIGGER cro03c_stage_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_stage_dispositions','cro03c_stage_input_reference_guard','CREATE TRIGGER cro03c_stage_input_reference_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_reference_guard()','O'),
('cro03c_stage_input_references','cro03c_stage_input_integrity_guard','CREATE TRIGGER cro03c_stage_input_integrity_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_integrity_guard()','O'),
('cro03c_stage_input_references','cro03c_stage_input_reference_immutable','CREATE TRIGGER cro03c_stage_input_reference_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_validation_authorizations','cro03c_validation_authorization_immutable','CREATE TRIGGER cro03c_validation_authorization_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_validation_revocations','cro03c_validation_revocation_immutable','CREATE TRIGGER cro03c_validation_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro07_attempts','cro07_attempts_correlation_immutable_trg','CREATE TRIGGER cro07_attempts_correlation_immutable_trg BEFORE UPDATE ON public.cro07_attempts FOR EACH ROW EXECUTE FUNCTION cro07_attempts_correlation_immutable()','O'),
('cro07_releases','cro07_releases_correlation_immutable_trg','CREATE TRIGGER cro07_releases_correlation_immutable_trg BEFORE UPDATE ON public.cro07_releases FOR EACH ROW EXECUTE FUNCTION cro07_releases_correlation_immutable()','O'),
('field_visits','trg_field_visits_no_delete','CREATE TRIGGER trg_field_visits_no_delete BEFORE DELETE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()','O'),
('field_visits','trg_field_visits_no_update','CREATE TRIGGER trg_field_visits_no_update BEFORE UPDATE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()','O'),
('knowledge_sources','no_delete_source_with_revisions','CREATE TRIGGER no_delete_source_with_revisions BEFORE DELETE ON public.knowledge_sources FOR EACH ROW EXECUTE FUNCTION prevent_source_delete_with_revisions()','O'),
('legacy_company_mapping_decisions','cro02_mapping_decision_guard','CREATE TRIGGER cro02_mapping_decision_guard BEFORE DELETE OR UPDATE ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('legacy_company_mapping_decisions','cro02_mapping_membership_bump','CREATE TRIGGER cro02_mapping_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('provider_budget_period_ledger','provider_budget_period_ledger_immutable_trg','CREATE TRIGGER provider_budget_period_ledger_immutable_trg BEFORE DELETE OR UPDATE ON public.provider_budget_period_ledger FOR EACH ROW EXECUTE FUNCTION provider_budget_period_ledger_immutable()','O'),
('provider_operations','provider_operations_dispatch_receipt_immutable_trg','CREATE TRIGGER provider_operations_dispatch_receipt_immutable_trg BEFORE UPDATE ON public.provider_operations FOR EACH ROW EXECUTE FUNCTION guard_sfp_dispatch_receipt_immutable()','O'),
('sdr_merchants','sfp_sdr_merchants_business_safety_serialization_trg','CREATE TRIGGER sfp_sdr_merchants_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sdr_merchants FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()','O'),
('sfp_named_email_eligibility_reviews','sfp_named_email_reviews_append_only_trg','CREATE TRIGGER sfp_named_email_reviews_append_only_trg BEFORE DELETE OR UPDATE ON public.sfp_named_email_eligibility_reviews FOR EACH ROW EXECUTE FUNCTION sfp_named_email_reviews_append_only()','O'),
('sfp_outreach_eligibility','sfp_eligibility_projection_serialization_trg','CREATE TRIGGER sfp_eligibility_projection_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sfp_outreach_eligibility FOR EACH STATEMENT EXECUTE FUNCTION cro03_sfp_eligibility_projection_serialization()','O')
  ) AS triggers(relation, name, definition, enabled) LOOP
    SELECT oid INTO object_oid FROM pg_trigger
     WHERE tgrelid=to_regclass('public.' || quote_ident(expected.relation)) AND tgname=expected.name;
    IF object_oid IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE oid=object_oid AND NOT tgisinternal AND tgparentid=0
        AND pg_get_triggerdef(oid)=expected.definition AND tgenabled::text=expected.enabled
    ) THEN RAISE EXCEPTION 'NATIVE_TRIGGER_DRIFT: %.%', expected.relation, expected.name; END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('commercial_subject_revisions','commercial_subject_revisions_pkey','CREATE UNIQUE INDEX commercial_subject_revisions_pkey ON public.commercial_subject_revisions USING btree (subject_type, subject_id)'),
('commercial_membership_revisions','commercial_membership_revisions_pkey','CREATE UNIQUE INDEX commercial_membership_revisions_pkey ON public.commercial_membership_revisions USING btree (edge_type, left_subject_type, left_subject_id, right_subject_type, right_subject_id)'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revisions_pkey','CREATE UNIQUE INDEX cr06_campaign_gate_revisions_pkey ON public.cr06_campaign_gate_revisions USING btree (id)'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revision_uidx','CREATE UNIQUE INDEX cr06_campaign_gate_revision_uidx ON public.cr06_campaign_gate_revisions USING btree (campaign_gate_id, revision)')
  ) AS indexes(relation, name, definition) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid=to_regclass('public.' || quote_ident(expected.relation)) AND c.relname=expected.name
      AND i.indisvalid AND i.indisready AND i.indislive AND i.indisunique AND i.indimmediate
      AND pg_get_indexdef(i.indexrelid)=expected.definition) THEN
      RAISE EXCEPTION 'NATIVE_UNIQUE_DEPENDENCY_DRIFT: %.%', expected.relation, expected.name;
    END IF;
  END LOOP;
END
$native_catalog$;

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

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr04_forbid_decision_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr04_forbid_decision_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CR04_DECISION_IMMUTABLE';
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr04_forbid_member_delete()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr04_forbid_member_delete()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CR04_FROZEN_MEMBER_DELETE_FORBIDDEN';
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr04_guard_frozen_member()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr04_guard_frozen_member()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.run_id <> NEW.run_id OR OLD.ordinal <> NEW.ordinal OR
     OLD.contact_id <> NEW.contact_id OR OLD.decision_id <> NEW.decision_id OR
     OLD.dependency_fingerprint <> NEW.dependency_fingerprint OR
     OLD.included_at <> NEW.included_at THEN
    RAISE EXCEPTION 'CR04_FROZEN_MEMBER_IMMUTABLE';
  END IF;
  IF OLD.removed_at IS NOT NULL AND
     (NEW.removed_at IS DISTINCT FROM OLD.removed_at OR
      NEW.removal_reason_code IS DISTINCT FROM OLD.removal_reason_code) THEN
    RAISE EXCEPTION 'CR04_REMOVAL_IMMUTABLE';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_append_gate_revision()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_append_gate_revision()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO cr06_campaign_gate_revisions
    (campaign_gate_id,revision,state,actor_id,dependency_snapshot,opened_at,closed_at)
  VALUES (NEW.id,NEW.revision,NEW.state,NEW.actor_id,NEW.dependency_snapshot,NEW.opened_at,NEW.closed_at)
  ON CONFLICT (campaign_gate_id,revision) DO NOTHING;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_bind_delivery_intent_recipient()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_bind_delivery_intent_recipient()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE enrollment_contact_id INTEGER;
BEGIN
  SELECT contact_id INTO enrollment_contact_id
  FROM cr06_prepared_enrollments
  WHERE id = NEW.prepared_enrollment_id;
  IF enrollment_contact_id IS NULL THEN
    RAISE EXCEPTION 'CR06_DELIVERY_INTENT_RECIPIENT_REQUIRED';
  END IF;
  IF NEW.recipient_contact_id IS NOT NULL AND NEW.recipient_contact_id <> enrollment_contact_id THEN
    RAISE EXCEPTION 'CR06_DELIVERY_INTENT_RECIPIENT_MISMATCH';
  END IF;
  NEW.recipient_contact_id := enrollment_contact_id;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_bind_manual_task_dependencies()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_bind_manual_task_dependencies()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE run_snapshot JSONB; run_version INTEGER;
BEGIN
  SELECT dependency_snapshot,dependency_version INTO run_snapshot,run_version
    FROM cr06_preparation_runs WHERE id=NEW.preparation_run_id;
  IF run_snapshot IS NULL THEN RAISE EXCEPTION 'CR06_MANUAL_TASK_RUN_REQUIRED'; END IF;
  IF NEW.dependency_snapshot = '{}'::jsonb THEN NEW.dependency_snapshot := run_snapshot; END IF;
  IF NEW.dependency_snapshot IS DISTINCT FROM run_snapshot OR NEW.dependency_version IS DISTINCT FROM run_version THEN
    RAISE EXCEPTION 'CR06_MANUAL_TASK_DEPENDENCY_MISMATCH';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_forbid_approved_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_forbid_approved_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.governance_state = 'approved_inactive' AND (
    NEW.identity_key IS DISTINCT FROM OLD.identity_key OR
    NEW.artifact_kind IS DISTINCT FROM OLD.artifact_kind OR
    NEW.record_class IS DISTINCT FROM OLD.record_class OR
    NEW.purpose IS DISTINCT FROM OLD.purpose OR
    NEW.version IS DISTINCT FROM OLD.version OR
    NEW.document IS DISTINCT FROM OLD.document OR
    NEW.content_hash IS DISTINCT FROM OLD.content_hash OR
    NEW.dependency_fingerprint IS DISTINCT FROM OLD.dependency_fingerprint
  ) THEN
    RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_IMMUTABLE';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_forbid_history_delete()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_forbid_history_delete()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.record_class <> 'test' OR OLD.governance_state <> 'draft' THEN
    RAISE EXCEPTION 'CR06_HISTORY_DELETE_FORBIDDEN';
  END IF;
  IF EXISTS (
    SELECT 1 FROM cr06_preparation_runs pr
    JOIN cr06_approval_snapshots aps ON aps.id = pr.approval_id
    WHERE pr.program_artifact_id = OLD.id OR aps.artifact_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM cr06_delivery_intents di
    WHERE di.sequence_artifact_id = OLD.id OR di.content_artifact_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM cr06_manual_task_intents mi
    WHERE mi.task_definition_artifact_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'CR06_ARTIFACT_HAS_HISTORY';
  END IF;
  RETURN OLD;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_forbid_immutable_history_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_forbid_immutable_history_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY';
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_forbid_preverified_manifest_insert()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_forbid_preverified_manifest_insert()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.status='verified' THEN RAISE EXCEPTION 'CR06_VERIFIED_MANIFEST_REQUIRES_TRANSITION'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_artifact_history()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_artifact_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE parent_kind TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.record_class <> 'test' OR OLD.governance_state <> 'draft' THEN
      RAISE EXCEPTION 'CR06_HISTORY_DELETE_FORBIDDEN';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.governance_state = 'approved_inactive' AND NEW.governance_state NOT IN ('approved_inactive','retired') THEN
    RAISE EXCEPTION 'CR06_ARTIFACT_STATE_TRANSITION_FORBIDDEN';
  END IF;
  IF OLD.governance_state = 'retired' AND NEW.governance_state <> 'retired' THEN
    RAISE EXCEPTION 'CR06_ARTIFACT_STATE_TRANSITION_FORBIDDEN';
  END IF;
  IF OLD.governance_state IN ('approved_inactive','retired') AND (
    NEW.id IS DISTINCT FROM OLD.id OR
    NEW.identity_key IS DISTINCT FROM OLD.identity_key OR
    NEW.artifact_kind IS DISTINCT FROM OLD.artifact_kind OR
    NEW.record_class IS DISTINCT FROM OLD.record_class OR
    NEW.purpose IS DISTINCT FROM OLD.purpose OR
    NEW.version IS DISTINCT FROM OLD.version OR
    NEW.parent_artifact_id IS DISTINCT FROM OLD.parent_artifact_id OR
    NEW.document IS DISTINCT FROM OLD.document OR
    NEW.content_hash IS DISTINCT FROM OLD.content_hash OR
    NEW.dependency_fingerprint IS DISTINCT FROM OLD.dependency_fingerprint OR
    NEW.created_by IS DISTINCT FROM OLD.created_by OR
    NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR
    NEW.approved_at IS DISTINCT FROM OLD.approved_at OR
    NEW.created_at IS DISTINCT FROM OLD.created_at
  ) THEN
    RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_IMMUTABLE';
  END IF;
  IF NEW.artifact_kind IS DISTINCT FROM OLD.artifact_kind AND EXISTS (
    SELECT 1 FROM cr06_artifacts child
    WHERE child.parent_artifact_id=OLD.id AND child.governance_state IN ('approved_inactive','retired')
  ) THEN
    RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_TOPOLOGY_IMMUTABLE';
  END IF;
  IF NEW.governance_state = 'approved_inactive' THEN
    IF NEW.artifact_kind = 'program' AND NEW.parent_artifact_id IS NOT NULL THEN
      RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_TOPOLOGY_INVALID';
    ELSIF NEW.artifact_kind <> 'program' THEN
      SELECT artifact_kind INTO parent_kind FROM cr06_artifacts WHERE id=NEW.parent_artifact_id;
      IF parent_kind IS NULL
        OR (NEW.artifact_kind IN ('sequence_version','manual_task_definition') AND parent_kind <> 'program')
        OR (NEW.artifact_kind = 'content_version' AND parent_kind <> 'sequence_version') THEN
        RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_TOPOLOGY_INVALID';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_delivery_intent()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_delivery_intent()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR NEW.prepared_enrollment_id IS DISTINCT FROM OLD.prepared_enrollment_id OR
     NEW.sequence_artifact_id IS DISTINCT FROM OLD.sequence_artifact_id OR NEW.content_artifact_id IS DISTINCT FROM OLD.content_artifact_id OR
     NEW.recipient_contact_id IS DISTINCT FROM OLD.recipient_contact_id OR NEW.touch_number IS DISTINCT FROM OLD.touch_number OR
     NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for OR NEW.recipient_snapshot IS DISTINCT FROM OLD.recipient_snapshot OR
     NEW.render_hash IS DISTINCT FROM OLD.render_hash OR NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR
     NEW.dependency_version IS DISTINCT FROM OLD.dependency_version OR NEW.created_at IS DISTINCT FROM OLD.created_at OR
     NEW.provider_attempt_count < OLD.provider_attempt_count OR
     (NEW.provider_attempt_count IS DISTINCT FROM OLD.provider_attempt_count AND OLD.state NOT IN ('released','attempting')) OR
     (NEW.released_at IS DISTINCT FROM OLD.released_at AND NOT (
       OLD.state='held' AND NEW.state='released' AND OLD.released_at IS NULL AND NEW.released_at IS NOT NULL
     )) OR
     (NEW.terminal_reason IS DISTINCT FROM OLD.terminal_reason AND NOT (
       NEW.state='terminal' AND OLD.state IN ('held','released','attempting') AND
       OLD.terminal_reason IS NULL AND NEW.terminal_reason IS NOT NULL
     )) OR
     (NEW.state IS DISTINCT FROM OLD.state AND NOT (
       (OLD.state='held' AND NEW.state IN ('released','terminal')) OR
       (OLD.state='released' AND NEW.state IN ('attempting','terminal')) OR
       (OLD.state='attempting' AND NEW.state='terminal')
     )) OR (OLD.state='terminal' AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'CR06_DELIVERY_INTENT_MUTATION_FORBIDDEN';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_feedback_receipt()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_feedback_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.delivery_intent_id IS DISTINCT FROM OLD.delivery_intent_id OR
     NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR NEW.contact_id IS DISTINCT FROM OLD.contact_id OR
     NEW.source IS DISTINCT FROM OLD.source OR NEW.event_key IS DISTINCT FROM OLD.event_key OR
     NEW.event_type IS DISTINCT FROM OLD.event_type OR NEW.payload IS DISTINCT FROM OLD.payload OR
     NEW.received_by IS DISTINCT FROM OLD.received_by OR NEW.created_at IS DISTINCT FROM OLD.created_at OR
     NEW.effect_version IS DISTINCT FROM OLD.effect_version OR OLD.processed_at IS NOT NULL OR NEW.processed_at IS NULL THEN
    RAISE EXCEPTION 'CR06_FEEDBACK_RECEIPT_IMMUTABLE';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_gate_history()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_gate_history()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.program_artifact_id IS DISTINCT FROM OLD.program_artifact_id OR
     NEW.cohort_run_id IS DISTINCT FROM OLD.cohort_run_id OR
     NEW.approval_id IS DISTINCT FROM OLD.approval_id OR
     NEW.preflight_hash IS DISTINCT FROM OLD.preflight_hash OR
     NEW.cap IS DISTINCT FROM OLD.cap OR
     NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR
     NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR
     NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
     NEW.created_at IS DISTINCT FROM OLD.created_at OR
     NEW.revision <> OLD.revision + 1 OR
     NOT ((OLD.state='closed' AND NEW.state='open') OR (OLD.state='open' AND NEW.state='closed')) THEN
    RAISE EXCEPTION 'CR06_GATE_MUTATION_FORBIDDEN';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_held_intent_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_held_intent_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.state = 'held' THEN
    RAISE EXCEPTION 'CR06_HELD_INTENT_IMMUTABLE';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.state = 'held' AND (
    NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR
    NEW.prepared_enrollment_id IS DISTINCT FROM OLD.prepared_enrollment_id OR
    NEW.sequence_artifact_id IS DISTINCT FROM OLD.sequence_artifact_id OR
    NEW.content_artifact_id IS DISTINCT FROM OLD.content_artifact_id OR
    NEW.recipient_contact_id IS DISTINCT FROM OLD.recipient_contact_id OR
    NEW.touch_number IS DISTINCT FROM OLD.touch_number OR
    NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for OR
    NEW.recipient_snapshot IS DISTINCT FROM OLD.recipient_snapshot OR
    NEW.render_hash IS DISTINCT FROM OLD.render_hash OR
    NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR
    NEW.dependency_version IS DISTINCT FROM OLD.dependency_version
  ) THEN
    RAISE EXCEPTION 'CR06_HELD_INTENT_IMMUTABLE';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_manifest_receipt()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_manifest_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.receipt IS NOT NULL AND NEW.receipt IS DISTINCT FROM OLD.receipt THEN
    RAISE EXCEPTION 'CR06_RECEIPT_IMMUTABLE';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_manual_task_intent()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_manual_task_intent()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR NEW.prepared_enrollment_id IS DISTINCT FROM OLD.prepared_enrollment_id OR
     NEW.task_definition_artifact_id IS DISTINCT FROM OLD.task_definition_artifact_id OR NEW.trigger_touch_number IS DISTINCT FROM OLD.trigger_touch_number OR
     NEW.scheduled_after IS DISTINCT FROM OLD.scheduled_after OR NEW.command_key IS DISTINCT FROM OLD.command_key OR
     NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR NEW.dependency_version IS DISTINCT FROM OLD.dependency_version OR
     NEW.created_at IS DISTINCT FROM OLD.created_at OR
     (NEW.cr05_task_id IS DISTINCT FROM OLD.cr05_task_id AND NOT (
       OLD.state='eligible' AND NEW.state='created' AND OLD.cr05_task_id IS NULL AND NEW.cr05_task_id IS NOT NULL
     )) OR
     (NEW.state IS DISTINCT FROM OLD.state AND NOT (
       (OLD.state='held' AND NEW.state IN ('eligible','cancelled','terminal')) OR
       (OLD.state='eligible' AND NEW.state IN ('created','cancelled','terminal')) OR
       (OLD.state='created' AND NEW.state='terminal')
     )) THEN RAISE EXCEPTION 'CR06_MANUAL_TASK_INTENT_MUTATION_FORBIDDEN'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_preparation_run()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_preparation_run()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF OLD.state='building' AND NEW.state IN ('ready_held','failed','superseded') AND NEW.receipt IS NULL THEN
    NEW.receipt := jsonb_build_object(
      'receiptVersion', NEW.receipt_version,
      'state', NEW.state,
      'requestedCount', NEW.requested_count,
      'preparedCount', NEW.prepared_count,
      'blockedCount', NEW.blocked_count,
      'deferredCount', NEW.deferred_count,
      'runHash', NEW.run_hash,
      'dependencyFingerprint', NEW.dependency_fingerprint,
      'blockerSummary', NEW.blocker_summary
    );
  END IF;
  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR
     NEW.program_artifact_id IS DISTINCT FROM OLD.program_artifact_id OR
     NEW.approval_id IS DISTINCT FROM OLD.approval_id OR
     NEW.cohort_run_id IS DISTINCT FROM OLD.cohort_run_id OR
     NEW.dependency_fingerprint IS DISTINCT FROM OLD.dependency_fingerprint OR
     NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR
     NEW.dependency_version IS DISTINCT FROM OLD.dependency_version OR
     NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at OR
     (OLD.state <> 'building' AND NEW IS DISTINCT FROM OLD) OR
     (NEW.state IS DISTINCT FROM OLD.state AND NOT (OLD.state='building' AND NEW.state IN ('ready_held','failed','superseded'))) OR
     (OLD.receipt IS NOT NULL AND NEW.receipt IS DISTINCT FROM OLD.receipt) OR
     NEW.receipt_version IS DISTINCT FROM OLD.receipt_version THEN
    RAISE EXCEPTION 'CR06_PREPARATION_RUN_MUTATION_FORBIDDEN';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_prepared_enrollment()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_prepared_enrollment()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR
     NEW.cohort_ordinal IS DISTINCT FROM OLD.cohort_ordinal OR NEW.contact_id IS DISTINCT FROM OLD.contact_id OR
     NEW.contact_generation IS DISTINCT FROM OLD.contact_generation OR NEW.email_token_hash IS DISTINCT FROM OLD.email_token_hash OR
     NEW.sender_policy_version IS DISTINCT FROM OLD.sender_policy_version OR
     NEW.dependency_fingerprint IS DISTINCT FROM OLD.dependency_fingerprint OR NEW.evidence_snapshot IS DISTINCT FROM OLD.evidence_snapshot OR
     NEW.sequence_enrollment_id IS DISTINCT FROM OLD.sequence_enrollment_id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR
     (NEW.state IS DISTINCT FROM OLD.state AND NOT (OLD.state='ready_held' AND NEW.state IN ('removed','deferred','superseded'))) OR
     (NEW.manual_task_id IS DISTINCT FROM OLD.manual_task_id AND NOT (OLD.manual_task_id IS NULL AND NEW.manual_task_id IS NOT NULL)) OR
     (NEW.removal_reason IS DISTINCT FROM OLD.removal_reason AND NOT (
       OLD.state='ready_held' AND NEW.state IN ('removed','deferred','superseded') AND NEW.removal_reason IS NOT NULL
     )) THEN
    RAISE EXCEPTION 'CR06_PREPARED_ENROLLMENT_MUTATION_FORBIDDEN';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_scoped_reservation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_scoped_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'CR06_RESERVATION_IMMUTABLE';
  END IF;
  IF NEW.preparation_run_id IS DISTINCT FROM OLD.preparation_run_id OR
     NEW.reservation_key IS DISTINCT FROM OLD.reservation_key OR
     NEW.scope_type IS DISTINCT FROM OLD.scope_type OR
     NEW.scope_identity IS DISTINCT FROM OLD.scope_identity OR
     NEW.scope_window IS DISTINCT FROM OLD.scope_window OR
     NEW.reserved_members IS DISTINCT FROM OLD.reserved_members OR
     NEW.reserved_member_cap IS DISTINCT FROM OLD.reserved_member_cap OR
     NEW.effective_cap IS DISTINCT FROM OLD.effective_cap OR
     NEW.current_usage IS DISTINCT FROM OLD.current_usage OR
     NEW.send_capacity_units IS DISTINCT FROM OLD.send_capacity_units OR
     NEW.dependency_snapshot IS DISTINCT FROM OLD.dependency_snapshot OR
     NEW.receipt IS DISTINCT FROM OLD.receipt OR
     NEW.receipt_hash IS DISTINCT FROM OLD.receipt_hash OR
     NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'CR06_RESERVATION_IMMUTABLE';
  END IF;
  IF OLD.reconciliation_receipt IS NOT NULL OR
     NEW.reconciliation_receipt IS NULL OR
     NEW.reconciliation_receipt_hash IS NULL OR
     NEW.reconciliation_actor_id IS NULL OR
     NEW.reconciliation_as_of IS NULL OR
     NEW.reconciliation_key IS NULL THEN
    RAISE EXCEPTION 'CR06_RESERVATION_RECONCILIATION_EVIDENCE_INVALID';
  END IF;
  IF NOT (
    (OLD.state = 'held' AND NEW.state = 'reconciled' AND NEW.reconciled_at = NEW.reconciliation_as_of) OR
    (OLD.state = 'held' AND NEW.state = 'expired' AND OLD.expires_at <= clock_timestamp() AND NEW.reconciled_at = NEW.reconciliation_as_of) OR
    (OLD.state = 'held' AND NEW.state = 'superseded' AND NEW.reconciled_at = NEW.reconciliation_as_of)
  ) THEN
    RAISE EXCEPTION 'CR06_RESERVATION_TRANSITION_FORBIDDEN';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_guard_verified_manifest()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_guard_verified_manifest()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'CR06_IMMUTABLE_HISTORY'; END IF;
  IF NEW.manifest_version IS DISTINCT FROM OLD.manifest_version OR
     NEW.manifest_hash IS DISTINCT FROM OLD.manifest_hash OR
     NEW.program_count IS DISTINCT FROM OLD.program_count OR
     NEW.sequence_count IS DISTINCT FROM OLD.sequence_count OR
     NEW.content_count IS DISTINCT FROM OLD.content_count OR
     NEW.manual_task_count IS DISTINCT FROM OLD.manual_task_count OR
     NEW.document IS DISTINCT FROM OLD.document OR
     NEW.created_at IS DISTINCT FROM OLD.created_at OR
     (OLD.receipt IS NOT NULL AND NEW.receipt IS DISTINCT FROM OLD.receipt) THEN
    RAISE EXCEPTION 'CR06_MANIFEST_EVIDENCE_IMMUTABLE';
  END IF;
  IF OLD.status = 'verified' THEN
    IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'CR06_VERIFIED_MANIFEST_IMMUTABLE'; END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'dry_run' AND NEW.status = 'applying') OR
    (OLD.status IN ('dry_run','failed') AND NEW.status = 'applying') OR
    (OLD.status = 'applying' AND NEW.status IN ('verified','failed','rejected'))
  ) THEN
    RAISE EXCEPTION 'CR06_MANIFEST_STATE_TRANSITION_FORBIDDEN';
  END IF;
  IF OLD.status = 'applying' AND NEW.status = 'verified' AND (
    NEW.manifest_hash IS NULL OR NEW.document IS NULL OR NEW.receipt IS NULL OR
    NEW.program_count < 0 OR NEW.sequence_count < 0 OR NEW.content_count < 0 OR NEW.manual_task_count < 0
  ) THEN RAISE EXCEPTION 'CR06_VERIFIED_MANIFEST_INCOMPLETE'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cr06_validate_approved_artifact_insert()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cr06_validate_approved_artifact_insert()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE parent_kind TEXT;
BEGIN
  IF NEW.governance_state <> 'approved_inactive' THEN RETURN NEW; END IF;
  IF NEW.artifact_kind='program' AND NEW.parent_artifact_id IS NOT NULL THEN
    RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_TOPOLOGY_INVALID';
  ELSIF NEW.artifact_kind <> 'program' THEN
    SELECT artifact_kind INTO parent_kind FROM cr06_artifacts WHERE id=NEW.parent_artifact_id;
    IF parent_kind IS NULL
      OR (NEW.artifact_kind IN ('sequence_version','manual_task_definition') AND parent_kind <> 'program')
      OR (NEW.artifact_kind='content_version' AND parent_kind <> 'sequence_version') THEN
      RAISE EXCEPTION 'CR06_APPROVED_ARTIFACT_TOPOLOGY_INVALID';
    END IF;
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_append_only_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_append_only_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN RAISE EXCEPTION 'CRO02_IMMUTABLE_%', TG_TABLE_NAME; END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_bump_graph_membership()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_bump_graph_membership()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE edge text; lt text; li integer; rt text; ri integer;
BEGIN
  IF TG_TABLE_NAME='contact_business_link_decisions' THEN
    edge:='contact_business'; lt:='contact'; li:=NEW.contact_id; rt:='business'; ri:=NEW.business_id;
  ELSIF TG_TABLE_NAME='legacy_company_mapping_decisions' THEN
    edge:='legacy_company_business'; lt:='company'; li:=NEW.company_id; rt:='business'; ri:=NEW.business_id;
  ELSIF TG_TABLE_NAME='commercial_relationship_reviews' THEN
    edge:='relationship'; lt:='contact'; li:=NEW.contact_id; rt:='business'; ri:=NEW.business_id;
  ELSIF TG_TABLE_NAME='contact_identity_observations' THEN
    edge:='identity'; lt:='contact'; li:=NEW.contact_id; rt:='contact'; ri:=NEW.contact_id;
  ELSIF TG_TABLE_NAME='contact_merge_redirects' THEN
    edge:='contact_redirect'; lt:='contact'; li:=NEW.deprecated_contact_id; rt:='contact'; ri:=NEW.survivor_contact_id;
  ELSE
    RAISE EXCEPTION 'CRO02_UNKNOWN_MEMBERSHIP_WRITER';
  END IF;
  IF ri IS NULL THEN rt:=lt; ri:=li; END IF;
  INSERT INTO commercial_membership_revisions
    (edge_type,left_subject_type,left_subject_id,right_subject_type,right_subject_id,revision,authority_version,updated_at)
  VALUES(edge,lt,li,rt,ri,1,1,now())
  ON CONFLICT(edge_type,left_subject_type,left_subject_id,right_subject_type,right_subject_id)
  DO UPDATE SET revision=commercial_membership_revisions.revision+1,updated_at=now();
  INSERT INTO commercial_subject_revisions(subject_type,subject_id,revision,authority_version,updated_at)
    VALUES(lt,li,1,1,now())
    ON CONFLICT(subject_type,subject_id) DO UPDATE
      SET revision=commercial_subject_revisions.revision+1,updated_at=now();
  IF lt<>rt OR li<>ri THEN
    INSERT INTO commercial_subject_revisions(subject_type,subject_id,revision,authority_version,updated_at)
      VALUES(rt,ri,1,1,now())
      ON CONFLICT(subject_type,subject_id) DO UPDATE
        SET revision=commercial_subject_revisions.revision+1,updated_at=now();
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_command_immutable_fields_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_command_immutable_fields_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR NEW.subject_type IS DISTINCT FROM OLD.subject_type
     OR NEW.subject_id IS DISTINCT FROM OLD.subject_id OR NEW.target_class IS DISTINCT FROM OLD.target_class
     OR NEW.requested_by IS DISTINCT FROM OLD.requested_by OR NEW.evidence_fields IS DISTINCT FROM OLD.evidence_fields
     OR NEW.evidence_refs IS DISTINCT FROM OLD.evidence_refs OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.preview_dependency_fingerprint IS DISTINCT FROM OLD.preview_dependency_fingerprint
     OR NEW.purpose_policy_fingerprint IS DISTINCT FROM OLD.purpose_policy_fingerprint
     OR NEW.policy_version IS DISTINCT FROM OLD.policy_version OR NEW.preview_at IS DISTINCT FROM OLD.preview_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'CRO02_COMMAND_IMMUTABLE_FIELDS'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_contact_business_candidate_append_only()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_contact_business_candidate_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CRO02_IMMUTABLE_CONTACT_BUSINESS_LINK_CANDIDATE';
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_primary_source_same_contact_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_primary_source_same_contact_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.primary_source_event_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM contact_source_events
    WHERE id=NEW.primary_source_event_id AND contact_id=NEW.id
  ) THEN RAISE EXCEPTION 'CRO02_PRIMARY_SOURCE_CONTACT_MISMATCH'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_purpose_policy_immutable_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_purpose_policy_immutable_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CRO02_PURPOSE_POLICY_IMMUTABLE';
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_source_event_immutable_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_source_event_immutable_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.contact_id IS DISTINCT FROM OLD.contact_id
     OR NEW.event_key IS DISTINCT FROM OLD.event_key
     OR NEW.source_category IS DISTINCT FROM OLD.source_category
     OR NEW.source_type IS DISTINCT FROM OLD.source_type
     OR NEW.source_external_id IS DISTINCT FROM OLD.source_external_id
     OR NEW.import_execution_id IS DISTINCT FROM OLD.import_execution_id
     OR NEW.source_row_number IS DISTINCT FROM OLD.source_row_number
     OR NEW.row_fingerprint IS DISTINCT FROM OLD.row_fingerprint
     OR NEW.actor_type IS DISTINCT FROM OLD.actor_type
     OR NEW.actor_id IS DISTINCT FROM OLD.actor_id
     OR NEW.metadata IS DISTINCT FROM OLD.metadata
     OR NEW.first_seen_at IS DISTINCT FROM OLD.first_seen_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'CRO02_SOURCE_EVENT_IMMUTABLE';
  END IF;
  IF NEW.last_seen_at < OLD.last_seen_at THEN
    RAISE EXCEPTION 'CRO02_SOURCE_EVENT_LAST_SEEN_REGRESSION';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro02_supersedable_decision_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro02_supersedable_decision_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'CRO02_DECISION_IMMUTABLE'; END IF;
  IF to_jsonb(NEW) - 'superseded_at' IS DISTINCT FROM to_jsonb(OLD) - 'superseded_at'
     OR OLD.superseded_at IS NOT NULL
     OR NEW.superseded_at IS NULL
     OR NEW.superseded_at < OLD.created_at THEN
    RAISE EXCEPTION 'CRO02_DECISION_IMMUTABLE';
  END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_refresh_batch_accounting()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_refresh_batch_accounting()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE batch UUID := COALESCE(NEW.batch_id, OLD.batch_id);
BEGIN
  UPDATE cro03_enrichment_batches b
     SET blocked_count = s.blocked_count,
         completed_count = s.completed_count,
         failed_count = s.failed_count,
         cancelled_count = s.cancelled_count,
         superseded_count = s.superseded_count,
         outstanding_count = s.outstanding_count,
         state = CASE
           WHEN b.cancel_requested_at IS NOT NULL AND s.outstanding_count = 0 THEN 'cancelled'
           WHEN s.outstanding_count > 0 AND
                (s.completed_count + s.failed_count + s.cancelled_count + s.superseded_count) > 0
             THEN 'running'
           WHEN s.outstanding_count > 0 THEN b.state
           WHEN s.completed_count = 0 AND
                (s.failed_count + s.superseded_count) > 0 THEN 'failed'
           WHEN s.completed_count > 0 AND
                (s.failed_count + s.cancelled_count + s.superseded_count) > 0
             THEN 'partially_completed'
           ELSE 'completed'
         END,
         completed_at = CASE
           WHEN s.outstanding_count = 0 THEN COALESCE(b.completed_at, NOW())
           ELSE NULL
         END,
         updated_at = NOW()
    FROM (
      SELECT batch_id,
        COUNT(*) FILTER (WHERE state = 'blocked')::int blocked_count,
        COUNT(*) FILTER (WHERE state = 'completed')::int completed_count,
        COUNT(*) FILTER (WHERE state = 'failed')::int failed_count,
        COUNT(*) FILTER (WHERE state = 'cancelled')::int cancelled_count,
        COUNT(*) FILTER (WHERE state = 'superseded')::int superseded_count,
        COUNT(*) FILTER (WHERE state IN ('queued','running','waiting'))::int outstanding_count
      FROM cro03_enrichment_items WHERE batch_id = batch GROUP BY batch_id
    ) s
   WHERE b.id = s.batch_id;
  RETURN NULL;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_reject_cancelled_mutation_command()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_reject_cancelled_mutation_command()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  owning_batch_id UUID;
BEGIN
  SELECT batch_id INTO owning_batch_id
    FROM cro03_enrichment_items
   WHERE id = NEW.item_id;

  PERFORM 1 FROM cro03_enrichment_batches
   WHERE id = owning_batch_id AND state IN ('queued','running')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CRO03_MUTATION_AUTHORITY_INACTIVE';
  END IF;

  PERFORM 1 FROM cro03_enrichment_items
   WHERE id = NEW.item_id
     AND batch_id = owning_batch_id
     AND state NOT IN ('blocked','cancelled')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CRO03_MUTATION_AUTHORITY_INACTIVE';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_sfp_business_safety_fact_serialization()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_sfp_business_safety_fact_serialization()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  old_business_id INTEGER;
  new_business_id INTEGER;
  business_id_to_lock INTEGER;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_business_id := OLD.business_id; END IF;
  IF TG_OP <> 'DELETE' THEN new_business_id := NEW.business_id; END IF;

  FOR business_id_to_lock IN
    SELECT DISTINCT candidate_id
      FROM unnest(ARRAY[old_business_id,new_business_id]) AS ids(candidate_id)
     WHERE candidate_id IS NOT NULL
     ORDER BY candidate_id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(
      'sfp-business-safety-v1:' || business_id_to_lock::text, 0
    ));
  END LOOP;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_sfp_eligibility_projection_serialization()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_sfp_eligibility_projection_serialization()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'sfp-eligibility-projection-global-v1', 0
  ));
  RETURN NULL;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_source_subject_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_source_subject_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- Allow one-way tombstone: NULL → non-null (tombstone a subject)
  IF TG_OP = 'UPDATE'
     AND OLD.tombstoned_at IS NULL
     AND NEW.tombstoned_at IS NOT NULL
     AND OLD.id               = NEW.id
     AND OLD.subject_type     = NEW.subject_type
     AND OLD.subject_key      = NEW.subject_key
     AND OLD.source_system    = NEW.source_system
     AND OLD.created_at       = NEW.created_at
  THEN
    RETURN NEW;  -- permit tombstone
  END IF;

  -- Allow reactivation: non-null → NULL (un-tombstone a returning merchant)
  IF TG_OP = 'UPDATE'
     AND OLD.tombstoned_at IS NOT NULL
     AND NEW.tombstoned_at IS NULL
     AND OLD.id               = NEW.id
     AND OLD.subject_type     = NEW.subject_type
     AND OLD.subject_key      = NEW.subject_key
     AND OLD.source_system    = NEW.source_system
     AND OLD.created_at       = NEW.created_at
  THEN
    RETURN NEW;  -- permit reactivation
  END IF;

  RAISE EXCEPTION 'CRO03_IMMUTABLE_ROW_GUARD: % on % is not permitted', TG_OP, TG_TABLE_NAME;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03_validate_receipt_lineage()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03_validate_receipt_lineage()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  PERFORM 1 FROM cro03_provider_runs run
  JOIN provider_operations operation ON operation.id=NEW.provider_operation_id
   WHERE run.id=NEW.provider_run_id
     AND run.operation_id=NEW.provider_operation_id
     AND run.provider=NEW.provider
     AND operation.provider=NEW.provider
   FOR UPDATE OF run,operation;
  IF NOT FOUND THEN RAISE EXCEPTION 'CRO03_RECEIPT_RUN_OPERATION_PROVIDER_MISMATCH'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM cro03_provider_ledger ledger
     WHERE ledger.provider_run_id=NEW.provider_run_id
       AND ledger.provider_operation_id=NEW.provider_operation_id
       AND ledger.provider=NEW.provider
       AND ledger.units=NEW.units AND ledger.amount_micros=NEW.amount_micros
       AND ((NEW.billing_disposition='outstanding' AND ledger.event_type='reservation'
             AND ledger.disposition='outstanding')
         OR (NEW.billing_disposition<>'outstanding' AND ledger.event_type='terminal'
             AND ledger.disposition=NEW.billing_disposition))
  ) THEN RAISE EXCEPTION 'CRO03_RECEIPT_LEDGER_LINEAGE_MISMATCH'; END IF;
  RETURN NEW;
END $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03a_append_only_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03a_append_only_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CRO03A_APPEND_ONLY:%', TG_TABLE_NAME;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03b_append_only_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03b_append_only_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'CRO03B_APPEND_ONLY';
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03c_stage_input_integrity_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03c_stage_input_integrity_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE canonical_hash TEXT;
DECLARE generation_plan_hash TEXT;
DECLARE command_plan_hash TEXT;
BEGIN
  SELECT payload_hash INTO canonical_hash
    FROM cro03_source_observations WHERE id=NEW.source_observation_id FOR SHARE;
  SELECT g.stage_plan_hash,c.stage_plan_hash INTO generation_plan_hash,command_plan_hash
    FROM cro03c_generations g JOIN cro03c_commands c ON c.id=g.command_id
   WHERE g.id=NEW.generation_id FOR SHARE OF g,c;
  IF canonical_hash IS NULL OR canonical_hash <> NEW.source_payload_hash
     OR generation_plan_hash IS NULL OR generation_plan_hash <> command_plan_hash THEN
    RAISE EXCEPTION 'CRO03C_STAGE_INPUT_INTEGRITY_MISMATCH';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro03c_stage_input_reference_guard()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro03c_stage_input_reference_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE ref cro03c_stage_input_references%ROWTYPE;
BEGIN
  IF NEW.stage_input_reference_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO ref FROM cro03c_stage_input_references WHERE id=NEW.stage_input_reference_id;
  IF ref.id IS NULL OR ref.generation_id <> NEW.generation_id OR ref.stage_key <> NEW.stage_key
     OR ref.evidence_hash <> NEW.evidence_hash THEN
    RAISE EXCEPTION 'CRO03C_STAGE_INPUT_REFERENCE_MISMATCH';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro07_attempts_correlation_immutable()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro07_attempts_correlation_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.provider_account_id IS DISTINCT FROM OLD.provider_account_id THEN
    RAISE EXCEPTION 'cro07_attempts.provider_account_id is immutable after insert';
  END IF;
  IF NEW.provider_source IS DISTINCT FROM OLD.provider_source THEN
    RAISE EXCEPTION 'cro07_attempts.provider_source is immutable after insert';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.cro07_releases_correlation_immutable()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.cro07_releases_correlation_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.sender_route IS DISTINCT FROM OLD.sender_route THEN
    RAISE EXCEPTION 'cro07_releases.sender_route is immutable after insert';
  END IF;
  IF NEW.provider_source IS DISTINCT FROM OLD.provider_source THEN
    RAISE EXCEPTION 'cro07_releases.provider_source is immutable after insert';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.field_visits_append_only()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.field_visits_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'field_visits is append-only: UPDATE and DELETE are not permitted';
END; $function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.guard_sfp_dispatch_receipt_immutable()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.guard_sfp_dispatch_receipt_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.sfp_dispatch_receipt IS NOT NULL AND (
    NEW.sfp_dispatch_receipt IS DISTINCT FROM OLD.sfp_dispatch_receipt
    OR NEW.sfp_dispatch_receipt_fingerprint IS DISTINCT FROM OLD.sfp_dispatch_receipt_fingerprint
  ) THEN
    RAISE EXCEPTION 'SFP_DISPATCH_RECEIPT_IMMUTABLE';
  END IF;
  IF (NEW.sfp_dispatch_receipt IS NULL) <> (NEW.sfp_dispatch_receipt_fingerprint IS NULL) THEN
    RAISE EXCEPTION 'SFP_DISPATCH_RECEIPT_PAIR_REQUIRED';
  END IF;
  RETURN NEW;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.prevent_call_assist_feedback_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.prevent_call_assist_feedback_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'call_assist_feedback is append-only — UPDATE/DELETE not permitted';
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.prevent_call_assist_session_mutation()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.prevent_call_assist_session_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'call_assist_sessions is append-only — UPDATE/DELETE not permitted';
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.prevent_source_delete_with_revisions()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.prevent_source_delete_with_revisions()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM knowledge_source_revisions WHERE source_id = OLD.id LIMIT 1) THEN
    RAISE EXCEPTION 'Cannot delete knowledge source % — use archive instead (has revision history)', OLD.id;
  END IF;
  RETURN OLD;
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.provider_budget_period_ledger_immutable()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.provider_budget_period_ledger_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'provider_budget_period_ledger rows are immutable (archive-then-reset only)';
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF to_regprocedure('public.sfp_named_email_reviews_append_only()') IS NULL THEN
    EXECUTE $native_ddl$CREATE FUNCTION public.sfp_named_email_reviews_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'sfp_named_email_eligibility_reviews is append-only';
END;
$function$
$native_ddl$;
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.call_assist_feedback'::regclass AND tgname='call_assist_feedback_immutable') THEN
    EXECUTE 'CREATE TRIGGER call_assist_feedback_immutable BEFORE DELETE OR UPDATE ON public.call_assist_feedback FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_feedback_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.call_assist_sessions'::regclass AND tgname='call_assist_sessions_immutable') THEN
    EXECUTE 'CREATE TRIGGER call_assist_sessions_immutable BEFORE DELETE OR UPDATE ON public.call_assist_sessions FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_session_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.canonical_source_links'::regclass AND tgname='sfp_canonical_source_links_business_safety_serialization_trg') THEN
    EXECUTE 'CREATE TRIGGER sfp_canonical_source_links_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.canonical_source_links FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_classification_commands'::regclass AND tgname='cro02_command_immutable_fields') THEN
    EXECUTE 'CREATE TRIGGER cro02_command_immutable_fields BEFORE UPDATE ON public.commercial_classification_commands FOR EACH ROW EXECUTE FUNCTION cro02_command_immutable_fields_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_evidence_references'::regclass AND tgname='cro02_evidence_reference_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro02_evidence_reference_immutable BEFORE DELETE OR UPDATE ON public.commercial_evidence_references FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_purpose_policies'::regclass AND tgname='cro02_purpose_policy_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro02_purpose_policy_immutable BEFORE DELETE OR UPDATE ON public.commercial_purpose_policies FOR EACH ROW EXECUTE FUNCTION cro02_purpose_policy_immutable_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_relationship_candidates'::regclass AND tgname='cro02_relationship_candidate_guard') THEN
    EXECUTE 'CREATE TRIGGER cro02_relationship_candidate_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_candidates FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_relationship_reviews'::regclass AND tgname='cro02_relationship_review_guard') THEN
    EXECUTE 'CREATE TRIGGER cro02_relationship_review_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_relationship_reviews'::regclass AND tgname='cro02_review_membership_bump') THEN
    EXECUTE 'CREATE TRIGGER cro02_review_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_resolution_dependencies'::regclass AND tgname='cro02_dependency_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro02_dependency_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_dependencies FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commercial_resolution_snapshots'::regclass AND tgname='cro02_snapshot_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro02_snapshot_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_snapshots FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_business_link_candidates'::regclass AND tgname='contact_business_link_candidate_append_only') THEN
    EXECUTE 'CREATE TRIGGER contact_business_link_candidate_append_only BEFORE DELETE OR UPDATE ON public.contact_business_link_candidates FOR EACH ROW EXECUTE FUNCTION cro02_contact_business_candidate_append_only()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_business_link_decisions'::regclass AND tgname='cro02_link_decision_guard') THEN
    EXECUTE 'CREATE TRIGGER cro02_link_decision_guard BEFORE DELETE OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_business_link_decisions'::regclass AND tgname='cro02_link_membership_bump') THEN
    EXECUTE 'CREATE TRIGGER cro02_link_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_identity_observations'::regclass AND tgname='cro02_identity_membership_bump') THEN
    EXECUTE 'CREATE TRIGGER cro02_identity_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_identity_observations FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_merge_redirects'::regclass AND tgname='cro02_redirect_membership_bump') THEN
    EXECUTE 'CREATE TRIGGER cro02_redirect_membership_bump AFTER INSERT OR UPDATE OF active, retired_at ON public.contact_merge_redirects FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contact_source_events'::regclass AND tgname='cro02_source_event_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro02_source_event_immutable BEFORE UPDATE ON public.contact_source_events FOR EACH ROW EXECUTE FUNCTION cro02_source_event_immutable_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.contacts'::regclass AND tgname='cro02_primary_source_same_contact') THEN
    EXECUTE 'CREATE CONSTRAINT TRIGGER cro02_primary_source_same_contact AFTER INSERT OR UPDATE OF primary_source_event_id ON public.contacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cro02_primary_source_same_contact_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr04_channel_decisions'::regclass AND tgname='cr04_decision_delete_guard') THEN
    EXECUTE 'CREATE TRIGGER cr04_decision_delete_guard BEFORE DELETE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr04_channel_decisions'::regclass AND tgname='cr04_decision_update_guard') THEN
    EXECUTE 'CREATE TRIGGER cr04_decision_update_guard BEFORE UPDATE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr04_cohort_members'::regclass AND tgname='cr04_frozen_member_delete_guard') THEN
    EXECUTE 'CREATE TRIGGER cr04_frozen_member_delete_guard BEFORE DELETE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_forbid_member_delete()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr04_cohort_members'::regclass AND tgname='cr04_frozen_member_guard') THEN
    EXECUTE 'CREATE TRIGGER cr04_frozen_member_guard BEFORE UPDATE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_guard_frozen_member()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_approval_snapshots'::regclass AND tgname='cr06_approval_snapshot_immutable') THEN
    EXECUTE 'CREATE TRIGGER cr06_approval_snapshot_immutable BEFORE DELETE OR UPDATE ON public.cr06_approval_snapshots FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_artifacts'::regclass AND tgname='cr06_approved_artifact_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_approved_artifact_guard BEFORE UPDATE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_guard_artifact_history()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_artifacts'::regclass AND tgname='cr06_approved_artifact_insert_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_approved_artifact_insert_guard BEFORE INSERT ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_validate_approved_artifact_insert()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_artifacts'::regclass AND tgname='cr06_artifact_delete_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_artifact_delete_guard BEFORE DELETE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_forbid_history_delete()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_attribution_events'::regclass AND tgname='cr06_attribution_immutable') THEN
    EXECUTE 'CREATE TRIGGER cr06_attribution_immutable BEFORE DELETE OR UPDATE ON public.cr06_attribution_events FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_campaign_gate_revisions'::regclass AND tgname='cr06_campaign_gate_revision_immutable') THEN
    EXECUTE 'CREATE TRIGGER cr06_campaign_gate_revision_immutable BEFORE DELETE OR UPDATE ON public.cr06_campaign_gate_revisions FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_campaign_gates'::regclass AND tgname='cr06_campaign_gate_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_campaign_gate_guard BEFORE DELETE OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_guard_gate_history()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_campaign_gates'::regclass AND tgname='cr06_campaign_gate_revision_append') THEN
    EXECUTE 'CREATE TRIGGER cr06_campaign_gate_revision_append AFTER INSERT OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_append_gate_revision()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_delivery_intents'::regclass AND tgname='cr06_delivery_intent_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_delivery_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_delivery_intent()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_delivery_intents'::regclass AND tgname='cr06_delivery_intent_recipient_bind') THEN
    EXECUTE 'CREATE TRIGGER cr06_delivery_intent_recipient_bind BEFORE INSERT ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_delivery_intent_recipient()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_feedback_receipts'::regclass AND tgname='cr06_feedback_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cr06_feedback_receipt_immutable BEFORE DELETE OR UPDATE ON public.cr06_feedback_receipts FOR EACH ROW EXECUTE FUNCTION cr06_guard_feedback_receipt()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_manual_task_intents'::regclass AND tgname='cr06_manual_task_dependency_bind') THEN
    EXECUTE 'CREATE TRIGGER cr06_manual_task_dependency_bind BEFORE INSERT ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_manual_task_dependencies()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_manual_task_intents'::regclass AND tgname='cr06_manual_task_intent_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_manual_task_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_manual_task_intent()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_preparation_reservations'::regclass AND tgname='cr06_scoped_reservation_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_scoped_reservation_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_reservations FOR EACH ROW EXECUTE FUNCTION cr06_guard_scoped_reservation()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_preparation_runs'::regclass AND tgname='cr06_preparation_run_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_preparation_run_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_runs FOR EACH ROW EXECUTE FUNCTION cr06_guard_preparation_run()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_prepared_enrollments'::regclass AND tgname='cr06_prepared_enrollment_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_prepared_enrollment_guard BEFORE DELETE OR UPDATE ON public.cr06_prepared_enrollments FOR EACH ROW EXECUTE FUNCTION cr06_guard_prepared_enrollment()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_rollout_manifests'::regclass AND tgname='cr06_preverified_manifest_insert_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_preverified_manifest_insert_guard BEFORE INSERT ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_forbid_preverified_manifest_insert()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cr06_rollout_manifests'::regclass AND tgname='cr06_verified_manifest_guard') THEN
    EXECUTE 'CREATE TRIGGER cr06_verified_manifest_guard BEFORE DELETE OR UPDATE ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_guard_verified_manifest()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_batch_memberships'::regclass AND tgname='cro03_membership_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03_batch_memberships FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_candidate_dispositions'::regclass AND tgname='cro03_candidate_disposition_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_candidate_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidate_dispositions FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_candidates'::regclass AND tgname='cro03_candidate_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_enrichment_items'::regclass AND tgname='cro03_item_accounting_refresh') THEN
    EXECUTE 'CREATE TRIGGER cro03_item_accounting_refresh AFTER INSERT OR DELETE OR UPDATE ON public.cro03_enrichment_items FOR EACH ROW EXECUTE FUNCTION cro03_refresh_batch_accounting()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_mutation_commands'::regclass AND tgname='cro03_mutation_authority_guard') THEN
    EXECUTE 'CREATE TRIGGER cro03_mutation_authority_guard BEFORE INSERT ON public.cro03_mutation_commands FOR EACH ROW EXECUTE FUNCTION cro03_reject_cancelled_mutation_command()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_normalized_candidates'::regclass AND tgname='cro03_normalized_candidate_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_normalized_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_normalized_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_receipts'::regclass AND tgname='cro03_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_receipts'::regclass AND tgname='cro03_receipt_lineage_guard') THEN
    EXECUTE 'CREATE TRIGGER cro03_receipt_lineage_guard BEFORE INSERT OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_validate_receipt_lineage()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_source_occurrences'::regclass AND tgname='cro03a_occurrences_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03a_occurrences_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_occurrences FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_source_subjects'::regclass AND tgname='cro03_source_subject_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_source_subject_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_subjects FOR EACH ROW EXECUTE FUNCTION cro03_source_subject_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03_staging_recipes'::regclass AND tgname='cro03_staging_recipe_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03_staging_recipe_immutable BEFORE DELETE OR UPDATE ON public.cro03_staging_recipes FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03a_consumption_receipts'::regclass AND tgname='cro03a_consumption_receipts_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03a_consumption_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03a_consumption_receipts FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03a_handoffs'::regclass AND tgname='cro03a_handoffs_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03a_handoffs_immutable BEFORE DELETE OR UPDATE ON public.cro03a_handoffs FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03a_policy_documents'::regclass AND tgname='cro03a_policy_documents_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03a_policy_documents_immutable BEFORE DELETE OR UPDATE ON public.cro03a_policy_documents FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03a_qualification_decisions'::regclass AND tgname='cro03a_decisions_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03a_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03a_qualification_decisions FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_evidence_observations'::regclass AND tgname='cro03b_evidence_observations_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_evidence_observations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_evidence_observations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_field_candidates'::regclass AND tgname='cro03b_field_candidates_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_field_candidates_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_candidates FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_field_decisions'::regclass AND tgname='cro03b_field_decisions_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_field_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_decisions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_legacy_writer_fences'::regclass AND tgname='cro03b_legacy_writer_fences_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_legacy_writer_fences_immutable BEFORE DELETE OR UPDATE ON public.cro03b_legacy_writer_fences FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_projection_receipts'::regclass AND tgname='cro03b_projection_receipts_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_projection_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_recipe_definitions'::regclass AND tgname='cro03b_recipe_definitions_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_recipe_definitions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_definitions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_recipe_receipts'::regclass AND tgname='cro03b_recipe_receipts_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_recipe_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_stage_attempts'::regclass AND tgname='cro03b_stage_attempts_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_stage_attempts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_attempts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_stage_operations'::regclass AND tgname='cro03b_stage_operations_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_stage_operations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_operations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03b_stage_receipts'::regclass AND tgname='cro03b_stage_receipts_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03b_stage_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_activation_policies'::regclass AND tgname='cro03c_activation_policy_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_activation_policy_immutable BEFORE DELETE OR UPDATE ON public.cro03c_activation_policies FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_approval_receipt_revocations'::regclass AND tgname='cro03c_approval_receipt_revocation_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_approval_receipt_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipt_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_approval_receipts'::regclass AND tgname='cro03c_approval_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_approval_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_business_validation_authorizations'::regclass AND tgname='cro03c_biz_val_auth_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_biz_val_auth_immutable BEFORE DELETE OR UPDATE ON public.cro03c_business_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_deployment_inventories'::regclass AND tgname='cro03c_deployment_inventory_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_deployment_inventory_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventories FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_deployment_inventory_revocations'::regclass AND tgname='cro03c_deployment_inventory_revocation_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_deployment_inventory_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventory_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_dispatch_checkpoints'::regclass AND tgname='cro03c_dispatch_checkpoint_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_dispatch_checkpoint_immutable BEFORE DELETE OR UPDATE ON public.cro03c_dispatch_checkpoints FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_forbidden_effects'::regclass AND tgname='cro03c_effect_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_effect_immutable BEFORE DELETE OR UPDATE ON public.cro03c_forbidden_effects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_initial_memberships'::regclass AND tgname='cro03c_initial_membership_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_initial_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03c_initial_memberships FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_initial_subjects'::regclass AND tgname='cro03c_initial_subject_lineage_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_initial_subject_lineage_immutable BEFORE DELETE OR UPDATE OF command_id, run_id, handoff_id, frozen_handoff_hash, source_type, source_system, source_key_hash, source_payload_hash, lineage_state ON public.cro03c_initial_subjects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_projection_receipts'::regclass AND tgname='cro03c_projection_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_projection_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_receipts'::regclass AND tgname='cro03c_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_request_hop_receipts'::regclass AND tgname='cro03c_hop_receipt_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_hop_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_request_hop_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_runtime_attestations'::regclass AND tgname='cro03c_runtime_attestation_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_runtime_attestation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_runtime_attestations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_stage_dispositions'::regclass AND tgname='cro03c_stage_disposition_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_stage_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_stage_dispositions'::regclass AND tgname='cro03c_stage_input_reference_guard') THEN
    EXECUTE 'CREATE TRIGGER cro03c_stage_input_reference_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_reference_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_stage_input_references'::regclass AND tgname='cro03c_stage_input_integrity_guard') THEN
    EXECUTE 'CREATE TRIGGER cro03c_stage_input_integrity_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_integrity_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_stage_input_references'::regclass AND tgname='cro03c_stage_input_reference_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_stage_input_reference_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_validation_authorizations'::regclass AND tgname='cro03c_validation_authorization_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_validation_authorization_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro03c_validation_revocations'::regclass AND tgname='cro03c_validation_revocation_immutable') THEN
    EXECUTE 'CREATE TRIGGER cro03c_validation_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro07_attempts'::regclass AND tgname='cro07_attempts_correlation_immutable_trg') THEN
    EXECUTE 'CREATE TRIGGER cro07_attempts_correlation_immutable_trg BEFORE UPDATE ON public.cro07_attempts FOR EACH ROW EXECUTE FUNCTION cro07_attempts_correlation_immutable()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cro07_releases'::regclass AND tgname='cro07_releases_correlation_immutable_trg') THEN
    EXECUTE 'CREATE TRIGGER cro07_releases_correlation_immutable_trg BEFORE UPDATE ON public.cro07_releases FOR EACH ROW EXECUTE FUNCTION cro07_releases_correlation_immutable()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.field_visits'::regclass AND tgname='trg_field_visits_no_delete') THEN
    EXECUTE 'CREATE TRIGGER trg_field_visits_no_delete BEFORE DELETE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.field_visits'::regclass AND tgname='trg_field_visits_no_update') THEN
    EXECUTE 'CREATE TRIGGER trg_field_visits_no_update BEFORE UPDATE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.knowledge_sources'::regclass AND tgname='no_delete_source_with_revisions') THEN
    EXECUTE 'CREATE TRIGGER no_delete_source_with_revisions BEFORE DELETE ON public.knowledge_sources FOR EACH ROW EXECUTE FUNCTION prevent_source_delete_with_revisions()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.legacy_company_mapping_decisions'::regclass AND tgname='cro02_mapping_decision_guard') THEN
    EXECUTE 'CREATE TRIGGER cro02_mapping_decision_guard BEFORE DELETE OR UPDATE ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.legacy_company_mapping_decisions'::regclass AND tgname='cro02_mapping_membership_bump') THEN
    EXECUTE 'CREATE TRIGGER cro02_mapping_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.provider_budget_period_ledger'::regclass AND tgname='provider_budget_period_ledger_immutable_trg') THEN
    EXECUTE 'CREATE TRIGGER provider_budget_period_ledger_immutable_trg BEFORE DELETE OR UPDATE ON public.provider_budget_period_ledger FOR EACH ROW EXECUTE FUNCTION provider_budget_period_ledger_immutable()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.provider_operations'::regclass AND tgname='provider_operations_dispatch_receipt_immutable_trg') THEN
    EXECUTE 'CREATE TRIGGER provider_operations_dispatch_receipt_immutable_trg BEFORE UPDATE ON public.provider_operations FOR EACH ROW EXECUTE FUNCTION guard_sfp_dispatch_receipt_immutable()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sdr_merchants'::regclass AND tgname='sfp_sdr_merchants_business_safety_serialization_trg') THEN
    EXECUTE 'CREATE TRIGGER sfp_sdr_merchants_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sdr_merchants FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sfp_named_email_eligibility_reviews'::regclass AND tgname='sfp_named_email_reviews_append_only_trg') THEN
    EXECUTE 'CREATE TRIGGER sfp_named_email_reviews_append_only_trg BEFORE DELETE OR UPDATE ON public.sfp_named_email_eligibility_reviews FOR EACH ROW EXECUTE FUNCTION sfp_named_email_reviews_append_only()';
  END IF;
END $native_create$;

DO $native_create$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sfp_outreach_eligibility'::regclass AND tgname='sfp_eligibility_projection_serialization_trg') THEN
    EXECUTE 'CREATE TRIGGER sfp_eligibility_projection_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sfp_outreach_eligibility FOR EACH STATEMENT EXECUTE FUNCTION cro03_sfp_eligibility_projection_serialization()';
  END IF;
END $native_create$;

DO $native_catalog$
DECLARE expected record; actual text; object_oid oid;
BEGIN
  IF current_setting('session_replication_role') <> 'origin' THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_REQUIRES_ORIGIN_REPLICATION_ROLE';
  END IF;
  FOR expected IN SELECT * FROM (VALUES
('call_assist_feedback','465a3d23f621d065dc88f3d3bbfa1de1','465a3d23f621d065dc88f3d3bbfa1de1'),
('call_assist_sessions','8191053183aa2675dd0408d9fd7ad08b','8191053183aa2675dd0408d9fd7ad08b'),
('canonical_source_links','bda12b0cca504be1f44e5a0227280cab','bda12b0cca504be1f44e5a0227280cab'),
('commercial_classification_commands','3fbac3caaa63ea48c19b10c1f5095aeb','3fbac3caaa63ea48c19b10c1f5095aeb'),
('commercial_evidence_references','cd5c51eec7a6778ff43a21c3310fdbe4','cd5c51eec7a6778ff43a21c3310fdbe4'),
('commercial_membership_revisions','08a0266bdf3e27f16e8536fe0d5a9daa','08a0266bdf3e27f16e8536fe0d5a9daa'),
('commercial_purpose_policies','d060c18f04554753245156a92565ca0e','d060c18f04554753245156a92565ca0e'),
('commercial_relationship_candidates','e7de965e7f1559e49ca0489c3b1e994f','e7de965e7f1559e49ca0489c3b1e994f'),
('commercial_relationship_reviews','5c1356cc3a216271655906124262dbdc','5c1356cc3a216271655906124262dbdc'),
('commercial_resolution_dependencies','c4aa155d1221bf6101e3c24daafa76d1','c4aa155d1221bf6101e3c24daafa76d1'),
('commercial_resolution_snapshots','fe452d0302d984a6e9846aa0fa73aa62','fe452d0302d984a6e9846aa0fa73aa62'),
('commercial_subject_revisions','c2cf4c0132679c93a236ff0efe73ba77','c2cf4c0132679c93a236ff0efe73ba77'),
('contact_business_link_candidates','c9afeeb75714d9965a61ae7f14f0aadf','c9afeeb75714d9965a61ae7f14f0aadf'),
('contact_business_link_decisions','86b185ad699e4a53ef2d5f525eb25666','86b185ad699e4a53ef2d5f525eb25666'),
('contact_identity_observations','fb78b025ab1775662361dbc49f5ba1da','fb78b025ab1775662361dbc49f5ba1da'),
('contact_merge_redirects','07231881fa7ce865c8253d5701f1ea44','07231881fa7ce865c8253d5701f1ea44'),
('contact_source_events','0420e637b8cd6286665a0ab41e893f9d','0420e637b8cd6286665a0ab41e893f9d'),
('contacts','337f28f2e4a1c4d03a790fb9e6d95f85','c1618ad9ce0a9ee7bf96355601996c79'),
('cr04_channel_decisions','c53fa4c9ae4a86bdf9590ce2796ce18b','c53fa4c9ae4a86bdf9590ce2796ce18b'),
('cr04_cohort_members','127a8314325284dafc85434b5b0e1d70','127a8314325284dafc85434b5b0e1d70'),
('cr06_approval_snapshots','6f6060d385b65dcf615b4762d0f17c1b','6f6060d385b65dcf615b4762d0f17c1b'),
('cr06_artifacts','2c565e26cc0e59a0cdd82d00db4f50aa','2c565e26cc0e59a0cdd82d00db4f50aa'),
('cr06_attribution_events','506ff2e945434ffd371ce64356f486e0','506ff2e945434ffd371ce64356f486e0'),
('cr06_campaign_gate_revisions','d72aeef081d293ef08637f4d0b2f023c','d72aeef081d293ef08637f4d0b2f023c'),
('cr06_campaign_gates','b377e178d3443b671eee06cb47f2ba21','b377e178d3443b671eee06cb47f2ba21'),
('cr06_delivery_intents','8c2de04652f1a146395b5277072f96f0','8c2de04652f1a146395b5277072f96f0'),
('cr06_feedback_receipts','17a8fdf4a0f64606a55720bca0fe5bfc','17a8fdf4a0f64606a55720bca0fe5bfc'),
('cr06_manual_task_intents','9b437c9a7638fe3dfff81abb23e8161f','9b437c9a7638fe3dfff81abb23e8161f'),
('cr06_preparation_reservations','4b550014657c5335dbd40f26570db695','4b550014657c5335dbd40f26570db695'),
('cr06_preparation_runs','4116e540d2116b070a0756b86db3dea6','4116e540d2116b070a0756b86db3dea6'),
('cr06_prepared_enrollments','eef89bc9a67573f4df6f25072b248bc8','eef89bc9a67573f4df6f25072b248bc8'),
('cr06_rollout_manifests','f73173273f1452c7f3c33c7438c9b209','f73173273f1452c7f3c33c7438c9b209'),
('cro03_batch_memberships','29c52ea2ee089bb7d0fbee2e9c626229','29c52ea2ee089bb7d0fbee2e9c626229'),
('cro03_candidate_dispositions','646141d95aadfbcc1aebe23c82105e9e','646141d95aadfbcc1aebe23c82105e9e'),
('cro03_candidates','ce8fe511ad7862fad6c7bf7b3e30c02f','ce8fe511ad7862fad6c7bf7b3e30c02f'),
('cro03_enrichment_batches','5b1436beb60a89a6d5ae28aeba901ebf','5b1436beb60a89a6d5ae28aeba901ebf'),
('cro03_enrichment_items','3ab25134ea2cf5a2daee3bb44870aca7','3ab25134ea2cf5a2daee3bb44870aca7'),
('cro03_mutation_commands','38daa0466064fccc40feddea169fa377','38daa0466064fccc40feddea169fa377'),
('cro03_normalized_candidates','e1e0847e48867bee6a9420e81565895e','e1e0847e48867bee6a9420e81565895e'),
('cro03_provider_ledger','8e76044959accf1b24f18246568dade9','8e76044959accf1b24f18246568dade9'),
('cro03_provider_runs','5504af4b46de9deace5d7582b944ec0d','5504af4b46de9deace5d7582b944ec0d'),
('cro03_receipts','8dc306ccef47b4d05ec2c7dafb841f91','8dc306ccef47b4d05ec2c7dafb841f91'),
('cro03_source_observations','e7518191c3961f9abe0b46e053f64468','e7518191c3961f9abe0b46e053f64468'),
('cro03_source_occurrences','a9d299f257605969915f95a78af4a3cc','a9d299f257605969915f95a78af4a3cc'),
('cro03_source_subjects','0bfdd1719d590f7405810a75fd30019b','0bfdd1719d590f7405810a75fd30019b'),
('cro03_staging_recipes','4c4d5bad34e41602158059a33be6f6bb','4c4d5bad34e41602158059a33be6f6bb'),
('cro03a_consumption_receipts','556da3be6a4e4862e60329610e428719','556da3be6a4e4862e60329610e428719'),
('cro03a_handoffs','540e4abd97029191abebd700d81be3a8','540e4abd97029191abebd700d81be3a8'),
('cro03a_policy_documents','34c611935723c42e03ee39d4047d4239','34c611935723c42e03ee39d4047d4239'),
('cro03a_qualification_decisions','b3ca0d14813aacac8090d0e2440133c0','b3ca0d14813aacac8090d0e2440133c0'),
('cro03b_evidence_observations','046b2ce2e5d9060afd9a0763775e3bb3','046b2ce2e5d9060afd9a0763775e3bb3'),
('cro03b_field_candidates','5094c54ae78a933cb852774ca2733da5','5094c54ae78a933cb852774ca2733da5'),
('cro03b_field_decisions','4e5492714baef6782360383dde94ad48','4e5492714baef6782360383dde94ad48'),
('cro03b_legacy_writer_fences','0fb0f53f3ebb176bc9d1378992e989d9','0fb0f53f3ebb176bc9d1378992e989d9'),
('cro03b_projection_receipts','221a41033f04b5ed56425f3d12253f24','221a41033f04b5ed56425f3d12253f24'),
('cro03b_recipe_definitions','ff8bddced1ed8e2a09f4bbfdf7325515','ff8bddced1ed8e2a09f4bbfdf7325515'),
('cro03b_recipe_receipts','bf6689066061b215c4cf3ee0b3f11db3','bf6689066061b215c4cf3ee0b3f11db3'),
('cro03b_stage_attempts','cf69dc90c961201ddd90fe65a424bebf','cf69dc90c961201ddd90fe65a424bebf'),
('cro03b_stage_operations','27e246fd38854f6b8bb2fff6c09678a3','27e246fd38854f6b8bb2fff6c09678a3'),
('cro03b_stage_receipts','b8e768df1fa4d2c8a74a17ffd91f2230','b8e768df1fa4d2c8a74a17ffd91f2230'),
('cro03c_activation_policies','8646e3c3016887397994129e3639bd41','8646e3c3016887397994129e3639bd41'),
('cro03c_approval_receipt_revocations','9bb7da2ca5449e5c3e1660e30a6ebc00','9bb7da2ca5449e5c3e1660e30a6ebc00'),
('cro03c_approval_receipts','4d2b9b5f90f23480059aef1b2b89c32d','4d2b9b5f90f23480059aef1b2b89c32d'),
('cro03c_business_validation_authorizations','c07e34044d7fd83ceb44a817203a71cd','c07e34044d7fd83ceb44a817203a71cd'),
('cro03c_commands','881d34c7587f86d54a0f7c7792c9d66a','881d34c7587f86d54a0f7c7792c9d66a'),
('cro03c_deployment_inventories','a291dc31050e07f91eb9c064c45f3037','a291dc31050e07f91eb9c064c45f3037'),
('cro03c_deployment_inventory_revocations','aba7d6e6c8ee62c97a738cbb1d181341','aba7d6e6c8ee62c97a738cbb1d181341'),
('cro03c_dispatch_checkpoints','8d24e1694a0bf154e2f559a6346b5a0d','8d24e1694a0bf154e2f559a6346b5a0d'),
('cro03c_forbidden_effects','22045809d3d89895d8e958e6b0cbbb91','22045809d3d89895d8e958e6b0cbbb91'),
('cro03c_generations','861239b65841e923533510c6f2776925','861239b65841e923533510c6f2776925'),
('cro03c_initial_memberships','15ec1ee1e4ad00f10c4172ebdc94c784','15ec1ee1e4ad00f10c4172ebdc94c784'),
('cro03c_initial_subjects','518051609d55e9a30626a610faf3ec16','518051609d55e9a30626a610faf3ec16'),
('cro03c_projection_receipts','be27563b1c5754d7a11f653edb56e705','be27563b1c5754d7a11f653edb56e705'),
('cro03c_receipts','dfa3e0db543c00e84f4985998e25d04c','dfa3e0db543c00e84f4985998e25d04c'),
('cro03c_request_hop_receipts','3874640a07d262ba33c3758d83356b60','3874640a07d262ba33c3758d83356b60'),
('cro03c_runtime_attestations','5193c839224b43ad43c63cd863eb3f4f','5193c839224b43ad43c63cd863eb3f4f'),
('cro03c_stage_dispositions','4535d3f40325f1735aa75cd6b6c9fe60','4535d3f40325f1735aa75cd6b6c9fe60'),
('cro03c_stage_input_references','671cfeab675d7d17ed4759704771a8c7','671cfeab675d7d17ed4759704771a8c7'),
('cro03c_validation_authorizations','19b0f377e3ae7d44ea5ebde4a7a8b9bd','19b0f377e3ae7d44ea5ebde4a7a8b9bd'),
('cro03c_validation_revocations','7bc28dcdef56c988a147004e1d97caad','7bc28dcdef56c988a147004e1d97caad'),
('cro07_attempts','13319021678af36c705cf3ce4f94788d','13319021678af36c705cf3ce4f94788d'),
('cro07_releases','c0631e21668468f7450f491970ddc613','c0631e21668468f7450f491970ddc613'),
('field_visits','3cf01764606190528316b3f1e2cc9374','3cf01764606190528316b3f1e2cc9374'),
('knowledge_source_revisions','3fff6fc6afd37bf715adf262d23fdea9','3fff6fc6afd37bf715adf262d23fdea9'),
('knowledge_sources','1e8410f43f49f6b1f99c57d07033de32','1e8410f43f49f6b1f99c57d07033de32'),
('legacy_company_mapping_decisions','8ef91d0bd7821f2d280461fe81ade01a','8ef91d0bd7821f2d280461fe81ade01a'),
('provider_budget_period_ledger','cb7253bcedbec772b574b4bd98cb8d72','cb7253bcedbec772b574b4bd98cb8d72'),
('provider_operations','a97cb3d4ab1a87263c3413501946f21e','a97cb3d4ab1a87263c3413501946f21e'),
('sdr_merchants','156eadd373df5047b86932c1d5fd9f08','156eadd373df5047b86932c1d5fd9f08'),
('sfp_named_email_eligibility_reviews','e8444772cbdfa7044fd20c509a930524','e8444772cbdfa7044fd20c509a930524'),
('sfp_outreach_eligibility','d9f174483b8c681c2f5d02fb8a85d884','d9f174483b8c681c2f5d02fb8a85d884')
  ) AS contracts(name, reference_hash, production_hash) LOOP
    object_oid := to_regclass('public.' || quote_ident(expected.name));
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=object_oid AND relkind='r' AND NOT relispartition AND NOT relrowsecurity) THEN
      RAISE EXCEPTION 'NATIVE_RELATION_DRIFT: % (missing, partitioned, or RLS)', expected.name;
    END IF;
    SELECT md5(string_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,
      md5(coalesce(pg_get_expr(d.adbin,d.adrelid),'')))::text,E'\n' ORDER BY a.attname))
      INTO actual FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
     WHERE a.attrelid=object_oid AND a.attnum>0 AND NOT a.attisdropped;
    IF actual IS DISTINCT FROM expected.reference_hash AND actual IS DISTINCT FROM expected.production_hash THEN
      RAISE EXCEPTION 'NATIVE_COLUMN_DRIFT: %', expected.name;
    END IF;
    -- Canonical bodies use unqualified relations. Refuse shadowing in this session.
    IF to_regclass(quote_ident(expected.name)) IS DISTINCT FROM object_oid THEN
      RAISE EXCEPTION 'NATIVE_RELATION_SHADOWED: %', expected.name;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('cr04_forbid_decision_mutation()','e838f7d2640980b01aba720446a13d37',false),
('cr04_forbid_member_delete()','31805d3087c0fde10c9ebcbc2128eec4',false),
('cr04_guard_frozen_member()','22a2425523cb1c525e1c2911a50ee82b',false),
('cr06_append_gate_revision()','3f46275951e1dad69ec8298f2c592d5b',false),
('cr06_bind_delivery_intent_recipient()','7886f64a8656da378c64e324f399875f',false),
('cr06_bind_manual_task_dependencies()','3d982bde2d9efa39a820d7ca440a780f',false),
('cr06_forbid_approved_mutation()','036cca6bedd969d8a8e3a9ca8d1a647c',false),
('cr06_forbid_history_delete()','bc36f0843fb9863a28b2d1f6c887ff47',false),
('cr06_forbid_immutable_history_mutation()','3349ae3d622bfc01ccf53afe8cb015f1',false),
('cr06_forbid_preverified_manifest_insert()','a9233129c916412d675d1bcffc499bd2',false),
('cr06_guard_artifact_history()','874250ffb449ca3cc776fa946eb18cc2',false),
('cr06_guard_delivery_intent()','31bf5da5d8e559980b03a4997dc2bb6e',false),
('cr06_guard_feedback_receipt()','797d1e5fa1b318cc983598baf5ff4591',false),
('cr06_guard_gate_history()','d96ba3761e954abbb30413b78fa37e5f',false),
('cr06_guard_held_intent_mutation()','2c7e9d3eab3ba3bbecedd410ef397481',false),
('cr06_guard_manifest_receipt()','c477b52062255b7f3188d3a85a3ee9f6',false),
('cr06_guard_manual_task_intent()','b35d5f6d11076c28f778beb1d756847d',false),
('cr06_guard_preparation_run()','7cf60adf1aadb0b27471866d7154639f',false),
('cr06_guard_prepared_enrollment()','296a1cbf70586251e5bc9cf69e8107c2',false),
('cr06_guard_scoped_reservation()','c80904bd124c16c7311ed709142353af',false),
('cr06_guard_verified_manifest()','9a48b0b48f74b7bf0ec1eb04d1cca41b',false),
('cr06_validate_approved_artifact_insert()','9c60c448300d63b24ea67a44a5130bfa',false),
('cro02_append_only_guard()','4fcfada8d003d86981d745725cd791e8',false),
('cro02_bump_graph_membership()','9d7e8b88dd99cd2408aa4bf1a24ab3c0',false),
('cro02_command_immutable_fields_guard()','a2162c2854852bc1dc1feb3df23d6962',false),
('cro02_contact_business_candidate_append_only()','66426e78cb52d41223ff008df70f1168',false),
('cro02_primary_source_same_contact_guard()','dbb922ee7db81cb218af7294909ebf44',false),
('cro02_purpose_policy_immutable_guard()','33b31e723a8fc3fd38d65aa12aaf3afd',false),
('cro02_source_event_immutable_guard()','d631a60230a37fdccea6ef6caefd7e9e',false),
('cro02_supersedable_decision_guard()','4ffbdbea28620b56e6bcb398c13b1774',false),
('cro03_refresh_batch_accounting()','edcb4b02135041db78f2f788af6a8214',false),
('cro03_reject_cancelled_mutation_command()','82339631560a3810deefede0ac21febc',false),
('cro03_sfp_business_safety_fact_serialization()','27b34b9cba2808fdef97df74a0bfe01d',false),
('cro03_sfp_eligibility_projection_serialization()','86571440618b277642cfc00d88393a61',false),
('cro03_source_subject_guard()','b8eae6693bffed4c678a45bdc5df1436',false),
('cro03_validate_receipt_lineage()','992c1640fbc284ca879cea8c29d12af2',false),
('cro03a_append_only_guard()','360971f23369c01987a995505340ab05',false),
('cro03b_append_only_guard()','7ef36960fe4464561bde0c04d7fa22c6',false),
('cro03c_stage_input_integrity_guard()','19bbfe78a4185c17c79398cdf96a43e6',false),
('cro03c_stage_input_reference_guard()','44dd1a75dffeaa73430eedf1cd1d44e1',false),
('cro07_attempts_correlation_immutable()','8ae9aca3cd7b4adcb7fdcf07fddc288d',false),
('cro07_releases_correlation_immutable()','7c1caf4ced5a4fda4669814b7b956c73',false),
('field_visits_append_only()','9cf2cb471d741aaf0390eb6a7f9a9fc2',false),
('guard_sfp_dispatch_receipt_immutable()','df81bbe80dde30113d715bd89e900934',false),
('prevent_call_assist_feedback_mutation()','4853ef1d7d54dc7a0bf35e4fbbbe55a1',false),
('prevent_call_assist_session_mutation()','7a93ae88afa8848501989b4949e151d2',false),
('prevent_source_delete_with_revisions()','dc532a979f6e3ebd79648be2cd6793ff',false),
('provider_budget_period_ledger_immutable()','501222be7cd3568a2efd7cf01df93a75',false),
('sfp_named_email_reviews_append_only()','6f7d452fc0d6852e9f1db722a624a980',false),
('cro03_immutable_row_guard()','9f10f346276f2d0408b1bf16fd4e9eca',true)
  ) AS functions(signature, fingerprint, required) LOOP
    object_oid := to_regprocedure('public.' || expected.signature);
    IF object_oid IS NULL THEN
      IF expected.required THEN RAISE EXCEPTION 'NATIVE_DEPENDENCY_MISSING: %', expected.signature; END IF;
    ELSIF md5(pg_get_functiondef(object_oid)) IS DISTINCT FROM expected.fingerprint THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_DRIFT: %', expected.signature;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
      AND proname=split_part(expected.signature,'(',1) AND oid IS DISTINCT FROM object_oid) THEN
      RAISE EXCEPTION 'NATIVE_FUNCTION_OVERLOAD_DRIFT: %', expected.signature;
    END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('call_assist_feedback','call_assist_feedback_immutable','CREATE TRIGGER call_assist_feedback_immutable BEFORE DELETE OR UPDATE ON public.call_assist_feedback FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_feedback_mutation()','O'),
('call_assist_sessions','call_assist_sessions_immutable','CREATE TRIGGER call_assist_sessions_immutable BEFORE DELETE OR UPDATE ON public.call_assist_sessions FOR EACH ROW EXECUTE FUNCTION prevent_call_assist_session_mutation()','O'),
('canonical_source_links','sfp_canonical_source_links_business_safety_serialization_trg','CREATE TRIGGER sfp_canonical_source_links_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.canonical_source_links FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()','O'),
('commercial_classification_commands','cro02_command_immutable_fields','CREATE TRIGGER cro02_command_immutable_fields BEFORE UPDATE ON public.commercial_classification_commands FOR EACH ROW EXECUTE FUNCTION cro02_command_immutable_fields_guard()','O'),
('commercial_evidence_references','cro02_evidence_reference_immutable','CREATE TRIGGER cro02_evidence_reference_immutable BEFORE DELETE OR UPDATE ON public.commercial_evidence_references FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_purpose_policies','cro02_purpose_policy_immutable','CREATE TRIGGER cro02_purpose_policy_immutable BEFORE DELETE OR UPDATE ON public.commercial_purpose_policies FOR EACH ROW EXECUTE FUNCTION cro02_purpose_policy_immutable_guard()','O'),
('commercial_relationship_candidates','cro02_relationship_candidate_guard','CREATE TRIGGER cro02_relationship_candidate_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_candidates FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_relationship_reviews','cro02_relationship_review_guard','CREATE TRIGGER cro02_relationship_review_guard BEFORE DELETE OR UPDATE ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('commercial_relationship_reviews','cro02_review_membership_bump','CREATE TRIGGER cro02_review_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.commercial_relationship_reviews FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('commercial_resolution_dependencies','cro02_dependency_immutable','CREATE TRIGGER cro02_dependency_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_dependencies FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('commercial_resolution_snapshots','cro02_snapshot_immutable','CREATE TRIGGER cro02_snapshot_immutable BEFORE DELETE OR UPDATE ON public.commercial_resolution_snapshots FOR EACH ROW EXECUTE FUNCTION cro02_append_only_guard()','O'),
('contact_business_link_candidates','contact_business_link_candidate_append_only','CREATE TRIGGER contact_business_link_candidate_append_only BEFORE DELETE OR UPDATE ON public.contact_business_link_candidates FOR EACH ROW EXECUTE FUNCTION cro02_contact_business_candidate_append_only()','O'),
('contact_business_link_decisions','cro02_link_decision_guard','CREATE TRIGGER cro02_link_decision_guard BEFORE DELETE OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('contact_business_link_decisions','cro02_link_membership_bump','CREATE TRIGGER cro02_link_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_identity_observations','cro02_identity_membership_bump','CREATE TRIGGER cro02_identity_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.contact_identity_observations FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_merge_redirects','cro02_redirect_membership_bump','CREATE TRIGGER cro02_redirect_membership_bump AFTER INSERT OR UPDATE OF active, retired_at ON public.contact_merge_redirects FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('contact_source_events','cro02_source_event_immutable','CREATE TRIGGER cro02_source_event_immutable BEFORE UPDATE ON public.contact_source_events FOR EACH ROW EXECUTE FUNCTION cro02_source_event_immutable_guard()','O'),
('contacts','cro02_primary_source_same_contact','CREATE CONSTRAINT TRIGGER cro02_primary_source_same_contact AFTER INSERT OR UPDATE OF primary_source_event_id ON public.contacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cro02_primary_source_same_contact_guard()','O'),
('cr04_channel_decisions','cr04_decision_delete_guard','CREATE TRIGGER cr04_decision_delete_guard BEFORE DELETE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()','O'),
('cr04_channel_decisions','cr04_decision_update_guard','CREATE TRIGGER cr04_decision_update_guard BEFORE UPDATE ON public.cr04_channel_decisions FOR EACH ROW EXECUTE FUNCTION cr04_forbid_decision_mutation()','O'),
('cr04_cohort_members','cr04_frozen_member_delete_guard','CREATE TRIGGER cr04_frozen_member_delete_guard BEFORE DELETE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_forbid_member_delete()','O'),
('cr04_cohort_members','cr04_frozen_member_guard','CREATE TRIGGER cr04_frozen_member_guard BEFORE UPDATE ON public.cr04_cohort_members FOR EACH ROW EXECUTE FUNCTION cr04_guard_frozen_member()','O'),
('cr06_approval_snapshots','cr06_approval_snapshot_immutable','CREATE TRIGGER cr06_approval_snapshot_immutable BEFORE DELETE OR UPDATE ON public.cr06_approval_snapshots FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_artifacts','cr06_approved_artifact_guard','CREATE TRIGGER cr06_approved_artifact_guard BEFORE UPDATE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_guard_artifact_history()','O'),
('cr06_artifacts','cr06_approved_artifact_insert_guard','CREATE TRIGGER cr06_approved_artifact_insert_guard BEFORE INSERT ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_validate_approved_artifact_insert()','O'),
('cr06_artifacts','cr06_artifact_delete_guard','CREATE TRIGGER cr06_artifact_delete_guard BEFORE DELETE ON public.cr06_artifacts FOR EACH ROW EXECUTE FUNCTION cr06_forbid_history_delete()','O'),
('cr06_attribution_events','cr06_attribution_immutable','CREATE TRIGGER cr06_attribution_immutable BEFORE DELETE OR UPDATE ON public.cr06_attribution_events FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revision_immutable','CREATE TRIGGER cr06_campaign_gate_revision_immutable BEFORE DELETE OR UPDATE ON public.cr06_campaign_gate_revisions FOR EACH ROW EXECUTE FUNCTION cr06_forbid_immutable_history_mutation()','O'),
('cr06_campaign_gates','cr06_campaign_gate_guard','CREATE TRIGGER cr06_campaign_gate_guard BEFORE DELETE OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_guard_gate_history()','O'),
('cr06_campaign_gates','cr06_campaign_gate_revision_append','CREATE TRIGGER cr06_campaign_gate_revision_append AFTER INSERT OR UPDATE ON public.cr06_campaign_gates FOR EACH ROW EXECUTE FUNCTION cr06_append_gate_revision()','O'),
('cr06_delivery_intents','cr06_delivery_intent_guard','CREATE TRIGGER cr06_delivery_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_delivery_intent()','O'),
('cr06_delivery_intents','cr06_delivery_intent_recipient_bind','CREATE TRIGGER cr06_delivery_intent_recipient_bind BEFORE INSERT ON public.cr06_delivery_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_delivery_intent_recipient()','O'),
('cr06_feedback_receipts','cr06_feedback_receipt_immutable','CREATE TRIGGER cr06_feedback_receipt_immutable BEFORE DELETE OR UPDATE ON public.cr06_feedback_receipts FOR EACH ROW EXECUTE FUNCTION cr06_guard_feedback_receipt()','O'),
('cr06_manual_task_intents','cr06_manual_task_dependency_bind','CREATE TRIGGER cr06_manual_task_dependency_bind BEFORE INSERT ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_bind_manual_task_dependencies()','O'),
('cr06_manual_task_intents','cr06_manual_task_intent_guard','CREATE TRIGGER cr06_manual_task_intent_guard BEFORE DELETE OR UPDATE ON public.cr06_manual_task_intents FOR EACH ROW EXECUTE FUNCTION cr06_guard_manual_task_intent()','O'),
('cr06_preparation_reservations','cr06_scoped_reservation_guard','CREATE TRIGGER cr06_scoped_reservation_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_reservations FOR EACH ROW EXECUTE FUNCTION cr06_guard_scoped_reservation()','O'),
('cr06_preparation_runs','cr06_preparation_run_guard','CREATE TRIGGER cr06_preparation_run_guard BEFORE DELETE OR UPDATE ON public.cr06_preparation_runs FOR EACH ROW EXECUTE FUNCTION cr06_guard_preparation_run()','O'),
('cr06_prepared_enrollments','cr06_prepared_enrollment_guard','CREATE TRIGGER cr06_prepared_enrollment_guard BEFORE DELETE OR UPDATE ON public.cr06_prepared_enrollments FOR EACH ROW EXECUTE FUNCTION cr06_guard_prepared_enrollment()','O'),
('cr06_rollout_manifests','cr06_preverified_manifest_insert_guard','CREATE TRIGGER cr06_preverified_manifest_insert_guard BEFORE INSERT ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_forbid_preverified_manifest_insert()','O'),
('cr06_rollout_manifests','cr06_verified_manifest_guard','CREATE TRIGGER cr06_verified_manifest_guard BEFORE DELETE OR UPDATE ON public.cr06_rollout_manifests FOR EACH ROW EXECUTE FUNCTION cr06_guard_verified_manifest()','O'),
('cro03_batch_memberships','cro03_membership_immutable','CREATE TRIGGER cro03_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03_batch_memberships FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_candidate_dispositions','cro03_candidate_disposition_immutable','CREATE TRIGGER cro03_candidate_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidate_dispositions FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_candidates','cro03_candidate_immutable','CREATE TRIGGER cro03_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_enrichment_items','cro03_item_accounting_refresh','CREATE TRIGGER cro03_item_accounting_refresh AFTER INSERT OR DELETE OR UPDATE ON public.cro03_enrichment_items FOR EACH ROW EXECUTE FUNCTION cro03_refresh_batch_accounting()','O'),
('cro03_mutation_commands','cro03_mutation_authority_guard','CREATE TRIGGER cro03_mutation_authority_guard BEFORE INSERT ON public.cro03_mutation_commands FOR EACH ROW EXECUTE FUNCTION cro03_reject_cancelled_mutation_command()','O'),
('cro03_normalized_candidates','cro03_normalized_candidate_immutable','CREATE TRIGGER cro03_normalized_candidate_immutable BEFORE DELETE OR UPDATE ON public.cro03_normalized_candidates FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_receipts','cro03_receipt_immutable','CREATE TRIGGER cro03_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03_receipts','cro03_receipt_lineage_guard','CREATE TRIGGER cro03_receipt_lineage_guard BEFORE INSERT OR UPDATE ON public.cro03_receipts FOR EACH ROW EXECUTE FUNCTION cro03_validate_receipt_lineage()','O'),
('cro03_source_occurrences','cro03a_occurrences_immutable','CREATE TRIGGER cro03a_occurrences_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_occurrences FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03_source_subjects','cro03_source_subject_immutable','CREATE TRIGGER cro03_source_subject_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_subjects FOR EACH ROW EXECUTE FUNCTION cro03_source_subject_guard()','O'),
('cro03_staging_recipes','cro03_staging_recipe_immutable','CREATE TRIGGER cro03_staging_recipe_immutable BEFORE DELETE OR UPDATE ON public.cro03_staging_recipes FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()','O'),
('cro03a_consumption_receipts','cro03a_consumption_receipts_immutable','CREATE TRIGGER cro03a_consumption_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03a_consumption_receipts FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_handoffs','cro03a_handoffs_immutable','CREATE TRIGGER cro03a_handoffs_immutable BEFORE DELETE OR UPDATE ON public.cro03a_handoffs FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_policy_documents','cro03a_policy_documents_immutable','CREATE TRIGGER cro03a_policy_documents_immutable BEFORE DELETE OR UPDATE ON public.cro03a_policy_documents FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03a_qualification_decisions','cro03a_decisions_immutable','CREATE TRIGGER cro03a_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03a_qualification_decisions FOR EACH ROW EXECUTE FUNCTION cro03a_append_only_guard()','O'),
('cro03b_evidence_observations','cro03b_evidence_observations_immutable','CREATE TRIGGER cro03b_evidence_observations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_evidence_observations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_field_candidates','cro03b_field_candidates_immutable','CREATE TRIGGER cro03b_field_candidates_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_candidates FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_field_decisions','cro03b_field_decisions_immutable','CREATE TRIGGER cro03b_field_decisions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_field_decisions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_legacy_writer_fences','cro03b_legacy_writer_fences_immutable','CREATE TRIGGER cro03b_legacy_writer_fences_immutable BEFORE DELETE OR UPDATE ON public.cro03b_legacy_writer_fences FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_projection_receipts','cro03b_projection_receipts_immutable','CREATE TRIGGER cro03b_projection_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_recipe_definitions','cro03b_recipe_definitions_immutable','CREATE TRIGGER cro03b_recipe_definitions_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_definitions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_recipe_receipts','cro03b_recipe_receipts_immutable','CREATE TRIGGER cro03b_recipe_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_recipe_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_attempts','cro03b_stage_attempts_immutable','CREATE TRIGGER cro03b_stage_attempts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_attempts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_operations','cro03b_stage_operations_immutable','CREATE TRIGGER cro03b_stage_operations_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_operations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03b_stage_receipts','cro03b_stage_receipts_immutable','CREATE TRIGGER cro03b_stage_receipts_immutable BEFORE DELETE OR UPDATE ON public.cro03b_stage_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_activation_policies','cro03c_activation_policy_immutable','CREATE TRIGGER cro03c_activation_policy_immutable BEFORE DELETE OR UPDATE ON public.cro03c_activation_policies FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_approval_receipt_revocations','cro03c_approval_receipt_revocation_immutable','CREATE TRIGGER cro03c_approval_receipt_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipt_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_approval_receipts','cro03c_approval_receipt_immutable','CREATE TRIGGER cro03c_approval_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_approval_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_business_validation_authorizations','cro03c_biz_val_auth_immutable','CREATE TRIGGER cro03c_biz_val_auth_immutable BEFORE DELETE OR UPDATE ON public.cro03c_business_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_deployment_inventories','cro03c_deployment_inventory_immutable','CREATE TRIGGER cro03c_deployment_inventory_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventories FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_deployment_inventory_revocations','cro03c_deployment_inventory_revocation_immutable','CREATE TRIGGER cro03c_deployment_inventory_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_deployment_inventory_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_dispatch_checkpoints','cro03c_dispatch_checkpoint_immutable','CREATE TRIGGER cro03c_dispatch_checkpoint_immutable BEFORE DELETE OR UPDATE ON public.cro03c_dispatch_checkpoints FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_forbidden_effects','cro03c_effect_immutable','CREATE TRIGGER cro03c_effect_immutable BEFORE DELETE OR UPDATE ON public.cro03c_forbidden_effects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_initial_memberships','cro03c_initial_membership_immutable','CREATE TRIGGER cro03c_initial_membership_immutable BEFORE DELETE OR UPDATE ON public.cro03c_initial_memberships FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_initial_subjects','cro03c_initial_subject_lineage_immutable','CREATE TRIGGER cro03c_initial_subject_lineage_immutable BEFORE DELETE OR UPDATE OF command_id, run_id, handoff_id, frozen_handoff_hash, source_type, source_system, source_key_hash, source_payload_hash, lineage_state ON public.cro03c_initial_subjects FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_projection_receipts','cro03c_projection_receipt_immutable','CREATE TRIGGER cro03c_projection_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_projection_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_receipts','cro03c_receipt_immutable','CREATE TRIGGER cro03c_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_request_hop_receipts','cro03c_hop_receipt_immutable','CREATE TRIGGER cro03c_hop_receipt_immutable BEFORE DELETE OR UPDATE ON public.cro03c_request_hop_receipts FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_runtime_attestations','cro03c_runtime_attestation_immutable','CREATE TRIGGER cro03c_runtime_attestation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_runtime_attestations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_stage_dispositions','cro03c_stage_disposition_immutable','CREATE TRIGGER cro03c_stage_disposition_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_stage_dispositions','cro03c_stage_input_reference_guard','CREATE TRIGGER cro03c_stage_input_reference_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_dispositions FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_reference_guard()','O'),
('cro03c_stage_input_references','cro03c_stage_input_integrity_guard','CREATE TRIGGER cro03c_stage_input_integrity_guard BEFORE INSERT OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03c_stage_input_integrity_guard()','O'),
('cro03c_stage_input_references','cro03c_stage_input_reference_immutable','CREATE TRIGGER cro03c_stage_input_reference_immutable BEFORE DELETE OR UPDATE ON public.cro03c_stage_input_references FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_validation_authorizations','cro03c_validation_authorization_immutable','CREATE TRIGGER cro03c_validation_authorization_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_authorizations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro03c_validation_revocations','cro03c_validation_revocation_immutable','CREATE TRIGGER cro03c_validation_revocation_immutable BEFORE DELETE OR UPDATE ON public.cro03c_validation_revocations FOR EACH ROW EXECUTE FUNCTION cro03b_append_only_guard()','O'),
('cro07_attempts','cro07_attempts_correlation_immutable_trg','CREATE TRIGGER cro07_attempts_correlation_immutable_trg BEFORE UPDATE ON public.cro07_attempts FOR EACH ROW EXECUTE FUNCTION cro07_attempts_correlation_immutable()','O'),
('cro07_releases','cro07_releases_correlation_immutable_trg','CREATE TRIGGER cro07_releases_correlation_immutable_trg BEFORE UPDATE ON public.cro07_releases FOR EACH ROW EXECUTE FUNCTION cro07_releases_correlation_immutable()','O'),
('field_visits','trg_field_visits_no_delete','CREATE TRIGGER trg_field_visits_no_delete BEFORE DELETE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()','O'),
('field_visits','trg_field_visits_no_update','CREATE TRIGGER trg_field_visits_no_update BEFORE UPDATE ON public.field_visits FOR EACH ROW EXECUTE FUNCTION field_visits_append_only()','O'),
('knowledge_sources','no_delete_source_with_revisions','CREATE TRIGGER no_delete_source_with_revisions BEFORE DELETE ON public.knowledge_sources FOR EACH ROW EXECUTE FUNCTION prevent_source_delete_with_revisions()','O'),
('legacy_company_mapping_decisions','cro02_mapping_decision_guard','CREATE TRIGGER cro02_mapping_decision_guard BEFORE DELETE OR UPDATE ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_supersedable_decision_guard()','O'),
('legacy_company_mapping_decisions','cro02_mapping_membership_bump','CREATE TRIGGER cro02_mapping_membership_bump AFTER INSERT OR UPDATE OF superseded_at ON public.legacy_company_mapping_decisions FOR EACH ROW EXECUTE FUNCTION cro02_bump_graph_membership()','O'),
('provider_budget_period_ledger','provider_budget_period_ledger_immutable_trg','CREATE TRIGGER provider_budget_period_ledger_immutable_trg BEFORE DELETE OR UPDATE ON public.provider_budget_period_ledger FOR EACH ROW EXECUTE FUNCTION provider_budget_period_ledger_immutable()','O'),
('provider_operations','provider_operations_dispatch_receipt_immutable_trg','CREATE TRIGGER provider_operations_dispatch_receipt_immutable_trg BEFORE UPDATE ON public.provider_operations FOR EACH ROW EXECUTE FUNCTION guard_sfp_dispatch_receipt_immutable()','O'),
('sdr_merchants','sfp_sdr_merchants_business_safety_serialization_trg','CREATE TRIGGER sfp_sdr_merchants_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sdr_merchants FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()','O'),
('sfp_named_email_eligibility_reviews','sfp_named_email_reviews_append_only_trg','CREATE TRIGGER sfp_named_email_reviews_append_only_trg BEFORE DELETE OR UPDATE ON public.sfp_named_email_eligibility_reviews FOR EACH ROW EXECUTE FUNCTION sfp_named_email_reviews_append_only()','O'),
('sfp_outreach_eligibility','sfp_eligibility_projection_serialization_trg','CREATE TRIGGER sfp_eligibility_projection_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sfp_outreach_eligibility FOR EACH STATEMENT EXECUTE FUNCTION cro03_sfp_eligibility_projection_serialization()','O')
  ) AS triggers(relation, name, definition, enabled) LOOP
    SELECT oid INTO object_oid FROM pg_trigger
     WHERE tgrelid=to_regclass('public.' || quote_ident(expected.relation)) AND tgname=expected.name;
    IF object_oid IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE oid=object_oid AND NOT tgisinternal AND tgparentid=0
        AND pg_get_triggerdef(oid)=expected.definition AND tgenabled::text=expected.enabled
    ) THEN RAISE EXCEPTION 'NATIVE_TRIGGER_DRIFT: %.%', expected.relation, expected.name; END IF;
  END LOOP;
  FOR expected IN SELECT * FROM (VALUES
('commercial_subject_revisions','commercial_subject_revisions_pkey','CREATE UNIQUE INDEX commercial_subject_revisions_pkey ON public.commercial_subject_revisions USING btree (subject_type, subject_id)'),
('commercial_membership_revisions','commercial_membership_revisions_pkey','CREATE UNIQUE INDEX commercial_membership_revisions_pkey ON public.commercial_membership_revisions USING btree (edge_type, left_subject_type, left_subject_id, right_subject_type, right_subject_id)'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revisions_pkey','CREATE UNIQUE INDEX cr06_campaign_gate_revisions_pkey ON public.cr06_campaign_gate_revisions USING btree (id)'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revision_uidx','CREATE UNIQUE INDEX cr06_campaign_gate_revision_uidx ON public.cr06_campaign_gate_revisions USING btree (campaign_gate_id, revision)')
  ) AS indexes(relation, name, definition) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid=to_regclass('public.' || quote_ident(expected.relation)) AND c.relname=expected.name
      AND i.indisvalid AND i.indisready AND i.indislive AND i.indisunique AND i.indimmediate
      AND pg_get_indexdef(i.indexrelid)=expected.definition) THEN
      RAISE EXCEPTION 'NATIVE_UNIQUE_DEPENDENCY_DRIFT: %.%', expected.relation, expected.name;
    END IF;
  END LOOP;
END
$native_catalog$;

DO $native_complete$ BEGIN
  IF EXISTS (SELECT 1 FROM (VALUES
('public.cr04_forbid_decision_mutation()'),
('public.cr04_forbid_member_delete()'),
('public.cr04_guard_frozen_member()'),
('public.cr06_append_gate_revision()'),
('public.cr06_bind_delivery_intent_recipient()'),
('public.cr06_bind_manual_task_dependencies()'),
('public.cr06_forbid_approved_mutation()'),
('public.cr06_forbid_history_delete()'),
('public.cr06_forbid_immutable_history_mutation()'),
('public.cr06_forbid_preverified_manifest_insert()'),
('public.cr06_guard_artifact_history()'),
('public.cr06_guard_delivery_intent()'),
('public.cr06_guard_feedback_receipt()'),
('public.cr06_guard_gate_history()'),
('public.cr06_guard_held_intent_mutation()'),
('public.cr06_guard_manifest_receipt()'),
('public.cr06_guard_manual_task_intent()'),
('public.cr06_guard_preparation_run()'),
('public.cr06_guard_prepared_enrollment()'),
('public.cr06_guard_scoped_reservation()'),
('public.cr06_guard_verified_manifest()'),
('public.cr06_validate_approved_artifact_insert()'),
('public.cro02_append_only_guard()'),
('public.cro02_bump_graph_membership()'),
('public.cro02_command_immutable_fields_guard()'),
('public.cro02_contact_business_candidate_append_only()'),
('public.cro02_primary_source_same_contact_guard()'),
('public.cro02_purpose_policy_immutable_guard()'),
('public.cro02_source_event_immutable_guard()'),
('public.cro02_supersedable_decision_guard()'),
('public.cro03_refresh_batch_accounting()'),
('public.cro03_reject_cancelled_mutation_command()'),
('public.cro03_sfp_business_safety_fact_serialization()'),
('public.cro03_sfp_eligibility_projection_serialization()'),
('public.cro03_source_subject_guard()'),
('public.cro03_validate_receipt_lineage()'),
('public.cro03a_append_only_guard()'),
('public.cro03b_append_only_guard()'),
('public.cro03c_stage_input_integrity_guard()'),
('public.cro03c_stage_input_reference_guard()'),
('public.cro07_attempts_correlation_immutable()'),
('public.cro07_releases_correlation_immutable()'),
('public.field_visits_append_only()'),
('public.guard_sfp_dispatch_receipt_immutable()'),
('public.prevent_call_assist_feedback_mutation()'),
('public.prevent_call_assist_session_mutation()'),
('public.prevent_source_delete_with_revisions()'),
('public.provider_budget_period_ledger_immutable()'),
('public.sfp_named_email_reviews_append_only()')) AS wanted(signature) WHERE to_regprocedure(signature) IS NULL) THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_INCOMPLETE_FUNCTIONS';
  END IF;
  IF (SELECT count(*) FROM pg_trigger t JOIN (VALUES
('call_assist_feedback','call_assist_feedback_immutable'),
('call_assist_sessions','call_assist_sessions_immutable'),
('canonical_source_links','sfp_canonical_source_links_business_safety_serialization_trg'),
('commercial_classification_commands','cro02_command_immutable_fields'),
('commercial_evidence_references','cro02_evidence_reference_immutable'),
('commercial_purpose_policies','cro02_purpose_policy_immutable'),
('commercial_relationship_candidates','cro02_relationship_candidate_guard'),
('commercial_relationship_reviews','cro02_relationship_review_guard'),
('commercial_relationship_reviews','cro02_review_membership_bump'),
('commercial_resolution_dependencies','cro02_dependency_immutable'),
('commercial_resolution_snapshots','cro02_snapshot_immutable'),
('contact_business_link_candidates','contact_business_link_candidate_append_only'),
('contact_business_link_decisions','cro02_link_decision_guard'),
('contact_business_link_decisions','cro02_link_membership_bump'),
('contact_identity_observations','cro02_identity_membership_bump'),
('contact_merge_redirects','cro02_redirect_membership_bump'),
('contact_source_events','cro02_source_event_immutable'),
('contacts','cro02_primary_source_same_contact'),
('cr04_channel_decisions','cr04_decision_delete_guard'),
('cr04_channel_decisions','cr04_decision_update_guard'),
('cr04_cohort_members','cr04_frozen_member_delete_guard'),
('cr04_cohort_members','cr04_frozen_member_guard'),
('cr06_approval_snapshots','cr06_approval_snapshot_immutable'),
('cr06_artifacts','cr06_approved_artifact_guard'),
('cr06_artifacts','cr06_approved_artifact_insert_guard'),
('cr06_artifacts','cr06_artifact_delete_guard'),
('cr06_attribution_events','cr06_attribution_immutable'),
('cr06_campaign_gate_revisions','cr06_campaign_gate_revision_immutable'),
('cr06_campaign_gates','cr06_campaign_gate_guard'),
('cr06_campaign_gates','cr06_campaign_gate_revision_append'),
('cr06_delivery_intents','cr06_delivery_intent_guard'),
('cr06_delivery_intents','cr06_delivery_intent_recipient_bind'),
('cr06_feedback_receipts','cr06_feedback_receipt_immutable'),
('cr06_manual_task_intents','cr06_manual_task_dependency_bind'),
('cr06_manual_task_intents','cr06_manual_task_intent_guard'),
('cr06_preparation_reservations','cr06_scoped_reservation_guard'),
('cr06_preparation_runs','cr06_preparation_run_guard'),
('cr06_prepared_enrollments','cr06_prepared_enrollment_guard'),
('cr06_rollout_manifests','cr06_preverified_manifest_insert_guard'),
('cr06_rollout_manifests','cr06_verified_manifest_guard'),
('cro03_batch_memberships','cro03_membership_immutable'),
('cro03_candidate_dispositions','cro03_candidate_disposition_immutable'),
('cro03_candidates','cro03_candidate_immutable'),
('cro03_enrichment_items','cro03_item_accounting_refresh'),
('cro03_mutation_commands','cro03_mutation_authority_guard'),
('cro03_normalized_candidates','cro03_normalized_candidate_immutable'),
('cro03_receipts','cro03_receipt_immutable'),
('cro03_receipts','cro03_receipt_lineage_guard'),
('cro03_source_occurrences','cro03a_occurrences_immutable'),
('cro03_source_subjects','cro03_source_subject_immutable'),
('cro03_staging_recipes','cro03_staging_recipe_immutable'),
('cro03a_consumption_receipts','cro03a_consumption_receipts_immutable'),
('cro03a_handoffs','cro03a_handoffs_immutable'),
('cro03a_policy_documents','cro03a_policy_documents_immutable'),
('cro03a_qualification_decisions','cro03a_decisions_immutable'),
('cro03b_evidence_observations','cro03b_evidence_observations_immutable'),
('cro03b_field_candidates','cro03b_field_candidates_immutable'),
('cro03b_field_decisions','cro03b_field_decisions_immutable'),
('cro03b_legacy_writer_fences','cro03b_legacy_writer_fences_immutable'),
('cro03b_projection_receipts','cro03b_projection_receipts_immutable'),
('cro03b_recipe_definitions','cro03b_recipe_definitions_immutable'),
('cro03b_recipe_receipts','cro03b_recipe_receipts_immutable'),
('cro03b_stage_attempts','cro03b_stage_attempts_immutable'),
('cro03b_stage_operations','cro03b_stage_operations_immutable'),
('cro03b_stage_receipts','cro03b_stage_receipts_immutable'),
('cro03c_activation_policies','cro03c_activation_policy_immutable'),
('cro03c_approval_receipt_revocations','cro03c_approval_receipt_revocation_immutable'),
('cro03c_approval_receipts','cro03c_approval_receipt_immutable'),
('cro03c_business_validation_authorizations','cro03c_biz_val_auth_immutable'),
('cro03c_deployment_inventories','cro03c_deployment_inventory_immutable'),
('cro03c_deployment_inventory_revocations','cro03c_deployment_inventory_revocation_immutable'),
('cro03c_dispatch_checkpoints','cro03c_dispatch_checkpoint_immutable'),
('cro03c_forbidden_effects','cro03c_effect_immutable'),
('cro03c_initial_memberships','cro03c_initial_membership_immutable'),
('cro03c_initial_subjects','cro03c_initial_subject_lineage_immutable'),
('cro03c_projection_receipts','cro03c_projection_receipt_immutable'),
('cro03c_receipts','cro03c_receipt_immutable'),
('cro03c_request_hop_receipts','cro03c_hop_receipt_immutable'),
('cro03c_runtime_attestations','cro03c_runtime_attestation_immutable'),
('cro03c_stage_dispositions','cro03c_stage_disposition_immutable'),
('cro03c_stage_dispositions','cro03c_stage_input_reference_guard'),
('cro03c_stage_input_references','cro03c_stage_input_integrity_guard'),
('cro03c_stage_input_references','cro03c_stage_input_reference_immutable'),
('cro03c_validation_authorizations','cro03c_validation_authorization_immutable'),
('cro03c_validation_revocations','cro03c_validation_revocation_immutable'),
('cro07_attempts','cro07_attempts_correlation_immutable_trg'),
('cro07_releases','cro07_releases_correlation_immutable_trg'),
('field_visits','trg_field_visits_no_delete'),
('field_visits','trg_field_visits_no_update'),
('knowledge_sources','no_delete_source_with_revisions'),
('legacy_company_mapping_decisions','cro02_mapping_decision_guard'),
('legacy_company_mapping_decisions','cro02_mapping_membership_bump'),
('provider_budget_period_ledger','provider_budget_period_ledger_immutable_trg'),
('provider_operations','provider_operations_dispatch_receipt_immutable_trg'),
('sdr_merchants','sfp_sdr_merchants_business_safety_serialization_trg'),
('sfp_named_email_eligibility_reviews','sfp_named_email_reviews_append_only_trg'),
('sfp_outreach_eligibility','sfp_eligibility_projection_serialization_trg')) AS wanted(relation,name)
    ON t.tgrelid=to_regclass('public.' || quote_ident(wanted.relation)) AND t.tgname=wanted.name) <> 97 THEN
    RAISE EXCEPTION 'NATIVE_REPAIR_INCOMPLETE_TRIGGERS';
  END IF;
END $native_complete$;
