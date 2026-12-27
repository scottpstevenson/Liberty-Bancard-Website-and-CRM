# Individual migration history review

Source SHA: d829519de5152505d7eb053397c850cfcf8483e2. Production census is a supplied snapshot, not a new production query.

All 165 records remain historically unproven. A present name is only a catalog clue. Current data and definitions must be assessed independently. No entry is approved for ledger insertion.

## 0309_sfp_verified_contact_source

Journal index 313; timestamp 1800000013400; SHA-256 `9aa3ff3555b12ec5ae91a2fbe27675ca97e5d2367141a03100b63f57e9fa2469`.

14 top-level statements; 4 named declarations; 2 migration-time data/block/conversion items.

- idx `sfp_outreach_eligibility_contact_idx`: name_present_definition_not_certified.
- idx `sfp_outreach_eligibility_link_decision_idx`: name_present_definition_not_certified.
- idx `sfp_campaign_staging_intents_contact_idx`: name_present_definition_not_certified.
- idx `sfp_campaign_staging_intents_link_decision_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 15}.
Aggregate checks: 0309_verified_contact_source, 0309_verified_contact_source_staging, 0309_exact_backfill_predicate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE sfp_outreach_eligibility e
   SET contact_business_link_decision_id=d.id,
       contact_business_link_revision=d.revision,
       normalized_value_hash=c.email_token_hash,
       normalized_value_hash_version=0
  FROM contacts c
  JOIN contact_business_link_decisions d
    ON d.contact_id=c.id AND d.business_id=c.business_id
   AND d.decision='verified' AND d.superseded_at IS NULL
 WHERE e.source_kind='contact'
   AND e.contact_id=c.id
   AND e.normalized_value_hash IS NULL
   AND c.business_id=d.business_id
   AND c.email_token_hash IS NOT NULL;
```

Statement 3 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE sfp_outreach_eligibility
   SET source_kind=NULL
 WHERE source_kind='contact'
   AND (contact_business_link_decision_id IS NULL
        OR contact_business_link_revision IS NULL
        OR normalized_value_hash IS NULL);
```

## 0310_sfp_named_email_eligibility_review

Journal index 314; timestamp 1800000013500; SHA-256 `389c0129413296015b32031df9e2743c61afa864d5a16cbcfd99cd278a1d79d3`.

5 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_named_email_eligibility_reviews`: name_present_definition_not_certified.
- idx `sfp_named_email_reviews_eligibility_idx`: name_present_definition_not_certified.
- idx `sfp_named_email_reviews_snapshot_uidx`: name_present_definition_not_certified.
- func `sfp_named_email_reviews_append_only`: absent_or_later_superseded.
- trig `sfp_named_email_reviews_append_only_trg`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"absent": 2, "exact_reference": 32}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0311_sfp_provider_operation_costs

Journal index 315; timestamp 1800000013600; SHA-256 `b53045b686d4d7a529a5813f6eab0c89cc3a21addeb7fbdca82e0944da900f6b`.

4 top-level statements; 1 named declarations; 2 migration-time data/block/conversion items.

- idx `provider_operations_sfp_cost_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 5}.
Aggregate checks: 0311_provider_operation_costs.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
  ALTER TABLE provider_operations
    ADD CONSTRAINT provider_operations_unit_price_nonnegative_chk
    CHECK (unit_price_micros IS NULL OR unit_price_micros >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
```

Statement 3 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
  ALTER TABLE provider_operations
    ADD CONSTRAINT provider_operations_settled_cost_nonnegative_chk
    CHECK (settled_cost_micros IS NULL OR settled_cost_micros >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
```

## 0312_contact_business_system_links

Journal index 316; timestamp 1800000013700; SHA-256 `2ad3368b98a06a849bea990ee117059bb6452e889a1087a10f937245016a2fee`.

9 top-level statements; 6 named declarations; 0 migration-time data/block/conversion items.

- tables `contact_business_system_link_evidence`: name_present_definition_not_certified.
- idx `contact_business_system_link_evidence_subject_idx`: name_present_definition_not_certified.
- func `cro02_system_link_evidence_append_only`: name_present_definition_not_certified.
- func `enforce_reviewed_contact_business_link`: name_present_definition_not_certified.
- trig `contact_business_system_link_evidence_append_only`: name_present_definition_not_certified.
- trig `contact_business_link_review_contract`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 23}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0313_sfp_runtime_and_billing

Journal index 317; timestamp 1800000013800; SHA-256 `8d761b6b94ea804a9fc089beed30594d2bb90346bf999048974222004afaec39`.

10 top-level statements; 6 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_runtime_owner_authority`: name_present_definition_not_certified.
- tables `sfp_runtime_job_leases`: name_present_definition_not_certified.
- tables `sfp_provider_usage_reconciliations`: name_present_definition_not_certified.
- idx `sfp_runtime_job_leases_owner_idx`: name_present_definition_not_certified.
- idx `provider_operations_provider_request_uidx`: name_present_definition_not_certified.
- idx `sfp_provider_usage_operation_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 66}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0314_sfp_verified_recipient_link_commitments

Journal index 318; timestamp 1800000013900; SHA-256 `1086b507553d470df5e673b53ef11abc1ce343c3ae6efd605b268eadc92a574d`.

27 top-level statements; 23 named declarations; 0 migration-time data/block/conversion items.

- tables `contact_business_sfp_link_evidence`: name_present_definition_not_certified.
- tables `sfp_recipient_address_commitments`: name_present_definition_not_certified.
- tables `sfp_recipient_commitment_aliases`: name_present_definition_not_certified.
- tables `sfp_enrollment_bridge_holds`: name_present_definition_not_certified.
- idx `contact_business_sfp_link_evidence_subject_idx`: name_present_definition_not_certified.
- idx `contact_business_sfp_link_evidence_eligibility_idx`: name_present_definition_not_certified.
- idx `contact_business_link_decisions_sfp_evidence_idx`: name_present_definition_not_certified.
- idx `sfp_recipient_address_commitments_program_hash_uidx`: name_present_definition_not_certified.
- idx `sfp_recipient_address_commitments_business_idx`: name_present_definition_not_certified.
- idx `sfp_recipient_commitment_aliases_commitment_idx`: name_present_definition_not_certified.
- idx `sfp_ready_held_enrollments_commitment_uidx`: name_present_definition_not_certified.
- idx `sfp_ready_held_enrollments_link_pin_idx`: name_present_definition_not_certified.
- idx `sfp_enrollment_bridge_holds_intent_latest_idx`: name_present_definition_not_certified.
- func `cro02_sfp_link_evidence_append_only`: name_present_definition_not_certified.
- func `enforce_reviewed_contact_business_link`: name_present_definition_not_certified.
- func `sfp_recipient_commitment_aliases_append_only`: name_present_definition_not_certified.
- func `sfp_recipient_commitment_transition`: name_present_definition_not_certified.
- func `sfp_enrollment_bridge_holds_append_only`: name_present_definition_not_certified.
- trig `contact_business_sfp_link_evidence_append_only`: name_present_definition_not_certified.
- trig `contact_business_link_review_contract`: name_present_definition_not_certified.
- trig `sfp_recipient_commitment_aliases_append_only`: name_present_definition_not_certified.
- trig `sfp_recipient_commitment_transition`: name_present_definition_not_certified.
- trig `sfp_enrollment_bridge_holds_append_only`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 106}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0316_sfp_source_retrieval_indexes

Journal index 319; timestamp 1800000014000; SHA-256 `97b9a64a319c24bac7fd4321296150a5e15913836fbd835ec344dac4129b162c`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `sunbiz_entities_contact_identity_name_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_entities_contact_identity_dba_key_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0317_sfp_provider_retrieval_tasks

Journal index 320; timestamp 1800000014100; SHA-256 `464c92796c176de38fe68d77f3283814faa8a6aa0c4b59ed690d59e096e7756f`.

4 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_provider_retrieval_tasks`: name_present_definition_not_certified.
- idx `sfp_provider_retrieval_tasks_claim_idx`: name_present_definition_not_certified.
- idx `sfp_provider_retrieval_tasks_business_idx`: name_present_definition_not_certified.
- idx `sfp_provider_retrieval_tasks_stage_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 56}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0318_sfp_ready_held_consumer

Journal index 321; timestamp 1800000014200; SHA-256 `37c96cdde9d63b212a8fb3e5b09badfe12a18a2331a3e1de9394955c9069e644`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_ready_held_consumer_items`: name_present_definition_not_certified.
- idx `sfp_ready_held_consumer_claim_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 29}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0320_sfp_contact_address_serialization

Journal index 322; timestamp 1800000014300; SHA-256 `a2877f2afd54dce2be3a47f45b6c6b3cb2ccea08f6692d8c6d37c96223ff45fe`.

3 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- func `cro03_sfp_contact_address_commit_serialization`: name_present_definition_not_certified.
- trig `cro03_sfp_contact_address_commit_serialization_trg`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0319_sfp_runtime_release_selector

Journal index 323; timestamp 1800000014400; SHA-256 `e9cc37ced3fa346e37f50bf0d94e818d066f9d20b1db0f4f75d4a033185ec802`.

8 top-level statements; 7 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_runtime_release_selectors`: name_present_definition_not_certified.
- tables `sfp_runtime_release_selection_events`: name_present_definition_not_certified.
- idx `sfp_runtime_release_selection_events_created_idx`: name_present_definition_not_certified.
- func `guard_sfp_runtime_release_selector_mutation`: name_present_definition_not_certified.
- func `reject_sfp_runtime_release_selection_event_mutation`: name_present_definition_not_certified.
- trig `sfp_runtime_release_selector_mutation_guard`: name_present_definition_not_certified.
- trig `sfp_runtime_release_selection_events_immutable`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 43}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0321_sfp_exact_dispatch_receipts

Journal index 324; timestamp 1800000014500; SHA-256 `34a3157d6621becbf200f4afceb658be0a1c98dfaf6f2a94d50816359407d53f`.

4 top-level statements; 2 named declarations; 2 migration-time data/block/conversion items.

- func `guard_sfp_dispatch_receipt_immutable`: absent_or_later_superseded.
- trig `provider_operations_dispatch_receipt_immutable_trg`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"absent": 2, "exact_reference": 5}.
Aggregate checks: 0321_numeric_usage.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — type_conversion_review. Historical replay is not authorized.
```sql
ALTER TABLE provider_operations
  ALTER COLUMN provider_usage_quantity TYPE numeric
  USING provider_usage_quantity::numeric,
  ADD COLUMN sfp_dispatch_receipt jsonb,
  ADD COLUMN sfp_dispatch_receipt_fingerprint text,
  ADD CONSTRAINT provider_operations_dispatch_receipt_contract_chk CHECK (
    (sfp_dispatch_receipt IS NULL AND sfp_dispatch_receipt_fingerprint IS NULL)
    OR (
      sfp_dispatch_receipt IS NOT NULL
      AND sfp_dispatch_receipt_fingerprint IS NOT NULL
      AND jsonb_typeof(sfp_dispatch_receipt) = 'object'
      AND sfp_dispatch_receipt_fingerprint ~ '^[0-9a-f]{64}$'
    )
  );
```

Statement 2 — type_conversion_review. Historical replay is not authorized.
```sql
ALTER TABLE sfp_provider_usage_reconciliations
  ALTER COLUMN usage_quantity TYPE numeric
  USING usage_quantity::numeric;
```

## 0322_sfp_common_eligibility_lock_protocol

Journal index 325; timestamp 1800000014600; SHA-256 `421c092463d667b7a95c04237b4219e3b95f5eadb065a1f1658ecc593c57f746`.

11 top-level statements; 7 named declarations; 0 migration-time data/block/conversion items.

- func `cro03_sfp_business_safety_fact_serialization`: absent_or_later_superseded.
- func `cro03_sfp_contact_address_commit_serialization`: name_present_definition_not_certified.
- func `cro03_sfp_eligibility_projection_serialization`: absent_or_later_superseded.
- trig `sfp_sdr_merchants_business_safety_serialization_trg`: absent_or_later_superseded.
- trig `sfp_canonical_source_links_business_safety_serialization_trg`: absent_or_later_superseded.
- trig `cro03_sfp_contact_address_commit_serialization_trg`: name_present_definition_not_certified.
- trig `sfp_eligibility_projection_serialization_trg`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"absent": 5, "exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0323_sunbiz_publish_safe_identity_keys

Journal index 326; timestamp 1800000014700; SHA-256 `8144219e2607ede52f3bf0ee7ab1d2231a968beeca7bd0719201b23331b9cdc7`.

5 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `sunbiz_entities_contact_identity_name_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_entities_contact_identity_dba_key_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0324_sfp_recipient_scoped_eligibility

Journal index 327; timestamp 1800000014800; SHA-256 `027209da82485fbf587fc44a230d54d1a5b79b2b536ed449c1e88be082127cd7`.

4 top-level statements; 2 named declarations; 1 migration-time data/block/conversion items.

- idx `sfp_outreach_run_business_recipient_policy_uidx`: name_present_definition_not_certified.
- idx `sfp_outreach_run_business_unresolved_policy_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 4 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $legacy_unique$
DECLARE old_constraint record;
BEGIN
  FOR old_constraint IN
    SELECT c.conname FROM pg_constraint c
    WHERE c.conrelid='sfp_outreach_eligibility'::regclass AND c.contype='u'
      AND (SELECT array_agg(a.attname::text ORDER BY key.ordinality)
        FROM unnest(c.conkey) WITH ORDINALITY AS key(attnum,ordinality)
        JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=key.attnum)
        = ARRAY['cohort_run_id','business_id','policy_version']::text[]
  LOOP
    EXECUTE format('ALTER TABLE sfp_outreach_eligibility DROP CONSTRAINT %I',old_constraint.conname);
  END LOOP;
END $legacy_unique$;
```

## 0325_crm_evidence_relationship_authority

Journal index 328; timestamp 1800000014900; SHA-256 `51670bda2ec7efad4a9c4cd0c8fc639979708c379a3e6655631addff30329957`.

5 top-level statements; 4 named declarations; 1 migration-time data/block/conversion items.

- func `crm_identity_name`: name_present_definition_not_certified.
- func `crm_identity_domain`: name_present_definition_not_certified.
- func `crm_automatic_relationship_reasons`: name_present_definition_not_certified.
- func `public`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"exact_reference": 5}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 5 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $migration$
DECLARE body text; start_at integer; end_at integer; replacement text;
BEGIN
  SELECT prosrc INTO body FROM pg_proc
    WHERE oid='public.enforce_reviewed_contact_business_link()'::regprocedure;
  IF strpos(body,'crm_automatic_relationship_reasons')>0 THEN RETURN; END IF;
  IF md5(body)<>'30910090e380e90ea27bff572d2c5847' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_UPSTREAM_GUARD_DRIFT';
  END IF;
  start_at:=strpos(body,E'        IF NOT EXISTS (\n          SELECT 1\n            FROM contacts c\n            JOIN businesses b ON b.id=NEW.business_id\n            JOIN canonical_source_links csl');
  end_at:=strpos(body,E'      ELSE\n        RAISE EXCEPTION ''COMMERCIAL_SYSTEM_LINK_CONTRACT_REQUIRED'';\n      END IF;');
  IF start_at=0 OR end_at<=start_at THEN RAISE EXCEPTION 'CRM_RELATIONSHIP_GUARD_BOUNDARY_MISSING'; END IF;
  replacement:=E'        IF evidence_row.rule_version <> ''crm_evidence_identity_v2'' OR cardinality(crm_automatic_relationship_reasons(NEW.contact_id,NEW.business_id,evidence_row.source_link_id,evidence_row.source_entity_id))<>0 THEN\n          RAISE EXCEPTION ''COMMERCIAL_SYSTEM_LINK_AUTHORITY_FENCE_LOST'';\n        END IF;\n';
  body:=substring(body from 1 for start_at-1)||replacement||substring(body from end_at);
  EXECUTE 'CREATE OR REPLACE FUNCTION public.enforce_reviewed_contact_business_link() RETURNS trigger LANGUAGE plpgsql AS '||quote_literal(body);
END $migration$;
```

## 0326_sfp_global_recipient_slots

Journal index 329; timestamp 1800000015000; SHA-256 `976b5c0006bcd33410005e06a9fbdbb6bd57a8261d6cb3037148ea9f8bd06776`.

7 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_global_recipient_slots`: name_present_definition_not_certified.
- func `crm_enforce_global_recipient_capacity`: name_present_definition_not_certified.
- trig `sfp_global_recipient_capacity_contract`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0327_crm_effective_vertical_projection

Journal index 330; timestamp 1800000015100; SHA-256 `ec9d327ce37f1a048ed1efd5f96a5fd89182e9292c11460639d522fb19ff4844`.

6 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `businesses_effective_vertical_idx`: name_present_definition_not_certified.
- idx `contacts_effective_vertical_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0328_sfp_recipient_association_pins

Journal index 331; timestamp 1800000015200; SHA-256 `b376aa24d100cdf6645502d80c301bbcde804f8411262fa4546ed8e43f1114bb`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0329_crm_native_contract_repair

Journal index 332; timestamp 1800000015300; SHA-256 `6213c5ac119d9cca2ec5128b2f84b3f3e18ca79b24a01735e45ab649d27d4242`.

1 top-level statements; 4 named declarations; 1 migration-time data/block/conversion items.

- func `crm_identity_name`: name_present_definition_not_certified.
- func `crm_identity_domain`: name_present_definition_not_certified.
- func `crm_automatic_relationship_reasons`: name_present_definition_not_certified.
- func `public`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $crm_native_repair$
DECLARE guard_row record; old_hash text; old_search_path text; old_lock_timeout text; old_statement_timeout text; item record;
BEGIN
  old_search_path:=current_setting('search_path');
  old_lock_timeout:=current_setting('lock_timeout');
  old_statement_timeout:=current_setting('statement_timeout');
  PERFORM set_config('search_path','public, pg_catalog',true);
  PERFORM set_config('lock_timeout','5s',true);
  PERFORM set_config('statement_timeout','60s',true);
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-native-contract-repair-v1',0));
  SELECT md5(prosrc) INTO old_hash FROM pg_proc WHERE oid=to_regprocedure('public.enforce_reviewed_contact_business_link()');
  IF old_hash IS NULL OR old_hash NOT IN ('30910090e380e90ea27bff572d2c5847','46f89326f7c158ac739814ce343c2559') THEN
    RAISE EXCEPTION 'CRM_NATIVE_REPAIR_UNEXPECTED_REVIEW_BODY';
  END IF;
  IF NOT has_schema_privilege(current_user,'public','CREATE') THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_SCHEMA_PERMISSION_REQUIRED'; END IF;
  FOR item IN SELECT p.proowner FROM pg_proc p WHERE p.oid=to_regprocedure('public.enforce_reviewed_contact_business_link()')
    UNION ALL SELECT c.relowner FROM pg_class c WHERE c.oid='public.contact_business_system_link_evidence'::regclass LOOP
    IF NOT pg_has_role(current_user,item.proowner,'USAGE') THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_OWNER_PERMISSION_REQUIRED'; END IF;
  END LOOP;
  FOR item IN SELECT c.oid FROM pg_class c WHERE c.oid IN (
    'public.contacts'::regclass,'public.businesses'::regclass,'public.canonical_source_links'::regclass,
    'public.sunbiz_entities'::regclass,'public.contact_source_events'::regclass,'public.contact_business_link_decisions'::regclass) LOOP
    IF NOT has_table_privilege(current_user,item.oid,'SELECT') THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_READ_PERMISSION_REQUIRED'; END IF;
  END LOOP;
  FOR item IN SELECT p.oid,md5(p.prosrc) body_hash,e.body_hash expected_hash, p.proowner
    FROM (VALUES ('public.crm_identity_name(text)','e45d1eb858ef5e5f9d94b8b9aa965c49'),
      ('public.crm_identity_domain(text)','d0af69048a9c4845df1589219a522629'),
      ('public.crm_automatic_relationship_reasons(integer,integer,uuid,integer)','6868a6d639a3fd0af7a10346821dad19')) e(signature,body_hash)
    JOIN pg_proc p ON p.oid=to_regprocedure(e.signature) LOOP
    IF item.body_hash<>item.expected_hash THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_UNEXPECTED_RELATIONSHIP_BODY'; END IF;
    IF NOT pg_has_role(current_user,item.proowner,'USAGE') THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_FUNCTION_OWNER_REQUIRED'; END IF;
  END LOOP;
  SELECT * INTO guard_row FROM (

    SELECT EXISTS (
      SELECT 1 FROM pg_trigger t
      JOIN pg_class c ON c.oid=t.tgrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE n.nspname='public' AND c.relname='contact_business_link_decisions'
        AND t.tgname='contact_business_link_review_contract'
        AND t.tgenabled IN ('O','A')
        AND NOT t.tgisinternal AND t.tgqual IS NULL
        AND t.tgtype=23
        AND p.proname='enforce_reviewed_contact_business_link'
        AND p.pronamespace='public'::regnamespace
        AND md5(p.prosrc)='46f89326f7c158ac739814ce343c2559'
    ) AS installed,
    EXISTS (
      SELECT 1 FROM pg_trigger t
      JOIN pg_class c ON c.oid=t.tgrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE n.nspname='public' AND c.relname='contact_business_system_link_evidence'
        AND t.tgname='contact_business_system_link_evidence_append_only'
        AND t.tgenabled IN ('O','A')
        AND NOT t.tgisinternal AND t.tgqual IS NULL
        AND t.tgtype=27
        AND p.proname='cro02_system_link_evidence_append_only'
        AND p.pronamespace='public'::regnamespace
        AND md5(p.prosrc)='0851a20c34b3ce424364b5c3fc6e556b'
    ) AS immutable_evidence_trigger,
    to_regclass('public.contact_business_system_link_evidence') IS NOT NULL AS evidence_table,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='contact_business_link_decisions'
        AND column_name='system_evidence_id' AND data_type='uuid'
    ) AS evidence_column,
    (SELECT bool_and(EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid=con.conrelid
          JOIN pg_namespace ns ON ns.oid=rel.relnamespace
          JOIN pg_attribute local_col ON local_col.attrelid=con.conrelid
                                    AND local_col.attnum=con.conkey[1]
          JOIN pg_class referenced_rel ON referenced_rel.oid=con.confrelid
          JOIN pg_namespace referenced_ns ON referenced_ns.oid=referenced_rel.relnamespace
          JOIN pg_attribute referenced_col ON referenced_col.attrelid=con.confrelid
                                          AND referenced_col.attnum=con.confkey[1]
         WHERE ns.nspname='public' AND rel.relname=expected.table_name
           AND con.conname=expected.constraint_name AND con.contype='f'
           AND con.convalidated AND con.confdeltype='r'
           AND array_length(con.conkey,1)=1 AND array_length(con.confkey,1)=1
           AND local_col.attname=expected.column_name
           AND referenced_ns.nspname='public'
           AND referenced_rel.relname=expected.referenced_table
           AND referenced_col.attname=expected.referenced_column
      ))
       FROM (VALUES
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_contact_id_fkey','contact_id','contacts','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_business_id_fkey','business_id','businesses','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_source_link_id_fkey','source_link_id','canonical_source_links','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_source_entity_id_fkey','source_entity_id','sunbiz_entities','id'),
         ('contact_business_link_decisions','contact_business_link_decisions_system_evidence_id_fkey','system_evidence_id','contact_business_system_link_evidence','id')
       ) AS expected(table_name,constraint_name,column_name,referenced_table,referenced_column)
    ) AS evidence_foreign_keys,
    (SELECT COUNT(*) = 2 AND bool_and(
        CASE rel.relname
          WHEN 'sfp_outreach_eligibility' THEN
            md5(lower(regexp_replace(btrim(pg_get_expr(con.conbin,con.conrelid,true)),
                                     '[[:space:]]+',' ','g')))='e83217cf6cea8fb0a75857ac2100d4e3'
          WHEN 'sfp_campaign_staging_intents' THEN
            md5(lower(regexp_replace(btrim(pg_get_expr(con.conbin,con.conrelid,true)),
                                     '[[:space:]]+',' ','g')))='ddb906e4ac5e57a0700b1ea776bf8ed6'
          ELSE false
        END
      )
       FROM pg_constraint con
      JOIN pg_class rel ON rel.oid=con.conrelid
      JOIN pg_namespace ns ON ns.oid=rel.relnamespace
      WHERE (rel.relname,con.conname) IN (
        ('sfp_outreach_eligibility','sfp_outreach_eligibility_source_ref_one_of_chk'),
        ('sfp_campaign_staging_intents','sfp_campaign_staging_intents_source_ref_one_of_chk')
      )
       AND ns.nspname='public' AND con.contype='c' AND con.convalidated
       AND con.conislocal AND con.coninhcount=0
    ) AS sfp_contact_checks
    ,(SELECT count(*)=3 AND bool_and(md5(p.prosrc)=expected.body_hash)
      FROM (VALUES
        ('crm_identity_name','e45d1eb858ef5e5f9d94b8b9aa965c49'),
        ('crm_identity_domain','d0af69048a9c4845df1589219a522629'),
        ('crm_automatic_relationship_reasons','6868a6d639a3fd0af7a10346821dad19')
      ) expected(function_name,body_hash)
      JOIN pg_proc p ON p.proname=expected.function_name
        AND p.pronamespace='public'::regnamespace
    ) AS relationship_evaluator
  
  ) checked;
  IF NOT coalesce(guard_row.immutable_evidence_trigger AND guard_row.evidence_table AND guard_row.evidence_column
      AND guard_row.evidence_foreign_keys AND guard_row.sfp_contact_checks,FALSE) THEN
    RAISE EXCEPTION 'CRM_NATIVE_REPAIR_UPSTREAM_CONTRACT_MISSING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid='public.contact_business_link_decisions'::regclass
      AND t.tgname='contact_business_link_review_contract' AND t.tgenabled IN ('O','A')
      AND t.tgtype=23 AND NOT t.tgisinternal AND t.tgqual IS NULL
      AND t.tgfoid='public.enforce_reviewed_contact_business_link()'::regprocedure) THEN
    RAISE EXCEPTION 'CRM_NATIVE_REPAIR_REVIEW_TRIGGER_SHAPE_MISMATCH';
  END IF;
  EXECUTE $reviewed_0325$
-- Development/disposable migration only. Production schema belongs to Publish.
-- Relationship identity is independent of deliverability and permission to send.
CREATE OR REPLACE FUNCTION crm_identity_name(value text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT regexp_replace(
    regexp_replace(lower(normalize(coalesce(value,''),NFKD)),
      '\m(incorporated|inc|limited|ltd|llc|llp|corp|corporation|company|co)\M','','g'),
    '[^a-z0-9]','','g')
$$;

CREATE OR REPLACE FUNCTION crm_identity_domain(value text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT NULLIF(lower(regexp_replace(split_part(split_part(
    regexp_replace(btrim(coalesce(value,'')),'^[a-zA-Z]+://',''), '/',1),':',1),
    '^www[.]','','i')),'')
$$;

CREATE OR REPLACE FUNCTION crm_automatic_relationship_reasons(
  contact_key integer, business_key integer, source_key uuid, entity_key integer)
RETURNS text[] LANGUAGE plpgsql STABLE AS $$
DECLARE
  c contacts%ROWTYPE; b businesses%ROWTYPE;
  s canonical_source_links%ROWTYPE; e sunbiz_entities%ROWTYPE;
  reasons text[] := ARRAY[]::text[];
  name_match boolean := false; stable_match boolean := false;
  address_match boolean := false; phone_match boolean := false;
  domain_match boolean := false; source_name text; source_dba text;
  contact_domain text; canonical_domain text;
BEGIN
  SELECT * INTO c FROM contacts WHERE id=contact_key;
  IF NOT FOUND THEN RETURN ARRAY['contact_missing']; END IF;
  SELECT * INTO b FROM businesses WHERE id=business_key;
  IF NOT FOUND THEN RETURN ARRAY['business_missing']; END IF;
  IF c.archived_at IS NOT NULL OR c.record_class IS NULL
      OR c.record_class IN ('test','demo','synthetic') OR b.record_class IS DISTINCT FROM 'canonical' THEN
    reasons := array_append(reasons,'non_production_record_class');
  END IF;
  IF c.business_id IS NOT NULL OR EXISTS (
    SELECT 1 FROM contact_business_link_decisions d
    WHERE d.contact_id=c.id AND d.superseded_at IS NULL) THEN
    reasons := array_append(reasons,'current_link_decision_exists');
  END IF;
  SELECT * INTO s FROM canonical_source_links WHERE id=source_key AND business_id=b.id;
  IF NOT FOUND THEN RETURN array_append(reasons,'independent_source_link_missing'); END IF;
  IF s.source_system='sunbiz' AND s.source_type='sunbiz_entity' THEN
    SELECT * INTO e FROM sunbiz_entities
      WHERE id=entity_key AND filing_number=s.stable_key AND source IN ('cordata','corevt','sunbiz');
    IF NOT FOUND THEN RETURN array_append(reasons,'independent_registry_identity_missing'); END IF;
    source_name := crm_identity_name(e.entity_name);
    source_dba := crm_identity_name(to_jsonb(e)->>'dba');
    IF crm_identity_name(b.canonical_name) NOT IN (source_name,source_dba) THEN
      reasons := array_append(reasons,'canonical_registry_name_conflict');
    END IF;
    name_match := crm_identity_name(c.company_name)<>''
      AND crm_identity_name(c.company_name) IN (source_name,source_dba);
    -- A selected event must contain its own identifier; never borrow a contact's
    -- unrelated identifier to manufacture event/business corroboration.
    stable_match := EXISTS (
      SELECT 1 FROM contact_source_events ev WHERE ev.contact_id=c.id
        AND (ev.metadata->>'filingNumber'=s.stable_key OR ev.metadata->>'filing_number'=s.stable_key)
        AND NOT (ev.metadata ? 'businessId' AND ev.metadata->>'businessId'<>b.id::text));
    address_match := crm_identity_name(c.address)<>''
      AND crm_identity_name(c.address)=crm_identity_name(e.principal_address)
      AND crm_identity_name(c.city)<>'' AND crm_identity_name(c.city)=crm_identity_name(e.principal_city)
      AND crm_identity_name(c.state)<>'' AND crm_identity_name(c.state)=crm_identity_name(e.principal_state)
      AND (NULLIF(b.street_address,'') IS NULL OR crm_identity_name(b.street_address)=crm_identity_name(c.address));
    phone_match := length(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'))>=10
      AND right(regexp_replace(c.phone,'[^0-9]','','g'),10)
         =right(regexp_replace(coalesce(nullif(to_jsonb(e)->>'phone',''),to_jsonb(e)->>'owner_phone',''),'[^0-9]','','g'),10)
      AND right(regexp_replace(c.phone,'[^0-9]','','g'),10)
          =right(regexp_replace(coalesce(b.main_phone,''),'[^0-9]','','g'),10)
      AND (SELECT count(*) FROM businesses other WHERE other.record_class='canonical'
        AND right(regexp_replace(coalesce(other.main_phone,''),'[^0-9]','','g'),10)
            =right(regexp_replace(c.phone,'[^0-9]','','g'),10))=1;
  ELSIF s.source_system IN ('google_maps','google','outscraper') AND entity_key IS NULL THEN
    stable_match := b.google_place_id IS NOT NULL AND s.stable_key<>'' AND s.stable_key=b.google_place_id AND EXISTS (
      SELECT 1 FROM contact_source_events ev WHERE ev.contact_id=c.id
        AND (ev.metadata->>'place_id'=s.stable_key OR ev.metadata->>'placeId'=s.stable_key
             OR ev.metadata->>'google_place_id'=s.stable_key)
        AND NOT (ev.metadata ? 'businessId' AND ev.metadata->>'businessId'<>b.id::text));
    name_match := crm_identity_name(c.company_name)<>'' AND
      crm_identity_name(c.company_name)=crm_identity_name(b.canonical_name);
  ELSE
    RETURN array_append(reasons,'unsupported_identity_source');
  END IF;
  contact_domain := crm_identity_domain(c.website);
  canonical_domain := crm_identity_domain(b.website_domain);
  domain_match := contact_domain IS NOT NULL AND canonical_domain IS NOT NULL AND contact_domain=canonical_domain
    AND coalesce((s.source_system='sunbiz' AND crm_identity_domain(e.website)=contact_domain)
      OR (s.source_system IN ('google_maps','google','outscraper') AND stable_match),FALSE)
    AND contact_domain NOT IN ('instagram.com','facebook.com','waze.com','linktr.ee',
       'linkedin.com','maps.google.com','google.com','yelp.com','tiktok.com','bit.ly')
    AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['instagram.com','facebook.com','waze.com',
      'linktr.ee','linkedin.com','google.com','yelp.com','tiktok.com','bit.ly']) host
      WHERE contact_domain LIKE '%.'||host)
    AND (SELECT count(*) FROM businesses other WHERE other.record_class='canonical'
      AND crm_identity_domain(other.website_domain)=contact_domain)=1;
  IF NOT name_match THEN reasons:=array_append(reasons,'company_or_trade_name_conflict'); END IF;
  IF NOT (stable_match OR address_match OR phone_match OR domain_match) THEN
    reasons:=array_append(reasons,'independent_corroboration_required');
  END IF;
  IF address_match AND NOT stable_match AND EXISTS (
    SELECT 1 FROM canonical_source_links os
    JOIN businesses ob ON ob.id=os.business_id AND ob.record_class='canonical'
    JOIN sunbiz_entities oe ON oe.filing_number=os.stable_key AND oe.source IN ('cordata','corevt','sunbiz')
    WHERE os.source_system='sunbiz' AND os.source_type='sunbiz_entity' AND ob.id<>b.id
      AND crm_identity_name(c.company_name) IN (crm_identity_name(oe.entity_name),crm_identity_name(oe.dba))
      AND crm_identity_name(c.address)=crm_identity_name(oe.principal_address)
      AND crm_identity_name(c.city)=crm_identity_name(oe.principal_city)
      AND crm_identity_name(c.state)=crm_identity_name(oe.principal_state)) THEN
    reasons:=array_append(reasons,'address_competing_businesses');
  END IF;
  IF EXISTS (SELECT 1 FROM canonical_source_links other
    JOIN businesses ob ON ob.id=other.business_id AND ob.record_class='canonical'
    WHERE other.source_system=s.source_system AND other.source_type=s.source_type
      AND other.stable_key=s.stable_key AND other.business_id<>b.id) THEN
    reasons:=array_append(reasons,'stable_identifier_competing_businesses');
  END IF;
  IF c.state IS NOT NULL AND b.state IS NOT NULL
    AND upper(btrim(c.state))<>upper(btrim(b.state)) THEN
    reasons:=array_append(reasons,'location_state_conflict');
  END IF;
  RETURN reasons;
END $$;

ALTER TABLE contact_business_system_link_evidence ALTER COLUMN source_entity_id DROP NOT NULL;

-- Retain the complete reviewed/SFP contracts; replace only the legacy general
-- system predicate, with an exact fingerprint and bounded substring guard.
DO $migration$
DECLARE body text; start_at integer; end_at integer; replacement text;
BEGIN
  SELECT prosrc INTO body FROM pg_proc
    WHERE oid='public.enforce_reviewed_contact_business_link()'::regprocedure;
  IF strpos(body,'crm_automatic_relationship_reasons')>0 THEN RETURN; END IF;
  IF md5(body)<>'30910090e380e90ea27bff572d2c5847' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_UPSTREAM_GUARD_DRIFT';
  END IF;
  start_at:=strpos(body,E'        IF NOT EXISTS (\n          SELECT 1\n            FROM contacts c\n            JOIN businesses b ON b.id=NEW.business_id\n            JOIN canonical_source_links csl');
  end_at:=strpos(body,E'      ELSE\n        RAISE EXCEPTION ''COMMERCIAL_SYSTEM_LINK_CONTRACT_REQUIRED'';\n      END IF;');
  IF start_at=0 OR end_at<=start_at THEN RAISE EXCEPTION 'CRM_RELATIONSHIP_GUARD_BOUNDARY_MISSING'; END IF;
  replacement:=E'        IF evidence_row.rule_version <> ''crm_evidence_identity_v2'' OR cardinality(crm_automatic_relationship_reasons(NEW.contact_id,NEW.business_id,evidence_row.source_link_id,evidence_row.source_entity_id))<>0 THEN\n          RAISE EXCEPTION ''COMMERCIAL_SYSTEM_LINK_AUTHORITY_FENCE_LOST'';\n        END IF;\n';
  body:=substring(body from 1 for start_at-1)||replacement||substring(body from end_at);
  EXECUTE 'CREATE OR REPLACE FUNCTION public.enforce_reviewed_contact_business_link() RETURNS trigger LANGUAGE plpgsql AS '||quote_literal(body);
END $migration$;
$reviewed_0325$;
  SELECT * INTO guard_row FROM (

    SELECT EXISTS (
      SELECT 1 FROM pg_trigger t
      JOIN pg_class c ON c.oid=t.tgrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE n.nspname='public' AND c.relname='contact_business_link_decisions'
        AND t.tgname='contact_business_link_review_contract'
        AND t.tgenabled IN ('O','A')
        AND NOT t.tgisinternal AND t.tgqual IS NULL
        AND t.tgtype=23
        AND p.proname='enforce_reviewed_contact_business_link'
        AND p.pronamespace='public'::regnamespace
        AND md5(p.prosrc)='46f89326f7c158ac739814ce343c2559'
    ) AS installed,
    EXISTS (
      SELECT 1 FROM pg_trigger t
      JOIN pg_class c ON c.oid=t.tgrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_proc p ON p.oid=t.tgfoid
      WHERE n.nspname='public' AND c.relname='contact_business_system_link_evidence'
        AND t.tgname='contact_business_system_link_evidence_append_only'
        AND t.tgenabled IN ('O','A')
        AND NOT t.tgisinternal AND t.tgqual IS NULL
        AND t.tgtype=27
        AND p.proname='cro02_system_link_evidence_append_only'
        AND p.pronamespace='public'::regnamespace
        AND md5(p.prosrc)='0851a20c34b3ce424364b5c3fc6e556b'
    ) AS immutable_evidence_trigger,
    to_regclass('public.contact_business_system_link_evidence') IS NOT NULL AS evidence_table,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='contact_business_link_decisions'
        AND column_name='system_evidence_id' AND data_type='uuid'
    ) AS evidence_column,
    (SELECT bool_and(EXISTS (
        SELECT 1
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid=con.conrelid
          JOIN pg_namespace ns ON ns.oid=rel.relnamespace
          JOIN pg_attribute local_col ON local_col.attrelid=con.conrelid
                                    AND local_col.attnum=con.conkey[1]
          JOIN pg_class referenced_rel ON referenced_rel.oid=con.confrelid
          JOIN pg_namespace referenced_ns ON referenced_ns.oid=referenced_rel.relnamespace
          JOIN pg_attribute referenced_col ON referenced_col.attrelid=con.confrelid
                                          AND referenced_col.attnum=con.confkey[1]
         WHERE ns.nspname='public' AND rel.relname=expected.table_name
           AND con.conname=expected.constraint_name AND con.contype='f'
           AND con.convalidated AND con.confdeltype='r'
           AND array_length(con.conkey,1)=1 AND array_length(con.confkey,1)=1
           AND local_col.attname=expected.column_name
           AND referenced_ns.nspname='public'
           AND referenced_rel.relname=expected.referenced_table
           AND referenced_col.attname=expected.referenced_column
      ))
       FROM (VALUES
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_contact_id_fkey','contact_id','contacts','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_business_id_fkey','business_id','businesses','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_source_link_id_fkey','source_link_id','canonical_source_links','id'),
         ('contact_business_system_link_evidence','contact_business_system_link_evidence_source_entity_id_fkey','source_entity_id','sunbiz_entities','id'),
         ('contact_business_link_decisions','contact_business_link_decisions_system_evidence_id_fkey','system_evidence_id','contact_business_system_link_evidence','id')
       ) AS expected(table_name,constraint_name,column_name,referenced_table,referenced_column)
    ) AS evidence_foreign_keys,
    (SELECT COUNT(*) = 2 AND bool_and(
        CASE rel.relname
          WHEN 'sfp_outreach_eligibility' THEN
            md5(lower(regexp_replace(btrim(pg_get_expr(con.conbin,con.conrelid,true)),
                                     '[[:space:]]+',' ','g')))='e83217cf6cea8fb0a75857ac2100d4e3'
          WHEN 'sfp_campaign_staging_intents' THEN
            md5(lower(regexp_replace(btrim(pg_get_expr(con.conbin,con.conrelid,true)),
                                     '[[:space:]]+',' ','g')))='ddb906e4ac5e57a0700b1ea776bf8ed6'
          ELSE false
        END
      )
       FROM pg_constraint con
      JOIN pg_class rel ON rel.oid=con.conrelid
      JOIN pg_namespace ns ON ns.oid=rel.relnamespace
      WHERE (rel.relname,con.conname) IN (
        ('sfp_outreach_eligibility','sfp_outreach_eligibility_source_ref_one_of_chk'),
        ('sfp_campaign_staging_intents','sfp_campaign_staging_intents_source_ref_one_of_chk')
      )
       AND ns.nspname='public' AND con.contype='c' AND con.convalidated
       AND con.conislocal AND con.coninhcount=0
    ) AS sfp_contact_checks
    ,(SELECT count(*)=3 AND bool_and(md5(p.prosrc)=expected.body_hash)
      FROM (VALUES
        ('crm_identity_name','e45d1eb858ef5e5f9d94b8b9aa965c49'),
        ('crm_identity_domain','d0af69048a9c4845df1589219a522629'),
        ('crm_automatic_relationship_reasons','6868a6d639a3fd0af7a10346821dad19')
      ) expected(function_name,body_hash)
      JOIN pg_proc p ON p.proname=expected.function_name
        AND p.pronamespace='public'::regnamespace
    ) AS relationship_evaluator
  
  ) checked;
  IF NOT coalesce(guard_row.installed AND guard_row.immutable_evidence_trigger AND guard_row.evidence_table
      AND guard_row.evidence_column AND guard_row.evidence_foreign_keys AND guard_row.sfp_contact_checks
      AND guard_row.relationship_evaluator,FALSE) THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_POSTCHECK_FAILED'; END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.contact_business_system_link_evidence'::regclass
      AND attname='source_entity_id' AND attnotnull) THEN RAISE EXCEPTION 'CRM_NATIVE_REPAIR_SOURCE_ENTITY_NULLABILITY_FAILED'; END IF;
  IF crm_identity_name('Example LLC')<>'example' OR crm_identity_domain('https://www.example.com/path')<>'example.com'
      OR crm_automatic_relationship_reasons(-1,-1,NULL,NULL)<>ARRAY['contact_missing'] THEN
    RAISE EXCEPTION 'CRM_NATIVE_REPAIR_EXECUTION_CHECK_FAILED';
  END IF;
  PERFORM set_config('search_path',old_search_path,true);
  PERFORM set_config('lock_timeout',old_lock_timeout,true);
  PERFORM set_config('statement_timeout',old_statement_timeout,true);
END $crm_native_repair$;
```

## 0330_canonical_address_validation

Journal index 333; timestamp 1800000015400; SHA-256 `ebd6e34275ab95c16dd6510ff1badcf4a4996d0e36febe60fd45497d030f6cf1`.

3 top-level statements; 3 named declarations; 1 migration-time data/block/conversion items.

- tables `canonical_address_validation_claims`: name_present_definition_not_certified.
- idx `canonical_address_receipt_lookup_idx`: name_present_definition_not_certified.
- func `public`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 3 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $migration$
DECLARE body text;
  old_clause text := 'AND po.subject_type=''business'' AND po.subject_id=NEW.business_id';
  new_clause text := 'AND po.subject_type IN (''business'',''contact'') /* canonical_address_receipt_v1 */';
BEGIN
  SELECT prosrc INTO body FROM pg_proc
    WHERE oid='public.enforce_reviewed_contact_business_link()'::regprocedure;
  IF strpos(body,new_clause)>0 AND
     md5(replace(body,new_clause,old_clause))='46f89326f7c158ac739814ce343c2559' THEN
    RETURN;
  END IF;
  IF md5(body)<>'46f89326f7c158ac739814ce343c2559'
     OR strpos(body,old_clause)=0 THEN
    RAISE EXCEPTION 'CANONICAL_ADDRESS_UPSTREAM_NATIVE_GUARD_DRIFT';
  END IF;
  body:=replace(body,old_clause,new_clause);
  EXECUTE 'CREATE OR REPLACE FUNCTION public.enforce_reviewed_contact_business_link() RETURNS trigger LANGUAGE plpgsql AS '||quote_literal(body);
END $migration$;
```

## 0331_canonical_recipient_preparation

Journal index 334; timestamp 1800000015500; SHA-256 `e25deba32c8b3b1883210b0a37773799d435324c1624cc714383f16acf42f5fe`.

5 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- idx `canonical_preparation_business_program_idx`: name_present_definition_not_certified.
- idx `canonical_preparation_sequence_address_idx`: name_present_definition_not_certified.
- func `crm_enforce_canonical_preparation_capacity`: name_present_definition_not_certified.
- trig `canonical_preparation_capacity`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0332_sfp_program_discovery_scope

Journal index 335; timestamp 1800000015600; SHA-256 `cddce01292b6381c5cd935996dc3477252078df9c91f8f8f4f8300295961f6ac`.

3 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `sfp_stage_runs_program_stage_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0333_canonical_relationship_lookup_indexes

Journal index 336; timestamp 1800000015700; SHA-256 `254da6479636ad6bc6531b970d0b3786bbe5b9183ecb235cbb5658e86dc032c8`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- idx `canonical_link_business_name_lookup_idx`: name_present_definition_not_certified.
- idx `canonical_link_registry_name_lookup_idx`: name_present_definition_not_certified.
- idx `canonical_link_registry_dba_lookup_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0334_rep_message_drafts

Journal index 337; timestamp 1800000015800; SHA-256 `2f608e16860559c731c39a291096fab28e7d578bd2f6ce44f3e4c2203866f25f`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `rep_message_drafts`: name_present_definition_not_certified.
- tables `rep_message_draft_commands`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 24}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0335_workflow_recovery_fence

Journal index 338; timestamp 1800000015900; SHA-256 `b6b8d34a6bf2f71171883486a9349eb24db95e223e62d6b8039a8d25ac6d8c2b`.

3 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0336_recoverable_user_accounts

Journal index 339; timestamp 1800000016000; SHA-256 `8d30e602af39d43d6671fd48e7b70c3b59f2d025bc459c7af9de1d0de2cb5f6a`.

6 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"different_requires_review": 1, "exact_reference": 5}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0337_work_command_identity_indexes

Journal index 340; timestamp 1800000016100; SHA-256 `5a443975c594cbc8684805080fe5ea61a695416b17fbd57131f8f49ca8603d65`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `ticket_authority_events_command_idx`: name_present_definition_not_certified.
- idx `task_authority_events_command_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0338_task_native_identity_lookup

Journal index 341; timestamp 1800000016200; SHA-256 `6f8a7fe717e270e2b80752731d2d455aefa5e1a8efc5bdaa8dff786bba000e70`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `tasks_native_contact_identity_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0339_inbox_work_commands

Journal index 342; timestamp 1800000016300; SHA-256 `d4099b2772797e044b4a78a2f4c2bf1e88bcb83db27f35f1735aaf3e5ea5326d`.

3 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `inbox_action_receipts`: name_present_definition_not_certified.
- idx `inbox_action_receipts_actor_command_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 13}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0340_notification_actor_state

Journal index 343; timestamp 1800000016400; SHA-256 `a8aad91b214e2555be637f60f11b18dadc5d36c7d9d3f21694e5e018e5691980`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `notification_actor_states`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 8}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0341_contact_privacy_lifecycle

Journal index 344; timestamp 1800000016500; SHA-256 `f16a1ece2088e0ee1cc360e9c6dccfec01594a4b0f565780b88ef0b401c21c12`.

6 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0342_contact_lifecycle_receipts

Journal index 345; timestamp 1800000016600; SHA-256 `59d239f29af097785ab3c358b188e49c2c043cabde2deb802b89f283a1f5cac1`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `contact_lifecycle_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 8}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0343_note_commands

Journal index 346; timestamp 1800000016700; SHA-256 `acdacc623071eead656551439359306c0a16094bdafcee1fe303814fed13856d`.

3 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `note_command_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0344_company_creator_authority

Journal index 347; timestamp 1800000016800; SHA-256 `81ff646c8557212114b1df50c064f0af82124ce71bffd12a5adfa5f702c4b6b2`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0345_sequence_retirement

Journal index 348; timestamp 1800000016900; SHA-256 `361be5a4442ef189a08e4e4211e397cd070b3375208541c31148996c6a30b9fc`.

3 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `sequence_command_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0346_rep_invite_purpose

Journal index 349; timestamp 1800000017000; SHA-256 `8917c4a59ddf9cf5584cf8600b4ac80040b0d0584dc0d2cd8fedf3778f35d344`.

2 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"different_requires_review": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0347_rfi_work_commands

Journal index 350; timestamp 1800100017000; SHA-256 `4fec56e32e817e1c006946161ee4753168d5bd3972f5abc5c615bf9db8249d0c`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `rfi_command_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 13}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0348_import_identity_bridge_contract

Journal index 351; timestamp 1800200017000; SHA-256 `5c9655e7d76918a29fd4c573ef2b9043c9df5c0a0b43a1a82ad4641cbc8e1edc`.

4 top-level statements; 2 named declarations; 1 migration-time data/block/conversion items.

- func `public`: absent_or_later_superseded.
- trig `cro03_source_observation_immutable`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 4 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $verify$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
    WHERE t.tgrelid='public.cro03_source_observations'::regclass
      AND t.tgname='cro03_source_observation_immutable' AND t.tgtype=27
      AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal AND t.tgqual IS NULL
      AND p.proname='cro03_immutable_row_guard' AND p.pronamespace='public'::regnamespace
      AND md5(p.prosrc)='f0c933f2b332d19ec7d51866e2ad5a7b') THEN
    RAISE EXCEPTION 'PROVIDER_IMPORT_IDENTITY_BRIDGE_NATIVE_GUARD_MISSING';
  END IF;
END $verify$;
```

## 0349_source_family_relationship_identity

Journal index 352; timestamp 1800300017000; SHA-256 `1250f10e8ead103be2a0e56be9d694e11105768eb52b4378cfc18e5e3f23080f`.

2 top-level statements; 1 named declarations; 1 migration-time data/block/conversion items.

- func `public`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $upgrade$
DECLARE body text; next_body text;
BEGIN
  SELECT prosrc INTO body FROM pg_proc WHERE oid='public.crm_automatic_relationship_reasons(integer,integer,uuid,integer)'::regprocedure;
  IF md5(body)<>'6868a6d639a3fd0af7a10346821dad19' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_UPSTREAM_GUARD_DRIFT';
  END IF;
  next_body:=replace(body,E'BEGIN\n  SELECT * INTO c',E'BEGIN\n  IF EXISTS(SELECT 1 FROM canonical_source_links family WHERE family.id=source_key AND family.business_id=business_key AND family.source_system IN (''crm'',''ghl'',''apollo'',''google_maps'',''google'',''outscraper'') AND family.source_type IN (''provider_import'',''organization'',''organization_location'',''crm_organization'')) THEN\n    RETURN crm_source_family_relationship_reasons(contact_key,business_key,source_key);\n  END IF;\n  SELECT * INTO c');
  next_body:=replace(next_body,'crm_identity_name(c.state)', '(CASE WHEN upper(btrim(coalesce(c.state,'''')))=''FLORIDA'' THEN ''FL'' ELSE upper(btrim(coalesce(c.state,''''))) END)');
  next_body:=replace(next_body,'crm_identity_name(e.principal_state)', '(CASE WHEN upper(btrim(coalesce(e.principal_state,'''')))=''FLORIDA'' THEN ''FL'' ELSE upper(btrim(coalesce(e.principal_state,''''))) END)');
  next_body:=replace(next_body,'crm_identity_name(oe.principal_state)', '(CASE WHEN upper(btrim(coalesce(oe.principal_state,'''')))=''FLORIDA'' THEN ''FL'' ELSE upper(btrim(coalesce(oe.principal_state,''''))) END)');
  next_body:=replace(next_body,'upper(btrim(c.state))<>upper(btrim(b.state))', '(CASE WHEN upper(btrim(coalesce(c.state,'''')))=''FLORIDA'' THEN ''FL'' ELSE upper(btrim(coalesce(c.state,''''))) END)<>(CASE WHEN upper(btrim(coalesce(b.state,'''')))=''FLORIDA'' THEN ''FL'' ELSE upper(btrim(coalesce(b.state,''''))) END)');
  IF next_body=body OR strpos(next_body,'crm_source_family_relationship_reasons')=0 THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_GUARD_BOUNDARY_MISSING';
  END IF;
  IF md5(next_body)<>'3ee7b8798d9dce2f2c6e92ef91c51c7e' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_NATIVE_BODY_DRIFT';
  END IF;
  EXECUTE 'CREATE OR REPLACE FUNCTION public.crm_automatic_relationship_reasons(contact_key integer,business_key integer,source_key uuid,entity_key integer) RETURNS text[] LANGUAGE plpgsql STABLE AS '||quote_literal(next_body);
  SELECT prosrc INTO body FROM pg_proc WHERE oid='public.enforce_reviewed_contact_business_link()'::regprocedure;
  IF strpos(body,'AND po.subject_type IN (''business'',''contact'') /* canonical_address_receipt_v1 */')=0
    OR md5(replace(body,'AND po.subject_type IN (''business'',''contact'') /* canonical_address_receipt_v1 */',
      'AND po.subject_type=''business'' AND po.subject_id=NEW.business_id'))<>'46f89326f7c158ac739814ce343c2559' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_UPSTREAM_GUARD_DRIFT';
  END IF;
  next_body:=replace(body,'crm_evidence_identity_v2','crm_evidence_identity_v3');
  IF md5(next_body)<>'2d38f8614320afbf936c529662e2c684' THEN
    RAISE EXCEPTION 'CRM_RELATIONSHIP_NATIVE_BODY_DRIFT';
  END IF;
  EXECUTE 'CREATE OR REPLACE FUNCTION public.enforce_reviewed_contact_business_link() RETURNS trigger LANGUAGE plpgsql AS '||quote_literal(next_body);
END $upgrade$;
```

## 0350_contact_coverage_indexed_keys

Journal index 353; timestamp 1800400017000; SHA-256 `91306149fe01f4e5bbf8dc33793d4784c3259f6a47e1589e9c615ee4394a62c4`.

14 top-level statements; 12 named declarations; 0 migration-time data/block/conversion items.

- idx `businesses_coverage_name_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_normalized_name_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_domain_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_count_domain_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_phone_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_address_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_street_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_domain_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_phone_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_owner_phone_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_address_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_street_key_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0351_contact_email_absence_nullable

Journal index 354; timestamp 1800400018000; SHA-256 `90793b6aa84e3f37a483b35a79f3257ab0b1c7041db1968b500fefddbcc8e002`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0352_contact_mailbox_identity

Journal index 355; timestamp 1800400019000; SHA-256 `2ef13331c32e46febb46c8050158a8058549e663fe6483a518fefec8ecd7c8d1`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `contacts_active_email_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0353_contact_readiness_timestamp_parity

Journal index 356; timestamp 1800400020000; SHA-256 `e194c404dde17fad6612591c07223675e19ec90d3d90b03d5d0e7c0bf83701e0`.

1 top-level statements; 0 named declarations; 1 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: 0353_readiness_timestamp_types.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $parity$
DECLARE field text; native_type oid;
BEGIN
  FOREACH field IN ARRAY ARRAY['readiness_updated_at','last_meaningful_contact_mutation_at'] LOOP
    SELECT atttypid INTO native_type FROM pg_attribute
      WHERE attrelid='public.contacts'::regclass AND attname=field AND NOT attisdropped;
    IF native_type='timestamp without time zone'::regtype THEN
      EXECUTE format('ALTER TABLE public.contacts ALTER COLUMN %I TYPE timestamptz USING %I AT TIME ZONE ''UTC''',field,field);
    ELSIF native_type IS DISTINCT FROM 'timestamp with time zone'::regtype THEN
      RAISE EXCEPTION 'CONTACT_READINESS_TIMESTAMP_TYPE_DRIFT';
    END IF;
  END LOOP;
END $parity$;
```

## 0354_contact_coverage_single_rewrite

Journal index 357; timestamp 1800400021000; SHA-256 `a02aaa2cd733f8f64e0d177c8ed86f25ebfc76e77b86415a8de15265579644b6`.

17 top-level statements; 12 named declarations; 1 migration-time data/block/conversion items.

- idx `businesses_coverage_name_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_normalized_name_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_domain_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_count_domain_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_phone_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_address_key_idx`: name_present_definition_not_certified.
- idx `businesses_coverage_street_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_domain_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_phone_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_owner_phone_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_address_key_idx`: name_present_definition_not_certified.
- idx `sunbiz_coverage_street_key_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 14}.
Aggregate checks: 0354_generated_coverage.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 3 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $parity$ BEGIN
  IF EXISTS(SELECT 1 FROM businesses WHERE coverage_keys IS DISTINCT FROM ARRAY[
    coverage_name_key,coverage_normalized_name_key,coverage_domain_key,coverage_count_domain_key,
    coverage_phone_key,coverage_address_key,coverage_street_key]) THEN
    RAISE EXCEPTION 'BUSINESS_COVERAGE_KEY_PARITY_FAILED';
  END IF;
  IF EXISTS(SELECT 1 FROM sunbiz_entities WHERE coverage_keys IS DISTINCT FROM ARRAY[
    coverage_domain_key,coverage_phone_key,coverage_owner_phone_key,coverage_address_key,coverage_street_key]) THEN
    RAISE EXCEPTION 'SOURCE_COVERAGE_KEY_PARITY_FAILED';
  END IF;
END $parity$;
```

## 0355_business_shared_domain_identity

Journal index 358; timestamp 1800400022000; SHA-256 `f1b5625d2a810ede2d55a104abbb05e342d95a705b028976b69e22861068417e`.

3 top-level statements; 2 named declarations; 1 migration-time data/block/conversion items.

- idx `businesses_website_domain_unique_idx`: absent_or_later_superseded.
- idx `businesses_website_domain_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $contract$
BEGIN
  IF to_regclass('public.businesses_website_domain_unique_idx') IS NOT NULL
     AND pg_get_indexdef(to_regclass('public.businesses_website_domain_unique_idx'))
       <> 'CREATE UNIQUE INDEX businesses_website_domain_unique_idx ON public.businesses USING btree (website_domain) WHERE (website_domain IS NOT NULL)' THEN
    RAISE EXCEPTION 'BUSINESS_SHARED_DOMAIN_UPSTREAM_INDEX_DRIFT';
  END IF;
END $contract$;
```

## 0356_contact_linker_indexed_domain

Journal index 359; timestamp 1800400023000; SHA-256 `2f00bea87c012c21f5fb102f3f007804d766ef9ad3dea44c14df0c05792b9f0f`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `canonical_link_business_domain_lookup_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0357_contact_incremental_change_probes

Journal index 360; timestamp 1800400024000; SHA-256 `8817c63f848520b9cd4e16aa5e6dd0513a45b5c2f087f82ab4a1800fd33821b8`.

5 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- idx `contact_change_business_name_idx`: name_present_definition_not_certified.
- idx `contact_change_business_domain_idx`: name_present_definition_not_certified.
- idx `contact_change_registry_name_idx`: name_present_definition_not_certified.
- idx `contact_change_registry_dba_idx`: name_present_definition_not_certified.
- idx `contact_change_source_key_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 5}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0358_retained_sunbiz_contact_chain

Journal index 361; timestamp 1800400025000; SHA-256 `0cc5948908ec78629dc0c3ba286f0cd3c326583f5ec0ac9adf32ab3cbabd9fe1`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `prospects_retained_contact_idx`: name_present_definition_not_certified.
- idx `sunbiz_entities_retained_prospect_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0359_email_prefilter

Journal index 362; timestamp 1800400026000; SHA-256 `e3e4a41bcace433f1f8efcba5d1b38355a01e46d73c7043b87eb9987071390c0`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `email_domain_checks`: name_present_definition_not_certified.
- tables `contact_email_prefilter`: name_present_definition_not_certified.
- idx `contact_email_prefilter_status_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0360_downgrade_undated_valid_email_status

Journal index 363; timestamp 1800400027000; SHA-256 `18090952407439d73fa6d68b52d057104307a1118db6280b3da710fa66db9ce7`.

1 top-level statements; 0 named declarations; 1 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {}.
Aggregate checks: 0360_undated_valid_email.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE contacts
   SET email_status = 'unvalidated'
 WHERE email_status = 'valid'
   AND email_validation_updated_at IS NULL;
```

## 0361_first_party_staged_email_links

Journal index 364; timestamp 1800400028000; SHA-256 `5345b9957070841b67fd1fde39f327386adbedc9fdd6662a4180e26d9ecf83e5`.

12 top-level statements; 10 named declarations; 0 migration-time data/block/conversion items.

- tables `contact_business_first_party_link_evidence`: name_present_definition_not_certified.
- tables `free_discovery_materialization_outcomes`: name_present_definition_not_certified.
- idx `contact_business_first_party_link_evidence_subject_idx`: name_present_definition_not_certified.
- idx `contact_business_first_party_link_evidence_candidate_idx`: name_present_definition_not_certified.
- idx `contact_business_link_decisions_first_party_evidence_idx`: name_present_definition_not_certified.
- idx `free_discovery_materialization_outcomes_held_idx`: name_present_definition_not_certified.
- func `cro02_first_party_link_evidence_append_only`: name_present_definition_not_certified.
- func `enforce_reviewed_contact_business_link`: name_present_definition_not_certified.
- trig `contact_business_first_party_link_evidence_append_only`: name_present_definition_not_certified.
- trig `contact_business_link_review_contract`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 49}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0362_first_party_link_attribution

Journal index 365; timestamp 1800400029000; SHA-256 `ca1cf348a2ef7b0afea95cd253a1ca3af1ccc449149b31b4b8e2d18210278dd2`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- func `enforce_reviewed_contact_business_link`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0363_serper_lookup_memory

Journal index 366; timestamp 1800400030000; SHA-256 `7ad3bb067ef116a91aca0d64e7135893f51aa4b921701bfbfde7af926dfd3a75`.

4 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_serper_lookup_memory`: name_present_definition_not_certified.
- idx `sfp_serper_lookup_memory_expiry_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 22}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0364_contact_link_dispositions

Journal index 367; timestamp 1800400040000; SHA-256 `4e0a74ed5988458c71e9d892c3b6bbbba11261d6ef317fc710f5a6cd1007bebc`.

6 top-level statements; 6 named declarations; 0 migration-time data/block/conversion items.

- tables `contact_business_link_dispositions`: name_present_definition_not_certified.
- tables `contact_link_acceptance_baselines`: name_present_definition_not_certified.
- tables `contact_link_acceptance_members`: name_present_definition_not_certified.
- idx `contact_business_link_dispositions_outcome_idx`: name_present_definition_not_certified.
- idx `contact_business_link_dispositions_retry_idx`: name_present_definition_not_certified.
- idx `contact_link_acceptance_members_contact_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 38}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0365_serper_credit_ledger_and_claim_pin

Journal index 368; timestamp 1800400050000; SHA-256 `53f6c0e9b6e80cd8cbce25ef998e0534f3f88894033191985986874d1cd13fb6`.

3 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_serper_credit_ledger`: name_present_definition_not_certified.
- idx `sfp_serper_credit_ledger_window_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0366_sfp_vertical_policy_acceptance

Journal index 369; timestamp 1800400060000; SHA-256 `5a42f57ecf9da3c63a305bbb917481601fb3bfcab8bb2f4106bbd4e5b64d3f8d`.

9 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0367_sfp_admission_tier_policy_accepted_constraint

Journal index 370; timestamp 1800400070000; SHA-256 `6c04776a09b7d32cdc11cfceac2acf351a9f0345e0a77a668208d0f6d3295168`.

3 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0368_zerobounce_ambiguous_recovery

Journal index 371; timestamp 1800400080000; SHA-256 `32383ab31e3a4bea5413c86a70d0ab2be914ec7956874d4bb9ace280afd4d47f`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `zerobounce_ambiguous_recoveries`: name_present_definition_not_certified.
- idx `zerobounce_ambiguous_recoveries_authorization_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 21}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0369_serper_contact_page_lookups

Journal index 372; timestamp 1800400160000; SHA-256 `7e255ee270a3edc04f2b76da2562b19b5cae30d6a364ea47c7004ef8005f3657`.

4 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- tables `serper_contact_page_lookups`: name_present_definition_not_certified.
- idx `serper_contact_page_lookups_operation_key_uidx`: name_present_definition_not_certified.
- idx `serper_contact_page_lookups_one_claim_uidx`: name_present_definition_not_certified.
- idx `serper_contact_page_lookups_business_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 34}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0370_inbound_acknowledgements

Journal index 373; timestamp 1800400170000; SHA-256 `ad0613c281f644862ab6399a74bbfa4afce8285a639a1b99fef2743cacba4770`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `inbound_acknowledgements`: name_present_definition_not_certified.
- idx `inbound_acknowledgements_effect_uidx`: name_present_definition_not_certified.
- idx `inbound_acknowledgements_state_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 30}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0371_inbound_request_submitted_email

Journal index 374; timestamp 1800400180000; SHA-256 `ec7bb0f2fa582be75aa25fe80b7a227832755a12dfaeb569257d656e212033e9`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0372_message_template_versions

Journal index 375; timestamp 1800400190000; SHA-256 `aab95f4e82808973bc6c094e85a46dcfb1c9ce9b5b7589911efdc5cd617c5523`.

4 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `message_template_versions`: name_present_definition_not_certified.
- idx `message_template_versions_draft_uidx`: name_present_definition_not_certified.
- idx `message_template_versions_published_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 19}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0373_partner_approval_deliveries

Journal index 376; timestamp 1800400200000; SHA-256 `2f268c454266f69fe9d646f01212360e08fb17ca2303d78f047c7cdf559667c6`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `partner_approval_deliveries`: name_present_definition_not_certified.
- idx `partner_approval_deliveries_partner_generation_uidx`: name_present_definition_not_certified.
- idx `partner_approval_deliveries_due_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 21}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0374_ghl_projection_generation_authority

Journal index 377; timestamp 1800400210000; SHA-256 `31bcdee45ed3438af2229a8fcc0c3b81722812009b22c6498ec54d6728682722`.

12 top-level statements; 8 named declarations; 3 migration-time data/block/conversion items.

- tables `ghl_provider_event_receipts`: name_present_definition_not_certified.
- tables `ghl_appointment_state`: name_present_definition_not_certified.
- idx `contact_provider_projections_open_contact_uidx`: name_present_definition_not_certified.
- idx `contact_provider_projections_eligible_idx`: name_present_definition_not_certified.
- idx `contact_provider_projections_processing_lease_idx`: name_present_definition_not_certified.
- idx `ghl_provider_event_receipts_key_uidx`: name_present_definition_not_certified.
- idx `ghl_provider_event_receipts_open_idx`: name_present_definition_not_certified.
- idx `ghl_appointment_state_contact_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 65}.
Aggregate checks: 0374_export_policy, 0374_projection_classification, 0374_open_projection_duplicates.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO system_settings (key, value, updated_at)
VALUES ('ghl_export_policy', '{"version":1,"currentIntakeSince":"2026-10-23T04:00:00Z","basis":"owner approved GHL writes in chat on 2026-10-23; earlier open rows are historical bulk held until an explicit export scope","legacyPhases":{"deals":false,"tasks":false,"companies":false}}'::jsonb, NOW())
ON CONFLICT (key) DO NOTHING;
```

Statement 3 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE contact_provider_projections p
SET export_disposition = CASE
      WHEN p.terminal_reason = 'pipeline_local_only' THEN 'local_only'
      WHEN c.record_class IN ('test', 'demo', 'synthetic') THEN 'test_local_only'
      WHEN p.state IN ('pending', 'retry', 'processing')
        AND p.created_at >= (COALESCE((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key = 'ghl_export_policy'), '2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC')
        THEN 'current_intake'
      WHEN p.state IN ('pending', 'retry', 'processing') THEN 'historical_hold'
      ELSE 'closed'
    END,
    export_reason = CASE
      WHEN p.terminal_reason = 'pipeline_local_only' THEN 'pipeline_local_only_fence'
      WHEN c.record_class IN ('test', 'demo', 'synthetic') THEN 'record_class_' || c.record_class
      WHEN p.state IN ('pending', 'retry', 'processing')
        AND p.created_at >= (COALESCE((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key = 'ghl_export_policy'), '2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC')
        THEN 'created_on_or_after_policy_cutoff'
      WHEN p.state IN ('pending', 'retry', 'processing') THEN 'created_before_policy_cutoff_historical_bulk'
      ELSE 'not_open_work'
    END,
    source_kind = COALESCE(p.source_kind, 'legacy')
FROM contacts c
WHERE c.id = p.contact_id AND p.export_disposition = 'unclassified';
```

Statement 4 — migration_time_dml. Historical replay is not authorized.
```sql
WITH ranked AS (
  SELECT id,
         row_number() OVER w AS rn,
         first_value(id) OVER w AS survivor
  FROM contact_provider_projections
  WHERE provider = 'ghl' AND state IN ('pending', 'retry', 'processing')
  WINDOW w AS (PARTITION BY contact_id, provider
               ORDER BY (authority_version IS NOT NULL) DESC, (state = 'processing' AND lease_expires_at > now()) DESC, created_at DESC, id DESC)
)
UPDATE contact_provider_projections p
SET state = CASE WHEN r.rn = 1 THEN p.state ELSE 'superseded' END,
    authority_version = CASE WHEN r.rn = 1 THEN 1 ELSE p.authority_version END,
    terminal_reason = CASE WHEN r.rn = 1 THEN p.terminal_reason ELSE 'superseded_duplicate' END,
    superseded_by = CASE WHEN r.rn = 1 THEN NULL ELSE r.survivor END,
    superseded_at = CASE WHEN r.rn = 1 THEN NULL ELSE now() END,
    claim_token = CASE WHEN r.rn = 1 THEN p.claim_token ELSE NULL END,
    lease_expires_at = CASE WHEN r.rn = 1 THEN p.lease_expires_at ELSE NULL END,
    completed_at = CASE WHEN r.rn = 1 THEN p.completed_at ELSE now() END,
    updated_at = now()
FROM ranked r
WHERE p.id = r.id AND (r.rn > 1 OR p.authority_version IS NULL);
```

## 0375_ghl_projection_operations_and_intake_evidence

Journal index 378; timestamp 1800400220000; SHA-256 `e528e8b6d5b7d22857239d22d205963ff182db0ef090be204550a74fd39d927d`.

6 top-level statements; 3 named declarations; 1 migration-time data/block/conversion items.

- tables `ghl_projection_operations`: name_present_definition_not_certified.
- idx `ghl_projection_operations_projection_idx`: name_present_definition_not_certified.
- idx `ghl_projection_operations_contact_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 19}.
Aggregate checks: 0375_legacy_current_intake_without_evidence.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 4 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE contact_provider_projections p
SET export_disposition = 'historical_hold',
    export_reason = 'no_current_intake_evidence',
    updated_at = now()
WHERE p.provider = 'ghl'
  AND p.state IN ('pending', 'retry')
  AND p.export_disposition = 'current_intake'
  AND p.source_kind = 'legacy'
  AND p.dispatch_count = 0
  AND NOT EXISTS (
    SELECT 1 FROM contact_source_events e
    WHERE e.contact_id = p.contact_id
      AND e.source_category IN ('website_form', 'partner_referral', 'merchant_application', 'manual_crm')
      AND e.created_at >= (COALESCE((SELECT value->>'currentIntakeSince' FROM system_settings WHERE key = 'ghl_export_policy'), '2026-10-23T04:00:00Z')::timestamptz AT TIME ZONE 'UTC'));
```

## 0376_ghl_webhook_effect_steps_and_appointment_booked_owner

Journal index 379; timestamp 1800400230000; SHA-256 `2362316d81ae26f7af7933260cad81ce884c172600ac9911a44c16b9c706a3e6`.

6 top-level statements; 1 named declarations; 1 migration-time data/block/conversion items.

- tables `ghl_webhook_effect_steps`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 17}.
Aggregate checks: 0376_booked_effect_receipt.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 6 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE ghl_appointment_state SET booked_effect_receipt_id = last_receipt_id
 WHERE status = 'booked' AND booked_effect_receipt_id IS NULL AND last_receipt_id IS NOT NULL;
```

## 0377_ghl_workflow_handoff_dispatches

Journal index 380; timestamp 1800400240000; SHA-256 `8228e84df26830672374739822fa75a6ef889054ad7e75d17d8f0bff64b4b538`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `ghl_workflow_handoff_dispatches`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0378_stage4c2_appointment_followup_authority

Journal index 381; timestamp 1800400250000; SHA-256 `67b11776e833d3828a5b53e3ca6588979c17405b20913e0bda45cf052ed2054a`.

11 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- tables `followup_effect_receipts`: name_present_definition_not_certified.
- idx `ghl_appointment_state_open_idx`: name_present_definition_not_certified.
- idx `workflow_runs_occurrence_uidx`: name_present_definition_not_certified.
- idx `workflow_runs_due_idx`: name_present_definition_not_certified.
- idx `followup_effect_receipts_owner_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 22}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0379_stage4c2_correction_pass

Journal index 382; timestamp 1800400260000; SHA-256 `6e346397dd886d4042869e6b125b246a0bd26285aa4133e2a1cdc4c266e5bb31`.

3 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0380_stage5_underwriting_condition_integrity

Journal index 383; timestamp 1800400270000; SHA-256 `4bd357cbecd42404cb02bfcd4a83b3c7df8e7d04361c075101e4657d2689b29f`.

13 top-level statements; 2 named declarations; 3 migration-time data/block/conversion items.

- tables `underwriting_condition_chases`: name_present_definition_not_certified.
- idx `uq_uw_conditions_automation_key`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 33}.
Aggregate checks: 0380_actor_columns, 0380_actor_values, 0380_standard_condition_identity, 0380_automation_key_duplicates.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — type_conversion_review. Historical replay is not authorized.
```sql
ALTER TABLE underwriting_conditions ALTER COLUMN created_by TYPE varchar USING NULL;
```

Statement 2 — type_conversion_review. Historical replay is not authorized.
```sql
ALTER TABLE underwriting_conditions ALTER COLUMN updated_by TYPE varchar USING NULL;
```

Statement 11 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE underwriting_conditions uc SET automation_key = 'std:' || uc.condition_type
FROM (
  SELECT id, row_number() OVER (PARTITION BY deal_id, condition_type ORDER BY id) AS rn
  FROM underwriting_conditions
  WHERE decision_id IS NULL AND automation_key IS NULL
    AND condition_type IN ('merchant_application','processing_agreement','photo_id','voided_check','bank_statements','prior_processing_statements')
) ranked
WHERE uc.id = ranked.id AND ranked.rn = 1;
```

## 0381_stage5_condition_chase_versioning

Journal index 384; timestamp 1800400280000; SHA-256 `be9278f5aa074b5b5d22804aa40ec0c904bddead5ffcfe3758e8e4e276cdd477`.

7 top-level statements; 1 named declarations; 1 migration-time data/block/conversion items.

- idx `idx_uw_condition_chases_owed_next`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: 0381_sent_chase_version_labels.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 6 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE underwriting_condition_chases
   SET sent_recipient_version = recipient_version, sent_obligation_version = obligation_version
 WHERE status = 'sent' AND sent_recipient_version IS NULL;
```

## 0382_website_email_lifecycle

Journal index 385; timestamp 1800400290000; SHA-256 `90d7ca871b92b23540d164c97e3b280f3a82ff3425f944aa625e71fac2a4d408`.

25 top-level statements; 21 named declarations; 2 migration-time data/block/conversion items.

- tables `website_lifecycle_config_revisions`: name_present_definition_not_certified.
- tables `website_warm_revisions`: name_present_definition_not_certified.
- tables `website_lifecycle_intents`: name_present_definition_not_certified.
- tables `website_lifecycle_admissions`: name_present_definition_not_certified.
- tables `website_email_send_receipts`: name_present_definition_not_certified.
- tables `gmail_mailbox_reader_state`: name_present_definition_not_certified.
- tables `website_inbound_evidence`: name_present_definition_not_certified.
- idx `website_lifecycle_config_revisions_revision_uidx`: name_present_definition_not_certified.
- idx `website_warm_revisions_program_hash_uidx`: name_present_definition_not_certified.
- idx `website_lifecycle_intents_occurrence_program_uidx`: name_present_definition_not_certified.
- idx `website_lifecycle_intents_state_idx`: name_present_definition_not_certified.
- idx `website_lifecycle_admissions_intent_uidx`: name_present_definition_not_certified.
- idx `website_lifecycle_admissions_enrollment_uidx`: name_present_definition_not_certified.
- idx `website_lifecycle_admissions_journey_uidx`: name_present_definition_not_certified.
- idx `website_lifecycle_admissions_state_idx`: name_present_definition_not_certified.
- idx `sequence_enrollments_website_admission_idx`: name_present_definition_not_certified.
- idx `website_email_send_receipts_key_uidx`: name_present_definition_not_certified.
- idx `website_email_send_receipts_rfc_uidx`: name_present_definition_not_certified.
- idx `website_email_send_receipts_thread_idx`: name_present_definition_not_certified.
- idx `website_inbound_evidence_message_uidx`: name_present_definition_not_certified.
- idx `website_inbound_evidence_state_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 164}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 14 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sequence_enrollments_website_admission_id_fk') THEN
    ALTER TABLE sequence_enrollments ADD CONSTRAINT sequence_enrollments_website_admission_id_fk
      FOREIGN KEY (website_admission_id) REFERENCES website_lifecycle_admissions(id);
  END IF;
END $$;
```

Statement 24 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
  PERFORM set_config('lock_timeout', '10s', true);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'communication_events_provider_gmail_chk' AND conrelid = 'communication_events'::regclass) THEN
    ALTER TABLE communication_events DROP CONSTRAINT IF EXISTS communication_events_provider_check;
    ALTER TABLE communication_events ADD CONSTRAINT communication_events_provider_gmail_chk
      CHECK (provider IS NULL OR provider IN ('ghl', 'smtp', 'gmail', 'twilio', 'internal', 'manual')) NOT VALID;
  END IF;
END $$;
```

## 0383_sunbiz_entities_contact_evidence_index

Journal index 386; timestamp 1800400300000; SHA-256 `ac9785e7847240d18a5b6287822700613a9cf37e197435b35a31e662fe82240a`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `sunbiz_entities_contact_evidence_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0384_partner_applications_introductions_policy

Journal index 387; timestamp 1800400310000; SHA-256 `6a7181ebe4d6a37a07d5e420d223de429cffae13327a4f61b1c7741425c71adf`.

12 top-level statements; 12 named declarations; 0 migration-time data/block/conversion items.

- tables `partner_applications`: name_present_definition_not_certified.
- tables `partner_introductions`: name_present_definition_not_certified.
- tables `partner_public_policy_versions`: name_present_definition_not_certified.
- idx `partner_applications_inbound_request_uidx`: name_present_definition_not_certified.
- idx `partner_applications_partner_uidx`: name_present_definition_not_certified.
- idx `partner_applications_open_mailbox_uidx`: name_present_definition_not_certified.
- idx `partner_applications_review_idx`: name_present_definition_not_certified.
- idx `partner_introductions_partner_key_uidx`: name_present_definition_not_certified.
- idx `partner_introductions_partner_idx`: name_present_definition_not_certified.
- idx `partner_introductions_review_idx`: name_present_definition_not_certified.
- idx `partner_public_policy_version_uidx`: name_present_definition_not_certified.
- idx `partner_public_policy_one_approved_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 103}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0385_partner_review_decisions_and_introduction_completion

Journal index 388; timestamp 1800400320000; SHA-256 `cf8258bc38d6712f63d5509cc81a6e3786677c9aa26fee748d5a82a08c306cf3`.

18 top-level statements; 3 named declarations; 3 migration-time data/block/conversion items.

- tables `partner_review_events`: name_present_definition_not_certified.
- idx `partner_review_events_subject_idx`: name_present_definition_not_certified.
- idx `partner_introductions_completion_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 31}.
Aggregate checks: 0385_introduction_checkpoint_candidates.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 15 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE partner_introductions pi SET
  contact_checkpoint_at = COALESCE(pi.contact_checkpoint_at, pi.updated_at),
  referral_checkpoint_at = COALESCE(pi.referral_checkpoint_at, pi.updated_at),
  count_checkpoint_at = COALESCE(pi.count_checkpoint_at, pi.updated_at),
  notification_checkpoint_at = COALESCE(pi.notification_checkpoint_at, (
    SELECT n.created_at FROM notifications n WHERE n.command_key = 'partner-introduction:' || pi.id::text || ':review' LIMIT 1
  ))
WHERE pi.contact_id IS NOT NULL AND pi.completion_state = 'pending' AND pi.contact_checkpoint_at IS NULL;
```

Statement 16 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE partner_introductions SET completion_state = 'complete'
WHERE completion_state = 'pending' AND contact_checkpoint_at IS NOT NULL AND referral_checkpoint_at IS NOT NULL
  AND count_checkpoint_at IS NOT NULL AND notification_checkpoint_at IS NOT NULL;
```

Statement 17 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partner_introductions_completion_chk') THEN
    ALTER TABLE partner_introductions ADD CONSTRAINT partner_introductions_completion_chk
      CHECK (completion_state IN ('pending', 'held', 'complete')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partner_introductions_decision_chk') THEN
    ALTER TABLE partner_introductions ADD CONSTRAINT partner_introductions_decision_chk
      CHECK (review_state NOT IN ('accepted', 'declined') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)) NOT VALID;
  END IF;
END $$;
```

## 0386_partner_introduction_checks_validated

Journal index 389; timestamp 1800400330000; SHA-256 `736ee93c62092d216f7f9366ac200b2d953537c8d051bc06fee16a021e6ef999`.

1 top-level statements; 0 named declarations; 1 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: 0386_introduction_constraints.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.partner_introductions'::regclass
             AND conname = 'partner_introductions_completion_chk' AND NOT convalidated) THEN
    ALTER TABLE partner_introductions VALIDATE CONSTRAINT partner_introductions_completion_chk;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.partner_introductions'::regclass
             AND conname = 'partner_introductions_decision_chk' AND NOT convalidated) THEN
    ALTER TABLE partner_introductions VALIDATE CONSTRAINT partner_introductions_decision_chk;
  END IF;
END $$;
```

## 0387_phase7_conversion_integrity

Journal index 390; timestamp 1800400330001; SHA-256 `096acf2daf105cc62a49b444a777cd885de8b8a5338cab7b5ed73a868fef0321`.

43 top-level statements; 29 named declarations; 8 migration-time data/block/conversion items.

- tables `cro07_subject_assignments`: name_present_definition_not_certified.
- tables `cro07_receipt_exposures`: name_present_definition_not_certified.
- tables `cro07_verified_outcomes`: name_present_definition_not_certified.
- tables `cro07_evaluation_snapshots`: name_present_definition_not_certified.
- tables `cro07_experiment_commands`: name_present_definition_not_certified.
- tables `conversion_journey_evidence`: name_present_definition_not_certified.
- tables `conversion_evidence_checkpoints`: name_present_definition_not_certified.
- tables `cro07_attempt_bindings`: name_present_definition_not_certified.
- tables `cro07_attempt_envelopes`: name_present_definition_not_certified.
- tables `cro07_mailbox_receipts`: name_present_definition_not_certified.
- tables `cro07_reply_qualifications`: name_present_definition_not_certified.
- tables `cro07_provider_receipts`: name_present_definition_not_certified.
- tables `cro07_feedback_coverage_observations`: name_present_definition_not_certified.
- tables `cro07_sendgrid_event_observations`: name_present_definition_not_certified.
- idx `cro07_exposures_assignment_idx`: name_present_definition_not_certified.
- idx `conversion_evidence_cohort_idx`: name_present_definition_not_certified.
- idx `conversion_evidence_journey_idx`: name_present_definition_not_certified.
- idx `cro07_one_collecting_step`: name_present_definition_not_certified.
- idx `cro07_feedback_coverage_window_idx`: name_present_definition_not_certified.
- idx `cro07_sendgrid_smtp_link_idx`: name_present_definition_not_certified.
- idx `cro07_sendgrid_message_link_idx`: name_present_definition_not_certified.
- func `phase7_append_only`: name_present_definition_not_certified.
- func `phase7_experiment_design_immutable`: name_present_definition_not_certified.
- func `phase7_emit_conversion`: name_present_definition_not_certified.
- func `phase7_milestone_trigger`: name_present_definition_not_certified.
- trig `phase7_append_only`: name_present_definition_not_certified.
- trig `phase7_frozen_design`: name_present_definition_not_certified.
- trig `phase7_attempt_immutable`: name_present_definition_not_certified.
- trig `phase7_source_evidence`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 211}.
Aggregate checks: 0387_checkpoint_seeds, 0387_checkpoint_content.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 18 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['cro07_subject_assignments','cro07_receipt_exposures','cro07_verified_outcomes','cro07_evaluation_snapshots','conversion_journey_evidence'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=t::regclass AND tgname='phase7_append_only') THEN
 EXECUTE format('CREATE TRIGGER phase7_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION phase7_append_only()',t);
 END IF; END LOOP;
END $$;
```

Statement 23 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='cro07_attempt_bindings'::regclass AND tgname='phase7_attempt_immutable') THEN CREATE TRIGGER phase7_attempt_immutable BEFORE UPDATE OR DELETE ON cro07_attempt_bindings FOR EACH ROW EXECUTE FUNCTION phase7_append_only(); END IF; END $$;
```

Statement 25 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='cro07_attempt_envelopes'::regclass AND tgname='phase7_append_only') THEN CREATE TRIGGER phase7_append_only BEFORE UPDATE OR DELETE ON cro07_attempt_envelopes FOR EACH ROW EXECUTE FUNCTION phase7_append_only(); END IF; END $$;
```

Statement 28 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['cro07_mailbox_receipts','cro07_reply_qualifications'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=t::regclass AND tgname='phase7_append_only')THEN EXECUTE format('CREATE TRIGGER phase7_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION phase7_append_only()',t);END IF;END LOOP;END $$;
```

Statement 31 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='cro07_provider_receipts'::regclass AND tgname='phase7_append_only')THEN CREATE TRIGGER phase7_append_only BEFORE UPDATE OR DELETE ON cro07_provider_receipts FOR EACH ROW EXECUTE FUNCTION phase7_append_only();END IF;END $$;
```

Statement 39 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['cro07_feedback_coverage_observations','cro07_sendgrid_event_observations'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=t::regclass AND tgname='phase7_append_only') THEN
 EXECUTE format('CREATE TRIGGER phase7_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION phase7_append_only()',t);
 END IF; END LOOP; END $$;
```

Statement 42 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['inbound_requests','statement_requests','statement_upload_commands','merchant_applications','deals'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=t::regclass AND tgname='phase7_source_evidence') THEN
 EXECUTE format('CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()',t);
 END IF;END LOOP;
END $$;
```

Statement 43 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO conversion_evidence_checkpoints(source_type,status,reason) VALUES
 ('inbound_request','partial','New canonical accepted sales requests only; historical reconciliation not run'),
 ('statement_request','partial','New durable requests only; historical reconciliation not run'),
 ('statement_upload','partial','New retained document bindings only; historical reconciliation not run'),
 ('proposal_send','partial','Definitive proposal email send timestamps; other channel evidence unavailable'),
 ('merchant_application','partial','Canonical started/submitted transitions; historical reconciliation not run'),
 ('deal_transition','partial','New Closed Won transitions; no inferred historical stage events'),
 ('phase7_feedback','unavailable','Signed provider subscription, authenticated reply reader continuity and human qualification coverage require certification'),
 ('qualified_reply','unavailable','Only verified message-linked human qualification can supply engagement; browser events excluded')
 ON CONFLICT DO NOTHING;
```

## 0388_scheduled_outscraper_discovery

Journal index 391; timestamp 1800400330002; SHA-256 `9f29e9dddc8efc2bac31e939f3aba9dc25f3210af4b7ea0dd91d458143fd04f1`.

13 top-level statements; 13 named declarations; 0 migration-time data/block/conversion items.

- tables `discovery_schedules`: name_present_definition_not_certified.
- tables `discovery_definitions`: name_present_definition_not_certified.
- tables `discovery_runs`: name_present_definition_not_certified.
- tables `discovery_artifacts`: name_present_definition_not_certified.
- tables `discovery_lane`: name_present_definition_not_certified.
- tables `discovery_coverage`: name_present_definition_not_certified.
- idx `discovery_runs_active_definition_uidx`: name_present_definition_not_certified.
- idx `discovery_runs_recovery_idx`: name_present_definition_not_certified.
- idx `discovery_definitions_due_idx`: name_present_definition_not_certified.
- idx `discovery_definitions_scope_uidx`: name_present_definition_not_certified.
- idx `discovery_runs_definition_history_idx`: name_present_definition_not_certified.
- idx `discovery_coverage_exact_area_idx`: name_present_definition_not_certified.
- idx `provider_operations_scheduled_discovery_subject_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 128}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0389_discovery_id_checks_publish_safe

Journal index 392; timestamp 1800400330003; SHA-256 `dc7406a088b7f8bb486c06bb9349bc74262e8d91dfa911b25e362ee2a80216ce`.

1 top-level statements; 0 named declarations; 1 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['discovery_schedules', 'discovery_lane'] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL
       AND EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = ('public.' || tbl)::regclass
                     AND conname = tbl || '_id_check'
                     AND pg_get_constraintdef(oid) = 'CHECK (id)') THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, tbl || '_id_check');
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (id = true)', tbl, tbl || '_id_check');
    END IF;
  END LOOP;
END $$;
```

## 0390_discovery_monthly_budget

Journal index 393; timestamp 1800400330004; SHA-256 `c21c7f77d01bfbf36018e6ee1663fc34a532feaa99a2b452afd191754c503d47`.

6 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `discovery_runs_budget_month_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0391_contact_scoring_active_index

Journal index 394; timestamp 1800400330005; SHA-256 `54c23ae87ff107e0f959324c593df843f8b5bce0b794536273dde46bdd7bf735`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `contact_lead_scoring_jobs_active_unique_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0392_crm_outscraper_monthly_budget

Journal index 395; timestamp 1800400330006; SHA-256 `750bba39d853b2a5f64d89cc4fe21f419be16e8823e05bd5e00ebb024e0b90eb`.

8 top-level statements; 8 named declarations; 0 migration-time data/block/conversion items.

- tables `outscraper_budget_policy`: name_present_definition_not_certified.
- tables `outscraper_budget_windows`: name_present_definition_not_certified.
- tables `outscraper_budget_requests`: name_present_definition_not_certified.
- idx `outscraper_budget_requests_period_idx`: name_present_definition_not_certified.
- idx `outscraper_budget_requests_provider_idx`: name_present_definition_not_certified.
- idx `outscraper_budget_requests_cro03c_idx`: name_present_definition_not_certified.
- idx `provider_operations_outscraper_budget_idx`: name_present_definition_not_certified.
- idx `cro03c_operations_outscraper_budget_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 62}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0393_team_intake_email_alerts

Journal index 396; timestamp 1800400330007; SHA-256 `45010ab3afac69d35fa89cccc8bd170418520c4c45ea4005d17384def34bf1e2`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `team_intake_alerts`: name_present_definition_not_certified.
- idx `team_intake_alert_due_idx`: name_present_definition_not_certified.
- idx `team_intake_alert_stale_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 30}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0394_phase8_period_ownership

Journal index 397; timestamp 1800400330008; SHA-256 `b8f8799c991809432d527173dfb9f36264ae23a9ca0c4c7968341166b8fd190d`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `scheduled_period_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"different_requires_review": 1, "exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0395_google_offline_conversions

Journal index 398; timestamp 1800400330009; SHA-256 `7753f90b8071992950af89a9608a4f242ed31e4a25f1b85a12a85951ca95ba08`.

5 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- tables `ads_measurement_revocations`: name_present_definition_not_certified.
- tables `ads_attribution_snapshots`: name_present_definition_not_certified.
- tables `ads_offline_conversions`: name_present_definition_not_certified.
- idx `ads_attribution_revoke_idx`: name_present_definition_not_certified.
- idx `ads_offline_due_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 58}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0396_intake_operations

Journal index 399; timestamp 1800400330010; SHA-256 `0a7ccd454c8592ecb1bb932c7df6a5689becda92d339b79531b2db409315039a`.

5 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `intake_operations`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0397_payarc_traditional

Journal index 400; timestamp 1800400330011; SHA-256 `1e4ebd10f30e8b3355e34946984e058f0de814248e23fed64e6746bf9725fb0f`.

5 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- tables `payarc_preparations`: name_present_definition_not_certified.
- tables `payarc_cases`: name_present_definition_not_certified.
- tables `payarc_correction_commands`: name_present_definition_not_certified.
- idx `payarc_cases_due_idx`: name_present_definition_not_certified.
- idx `payarc_correction_active_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 52}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0398_restore_outbound_admin_attestations

Journal index 401; timestamp 1800400330012; SHA-256 `c2653aecd0649fc163a0126ceabb83f83e47025faf147817df7bc64816ee0b12`.

4 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `public`: absent_or_later_superseded.
- idx `outbound_attestations_gate_key_idx`: name_present_definition_not_certified.
- idx `outbound_attestations_gate_version_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0399_ghl_booking_consent_and_staff_alerts

Journal index 402; timestamp 1800400330013; SHA-256 `d6c7534ed80139b136a3d21e409e4e0bbe3c5fdde4318ce5a77feb5bf4281857`.

6 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `ghl_booking_sms_consent_checks`: name_present_definition_not_certified.
- idx `ghl_booking_sms_consent_due_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 21}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0400_email_engagement_signals

Journal index 403; timestamp 1800400330014; SHA-256 `6d41ebf0356429f7f2d15bbe42ffe1b4b01bf44259cb6971b0a32882ddc559d7`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `email_engagement_signals`: name_present_definition_not_certified.
- idx `cro07_provider_engagement_exposure_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 9}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0401_staff_test_records_and_voice_calls

Journal index 404; timestamp 1800400330015; SHA-256 `bc1afa4c0db1c95389f0bd9c166512a30cf2d2d72347c3d018807bc90cbd7d8d`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `staff_test_records`: name_present_definition_not_certified.
- tables `voice_call_events`: name_present_definition_not_certified.
- idx `voice_call_events_occurred_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 31}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0402_ghl_call_followups

Journal index 405; timestamp 1800400330016; SHA-256 `433c3d9323092231a0ec16b06f0f3672073bd16dad7cd9a2cbcca5246b2d62af`.

4 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0403_staff_test_contacts

Journal index 406; timestamp 1800400330017; SHA-256 `204e8fefabe9ecd17d5ae008a87d324cb9ba7f7e005e9719c034edb7e66d63a8`.

2 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0404_employee_training_progress

Journal index 407; timestamp 1800400330018; SHA-256 `476de6dff3fcc34b599e6e1670e7786a8fd7b0e7c88f6b58bad792b3049fe068`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `employee_training_progress`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 13}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0405_reconcile_voice_and_staff_test_schema

Journal index 408; timestamp 1800400330019; SHA-256 `619c0df9525940e777d33d09c36a8b37f38fb2d3559dbf233b8c420d2ca18e07`.

4 top-level statements; 3 named declarations; 1 migration-time data/block/conversion items.

- tables `staff_test_records`: name_present_definition_not_certified.
- tables `voice_call_events`: name_present_definition_not_certified.
- idx `voice_call_events_occurred_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 31}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 4 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'voice_call_events'::regclass AND attname = 'provider_status' AND NOT attisdropped
  ) THEN
    ALTER TABLE voice_call_events ADD COLUMN provider_status text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'voice_call_events'::regclass AND attname = 'duration_seconds' AND NOT attisdropped
  ) THEN
    ALTER TABLE voice_call_events ADD COLUMN duration_seconds integer;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'voice_call_events'::regclass AND conname = 'voice_call_events_provider_check'
      AND convalidated AND strpos(pg_get_constraintdef(oid), quote_literal('ghl')) > 0
  ) THEN
    ALTER TABLE voice_call_events DROP CONSTRAINT IF EXISTS voice_call_events_provider_check;
    ALTER TABLE voice_call_events ADD CONSTRAINT voice_call_events_provider_check CHECK (provider IN ('google_voice','ghl'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'staff_test_records'::regclass AND conname = 'staff_test_records_kind_check'
      AND convalidated AND strpos(pg_get_constraintdef(oid), quote_literal('contacts')) > 0
  ) THEN
    ALTER TABLE staff_test_records DROP CONSTRAINT IF EXISTS staff_test_records_kind_check;
    ALTER TABLE staff_test_records ADD CONSTRAINT staff_test_records_kind_check
      CHECK (source_kind IN ('forms','merchants','applications','introductions','referrals','merchant_referrals','contacts'));
  END IF;
END $$;
```

## 0406_sent_email_content

Journal index 409; timestamp 1800400330020; SHA-256 `b43b80d87257fbc2b8e621f4a008b2f756e1de69b6d6c79f06b2b0c40cae8593`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `sfp_seed_sent_emails`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 13}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0407_mailforge_smtp_receipts

Journal index 410; timestamp 1800400330021; SHA-256 `326e2ec51c87137a3064566b76e139e1e151656f17cb95ceb59444ec9aa46229`.

2 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0408_intake_evidence

Journal index 411; timestamp 1800400330022; SHA-256 `d1e7dc5023193a49422f274cf1604a0b6d5030472a490d042b97a4aa24a34ded`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `intake_evidence`: name_present_definition_not_certified.
- idx `intake_evidence_received_idx`: name_present_definition_not_certified.
- idx `intake_evidence_dns_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 16}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0409_communication_retention

Journal index 412; timestamp 1800400330023; SHA-256 `2013b17748a57512d7ae91ab429226ca8855b74734eb70e3f7a63cc0ebb7c2ed`.

4 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `comm_receipt_key_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0410_local_deal_changes

Journal index 413; timestamp 1800400330024; SHA-256 `f689a4c2fdf85db343500d8f5e335c8006098844bfcb60bd12b15ce8331ceaf8`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_deal_changes`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 8}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0411_record_collaboration

Journal index 414; timestamp 1800400330025; SHA-256 `e9849a5988db3706953b24a1b9b7f72d4b0a2f7c063c13af756ceba671c367f6`.

23 top-level statements; 17 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_collaborations`: name_present_definition_not_certified.
- tables `crm_delegations`: name_present_definition_not_certified.
- tables `crm_collaboration_commands`: name_present_definition_not_certified.
- idx `crm_current_deal_member`: name_present_definition_not_certified.
- idx `crm_current_company_member`: name_present_definition_not_certified.
- idx `crm_member_grants`: name_present_definition_not_certified.
- idx `crm_delegated_work`: name_present_definition_not_certified.
- func `crm_end_collaboration`: name_present_definition_not_certified.
- func `crm_end_contact_sharing`: name_present_definition_not_certified.
- func `crm_fence_revocation`: name_present_definition_not_certified.
- func `crm_end_marked_test_sharing`: name_present_definition_not_certified.
- trig `crm_end_deal_sharing`: name_present_definition_not_certified.
- trig `crm_end_company_sharing`: name_present_definition_not_certified.
- trig `crm_end_account_sharing`: name_present_definition_not_certified.
- trig `crm_end_contact_sharing`: name_present_definition_not_certified.
- trig `crm_collaboration_version`: name_present_definition_not_certified.
- trig `crm_end_marked_test_sharing`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 66}.
Aggregate checks: 0411_collaboration_current_state, 0411_delegation_invariants.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0412_company_edit_versions

Journal index 415; timestamp 1800400330026; SHA-256 `23e89064078b613fe89a423cf585163ab74dc51d3182355de0a942ffcdb19cd1`.

4 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- func `crm_bump_company_version`: name_present_definition_not_certified.
- trig `crm_company_edit_version`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0413_reviewed_business_company_links

Journal index 416; timestamp 1800400330027; SHA-256 `009774a37d6fa7bebd739eabf6bf4cd08cd7dce8e2405c2b688b8ee3d6f7d5d2`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_business_company_links`: name_present_definition_not_certified.
- idx `crm_one_workspace_per_business`: name_present_definition_not_certified.
- idx `crm_company_business_active`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 25}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0414_company_relationship_review

Journal index 417; timestamp 1800400330028; SHA-256 `d95a7c8a2c5fee95d11d605a397fe04937472fc6fb174063a0267bf3accf740c`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_company_relationship_reviews`: name_present_definition_not_certified.
- tables `crm_company_relationships`: name_present_definition_not_certified.
- idx `crm_company_relationship_active`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 41}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0415_work_ownership_review_requests

Journal index 418; timestamp 1800400330029; SHA-256 `f02a9403e2ea6a50055d8fce1d2bd618c95a5e4ef20221961905fd96b38d43e5`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_work_ownership_reviews`: name_present_definition_not_certified.
- idx `crm_open_work_ownership_review`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 26}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0416_intake_accountability

Journal index 419; timestamp 1800400330030; SHA-256 `4bc1c7fc870f066c9289cc381c771dd5b128fcfd7548e848809a3e41b1167d46`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_intake_accountability`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 24}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0417_saved_view_workspace

Journal index 420; timestamp 1800400330031; SHA-256 `8a8717bfa9efcde5d2c3bcc05ba1380030b60fd94d7172af0a669fdbdea04903`.

5 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_saved_view_grants`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 14}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0418_opportunity_identity_review

Journal index 421; timestamp 1800400330032; SHA-256 `425bf561d9ee8b4e6398128fd687ec1350f3b225ae89db818b67c05db902f82f`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_merchant_handoff_reviews`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 21}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0419_records_command_receipts

Journal index 422; timestamp 1800400330033; SHA-256 `91ab2b970c2809eaa2d7241d0c9092a9959f080c1754fb4a54ea310bbcfab783`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_records_commands`: name_present_definition_not_certified.
- idx `crm_records_commands_kind`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0420_communications_recovery

Journal index 423; timestamp 1800400330034; SHA-256 `f6a1d9f629758120d912f2b8dfe060904f8a38c226fa02b959b176b2e42900f4`.

9 top-level statements; 9 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_communication_accounts`: name_present_definition_not_certified.
- tables `crm_communication_receipts`: name_present_definition_not_certified.
- tables `crm_communication_outbox`: name_present_definition_not_certified.
- tables `crm_communication_reviews`: name_present_definition_not_certified.
- tables `crm_communication_commands`: name_present_definition_not_certified.
- tables `crm_communication_audit`: name_present_definition_not_certified.
- tables `crm_communication_identity_links`: name_present_definition_not_certified.
- idx `crm_comm_outbox_ready`: name_present_definition_not_certified.
- idx `crm_comm_review_open`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 94}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0421_campaign_future_revisions

Journal index 424; timestamp 1800400330035; SHA-256 `36866d4de39d739ef79ae5534321a2fa1641bd3b8068c37b80e13091b546144e`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_campaign_future_revisions`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 17}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0422_communication_upkeep

Journal index 425; timestamp 1800400330036; SHA-256 `1e0fd2598f354f365ba45d2643975d1be35e4b1e8195dd94f12f13ea9db6f0e6`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_communication_upkeep_policy`: name_present_definition_not_certified.
- tables `crm_communication_upkeep_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 23}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0430_operations_service

Journal index 426; timestamp 1800400330037; SHA-256 `7cb013cd93f6e43a9476463676937d1eac271d676fec46511b5d647a31354f05`.

4 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_portal_replies`: name_present_definition_not_certified.
- tables `crm_service_actions`: name_present_definition_not_certified.
- tables `crm_merchant_milestones`: name_present_definition_not_certified.
- idx `crm_portal_reply_thread`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 38}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0431_department_movement

Journal index 427; timestamp 1800400330038; SHA-256 `fffab315e01c2fcb4d229cc50116a55cfed9788a65b5b575b8a1d86a85d1e1dc`.

14 top-level statements; 11 named declarations; 3 migration-time data/block/conversion items.

- tables `crm_movement_coverage`: name_present_definition_not_certified.
- tables `crm_deal_movements`: name_present_definition_not_certified.
- tables `crm_report_requests`: name_present_definition_not_certified.
- tables `crm_movement_baseline_progress`: name_present_definition_not_certified.
- idx `crm_deal_movement_rebuild`: name_present_definition_not_certified.
- func `crm_capture_deal_movement`: name_present_definition_not_certified.
- func `crm_keep_operations_evidence`: name_present_definition_not_certified.
- func `crm_protect_movement_baseline_deletion`: name_present_definition_not_certified.
- trig `crm_capture_deal_movement`: name_present_definition_not_certified.
- trig `crm_keep_movement`: name_present_definition_not_certified.
- trig `crm_protect_movement_baseline_deletion`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 42}.
Aggregate checks: 0431_movement_checkpoint, 0431_movement_coverage, 0431_uncovered_baseline_deals, 0431_duplicate_baselines.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO crm_movement_coverage VALUES(true,clock_timestamp());
```

Statement 11 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO crm_movement_baseline_progress(singleton,high_water) SELECT true,coalesce(max(id),0) FROM deals;
```

Statement 14 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE crm_movement_coverage SET started_at=clock_timestamp();
```

## 0432_finance_review

Journal index 428; timestamp 1800400330039; SHA-256 `11760e8877df7469b002990b84d2537341296237072b70be32ecf86645afdb47`.

7 top-level statements; 7 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_finance_batches`: name_present_definition_not_certified.
- tables `crm_finance_lines`: name_present_definition_not_certified.
- tables `crm_finance_reviews`: name_present_definition_not_certified.
- tables `crm_attribution_touches`: name_present_definition_not_certified.
- trig `crm_keep_finance_line`: name_present_definition_not_certified.
- trig `crm_keep_finance_review`: name_present_definition_not_certified.
- trig `crm_keep_attribution`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 56}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0433_operations_admin

Journal index 429; timestamp 1800400330040; SHA-256 `359f585a505dfe196cf5dbd896b64cd673515f105d12e0ef55549746200ec7b9`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_staff_directory`: name_present_definition_not_certified.
- tables `crm_operations_receipts`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 17}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0434_operations_recovery

Journal index 430; timestamp 1800400330041; SHA-256 `8ba630086b6308e39ddfd52ea0e0c4523d8a8c1ca1f4c4633e62274b5300cf4c`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_recovery_state`: name_present_definition_not_certified.
- tables `crm_frozen_selections`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 24}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0435_partner_workspace

Journal index 431; timestamp 1800400330042; SHA-256 `c619e8f779a0b7d0c2b41d9be4b40d53e695c695e4d8ab64e9c24a32014a945a`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_partner_workspace_links`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 15}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0423_native_communication_recovery

Journal index 432; timestamp 1800400330043; SHA-256 `76a78e74db89012e6edf7737a51981dace53367d24d8ac83d14e1388bc253e17`.

6 top-level statements; 6 named declarations; 1 migration-time data/block/conversion items.

- idx `crm_comm_receipt_native_message`: name_present_definition_not_certified.
- func `crm_project_local_receipt`: name_present_definition_not_certified.
- func `crm_capture_native_communication`: name_present_definition_not_certified.
- trig `crm_capture_communication_event`: name_present_definition_not_certified.
- trig `crm_capture_gmail_evidence`: name_present_definition_not_certified.
- trig `crm_capture_ghl_receipt`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 6 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
 IF to_regclass('website_inbound_evidence') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_gmail_evidence ON website_inbound_evidence;
  CREATE TRIGGER crm_capture_gmail_evidence AFTER INSERT ON website_inbound_evidence FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication();
 END IF;
 IF to_regclass('ghl_provider_event_receipts') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_ghl_receipt ON ghl_provider_event_receipts;
  CREATE TRIGGER crm_capture_ghl_receipt AFTER INSERT ON ghl_provider_event_receipts FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication();
 END IF;
END $$;
```

## 0440_scoped_report_periods

Journal index 433; timestamp 1800400330044; SHA-256 `8d06d280ba7d8e8b0d5398cbe26a40f41ff3a10167754721eba21d3470d391a3`.

3 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_report_periods`: name_present_definition_not_certified.
- idx `crm_report_owner`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 10}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0436_recovery_restore_state

Journal index 434; timestamp 1800400330045; SHA-256 `8f7faa2578f28e78be8c123adfe28038392358fc1c7bf4551638d3f9e3bbe074`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- func `crm_clear_restored_recovery_state`: name_present_definition_not_certified.
- trig `crm_clear_restored_contact_state`: name_present_definition_not_certified.
- trig `crm_clear_restored_deal_state`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: 0436_restored_recovery_markers.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0437_service_reply_documents

Journal index 435; timestamp 1800400330046; SHA-256 `d9307ea2b37ce4f0e4b8c2b4b689e7660bb941fe9b00009e35ffb0c7d64f1489`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_service_reply_documents`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 6}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0438_partner_summary_visibility

Journal index 436; timestamp 1800400330047; SHA-256 `8a4ac1659310021946f1fde6084105c53701e258dbf1f2fbdfdeb7ca6e5da263`.

2 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0424_future_revision_review

Journal index 437; timestamp 1800400330048; SHA-256 `b2dac404dc6ec2000ec1472fca0cea1cdc36623bab46b5c09db10dce9bb5d24b`.

3 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_campaign_revision_reviews`: name_present_definition_not_certified.
- tables `crm_campaign_revision_commands`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 23}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0425_native_projection_completion

Journal index 438; timestamp 1800400330049; SHA-256 `0d3e655f95a78e5cc1e4ebcd465deecd6b24e57f17507e9147b1223eb1bcc610`.

4 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- idx `crm_comm_canonical_event`: name_present_definition_not_certified.
- func `crm_capture_native_communication`: name_present_definition_not_certified.
- trig `crm_capture_communication_event`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0426_first_party_recovery

Journal index 439; timestamp 1800400330050; SHA-256 `41494e267b3d49b6c9f43ef1605f10006c87a22f5669313f821d422a919c102d`.

4 top-level statements; 5 named declarations; 1 migration-time data/block/conversion items.

- tables `crm_communication_native_links`: name_present_definition_not_certified.
- func `crm_capture_first_party_receipt`: name_present_definition_not_certified.
- func `crm_project_local_receipt`: name_present_definition_not_certified.
- trig `crm_capture_site_chat`: name_present_definition_not_certified.
- trig `crm_capture_public_form`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 14}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 3 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$ BEGIN
 IF to_regclass('live_chat_messages') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_site_chat ON live_chat_messages;
  CREATE TRIGGER crm_capture_site_chat AFTER INSERT ON live_chat_messages FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt();
 END IF;
 IF to_regclass('inbound_requests') IS NOT NULL THEN
  DROP TRIGGER IF EXISTS crm_capture_public_form ON inbound_requests;
  CREATE TRIGGER crm_capture_public_form AFTER INSERT ON inbound_requests FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt();
 END IF;
 IF to_regprocedure('crm_project_canonical_receipt(uuid)') IS NULL THEN
  ALTER FUNCTION crm_project_local_receipt(uuid) RENAME TO crm_project_canonical_receipt;
 END IF;
END $$;
```

## 0439_report_summary_runs

Journal index 440; timestamp 1800400330051; SHA-256 `b4c73c6cf266113dda6d957030c5b8aa89a84daede42019ced01cce2f8d94586`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_report_runs`: name_present_definition_not_certified.
- trig `crm_keep_report_run`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 13}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0427_reviewed_exact_audience

Journal index 441; timestamp 1800400330052; SHA-256 `5affb53f9b730412ca8e43b0d26443c3e1356c35c11c09a2326c9c4f429e876d`.

4 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- func `crm_preserve_reviewed_audience`: name_present_definition_not_certified.
- trig `crm_preserve_reviewed_audience`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 5}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0428_gmail_metadata_recovery

Journal index 442; timestamp 1800400330053; SHA-256 `7d6eb9e33e4731e95839d1381e4965ba3122c360022c724a83912ee12e07e95a`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_gmail_metadata_recovery`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0441_attribution_occurrences

Journal index 443; timestamp 1800400330054; SHA-256 `8f8e440d57b11b669cb51bec7d780950cc4d05b6118cbd97026aee822eb8f086`.

13 top-level statements; 12 named declarations; 1 migration-time data/block/conversion items.

- tables `crm_attribution_coverage`: name_present_definition_not_certified.
- tables `crm_attribution_occurrences`: name_present_definition_not_certified.
- idx `crm_attribution_occurrence_scope`: name_present_definition_not_certified.
- func `crm_append_attribution_occurrence`: name_present_definition_not_certified.
- func `crm_capture_attribution_occurrence`: name_present_definition_not_certified.
- trig `crm_keep_attribution_coverage`: name_present_definition_not_certified.
- trig `crm_keep_attribution_occurrence`: name_present_definition_not_certified.
- trig `crm_capture_inquiry`: name_present_definition_not_certified.
- trig `crm_capture_deal_occurrence`: name_present_definition_not_certified.
- trig `crm_capture_application`: name_present_definition_not_certified.
- trig `crm_capture_live_merchant`: name_present_definition_not_certified.
- trig `crm_capture_residual_review`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 35}.
Aggregate checks: 0441_attribution_coverage, 0441_attribution_evidence_invariants.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO crm_attribution_coverage DEFAULT VALUES;
```

## 0429_exact_future_adoption

Journal index 444; timestamp 1800400330055; SHA-256 `452e1e1bfb87e3f5bbb8dea20217693c68a691148ff61e579923afcb23fdc13c`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_campaign_future_adoptions`: name_present_definition_not_certified.
- func `crm_future_package_admitted`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 17}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0442_master_record_retention

Journal index 445; timestamp 1800400330056; SHA-256 `b864639845a81c4b49fc99c81eca81f949cf40ea1621faf9bfb3546d0b82f223`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_master_record_retention`: name_present_definition_not_certified.
- idx `crm_master_retention_archive`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 18}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0443_master_record_trash

Journal index 446; timestamp 1800400330057; SHA-256 `77ae9e37c365bccb96e4100a3779e228f01105e2b610ef25cea273966c519692`.

6 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `crm_master_retention_trash`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0444_work_local_trash

Journal index 447; timestamp 1800400330058; SHA-256 `f3e42b90a15420b09f4469c8068b66839f6f8cf960391ab753277a22c2fd52a0`.

23 top-level statements; 15 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_work_trash`: name_present_definition_not_certified.
- tables `crm_work_trash_receipts`: name_present_definition_not_certified.
- idx `crm_work_trash_active`: name_present_definition_not_certified.
- func `crm_guard_trashed_work`: name_present_definition_not_certified.
- func `crm_work_is_active`: name_present_definition_not_certified.
- func `crm_guard_trashed_case_child`: name_present_definition_not_certified.
- func `crm_guard_trashed_rfi_review`: name_present_definition_not_certified.
- trig `crm_task_trash_guard`: name_present_definition_not_certified.
- trig `crm_ticket_trash_guard`: name_present_definition_not_certified.
- trig `crm_rfi_trash_guard`: name_present_definition_not_certified.
- trig `crm_ticket_comment_trash_guard`: name_present_definition_not_certified.
- trig `crm_ticket_action_trash_guard`: name_present_definition_not_certified.
- trig `crm_ticket_reply_trash_guard`: name_present_definition_not_certified.
- trig `crm_rfi_review_trash_guard`: name_present_definition_not_certified.
- trig `crm_task_case_trash_guard`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 31}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0445_local_draft_trash

Journal index 448; timestamp 1800400330059; SHA-256 `ec05cd95a2fd2e524903a7917ee898aaa2403150aecf9ab495935c5ba1de3c08`.

20 top-level statements; 20 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_draft_trash`: name_present_definition_not_certified.
- tables `crm_campaign_step_trash`: name_present_definition_not_certified.
- idx `crm_draft_trash_state_idx`: name_present_definition_not_certified.
- idx `crm_campaign_step_trash_parent_idx`: name_present_definition_not_certified.
- func `crm_guard_draft_trash_parent`: name_present_definition_not_certified.
- func `crm_guard_draft_trash_child`: name_present_definition_not_certified.
- func `crm_guard_campaign_step_removal`: name_present_definition_not_certified.
- trig `crm_campaign_trash_parent`: name_present_definition_not_certified.
- trig `crm_sequence_trash_parent`: name_present_definition_not_certified.
- trig `crm_campaign_trash_steps`: name_present_definition_not_certified.
- trig `crm_campaign_trash_messages`: name_present_definition_not_certified.
- trig `crm_campaign_trash_queues`: name_present_definition_not_certified.
- trig `crm_campaign_trash_previews`: name_present_definition_not_certified.
- trig `crm_campaign_trash_approvals`: name_present_definition_not_certified.
- trig `crm_sequence_trash_steps`: name_present_definition_not_certified.
- trig `crm_sequence_trash_members`: name_present_definition_not_certified.
- trig `crm_sequence_trash_claims`: name_present_definition_not_certified.
- trig `crm_campaign_trash_queue_items`: name_present_definition_not_certified.
- trig `crm_retain_removed_campaign_step`: name_present_definition_not_certified.
- trig `crm_sequence_trash_intakes`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 45}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0446_intake_trash

Journal index 449; timestamp 1800400330060; SHA-256 `ae2c84759f2d10b242dcb07a99adfe9900574178e0b0926bb16ba48530b49b9a`.

2 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `crm_intake_trash_recent`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0447_contact_edit_version

Journal index 450; timestamp 1800400330061; SHA-256 `b8bed3685d0d5483dd5caa53e6697ddfaede8b919364facad2c0639efd1c6462`.

4 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- func `crm_contact_edit_version`: name_present_definition_not_certified.
- trig `crm_contact_edit_version`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0448_partner_org_archive

Journal index 451; timestamp 1800400330062; SHA-256 `63b408f5f178c42ad8a63e365b47f7c9d96f7b607fc2f2bffc56cfdb4ed0dbf1`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0449_company_steward

Journal index 452; timestamp 1800400330063; SHA-256 `5cdd6c9a06339b5b7cbe0c1a81cb0550eb20e51a46a7cf4288b6deb7b198c345`.

6 top-level statements; 3 named declarations; 1 migration-time data/block/conversion items.

- idx `companies_steward_idx`: name_present_definition_not_certified.
- func `crm_company_creator_and_steward`: name_present_definition_not_certified.
- trig `crm_company_creator_and_steward`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 4}.
Aggregate checks: 0449_company_steward.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 2 — migration_time_dml. Historical replay is not authorized.
```sql
UPDATE companies SET steward_user_id=created_by_user_id WHERE steward_user_id IS NULL AND created_by_user_id IS NOT NULL;
```

## 0451_saved_view_team_grants

Journal index 453; timestamp 1800400330064; SHA-256 `ed28dc1e68b30c76aeede5ee8e1e715427cd8f86d79e91a24480108a26f41265`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_saved_view_team_grants`: name_present_definition_not_certified.
- idx `crm_saved_view_team_live`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 11}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0452_nonblocking_draft_child_claims

Journal index 454; timestamp 1800400330065; SHA-256 `f00be02dbb8943549b2709ab81132a4c2c457a5d205d8db2b96e5a399891b8d8`.

21 top-level statements; 11 named declarations; 0 migration-time data/block/conversion items.

- func `crm_guard_draft_trash_child`: name_present_definition_not_certified.
- trig `crm_campaign_trash_steps`: name_present_definition_not_certified.
- trig `crm_campaign_trash_messages`: name_present_definition_not_certified.
- trig `crm_campaign_trash_queues`: name_present_definition_not_certified.
- trig `crm_campaign_trash_previews`: name_present_definition_not_certified.
- trig `crm_campaign_trash_approvals`: name_present_definition_not_certified.
- trig `crm_sequence_trash_steps`: name_present_definition_not_certified.
- trig `crm_sequence_trash_members`: name_present_definition_not_certified.
- trig `crm_sequence_trash_claims`: name_present_definition_not_certified.
- trig `crm_campaign_trash_queue_items`: name_present_definition_not_certified.
- trig `crm_sequence_trash_intakes`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 11}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0453_quarantined_native_capture

Journal index 455; timestamp 1800400330066; SHA-256 `c02b45bdaa08b3a5189a2d01e5022b4dc3ade0110410646ce42e0d4ff5e106e2`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- func `crm_quarantine_native_receipt`: name_present_definition_not_certified.
- func `crm_capture_native_communication`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0454_stored_inbox

Journal index 456; timestamp 1800400330067; SHA-256 `c0bbf4e834fd0723ccc57e2ed52b56f6024a12f36f628aa6a491b2e523ed05d9`.

18 top-level statements; 15 named declarations; 2 migration-time data/block/conversion items.

- tables `crm_inbox_backfill_progress`: name_present_definition_not_certified.
- idx `inbox_stored_all_page_idx`: name_present_definition_not_certified.
- idx `inbox_stored_page_idx`: name_present_definition_not_certified.
- idx `inbox_stored_owner_page_idx`: name_present_definition_not_certified.
- idx `inbox_stored_search_idx`: name_present_definition_not_certified.
- idx `inbox_contact_scope_idx`: name_present_definition_not_certified.
- idx `inbox_reply_thread_idx`: name_present_definition_not_certified.
- func `crm_store_inbox_event`: name_present_definition_not_certified.
- func `crm_store_inbox_audit`: name_present_definition_not_certified.
- func `crm_store_inbox_trigger`: name_present_definition_not_certified.
- func `crm_store_inbox_chat`: name_present_definition_not_certified.
- func `crm_store_inbox_chat_trigger`: name_present_definition_not_certified.
- trig `crm_store_inbox_canonical`: name_present_definition_not_certified.
- trig `crm_store_inbox_audit`: name_present_definition_not_certified.
- trig `crm_store_inbox_chat_message`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 20}.
Aggregate checks: 0454_inbox_backfill_progress, 0454_canonical_history_pending, 0454_audit_history_pending.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 14 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO crm_inbox_backfill_progress(source) VALUES('canonical'),('audit') ON CONFLICT DO NOTHING;
```

Statement 18 — migration_time_dml. Historical replay is not authorized.
```sql
INSERT INTO crm_inbox_backfill_progress(source) VALUES('site') ON CONFLICT DO NOTHING;
```

## 0455_message_visibility_lookup

Journal index 457; timestamp 1800400330068; SHA-256 `e62591065ec3a9a9383e346a259335516fcfa98f538ab43ca8991125ae10acc4`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `communication_events_send_identity_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0457_owner_identity_lookup

Journal index 458; timestamp 1800400330069; SHA-256 `8cd2d8ced46154c325117acb41d46566d091aa648309d4f1a88ca477a1898a3b`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `contacts_owner_identity_idx`: name_present_definition_not_certified.
- idx `deals_owner_identity_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0458_pipeline_page_processing

Journal index 459; timestamp 1800400330070; SHA-256 `70b1625fd7868a8ef01d2a6d00f30992259792391cfb7a9d300a9985ceb2d9fc`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `mid_stats_deal_mid_date_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"different_requires_review": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0459_movement_period_lookup

Journal index 460; timestamp 1800400330071; SHA-256 `91368ce268c7c03f686571873c3c4015f9a4e106fdd9702ef1ac20676bfe5eed`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `crm_deal_movement_period`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0462_governed_deletion

Journal index 461; timestamp 1800400330072; SHA-256 `73657a74673008129b06e65fe3d530a4969f2c955769a36c7f795c31283d112b`.

8 top-level statements; 6 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_deletion_holds`: name_present_definition_not_certified.
- tables `crm_deletion_audit`: name_present_definition_not_certified.
- tables `crm_user_trash`: name_present_definition_not_certified.
- func `crm_deletion_protection`: name_present_definition_not_certified.
- trig `crm_deletion_audit_guard`: name_present_definition_not_certified.
- trig `crm_deleted_user_guard`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 25}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0463_bulk_review_jobs

Journal index 462; timestamp 1800400330073; SHA-256 `0b2e297bd642c28bf56f75fe83bdf446921156a6e378bc1bf520066b61529cdf`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `crm_bulk_review_jobs`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0464_agent_split_second_approval

Journal index 463; timestamp 1800400330074; SHA-256 `94c45d984dde74d0d30685e59b135d135afb84b01b2e35ee3c4239f98e2e1b6d`.

5 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- tables `agent_split_approvals`: name_present_definition_not_certified.
- idx `agent_split_approvals_agent`: name_present_definition_not_certified.
- func `enforce_agent_split_approval`: name_present_definition_not_certified.
- trig `agents_split_second_approval`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 22}.
Aggregate checks: 0464_consumed_approval_invariants.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0466_voicemail_inbox

Journal index 464; timestamp 1800400330076; SHA-256 `fcdaba55f109ad72459b284a22e05b772225ae6ef39e9d2b8d0c686ae094ef10`.

4 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- func `crm_store_inbox_voicemail`: name_present_definition_not_certified.
- func `crm_store_inbox_voicemail_trigger`: name_present_definition_not_certified.
- trig `crm_store_inbox_voicemail`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: 0466_unprojected_voicemail.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0469_recent_list_lookups

Journal index 465; timestamp 1800400330079; SHA-256 `9c74812ca8e37a3714df0676c797a780ad3f863827d384505dabd59c1bd0cbd2`.

4 top-level statements; 4 named declarations; 0 migration-time data/block/conversion items.

- idx `ghl_activity_log_created_at_idx`: name_present_definition_not_certified.
- idx `ghl_activity_log_contact_created_at_idx`: name_present_definition_not_certified.
- idx `sunbiz_entities_priority_order_idx`: name_present_definition_not_certified.
- idx `businesses_canonical_recent_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"different_requires_review": 1, "exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0470_contact_company_lookup

Journal index 466; timestamp 1800400330080; SHA-256 `4aa821ebeb776219f41645a4a61b1cddcc87a87c4c53e82583a830f6677bb2c3`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- idx `contacts_company_website_idx`: name_present_definition_not_certified.
- idx `contacts_company_email_host_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0472_business_industry

Journal index 467; timestamp 1800400330082; SHA-256 `ed47df4169a54ece432d7e8691326184344f6ceaa42f3fc06b8aeada67d62302`.

7 top-level statements; 7 named declarations; 0 migration-time data/block/conversion items.

- tables `business_industries`: name_present_definition_not_certified.
- tables `business_industry_history`: name_present_definition_not_certified.
- tables `industry_ai_requests`: name_present_definition_not_certified.
- idx `business_industries_ai_queue_idx`: name_present_definition_not_certified.
- idx `business_industries_industry_idx`: name_present_definition_not_certified.
- idx `business_industry_history_business_idx`: name_present_definition_not_certified.
- idx `industry_ai_requests_created_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 61}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0473_website_email_checks

Journal index 468; timestamp 1800400330083; SHA-256 `3132a434be2cfe5fbe39edd1cea5949fffbf3bfc9ff36bcc75c8b32697ce90f1`.

8 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- tables `website_email_checks`: name_present_definition_not_certified.
- idx `website_email_checks_domain_idx`: name_present_definition_not_certified.
- idx `website_email_checks_open_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 31}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0474_email_check_results

Journal index 469; timestamp 1800400330084; SHA-256 `814002ac9a751332b9b28db1846b57a443f6d2e63cb629269b029e00fd8b3e45`.

5 top-level statements; 5 named declarations; 0 migration-time data/block/conversion items.

- tables `email_check_results`: name_present_definition_not_certified.
- tables `nationwide_email_check_runs`: name_present_definition_not_certified.
- idx `email_check_results_address_idx`: name_present_definition_not_certified.
- idx `nationwide_email_check_runs_single_uidx`: name_present_definition_not_certified.
- idx `provider_operations_zerobounce_day_idx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 29}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0475_waiting_geography_indexes

Journal index 470; timestamp 1800400330085; SHA-256 `a025d40d6403579609c085324dc770b19e886e7608bcd9c9442e657d21b48a50`.

3 top-level statements; 3 named declarations; 0 migration-time data/block/conversion items.

- idx `sfp_classification_items_waiting_idx`: name_present_definition_not_certified.
- idx `business_locations_business_idx`: name_present_definition_not_certified.
- idx `idx_contacts_business_id`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0476_statement_and_payout_unique_rules

Journal index 471; timestamp 1800400330086; SHA-256 `d692ce895ed9a4e7100e4658cb9093401d80ba9bf8e20014938a229c5a61a047`.

1 top-level statements; 3 named declarations; 1 migration-time data/block/conversion items.

- idx `merchant_residuals_import_mid_unique`: name_present_definition_not_certified.
- idx `agent_payouts_agent_period_no_partner_unique`: name_present_definition_not_certified.
- idx `agent_payouts_agent_period_partner_unique`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: 0476_statement_duplicate_groups, 0476_payout_duplicate_groups_no_partner, 0476_payout_duplicate_groups_partner.
Data review: requires_current_read_only_checks_and_historical_evidence.

Statement 1 — anonymous_block_review. Historical replay is not authorized.
```sql
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM merchant_residuals WHERE import_id IS NOT NULL AND merchant_mid IS NOT NULL GROUP BY import_id, merchant_mid HAVING count(*) > 1) THEN
    RAISE WARNING 'merchant_residuals_import_mid_unique was not added: some statement lines are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS merchant_residuals_import_mid_unique
      ON merchant_residuals (import_id, merchant_mid) WHERE import_id IS NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM agent_payouts WHERE partner_org_id IS NULL GROUP BY agent_user_id, period_month HAVING count(*) > 1) THEN
    RAISE WARNING 'agent_payouts_agent_period_no_partner_unique was not added: some payouts are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS agent_payouts_agent_period_no_partner_unique
      ON agent_payouts (agent_user_id, period_month) WHERE partner_org_id IS NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM agent_payouts WHERE partner_org_id IS NOT NULL GROUP BY agent_user_id, period_month, partner_org_id HAVING count(*) > 1) THEN
    RAISE WARNING 'agent_payouts_agent_period_partner_unique was not added: some partner payouts are stored twice';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS agent_payouts_agent_period_partner_unique
      ON agent_payouts (agent_user_id, period_month, partner_org_id) WHERE partner_org_id IS NOT NULL;
  END IF;
END $$;
```

## 0477_statement_currency

Journal index 472; timestamp 1800400330087; SHA-256 `d348ae8f7e9c44ad4fd0190cdf126de84d591abc7c949bbdeca10dc57f1b9d71`.

2 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 2}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0478_growth_playbook_entries

Journal index 473; timestamp 1800400330088; SHA-256 `d8b21cafe5ff4259d5e5b28ee33e0c2d6744645ce8cec3b4f98328cc28cb3132`.

1 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- tables `growth_playbook_entries`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 7}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0479_one_partner_record

Journal index 474; timestamp 1800400330089; SHA-256 `d13993d562393c926a871470c339f95bc13b0276da74863c3236bd7129222d56`.

3 top-level statements; 1 named declarations; 0 migration-time data/block/conversion items.

- idx `partner_organizations_partner_id_uidx`: name_present_definition_not_certified.

Final-reference contracts against the supplied production census: {"exact_reference": 3}.
Aggregate checks: 0479_partner_type_copy, 0479_partner_type_copy_state.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0480_statement_overlap_choice

Journal index 475; timestamp 1800400330090; SHA-256 `180bc37fbf8c5d8b63ef9f50a359ad5c0ee9b29bfda0b7d5ae86448f6d491df8`.

1 top-level statements; 0 named declarations; 0 migration-time data/block/conversion items.


Final-reference contracts against the supplied production census: {"exact_reference": 1}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0481_meta_website_delivery

Journal index 476; timestamp 1800400330091; SHA-256 `8a14f586fd6dd08069fa75f14f6a3d13cab32cfce98fa356bf450248f8f99e45`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `meta_website_delivery`: absent_or_later_superseded.
- idx `meta_website_delivery_created`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"absent": 12}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

## 0483_meta_crm_feedback

Journal index 477; timestamp 1800400330092; SHA-256 `cd2b5995cda14ed582c9f786106769b5c76c38b8f6d907049b7b94dce491f59f`.

2 top-level statements; 2 named declarations; 0 migration-time data/block/conversion items.

- tables `meta_crm_feedback`: absent_or_later_superseded.
- idx `meta_crm_due`: absent_or_later_superseded.

Final-reference contracts against the supplied production census: {"absent": 19}.
Aggregate checks: catalog contracts; no dedicated data aggregate.
Data review: no_top_level_dml_or_anonymous_block_detected; DDL_defaults_generated_columns_and_runtime_bodies_remain_separate.

